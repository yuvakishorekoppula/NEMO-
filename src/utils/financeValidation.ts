import { PaymentFrequency } from '../types';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Parses user-entered currency strings like "$25.50", "1,250.00", "25,50", or "42".
 * Returns null if the string is empty, negative, non-numeric, or malformed.
 */
export function parseMoneyInput(raw: string): number | null {
  const stripped = raw
    .trim()
    .replace(/^(CA\$|A\$|US\$|[$€£₹])/i, '')
    .replace(/[$€£₹\s]/g, '');

  if (!stripped) return null;

  let normalized = stripped;
  if (normalized.includes(',') && normalized.includes('.')) {
    normalized = normalized.replace(/,/g, '');
  } else if (/^\d+,\d{1,2}$/.test(normalized)) {
    normalized = normalized.replace(',', '.');
  } else {
    normalized = normalized.replace(/,/g, '');
  }

  if (!/^\d+(\.\d+)?$/.test(normalized)) {
    return null;
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) return null;
  return Math.round(parsed * 100) / 100;
}

export function isValidIsoDate(raw: string): boolean {
  const trimmed = raw.trim();
  if (!ISO_DATE_RE.test(trimmed)) return false;
  const [y, m, d] = trimmed.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function isValidSafeId(id: string): boolean {
  return VALID_ID_RE.test(id);
}

export interface ValidatedExpenseDraft {
  amount: number;
  description: string;
  category: string;
  date: string;
}

export function validateExpenseDraft(draft: {
  amountInput: string;
  description: string;
  category: string;
  date: string;
}): { ok: true; value: ValidatedExpenseDraft } | { ok: false; error: string } {
  const amount = parseMoneyInput(draft.amountInput);
  if (amount === null || amount <= 0) {
    return {
      ok: false,
      error: 'Please enter a valid expense amount greater than 0 (for example, 14.50).',
    };
  }
  if (amount > 100000000) {
    return {
      ok: false,
      error: 'Expense amount cannot exceed 100,000,000.',
    };
  }

  const description = draft.description.trim();
  if (!description) {
    return {
      ok: false,
      error: 'Please enter a short description (for example, "Trader Joe\'s groceries").',
    };
  }
  if (description.length > 160) {
    return {
      ok: false,
      error: 'Description must be 160 characters or fewer.',
    };
  }

  const category = draft.category.trim();
  if (!category || category.length > 40) {
    return {
      ok: false,
      error: 'Please choose a valid expense category.',
    };
  }

  const date = draft.date.trim() || todayIsoDate();
  if (!isValidIsoDate(date)) {
    return {
      ok: false,
      error: 'Please enter a valid date in YYYY-MM-DD format.',
    };
  }

  return {
    ok: true,
    value: {
      amount,
      description,
      category,
      date,
    },
  };
}

export interface ValidatedIncomeDraft {
  amount: number;
  source: string;
  frequency: PaymentFrequency;
  date: string;
  description: string;
}

export function validateIncomeDraft(draft: {
  amountInput: string;
  source: string;
  frequency: PaymentFrequency;
  date: string;
  description: string;
}): { ok: true; value: ValidatedIncomeDraft } | { ok: false; error: string } {
  const amount = parseMoneyInput(draft.amountInput);
  if (amount === null || amount <= 0) {
    return {
      ok: false,
      error: 'Please enter a valid income amount greater than 0.',
    };
  }
  if (amount > 100000000) {
    return {
      ok: false,
      error: 'Income amount cannot exceed 100,000,000.',
    };
  }

  const source = draft.source.trim();
  if (!source || source.length > 60) {
    return {
      ok: false,
      error: 'Please choose a valid income source.',
    };
  }

  const date = draft.date.trim() || todayIsoDate();
  if (!isValidIsoDate(date)) {
    return {
      ok: false,
      error: 'Please enter a valid date in YYYY-MM-DD format.',
    };
  }

  const description = (draft.description.trim() || `${source} (${draft.frequency})`).slice(0, 160);

  return {
    ok: true,
    value: {
      amount,
      source,
      frequency: draft.frequency,
      date,
      description,
    },
  };
}

export interface ValidatedGoalDraft {
  title: string;
  targetAmount: number;
  savedAmount: number;
  targetDate: string;
}

export function validateGoalDraft(draft: {
  title: string;
  targetInput: string;
  savedInput: string;
  targetDate: string;
}): { ok: true; value: ValidatedGoalDraft } | { ok: false; error: string } {
  const title = draft.title.trim();
  if (!title) {
    return { ok: false, error: 'Please enter a goal title (for example, "Emergency fund").' };
  }
  if (title.length > 80) {
    return { ok: false, error: 'Goal title must be 80 characters or fewer.' };
  }

  const targetAmount = parseMoneyInput(draft.targetInput);
  if (targetAmount === null || targetAmount < 1) {
    return { ok: false, error: 'Please enter a valid target amount of at least 1.' };
  }
  if (targetAmount > 100000000) {
    return { ok: false, error: 'Target amount cannot exceed 100,000,000.' };
  }

  const savedRaw = draft.savedInput.trim();
  const savedAmount = savedRaw === '' ? 0 : parseMoneyInput(savedRaw);
  if (savedAmount === null || savedAmount < 0) {
    return { ok: false, error: 'Saved amount must be 0 or greater.' };
  }
  if (savedAmount > 100000000) {
    return { ok: false, error: 'Saved amount cannot exceed 100,000,000.' };
  }

  const targetDate = draft.targetDate.trim();
  if (targetDate && !isValidIsoDate(targetDate)) {
    return { ok: false, error: 'Target date must be empty or in YYYY-MM-DD format.' };
  }

  return {
    ok: true,
    value: {
      title,
      targetAmount,
      savedAmount,
      targetDate,
    },
  };
}

export function getReadableErrorMessage(
  err: unknown,
  fallback = 'Database save failed. Nothing was saved—please try again.'
): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  if (!raw) return fallback;

  let extracted = raw;
  if (raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as { error?: string; authInfo?: { emailVerified?: boolean } };
      if (parsed.authInfo?.emailVerified === false) {
        return 'Your account email is not verified yet. Please verify your email or use the Sample Profile.';
      }
      if (parsed.error) extracted = parsed.error;
    } catch {
      // Keep original message if not valid JSON
    }
  }

  const lower = extracted.toLowerCase();
  if (lower.includes('permission-denied') || lower.includes('missing or insufficient permissions')) {
    return 'Permission denied while saving to your database. Please make sure you are signed in with a verified account.';
  }
  if (lower.includes('unauthenticated') || lower.includes('not signed in')) {
    return 'Your sign-in session is missing or expired. Please sign in again to save.';
  }
  if (lower.includes('offline') || lower.includes('unavailable') || lower.includes('network')) {
    return 'Unable to reach the database right now. Check your connection and try again.';
  }
  if (lower.includes('not-found') || lower.includes('no document to update')) {
    return 'The record could not be found in the database. Please refresh and try again.';
  }
  if (lower.includes('quota') || lower.includes('localstorage')) {
    return 'Browser storage is full or unavailable. Free up space or sign in with Google to save to the cloud.';
  }

  return extracted;
}
