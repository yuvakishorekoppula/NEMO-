import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function parseAllowedOrigins(): Set<string> {
  const origins = new Set<string>();
  const rawList = [process.env.ALLOWED_ORIGINS || '', process.env.APP_URL || ''].join(',');
  for (const part of rawList.split(',')) {
    const trimmed = part.trim().replace(/\/+$/, '');
    if (trimmed) {
      origins.add(trimmed);
    }
  }
  return origins;
}

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const PRIMARY_TEXT_MODEL = 'gemini-4-hydrogen';
const FALLBACK_TEXT_MODEL = 'gemini-3.5-flash-lite';
const HYDROGEN_COOLDOWN_MS = 5 * 60 * 1000;
let hydrogenCooldownUntil = 0;

function isRateLimitError(err: unknown): boolean {
  const e = err as { status?: number; statusCode?: number; message?: string; body?: string } | null;
  const status = e?.status ?? e?.statusCode;
  if (status === 429) return true;
  const msg = `${e?.message || ''} ${e?.body || ''}`;
  return (
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('too_many_requests') ||
    msg.includes('Rate limit exceeded') ||
    msg.includes('429')
  );
}

function getCandidateTextModels(preferLite = false): string[] {
  if (preferLite || Date.now() < hydrogenCooldownUntil) {
    return [FALLBACK_TEXT_MODEL];
  }
  return [PRIMARY_TEXT_MODEL, FALLBACK_TEXT_MODEL];
}

function isTransientServerError(err: unknown): boolean {
  const e = err as { status?: number; statusCode?: number; message?: string; body?: string } | null;
  const status = e?.status ?? e?.statusCode;
  if (status && status >= 500 && status < 600) return true;
  const msg = `${e?.message || ''} ${e?.body || ''}`;
  return msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('high demand');
}

async function createTextInteractionWithFallback<T>(
  buildParams: (model: string) => Record<string, unknown>,
  preferLite = false
): Promise<T> {
  const models = getCandidateTextModels(preferLite);
  let lastErr: unknown;
  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const params = buildParams(model);
        if (model === PRIMARY_TEXT_MODEL && !params.generation_config) {
          params.generation_config = { thinking_level: 'low' };
        }
        return (await ai.interactions.create(
          params as unknown as Parameters<typeof ai.interactions.create>[0],
          { retries: { strategy: 'none' } } as unknown as Parameters<typeof ai.interactions.create>[1]
        )) as unknown as T;
      } catch (err) {
        lastErr = err;
        if (model === PRIMARY_TEXT_MODEL && isRateLimitError(err)) {
          hydrogenCooldownUntil = Date.now() + HYDROGEN_COOLDOWN_MS;
          break;
        }
        if (attempt === 0 && isTransientServerError(err)) {
          await new Promise((r) => setTimeout(r, 650));
          continue;
        }
        if (model === PRIMARY_TEXT_MODEL && isTransientServerError(err)) {
          hydrogenCooldownUntil = Date.now() + HYDROGEN_COOLDOWN_MS;
          break;
        }
        throw err;
      }
    }
  }
  throw lastErr;
}

function safeParseModelJson<T = Record<string, unknown>>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  let cleaned = raw.trim();
  const fenceMatch = cleaned.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch) cleaned = fenceMatch[1].trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1)) as T;
      } catch {
        return fallback;
      }
    }
    return fallback;
  }
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID') || msg.includes('401') || msg.includes('403')) {
    return {
      status: 403,
      message:
        process.env.NODE_ENV === 'production'
          ? 'AI authentication failed. Please verify the server GEMINI_API_KEY configuration.'
          : 'Please verify your Gemini API key in the Settings > Secrets panel.',
    };
  }
  if (isRateLimitError(err)) {
    return {
      status: 429,
      message: 'AI rate limit reached right now. Please wait a few seconds and try again.',
    };
  }
  if (isTransientServerError(err)) {
    return {
      status: 503,
      message: 'AI service is temporarily busy. Please try again in a few seconds.',
    };
  }
  return {
    status: 500,
    message: msg || 'Unable to process AI request right now.',
  };
}

async function startServer() {
  const app = express();
  const isProd = process.env.NODE_ENV === 'production';
  const allowedOrigins = parseAllowedOrigins();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Baseline security headers (preserve popups for Firebase Google Sign-In)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    next();
  });

  // Explicit CORS allowlist for cross-origin API calls (same-origin always allowed)
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      const normalizedOrigin = origin.replace(/\/+$/, '');
      const requestHost = req.get('host');
      const isSameHost =
        Boolean(requestHost) &&
        (normalizedOrigin === `https://${requestHost}` || normalizedOrigin === `http://${requestHost}`);
      const isAllowed =
        isSameHost ||
        allowedOrigins.has(normalizedOrigin) ||
        (!isProd && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(normalizedOrigin));

      if (isAllowed) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
        if (req.method === 'OPTIONS') {
          return res.status(204).end();
        }
      } else if (req.method === 'OPTIONS') {
        return res.status(403).json({ error: 'Origin not allowed by CORS policy.' });
      }
    }
    return next();
  });

  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'nemo-api',
      environment: isProd ? 'production' : 'development',
      aiConfigured: Boolean(process.env.GEMINI_API_KEY),
      timestamp: new Date().toISOString(),
    });
  });

  // Fail fast with clear JSON when GEMINI_API_KEY is missing, without blocking /api/health
  app.use('/api/ai', (_req, res, next) => {
    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        error: 'AI service is not configured on this server. Set GEMINI_API_KEY in the server environment.',
      });
    }
    return next();
  });

  // 1. Parse PDF, Image, or CSV bank statement
  app.post('/api/ai/parse-statement', async (req, res) => {
    try {
      const { fileName, mimeType, base64Data, textContent } = req.body ?? {};
      if (!base64Data && !textContent) {
        return res.status(400).json({ error: 'No statement file data provided.' });
      }
      if (!textContent && typeof base64Data !== 'string') {
        return res.status(400).json({ error: 'Invalid statement file payload.' });
      }

      const instruction =
        'You are Nemo, an accurate financial document parser. Extract all visible transactions from this bank statement. ' +
        'For each transaction extract date (YYYY-MM-DD, infer current year 2026 if omitted), concise description, positive numeric amount, ' +
        'type ("income" or "expense"), category (one of: Housing, Groceries, Dining, Transport, Utilities, Subscriptions, Shopping, Wellness, Other for expenses; Salary, Freelance, Bonus, Side Hustle, Investment, Gift, Other for income), ' +
        'and whether it appears recurring (isRecurring). Also compute estimatedMonthlyIncome from the income deposits and write a concise 2-sentence plain-English financial summary. ' +
        'If the file is unreadable or not a financial statement, set readable=false and explain clearly in errorReason.';

      const inputBlocks: Array<{ type: 'text'; text: string } | { type: 'document'; mime_type: string; data: string } | { type: 'image'; mime_type: string; data: string }> = [];

      if (textContent) {
        inputBlocks.push({
          type: 'text',
          text: `Statement filename: ${fileName || 'statement.csv'}\n\nCSV/Text Content:\n${String(textContent).slice(0, 80000)}`,
        });
      } else if (mimeType === 'application/pdf') {
        inputBlocks.push({
          type: 'document',
          mime_type: 'application/pdf',
          data: base64Data,
        });
        inputBlocks.push({
          type: 'text',
          text: `Extract transactions and summarize this PDF bank statement (${fileName || 'statement.pdf'}).`,
        });
      } else if (typeof mimeType === 'string' && mimeType.startsWith('image/')) {
        inputBlocks.push({
          type: 'image',
          mime_type: mimeType,
          data: base64Data,
        });
        inputBlocks.push({
          type: 'text',
          text: `Extract transactions and summarize this bank statement image (${fileName || 'statement.png'}).`,
        });
      } else {
        return res.status(400).json({ error: 'Unsupported file format. Please upload a PDF, CSV, or statement image.' });
      }

      const interaction = await createTextInteractionWithFallback<{ output_text?: string }>((model) => ({
        model,
        system_instruction: instruction,
        input: inputBlocks,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              readable: { type: 'boolean' },
              errorReason: { type: 'string' },
              summary: { type: 'string' },
              estimatedMonthlyIncome: { type: 'number' },
              transactions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    date: { type: 'string' },
                    description: { type: 'string' },
                    amount: { type: 'number' },
                    type: { type: 'string' },
                    category: { type: 'string' },
                    isRecurring: { type: 'boolean' },
                  },
                  required: ['date', 'description', 'amount', 'type', 'category', 'isRecurring'],
                },
              },
            },
            required: ['readable', 'summary', 'estimatedMonthlyIncome', 'transactions'],
          },
        },
      }));

      const parsed = safeParseModelJson<{
        readable?: boolean;
        errorReason?: string;
        summary?: string;
        estimatedMonthlyIncome?: number;
        transactions?: unknown[];
      }>(interaction.output_text, {});
      if (parsed.readable === false) {
        return res.status(422).json({
          error: parsed.errorReason || 'This document could not be read as a bank statement. Please upload a clearer PDF or continue manually.',
        });
      }
      return res.json(parsed);
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      return res.status(status).json({ error: message });
    }
  });

  // 2. Voice Onboarding Turn: Transcribe -> Extract Profile Fields -> TTS Reply
  app.post('/api/ai/voice-onboard', async (req, res) => {
    try {
      const { audioBase64, mimeType, currentStep, existingDraft } = req.body ?? {};
      if (!audioBase64 || typeof audioBase64 !== 'string') {
        return res.status(400).json({ error: 'No audio recording received.' });
      }

      const transcription = await audioAi.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          {
            type: 'audio',
            data: audioBase64,
            mime_type: mimeType || 'audio/webm',
          },
          {
            type: 'text',
            text: 'Transcribe the user speech accurately in plain English.',
          },
        ],
        store: false,
      });

      const transcript = (transcription.output_text || '').trim();
      if (!transcript) {
        return res.status(422).json({ error: 'Nemo could not hear anything clearly. Try speaking a bit closer to the mic or switch to Manual mode.' });
      }

      const extraction = await createTextInteractionWithFallback<{ output_text?: string }>((model) => ({
        model,
        system_instruction:
          'You are Nemo conducting a warm, concise voice onboarding interview. ' +
          'Given the user transcript, current onboarding step, and existing draft values, extract any financial info mentioned: ' +
          'primaryGoal (string), estimatedMonthlyIncome (number or null), overallMonthlyBudget (number or null), ' +
          'savingsTargetAmount (number or null), and any recurring expenses/bills mentioned [{description, amount, category}]. ' +
          'Also write a warm 1-2 sentence spoken replyText confirming what you understood and gently asking the next missing question, plus nextSuggestedStep (one of: goals, income, bills, statement, savings, summary).',
        input: JSON.stringify({ transcript, currentStep, existingDraft }),
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              primaryGoal: { type: 'string' },
              estimatedMonthlyIncome: { type: 'number' },
              overallMonthlyBudget: { type: 'number' },
              savingsTargetAmount: { type: 'number' },
              bills: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    description: { type: 'string' },
                    amount: { type: 'number' },
                    category: { type: 'string' },
                  },
                  required: ['description', 'amount', 'category'],
                },
              },
              replyText: { type: 'string' },
              nextSuggestedStep: { type: 'string' },
            },
            required: ['bills', 'replyText', 'nextSuggestedStep'],
          },
        },
      }));

      const extracted = safeParseModelJson<{
        primaryGoal?: string;
        estimatedMonthlyIncome?: number;
        overallMonthlyBudget?: number;
        savingsTargetAmount?: number;
        bills?: unknown[];
        replyText?: string;
        nextSuggestedStep?: string;
      }>(extraction.output_text, {});
      let replyAudioBase64: string | null = null;
      try {
        const tts = await audioAi.interactions.create({
          model: 'gemini-3.8-flash-lite-tts',
          input: [
            {
              type: 'text',
              text: extracted.replyText || 'Got it! Let us keep going.',
              annotations: [
                {
                  type: 'speech_metadata',
                  style: 'Warm, friendly, encouraging financial companion',
                },
              ],
            },
          ],
          response_format: { type: 'audio' },
          generation_config: {
            speech_config: [{ language: 'en-US', voice: 'Zephyr' }],
          },
          store: false,
        });
        replyAudioBase64 = tts.output_audio?.data || null;
      } catch {
        replyAudioBase64 = null;
      }

      return res.json({
        transcript,
        extracted,
        replyAudioBase64,
      });
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      return res.status(status).json({ error: message });
    }
  });

  // 3. Natural Language Quick Entry Parser
  app.post('/api/ai/parse-expense', async (req, res) => {
    try {
      const { text, currency } = req.body ?? {};
      const cleanText = String(text ?? '').trim().slice(0, 500);
      if (!cleanText) {
        return res.status(400).json({ error: 'Please describe the transaction.' });
      }

      const todayStr = new Date().toISOString().slice(0, 10);
      const interaction = await createTextInteractionWithFallback<{ output_text?: string }>((model) => ({
        model,
        system_instruction:
          `Parse a short financial entry into structured data (today is ${todayStr}, currency ${currency || 'USD'}). ` +
          'Determine type ("expense" or "income"), positive numeric amount, category (Housing, Groceries, Dining, Transport, Utilities, Subscriptions, Shopping, Wellness, Other for expense; Salary, Freelance, Bonus, Side Hustle, Investment, Gift, Other for income), ' +
          'clean short description, date (YYYY-MM-DD), and isRecurring (boolean).',
        input: cleanText,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              type: { type: 'string' },
              amount: { type: 'number' },
              category: { type: 'string' },
              description: { type: 'string' },
              date: { type: 'string' },
              isRecurring: { type: 'boolean' },
            },
            required: ['type', 'amount', 'category', 'description', 'date', 'isRecurring'],
          },
        },
      }));

      const parsed = safeParseModelJson(interaction.output_text, {});
      return res.json(parsed);
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      return res.status(status).json({ error: message });
    }
  });

  // 4. "Should I Buy This?" Purchase Check
  app.post('/api/ai/purchase-check', async (req, res) => {
    try {
      const { item, price, category, financialSnapshot } = req.body ?? {};
      const cleanItem = String(item ?? '').trim().slice(0, 200);
      const numericPrice = Number(price);
      if (!cleanItem || !Number.isFinite(numericPrice) || numericPrice <= 0) {
        return res.status(400).json({ error: 'Please enter an item and a positive price.' });
      }

      const interaction = await createTextInteractionWithFallback<{ output_text?: string }>((model) => ({
        model,
        system_instruction:
          'You are Nemo, an honest, warm everyday financial companion. Evaluate whether the user can comfortably afford this purchase right now based ONLY on their real financialSnapshot. ' +
          'Return verdict ("comfortable" | "wait" | "tradeoff"), short headline (<= 8 words), plain-English explanation citing exact numbers (<= 2 sentences), ' +
          'dailyImpact (exact impact on remaining daily safe-to-spend, 1 sentence), tradeOffTip (practical suggestion, 1 sentence), and nemoExpression ("celebrating" | "cautious" | "calm").',
        input: JSON.stringify({ item: cleanItem, price: numericPrice, category, financialSnapshot }),
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              verdict: { type: 'string' },
              headline: { type: 'string' },
              explanation: { type: 'string' },
              dailyImpact: { type: 'string' },
              tradeOffTip: { type: 'string' },
              nemoExpression: { type: 'string' },
            },
            required: ['verdict', 'headline', 'explanation', 'dailyImpact', 'tradeOffTip', 'nemoExpression'],
          },
        },
      }));

      return res.json(safeParseModelJson(interaction.output_text, {}));
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      return res.status(status).json({ error: message });
    }
  });

  // 5. Streaming Conversational AI Companion (SSE)
  app.post('/api/ai/chat', async (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    try {
      const { message, history, financialSnapshot, recentConversationSummaries } = req.body ?? {};
      const cleanMessage = String(message ?? '').trim().slice(0, 4000);
      if (!cleanMessage) {
        res.write(`data: ${JSON.stringify({ error: 'Message cannot be empty.' })}\n\n`);
        return res.end();
      }

      const systemInstruction =
        'You are Nemo, a warm, intelligent, grounded personal financial companion inside the NEMO mobile app. ' +
        'Rules:\n' +
        '1. Use the exact numbers from the provided financialSnapshot (income, actual vs estimated values, expenses, category budgets, subscriptions, savings goals, available balance). Never invent figures or give generic motivational fluff.\n' +
        '2. Clearly note if a number is an estimate vs recorded actual.\n' +
        '3. Maintain multi-turn context and also reference recentConversationSummaries if relevant.\n' +
        '4. If the user asks something vague or information is missing (e.g. "Can I afford this?" without price or missing income), politely ask a focused clarifying question.\n' +
        '5. Suggest concrete, useful next steps in clean plain language without Markdown symbols like ** or #.\n' +
        '6. When the user explicitly asks to log a specific expense or income, OR if a clear 1-tap budget/goal/expense action makes sense, append at the VERY END of your response on its own line: ' +
        '[[ACTION:{"actionType":"add_expense"|"add_income"|"add_goal_saving","actionLabel":"Short button label","actionAmount":25,"actionCategory":"Dining","actionDescription":"Coffee"}]] ' +
        '(only when concrete and helpful; omit otherwise).\n\n' +
        `FINANCIAL SNAPSHOT:\n${JSON.stringify(financialSnapshot || {})}\n\n` +
        `RECENT CONVERSATION CONTEXT:\n${JSON.stringify(recentConversationSummaries || [])}`;

      const formattedHistory = Array.isArray(history)
        ? history.slice(-12).map((turn: { role: string; content: string }) => ({
            type: turn.role === 'user' ? ('user_input' as const) : ('model_output' as const),
            content: [{ type: 'text' as const, text: String(turn.content) }],
          }))
        : [];

      const stream = await createTextInteractionWithFallback<AsyncIterable<{
        event_type: string;
        delta?: { type?: string; text?: string };
      }>>((model) => ({
        model,
        system_instruction: systemInstruction,
        input: [
          ...formattedHistory,
          { type: 'user_input', content: [{ type: 'text', text: cleanMessage }] },
        ],
        stream: true,
        store: false,
      }));

      for await (const event of stream) {
        if (res.writableEnded || res.destroyed) break;
        if (event.event_type === 'step.delta' && event.delta?.type === 'text' && event.delta.text) {
          res.write(`data: ${JSON.stringify({ delta: event.delta.text })}\n\n`);
        }
      }

      if (!res.writableEnded && !res.destroyed) {
        res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
        res.end();
      }
    } catch (err) {
      const { message: errMsg } = formatGeminiError(err);
      if (!res.writableEnded && !res.destroyed) {
        res.write(`data: ${JSON.stringify({ error: errMsg })}\n\n`);
        res.end();
      }
    }
  });

  // 6. Personalised Financial Insights & Daily Briefing
  app.post('/api/ai/insights', async (req, res) => {
    try {
      const { financialSnapshot } = req.body ?? {};
      if (!financialSnapshot || typeof financialSnapshot !== 'object') {
        return res.status(400).json({ error: 'Financial snapshot is required.' });
      }
      const interaction = await createTextInteractionWithFallback<{ output_text?: string }>(
        (model) => ({
          model,
          system_instruction:
            'You are Nemo. Analyze the user financialSnapshot and produce: ' +
            '1) dailyBriefing (1-2 friendly, data-specific sentences for the dashboard card), ' +
            '2) nemoExpression ("calm" | "celebrating" | "cautious" | "alert"), ' +
            '3) insights (3 concise, actionable pattern insights referencing actual numbers, largest expense, over-budget categories, recurring subscriptions, or savings opportunities, each with title, detail, targetScreen one of "dashboard" | "activity" | "budgets" | "nemo").',
          input: JSON.stringify(financialSnapshot),
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                dailyBriefing: { type: 'string' },
                nemoExpression: { type: 'string' },
                insights: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      title: { type: 'string' },
                      detail: { type: 'string' },
                      targetScreen: { type: 'string' },
                    },
                    required: ['title', 'detail', 'targetScreen'],
                  },
                },
              },
              required: ['dailyBriefing', 'nemoExpression', 'insights'],
            },
          },
        }),
        true
      );

      return res.json(safeParseModelJson(interaction.output_text, {}));
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      return res.status(status).json({ error: message });
    }
  });

  // Always return JSON 404 for unknown /api/* endpoints instead of falling through to SPA HTML
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (isProd) {
    // Support running either from dist/server.mjs (__dirname === dist) or root server.ts
    const distPath = fs.existsSync(path.join(__dirname, 'index.html'))
      ? __dirname
      : path.resolve(__dirname, 'dist');

    app.use(
      express.static(distPath, {
        index: false,
        setHeaders: (res, filePath) => {
          const base = path.basename(filePath);
          if (
            base === 'index.html' ||
            base === 'sw.js' ||
            base === 'registerSW.js' ||
            base === 'manifest.webmanifest' ||
            base === 'sw-notifications.js'
          ) {
            res.setHeader('Cache-Control', 'no-cache');
          } else if (
            filePath.includes(`${path.sep}assets${path.sep}`) ||
            /^workbox-[a-z0-9]+\.js$/i.test(base)
          ) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vitePromise = createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });

    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const vite = await vitePromise;
        const result = await vite.transformRequest('/@vite/client');
        if (!result) return next();
        const patched = result.code
          .replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR WebSocket disabled */'
          )
          .replace(
            'else throw new SendBeforeConnectError("send was called before connect");',
            'else return;'
          )
          .replace(
            'else throw new SendBeforeConnectError("invoke was called before connect");',
            'else return;'
          );
        res.type('application/javascript').send(patched);
      } catch {
        next();
      }
    });

    app.use(async (req, res, next) => {
      try {
        const vite = await vitePromise;
        return vite.middlewares(req, res, next);
      } catch (err) {
        return next(err);
      }
    });
  }

  // Return structured JSON for malformed JSON bodies, oversized uploads, or unhandled errors
  app.use(
    (
      err: { status?: number; statusCode?: number; type?: string; message?: string },
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (res.headersSent) return next(err);
      if (
        err?.type === 'entity.parse.failed' ||
        (err instanceof SyntaxError && (err as { status?: number }).status === 400)
      ) {
        return res.status(400).json({ error: 'Invalid JSON request body.' });
      }
      if (err?.type === 'entity.too.large' || err?.status === 413) {
        return res.status(413).json({ error: 'Request payload exceeds the 15 MB limit.' });
      }
      if (req.path.startsWith('/api/')) {
        return res.status(err?.statusCode || err?.status || 500).json({
          error: isProd ? 'Internal server error.' : err?.message || 'Internal server error.',
        });
      }
      return next(err);
    }
  );

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`NEMO server listening on port ${PORT} (${isProd ? 'production' : 'development'})`);
  });

  // Graceful shutdown for Cloud Run SIGTERM/SIGINT lifecycle
  const shutdown = (signal: string) => {
    console.log(`Received ${signal}, shutting down gracefully...`);
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 8000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer();
