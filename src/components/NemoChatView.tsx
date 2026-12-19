import {
  AlertCircle,
  Check,
  Clock,
  MessageSquarePlus,
  Send,
  ShoppingBag,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { triggerHaptic } from '../services/hapticsAndNotifications';
import { makeSafeId } from '../services/storage';
import {
  CategoryBudget,
  ChatActionProposal,
  ChatMessage,
  computeFinancialSummary,
  ConversationThread,
  ExpenseEntry,
  IncomeEntry,
  NemoExpression,
  SavingsGoal,
  UserProfile,
} from '../types';
import { apiUrl } from '../utils/api';
import { getReadableErrorMessage } from '../utils/financeValidation';
import { NemoCharacter } from './NemoCharacter';

interface NemoChatViewProps {
  profile: UserProfile;
  incomes: IncomeEntry[];
  expenses: ExpenseEntry[];
  budgets: CategoryBudget[];
  goals: SavingsGoal[];
  threads: ConversationThread[];
  activeThreadId: string | null;
  messagesByThread: Record<string, ChatMessage[]>;
  dark: boolean;
  onSelectThread: (threadId: string) => Promise<void>;
  onStartNewThread: () => void;
  onDeleteThread: (threadId: string) => Promise<void>;
  onCreateThread: (title: string) => Promise<ConversationThread>;
  onSaveMessage: (msg: ChatMessage, threadSummary?: string) => Promise<void>;
  onApplyAction: (msg: ChatMessage) => Promise<void>;
  onOpenPurchaseCheck: () => void;
}

const STARTER_PROMPTS = [
  'How much money do I have left this month?',
  'Where am I spending most of my money?',
  'How much am I spending on subscriptions?',
  'Am I spending more than I earn?',
  'How much should I save from my paycheck?',
  'What are my biggest financial commitments?',
];

function parseActionBlock(rawText: string): {
  cleanText: string;
  action: Omit<ChatActionProposal, 'actionApplied'>;
} {
  const match = rawText.match(/\[\[ACTION:(\{[\s\S]*?\})\]\]/);
  const defaultAction: Omit<ChatActionProposal, 'actionApplied'> = {
    actionType: 'none',
    actionLabel: '',
    actionAmount: 0,
    actionCategory: '',
    actionDescription: '',
  };

  if (!match) {
    // Strip incomplete streaming prefix if currently mid-tag
    const partialIdx = rawText.indexOf('[[ACTION:');
    const visible = partialIdx >= 0 ? rawText.slice(0, partialIdx).trim() : rawText.trim();
    return { cleanText: visible, action: defaultAction };
  }

  const cleanText = rawText.replace(match[0], '').trim();
  try {
    const parsed = JSON.parse(match[1]);
    const validType =
      parsed.actionType === 'add_expense' ||
      parsed.actionType === 'add_income' ||
      parsed.actionType === 'add_goal_saving'
        ? parsed.actionType
        : 'none';
    return {
      cleanText,
      action: {
        actionType: validType,
        actionLabel: String(parsed.actionLabel || 'Apply action'),
        actionAmount: Number(parsed.actionAmount || 0),
        actionCategory: String(parsed.actionCategory || 'Other'),
        actionDescription: String(parsed.actionDescription || 'Logged via Nemo'),
      },
    };
  } catch {
    return { cleanText, action: defaultAction };
  }
}

function renderRichPlainText(text: string): React.ReactNode {
  const cleaned = text.replace(/^#{1,4}\s+/gm, '');
  const parts = cleaned.split(/(\*\*[^*\n]+\*\*)/g);
  if (parts.length === 1) return cleaned;
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <Text key={idx} style={{ fontWeight: '700' }}>
          {part.slice(2, -2)}
        </Text>
      );
    }
    return part;
  });
}

export const NemoChatView: React.FC<NemoChatViewProps> = ({
  profile,
  incomes,
  expenses,
  budgets,
  goals,
  threads,
  activeThreadId,
  messagesByThread,
  dark,
  onSelectThread,
  onStartNewThread,
  onDeleteThread,
  onCreateThread,
  onSaveMessage,
  onApplyAction,
  onOpenPurchaseCheck,
}) => {
  const [inputText, setInputText] = useState('');
  const [streamingText, setStreamingText] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyBusyId, setHistoryBusyId] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [applyingMsgId, setApplyingMsgId] = useState<string | null>(null);
  const [appliedMood, setAppliedMood] = useState<NemoExpression | null>(null);
  const scrollRef = useRef<ScrollView>(null);

  const summary = useMemo(
    () => computeFinancialSummary(profile, incomes, expenses, budgets, goals),
    [profile, incomes, expenses, budgets, goals]
  );

  const activeMessages = activeThreadId ? messagesByThread[activeThreadId] || [] : [];

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      scrollRef.current?.scrollToEnd({ animated: false });
    });
    return () => cancelAnimationFrame(raf);
  }, [activeThreadId, activeMessages.length]);

  const nemoMood: NemoExpression = appliedMood
    ? appliedMood
    : isStreaming
    ? streamingText.length > 0
      ? 'speaking'
      : 'thinking'
    : summary.autoMood;

  const buildFinancialSnapshot = () => ({
    displayName: profile.displayName,
    currency: profile.currency,
    primaryGoal: profile.primaryGoal,
    incomeProvenance: summary.incomeProvenance,
    effectiveMonthlyIncome: Math.round(summary.effectiveMonthlyIncome * 100) / 100,
    estimatedMonthlyIncome: profile.estimatedMonthlyIncome,
    totalActualIncomeRecorded: Math.round(summary.totalActualIncome * 100) / 100,
    totalMonthlyExpenses: Math.round(summary.totalMonthlyExpenses * 100) / 100,
    availableBalance: Math.round(summary.availableBalance * 100) / 100,
    safeToSpendDaily: Math.round(summary.safeToSpendDaily * 100) / 100,
    daysLeftInMonth: summary.daysLeft,
    overallMonthlyBudget: profile.overallMonthlyBudget,
    savingsTargetMonthly: profile.savingsTargetAmount,
    totalSavingsSaved: summary.totalSavingsSaved,
    categorySpending: summary.categoryTotals,
    categoryBudgets: summary.budgetComparisons.map((b) => ({
      category: b.category,
      spent: Math.round(b.spent * 100) / 100,
      limit: b.monthlyLimit,
      remaining: Math.round(b.remaining * 100) / 100,
    })),
    subscriptionsTotal: Math.round(summary.subscriptionTotal * 100) / 100,
    recurringSubscriptions: summary.recurringSubscriptions.map((s) => ({
      description: s.description,
      amount: s.amount,
      category: s.category,
    })),
    savingsGoals: goals.map((g) => ({
      title: g.title,
      saved: g.savedAmount,
      target: g.targetAmount,
      targetDate: g.targetDate,
    })),
    recentTransactions: expenses
      .filter((e) => e.source !== 'skipped_win')
      .slice(0, 12)
      .map((e) => ({
        date: e.date,
        description: e.description,
        amount: e.amount,
        category: e.category,
        provenance: e.provenance,
      })),
  });

  const handleSend = async (overrideText?: string) => {
    const question = (overrideText ?? inputText).trim();
    if (!question || isStreaming) return;

    void triggerHaptic('medium');
    setInputText('');
    setErrorMsg(null);
    setStreamingText('');
    setIsStreaming(true);

    let threadId = activeThreadId;
    try {
      if (!threadId) {
        const title = question.length > 48 ? `${question.slice(0, 45)}...` : question;
        const created = await onCreateThread(title);
        threadId = created.id;
      }

      const userMsg: ChatMessage = {
        id: makeSafeId('msg'),
        userId: profile.userId,
        threadId,
        role: 'user',
        content: question,
        expression: 'calm',
        actionType: 'none',
        actionLabel: '',
        actionAmount: 0,
        actionCategory: '',
        actionDescription: '',
        actionApplied: false,
        createdAtMs: Date.now(),
      };
      await onSaveMessage(userMsg);

      const historyPayload = activeMessages.slice(-10).map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const recentSummaries = threads
        .filter((t) => t.id !== threadId && t.summary)
        .slice(0, 4)
        .map((t) => ({ title: t.title, summary: t.summary }));

      const res = await fetch(apiUrl('/api/ai/chat'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: question,
          history: historyPayload,
          financialSnapshot: buildFinancialSnapshot(),
          recentConversationSummaries: recentSummaries,
        }),
      });

      if (!res.ok || !res.body) {
        const errPayload = await res.json().catch(() => null);
        throw new Error(errPayload?.error || 'Unable to reach Nemo right now. Please try again.');
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let fullRaw = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const parts = buffer.split(/\r?\n\r?\n/);
        buffer = parts.pop() || '';

        for (const chunk of parts) {
          const line = chunk.trim();
          if (!line.startsWith('data:')) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr) continue;
          let evt: { error?: string; delta?: string; done?: boolean } | null = null;
          try {
            evt = JSON.parse(jsonStr);
          } catch {
            continue;
          }
          if (evt?.error) {
            throw new Error(evt.error);
          }
          if (evt?.delta) {
            fullRaw += evt.delta;
            const { cleanText } = parseActionBlock(fullRaw);
            setStreamingText(cleanText);
            scrollRef.current?.scrollToEnd({ animated: false });
          }
        }
      }

      const { cleanText, action } = parseActionBlock(fullRaw);
      const replyContent =
        cleanText || 'I checked your financial profile—could you share a few more details so I can help accurately?';

      const replyMood: NemoExpression =
        action.actionType === 'add_goal_saving'
          ? 'celebrating'
          : replyContent.toLowerCase().includes('over budget') || replyContent.toLowerCase().includes('tight')
          ? 'cautious'
          : 'calm';

      const assistantMsg: ChatMessage = {
        id: makeSafeId('msg'),
        userId: profile.userId,
        threadId,
        role: 'assistant',
        content: replyContent,
        expression: replyMood,
        actionType: action.actionType,
        actionLabel: action.actionLabel,
        actionAmount: action.actionAmount,
        actionCategory: action.actionCategory,
        actionDescription: action.actionDescription,
        actionApplied: false,
        createdAtMs: Date.now(),
      };

      const threadSummary = `${question.slice(0, 70)} -> ${replyContent.slice(0, 120)}`;
      await onSaveMessage(assistantMsg, threadSummary);
      setStreamingText('');
      void triggerHaptic('light');
    } catch (err) {
      setStreamingText('');
      setErrorMsg(getReadableErrorMessage(err, 'Something went wrong while talking with Nemo.'));
      void triggerHaptic('warning');
    } finally {
      setIsStreaming(false);
    }
  };

  const handleActionTap = async (msg: ChatMessage) => {
    if (msg.actionApplied || applyingMsgId) return;
    setApplyingMsgId(msg.id);
    setErrorMsg(null);
    try {
      await onApplyAction(msg);
      setAppliedMood('celebrating');
      void triggerHaptic('success');
      setTimeout(() => setAppliedMood(null), 2600);
    } catch (err) {
      setErrorMsg(getReadableErrorMessage(err, 'Could not apply this ledger action.'));
      void triggerHaptic('warning');
    } finally {
      setApplyingMsgId(null);
    }
  };

  const cardBg = dark ? '#14201E' : '#FFFFFF';
  const subtleBg = dark ? '#1B2B28' : '#ECEAE4';
  const textPrimary = dark ? '#F1F5F4' : '#0F172A';
  const textMuted = dark ? '#94A3B8' : '#475569';
  const borderHairline = dark ? 'rgba(255,255,255,0.09)' : 'rgba(15,23,42,0.08)';
  const accentTeal = dark ? '#4FD1C5' : '#0D7A6F';

  const currentThread = threads.find((t) => t.id === activeThreadId);

  return (
    <View style={styles.root}>
      {/* Companion Top Context Bar */}
      <View style={[styles.topHeader, { backgroundColor: cardBg, borderColor: borderHairline }]}>
        <View style={styles.nemoInfoRow}>
          <NemoCharacter
            variant="companion"
            expression={nemoMood}
            size={48}
            dark={dark}
            showCoinDrop={appliedMood === 'celebrating'}
            onPress={() => setAppliedMood('celebrating')}
          />
          <View style={{ flex: 1, minWidth: 160, gap: 2 }}>
            <Text style={[styles.companionTitle, { color: textPrimary }]} numberOfLines={1} className="font-display">
              {currentThread ? currentThread.title : 'Nemo · Financial Companion'}
            </Text>
            <Text style={[styles.companionSub, { color: isStreaming ? accentTeal : textMuted }]} numberOfLines={1}>
              {isStreaming
                ? streamingText
                  ? 'Nemo is answering from your numbers…'
                  : 'Nemo is reviewing your ledger…'
                : 'Grounded in your income, expenses & goals'}
            </Text>
          </View>
        </View>

        <View style={styles.headerActions}>
          <Pressable
            onPress={() => {
              void triggerHaptic('light');
              onOpenPurchaseCheck();
            }}
            style={[styles.headerBtn, { backgroundColor: subtleBg }]}
          >
            <ShoppingBag size={15} color={textPrimary} />
            <Text style={[styles.headerBtnText, { color: textPrimary }]}>Buy check</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              void triggerHaptic('light');
              setHistoryError(null);
              setHistoryOpen(true);
            }}
            style={[styles.headerBtn, { backgroundColor: subtleBg }]}
          >
            <Clock size={15} color={textPrimary} />
            <Text style={[styles.headerBtnText, { color: textPrimary }]}>
              History ({threads.length})
            </Text>
          </Pressable>
          <Pressable
            onPress={() => {
              void triggerHaptic('light');
              onStartNewThread();
            }}
            style={[styles.headerBtn, { backgroundColor: 'rgba(13, 122, 111, 0.14)' }]}
            accessibilityLabel="Start new conversation"
          >
            <MessageSquarePlus size={15} color={accentTeal} />
            <Text style={[styles.headerBtnText, { color: accentTeal }]}>New</Text>
          </Pressable>
        </View>
      </View>

      {/* Conversation Thread Scroll Area */}
      <ScrollView
        ref={scrollRef}
        style={styles.chatScrollView}
        contentContainerStyle={styles.chatScroll}
        showsVerticalScrollIndicator
        onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
      >
        {activeMessages.length === 0 && !isStreaming && (
          <View style={[styles.welcomeBox, { backgroundColor: cardBg, borderColor: borderHairline }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Sparkles size={16} color="#0D7A6F" />
              <Text style={[styles.welcomeTitle, { color: textPrimary }]} className="font-display">
                Ask Nemo anything about your money
              </Text>
            </View>
            <Text style={[styles.welcomeSub, { color: textMuted }]}>
              Every answer uses your actual recorded balances, bills, subscriptions, and goals—never generic advice.
            </Text>

            <View style={styles.promptGrid}>
              {STARTER_PROMPTS.map((q) => (
                <Pressable
                  key={q}
                  onPress={() => handleSend(q)}
                  style={[styles.promptCard, { backgroundColor: subtleBg, borderColor: borderHairline }]}
                >
                  <Text style={[styles.promptText, { color: textPrimary }]}>{q}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}

        {activeMessages.map((m) => {
          const isUser = m.role === 'user';
          return (
            <View
              key={m.id}
              style={[
                styles.msgWrap,
                isUser ? styles.msgRight : styles.msgLeft,
              ]}
            >
              <View
                style={[
                  styles.bubble,
                  isUser
                    ? { backgroundColor: '#0D7A6F' }
                    : { backgroundColor: cardBg, borderWidth: 1, borderColor: borderHairline },
                ]}
              >
                <Text style={[styles.bubbleText, { color: isUser ? '#FFFFFF' : textPrimary }]}>
                  {renderRichPlainText(m.content)}
                </Text>

                {!isUser && m.actionType !== 'none' && (
                  <View
                    style={[
                      styles.actionCard,
                      { backgroundColor: subtleBg, borderColor: borderHairline },
                    ]}
                  >
                    <Text style={[styles.actionMeta, { color: textMuted }]}>
                      Suggested step · {m.actionCategory}
                    </Text>
                    <Text style={[styles.actionDesc, { color: textPrimary }]}>
                      {m.actionDescription}
                    </Text>
                    <Pressable
                      onPress={() => void handleActionTap(m)}
                      disabled={m.actionApplied || applyingMsgId === m.id}
                      style={[
                        styles.actionBtn,
                        {
                          backgroundColor: m.actionApplied
                            ? 'rgba(13, 122, 111, 0.14)'
                            : '#0D7A6F',
                          opacity: applyingMsgId === m.id ? 0.75 : 1,
                        },
                      ]}
                    >
                      {applyingMsgId === m.id ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <>
                          {m.actionApplied && <Check size={14} color={accentTeal} />}
                          <Text
                            style={{
                              fontSize: 13,
                              fontWeight: '600',
                              color: m.actionApplied ? accentTeal : '#FFFFFF',
                            }}
                          >
                            {m.actionApplied ? 'Applied to your ledger' : m.actionLabel}
                          </Text>
                        </>
                      )}
                    </Pressable>
                  </View>
                )}
              </View>
            </View>
          );
        })}

        {isStreaming && (
          <View style={[styles.msgWrap, styles.msgLeft]}>
            <View style={[styles.bubble, { backgroundColor: cardBg, borderWidth: 1, borderColor: borderHairline }]}>
              {streamingText ? (
                <Text style={[styles.bubbleText, { color: textPrimary }]}>
                  {renderRichPlainText(streamingText)}
                </Text>
              ) : (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <ActivityIndicator size="small" color="#0D7A6F" />
                  <Text style={{ fontSize: 13, color: textMuted }}>Checking your numbers…</Text>
                </View>
              )}
            </View>
          </View>
        )}

      </ScrollView>

      {/* Error banner pinned visibly above composer */}
      {errorMsg && (
        <View style={styles.errorBanner}>
          <AlertCircle size={16} color="#BE123C" />
          <Text style={styles.errorText}>{errorMsg}</Text>
          <Pressable onPress={() => setErrorMsg(null)} hitSlop={8} accessibilityLabel="Dismiss error">
            <X size={15} color="#BE123C" />
          </Pressable>
        </View>
      )}

      {/* Quick Follow-Up Strip when conversation already started */}
      {activeMessages.length > 0 && !isStreaming && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.quickFollowRow}
          style={styles.quickFollowScroll}
        >
          {STARTER_PROMPTS.slice(0, 4).map((q) => (
            <Pressable
              key={q}
              onPress={() => handleSend(q)}
              style={[styles.quickChip, { backgroundColor: cardBg, borderColor: borderHairline }]}
            >
              <Text style={{ fontSize: 12, fontWeight: '500', color: textMuted }}>{q}</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}

      {/* Composer */}
      <View style={[styles.composerBar, { backgroundColor: cardBg, borderColor: borderHairline }]}>
        <TextInput
          value={inputText}
          onChangeText={setInputText}
          placeholder="Ask Nemo about budgets, subscriptions, or goals…"
          placeholderTextColor={textMuted}
          onSubmitEditing={() => handleSend()}
          style={[styles.composerInput, { color: textPrimary }]}
        />
        <Pressable
          onPress={() => handleSend()}
          disabled={!inputText.trim() || isStreaming}
          style={[
            styles.sendBtn,
            { opacity: !inputText.trim() || isStreaming ? 0.45 : 1 },
          ]}
          accessibilityLabel="Send message"
        >
          <Send size={17} color="#FFFFFF" />
        </Pressable>
      </View>

      {/* Conversation History Modal */}
      <Modal
        visible={historyOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!historyBusyId) setHistoryOpen(false);
        }}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.sheet, { backgroundColor: cardBg }]}>
            <View style={styles.sheetHeader}>
              <Text style={[styles.sheetTitle, { color: textPrimary }]} className="font-display">
                Conversation history
              </Text>
              <Pressable
                onPress={() => {
                  if (!historyBusyId) setHistoryOpen(false);
                }}
                style={styles.closeBtn}
              >
                <X size={20} color={textMuted} />
              </Pressable>
            </View>

            <Pressable
              onPress={() => {
                onStartNewThread();
                setHistoryOpen(false);
              }}
              style={styles.newThreadBtn}
            >
              <MessageSquarePlus size={16} color="#FFFFFF" />
              <Text style={styles.newThreadText}>Start new conversation</Text>
            </Pressable>

            {historyError && (
              <View style={styles.errorBanner}>
                <Text style={styles.errorText}>{historyError}</Text>
              </View>
            )}

            <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={{ gap: 10 }}>
              {threads.length === 0 ? (
                <Text style={[styles.emptyHistory, { color: textMuted }]}>
                  No saved conversations yet. Send a message to start your first thread with Nemo.
                </Text>
              ) : (
                threads.map((t) => {
                  const isCurrent = t.id === activeThreadId;
                  const isBusy = historyBusyId === t.id;
                  return (
                    <View
                      key={t.id}
                      style={[
                        styles.threadRow,
                        {
                          backgroundColor: isCurrent ? 'rgba(13, 122, 111, 0.1)' : subtleBg,
                          borderColor: isCurrent ? '#0D7A6F' : borderHairline,
                        },
                      ]}
                    >
                      <Pressable
                        disabled={Boolean(historyBusyId)}
                        onPress={async () => {
                          setHistoryBusyId(t.id);
                          setHistoryError(null);
                          try {
                            await onSelectThread(t.id);
                            setHistoryOpen(false);
                          } catch (err) {
                            setHistoryError(getReadableErrorMessage(err, 'Could not open this conversation.'));
                          } finally {
                            setHistoryBusyId(null);
                          }
                        }}
                        style={{ flex: 1, gap: 3 }}
                      >
                        <Text style={[styles.threadTitle, { color: textPrimary }]} numberOfLines={1}>
                          {t.title}
                        </Text>
                        <Text style={[styles.threadMeta, { color: textMuted }]} numberOfLines={2}>
                          {t.messageCount} messages · {new Date(t.updatedAtMs).toLocaleDateString()}
                          {t.summary ? ` · ${t.summary}` : ''}
                        </Text>
                      </Pressable>
                      <Pressable
                        disabled={Boolean(historyBusyId)}
                        onPress={async () => {
                          setHistoryBusyId(t.id);
                          setHistoryError(null);
                          try {
                            await onDeleteThread(t.id);
                          } catch (err) {
                            setHistoryError(getReadableErrorMessage(err, 'Could not delete conversation.'));
                          } finally {
                            setHistoryBusyId(null);
                          }
                        }}
                        style={styles.trashBtn}
                        accessibilityLabel="Delete conversation"
                      >
                        {isBusy ? (
                          <ActivityIndicator size="small" color="#94A3B8" />
                        ) : (
                          <Trash2 size={16} color="#94A3B8" />
                        )}
                      </Pressable>
                    </View>
                  );
                })
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    minHeight: 0,
    width: '100%',
    maxWidth: 860,
    alignSelf: 'center',
    padding: 12,
    gap: 8,
  },
  topHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexShrink: 0,
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 10,
  },
  nemoInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    minWidth: 220,
    gap: 10,
  },
  companionTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  companionSub: {
    fontSize: 12,
  },
  headerActions: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
    alignItems: 'center',
  },
  headerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  headerBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  chatScrollView: {
    flex: 1,
    minHeight: 80,
  },
  chatScroll: {
    flexGrow: 1,
    gap: 10,
    paddingVertical: 6,
    paddingBottom: 10,
  },
  welcomeBox: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
    gap: 10,
  },
  welcomeTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  welcomeSub: {
    fontSize: 13,
    lineHeight: 19,
  },
  promptGrid: {
    gap: 8,
    marginTop: 4,
  },
  promptCard: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  promptText: {
    fontSize: 13,
    fontWeight: '500',
  },
  msgWrap: {
    flexDirection: 'row',
    width: '100%',
  },
  msgLeft: {
    justifyContent: 'flex-start',
  },
  msgRight: {
    justifyContent: 'flex-end',
  },
  bubble: {
    maxWidth: '86%',
    borderRadius: 18,
    paddingHorizontal: 15,
    paddingVertical: 11,
    gap: 10,
  },
  bubbleText: {
    fontSize: 14,
    lineHeight: 21,
  },
  actionCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 6,
  },
  actionMeta: {
    fontSize: 11,
    fontWeight: '600',
  },
  actionDesc: {
    fontSize: 13,
    fontWeight: '600',
  },
  actionBtn: {
    minHeight: 38,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 2,
  },
  errorBanner: {
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(190, 18, 60, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(190, 18, 60, 0.24)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    color: '#BE123C',
  },
  quickFollowScroll: {
    flexGrow: 0,
    flexShrink: 0,
    maxHeight: 38,
  },
  quickFollowRow: {
    gap: 8,
    alignItems: 'center',
    paddingVertical: 2,
  },
  quickChip: {
    minHeight: 32,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
  },
  composerBar: {
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1,
    paddingLeft: 14,
    paddingRight: 6,
    paddingVertical: 6,
    gap: 8,
  },
  composerInput: {
    flex: 1,
    minHeight: 42,
    fontSize: 14,
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#0D7A6F',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBackdrop: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  sheet: {
    width: '100%',
    maxWidth: 560,
    maxHeight: '90%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 22,
    gap: 14,
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sheetTitle: {
    fontSize: 20,
    fontWeight: '700',
  },
  closeBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  newThreadBtn: {
    minHeight: 46,
    borderRadius: 14,
    backgroundColor: '#0D7A6F',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  newThreadText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  emptyHistory: {
    fontSize: 13,
    lineHeight: 20,
    paddingVertical: 12,
  },
  threadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    gap: 8,
  },
  threadTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  threadMeta: {
    fontSize: 12,
    lineHeight: 17,
  },
  trashBtn: {
    minWidth: 36,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
