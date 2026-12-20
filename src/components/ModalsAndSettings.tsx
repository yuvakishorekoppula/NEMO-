import {
  Bell,
  Coins,
  Download,
  FileSpreadsheet,
  LogOut,
  Moon,
  RotateCcw,
  Shield,
  ShoppingBag,
  Sparkles,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  getNotificationPermissionState,
  requestNotificationPermission,
  triggerHaptic,
} from '../services/hapticsAndNotifications';
import { makeSafeId } from '../services/storage';
import {
  AppNotification,
  AppTab,
  CategoryBudget,
  computeFinancialSummary,
  CURRENCY_SYMBOLS,
  CurrencyCode,
  EXPENSE_CATEGORIES,
  ExpenseEntry,
  formatMoney,
  INCOME_SOURCES,
  IncomeEntry,
  NemoExpression,
  PAYMENT_FREQUENCIES,
  PaymentFrequency,
  SavingsGoal,
  UserProfile,
} from '../types';
import { apiUrl } from '../utils/api';
import {
  getReadableErrorMessage,
  parseMoneyInput,
  todayIsoDate,
  validateExpenseDraft,
  validateIncomeDraft,
} from '../utils/financeValidation';
import { NemoCharacter } from './NemoCharacter';
import { PWAInstallCard } from './PWAHelpers';

/* ------------------------------------------------------------------
   1. Quick Log Modal (Smart AI Sentence OR Manual Entry)
------------------------------------------------------------------ */
interface QuickLogModalProps {
  visible: boolean;
  profile: UserProfile;
  dark: boolean;
  onClose: () => void;
  onAddExpense: (entry: ExpenseEntry) => Promise<void>;
  onAddIncome: (entry: IncomeEntry) => Promise<void>;
}

export const QuickLogModal: React.FC<QuickLogModalProps> = ({
  visible,
  profile,
  dark,
  onClose,
  onAddExpense,
  onAddIncome,
}) => {
  const [tab, setTab] = useState<'smart' | 'expense' | 'income'>('smart');
  const [smartText, setSmartText] = useState('');
  const [smartLoading, setSmartLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [amount, setAmount] = useState('');
  const [desc, setDesc] = useState('');
  const [category, setCategory] = useState('Dining');
  const [source, setSource] = useState('Salary');
  const [frequency, setFrequency] = useState<PaymentFrequency>('Monthly');
  const [recurring, setRecurring] = useState(false);
  const [manualSaving, setManualSaving] = useState(false);

  const cardBg = dark ? '#14201E' : '#FFFFFF';
  const textPrimary = dark ? '#F1F5F4' : '#0F172A';
  const textMuted = dark ? '#94A3B8' : '#475569';
  const borderHairline = dark ? 'rgba(255,255,255,0.09)' : 'rgba(15,23,42,0.08)';
  const subtleBg = dark ? '#1B2B28' : '#ECEAE4';

  const handleSmartSubmit = async () => {
    if (!smartText.trim() || smartLoading) return;
    setSmartLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(apiUrl('/api/ai/parse-expense'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: smartText.trim(), currency: profile.currency }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not parse entry.');
      const parsedAmount = Number(data.amount);
      if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
        throw new Error('Could not detect a positive amount. Please include an amount.');
      }
      if (data.type === 'income') {
        await onAddIncome({
          id: makeSafeId('inc'),
          userId: profile.userId,
          amount: parsedAmount,
          source: data.category || 'Other',
          frequency: data.isRecurring ? 'Monthly' : 'One-time',
          date: data.date || todayIsoDate(),
          description: data.description || smartText.trim(),
          provenance: 'actual',
        });
      } else {
        await onAddExpense({
          id: makeSafeId('exp'),
          userId: profile.userId,
          amount: parsedAmount,
          category: data.category || 'Other',
          date: data.date || todayIsoDate(),
          description: data.description || smartText.trim(),
          source: 'ai_chat',
          provenance: 'actual',
          isRecurring: Boolean(data.isRecurring),
        });
      }
      setSmartText('');
      void triggerHaptic('success');
      onClose();
    } catch (err) {
      setErrorMsg(getReadableErrorMessage(err, 'Unable to save entry right now.'));
      void triggerHaptic('warning');
    } finally {
      setSmartLoading(false);
    }
  };

  const handleManualSubmit = async () => {
    if (manualSaving) return;
    setErrorMsg(null);
    const today = todayIsoDate();

    if (tab === 'expense') {
      const validation = validateExpenseDraft({
        amountInput: amount,
        description: desc.trim() || category,
        category,
        date: today,
      });
      if (!validation.ok) {
        setErrorMsg(validation.error);
        void triggerHaptic('warning');
        return;
      }
      setManualSaving(true);
      try {
        await onAddExpense({
          id: makeSafeId('exp'),
          userId: profile.userId,
          amount: validation.value.amount,
          category: validation.value.category,
          date: validation.value.date,
          description: validation.value.description,
          source: 'manual',
          provenance: 'actual',
          isRecurring: recurring,
        });
        setAmount('');
        setDesc('');
        setErrorMsg(null);
        void triggerHaptic('success');
        onClose();
      } catch (err) {
        setErrorMsg(getReadableErrorMessage(err));
        void triggerHaptic('warning');
      } finally {
        setManualSaving(false);
      }
    } else {
      const validation = validateIncomeDraft({
        amountInput: amount,
        source,
        frequency,
        date: today,
        description: desc,
      });
      if (!validation.ok) {
        setErrorMsg(validation.error);
        void triggerHaptic('warning');
        return;
      }
      setManualSaving(true);
      try {
        await onAddIncome({
          id: makeSafeId('inc'),
          userId: profile.userId,
          amount: validation.value.amount,
          source: validation.value.source,
          frequency: validation.value.frequency,
          date: validation.value.date,
          description: validation.value.description,
          provenance: 'actual',
        });
        setAmount('');
        setDesc('');
        setErrorMsg(null);
        void triggerHaptic('success');
        onClose();
      } catch (err) {
        setErrorMsg(getReadableErrorMessage(err));
        void triggerHaptic('warning');
      } finally {
        setManualSaving(false);
      }
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!smartLoading && !manualSaving) onClose();
      }}
    >
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { backgroundColor: cardBg }]}>
          <View style={styles.sheetHeader}>
            <Text style={[styles.sheetTitle, { color: textPrimary }]} className="font-display">
              Quick log
            </Text>
            <Pressable
              onPress={() => {
                if (!smartLoading && !manualSaving) onClose();
              }}
              style={styles.closeBtn}
            >
              <X size={20} color={textMuted} />
            </Pressable>
          </View>

          <View style={[styles.segmentWrap, { backgroundColor: subtleBg }]}>
            {(
              [
                { id: 'smart', label: 'Ask Nemo' },
                { id: 'expense', label: 'Expense' },
                { id: 'income', label: 'Income' },
              ] as const
            ).map((t) => (
              <Pressable
                key={t.id}
                onPress={() => {
                  setTab(t.id);
                  setErrorMsg(null);
                }}
                style={[styles.segmentBtn, tab === t.id && { backgroundColor: cardBg }]}
              >
                <Text style={{ fontSize: 13, fontWeight: '600', color: tab === t.id ? textPrimary : textMuted }}>
                  {t.label}
                </Text>
              </Pressable>
            ))}
          </View>

          {tab === 'smart' ? (
            <View style={{ gap: 12 }}>
              <Text style={{ fontSize: 13, color: textMuted }}>
                Describe what you spent or earned in plain English—Nemo categorizes it automatically.
              </Text>
              <TextInput
                value={smartText}
                onChangeText={setSmartText}
                placeholder='e.g. "$14.50 iced coffee and bagel" or "Got paid $450 freelance"'
                placeholderTextColor={textMuted}
                onSubmitEditing={handleSmartSubmit}
                style={[styles.input, { color: textPrimary, borderColor: borderHairline }]}
              />
              {errorMsg && <Text style={styles.errText}>{errorMsg}</Text>}
              <Pressable onPress={handleSmartSubmit} disabled={smartLoading} style={styles.primaryBtn}>
                {smartLoading ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <>
                    <Sparkles size={16} color="#FFFFFF" />
                    <Text style={styles.primaryBtnText}>Log with Nemo</Text>
                  </>
                )}
              </Pressable>
            </View>
          ) : (
            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ gap: 10 }}
            >
              <TextInput
                value={amount}
                onChangeText={(v: string) => {
                  setAmount(v);
                  if (errorMsg) setErrorMsg(null);
                }}
                keyboardType="decimal-pad"
                placeholder={`Amount (${CURRENCY_SYMBOLS[profile.currency]})`}
                placeholderTextColor={textMuted}
                style={[styles.input, { color: textPrimary, borderColor: borderHairline }]}
              />
              <TextInput
                value={desc}
                onChangeText={(v: string) => {
                  setDesc(v);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder={tab === 'expense' ? 'Description (e.g. Whole Foods)' : 'Note (e.g. October paycheck)'}
                placeholderTextColor={textMuted}
                style={[styles.input, { color: textPrimary, borderColor: borderHairline }]}
              />

              {tab === 'expense' ? (
                <>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                    {EXPENSE_CATEGORIES.map((c) => (
                      <Pressable
                        key={c}
                        onPress={() => setCategory(c)}
                        style={[
                          styles.chipBtn,
                          {
                            borderColor: category === c ? '#0D7A6F' : borderHairline,
                            backgroundColor: category === c ? 'rgba(13, 122, 111, 0.1)' : 'transparent',
                          },
                        ]}
                      >
                        <Text style={{ fontSize: 12, fontWeight: '600', color: textPrimary }}>{c}</Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                  <Pressable
                    onPress={() => setRecurring(!recurring)}
                    style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 }}
                  >
                    <Text style={{ fontSize: 13, color: textMuted }}>Recurring monthly expense</Text>
                    <Switch value={recurring} onValueChange={setRecurring} trackColor={{ true: '#0D7A6F' }} />
                  </Pressable>
                </>
              ) : (
                <>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                    {INCOME_SOURCES.map((s) => (
                      <Pressable
                        key={s}
                        onPress={() => setSource(s)}
                        style={[
                          styles.chipBtn,
                          {
                            borderColor: source === s ? '#0D7A6F' : borderHairline,
                            backgroundColor: source === s ? 'rgba(13, 122, 111, 0.1)' : 'transparent',
                          },
                        ]}
                      >
                        <Text style={{ fontSize: 12, fontWeight: '600', color: textPrimary }}>{s}</Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                    {PAYMENT_FREQUENCIES.map((f) => (
                      <Pressable
                        key={f}
                        onPress={() => setFrequency(f)}
                        style={[
                          styles.chipBtn,
                          {
                            borderColor: frequency === f ? '#0D7A6F' : borderHairline,
                            backgroundColor: frequency === f ? 'rgba(13, 122, 111, 0.1)' : 'transparent',
                          },
                        ]}
                      >
                        <Text style={{ fontSize: 12, fontWeight: '600', color: textPrimary }}>{f}</Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                </>
              )}

              {errorMsg && <Text style={styles.errText}>{errorMsg}</Text>}
              <Pressable
                onPress={() => void handleManualSubmit()}
                disabled={manualSaving}
                style={[styles.primaryBtn, { opacity: manualSaving ? 0.75 : 1 }]}
              >
                {manualSaving ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.primaryBtnText}>
                    {tab === 'expense' ? 'Save expense' : 'Save income'}
                  </Text>
                )}
              </Pressable>
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
};

/* ------------------------------------------------------------------
   2. "Should I Buy This?" Purchase Check Modal
------------------------------------------------------------------ */
interface PurchaseCheckModalProps {
  visible: boolean;
  profile: UserProfile;
  incomes: IncomeEntry[];
  expenses: ExpenseEntry[];
  budgets: CategoryBudget[];
  goals: SavingsGoal[];
  dark: boolean;
  onClose: () => void;
  onLogPurchase: (item: string, price: number, category: string) => Promise<void>;
  onSkipAndSave: (item: string, price: number) => Promise<void>;
}

interface PurchaseResult {
  verdict: 'comfortable' | 'wait' | 'tradeoff';
  headline: string;
  explanation: string;
  dailyImpact: string;
  tradeOffTip: string;
  nemoExpression: NemoExpression;
}

export const PurchaseCheckModal: React.FC<PurchaseCheckModalProps> = ({
  visible,
  profile,
  incomes,
  expenses,
  budgets,
  goals,
  dark,
  onClose,
  onLogPurchase,
  onSkipAndSave,
}) => {
  const [item, setItem] = useState('');
  const [price, setPrice] = useState('');
  const [category, setCategory] = useState('Shopping');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<PurchaseResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedToJar, setSavedToJar] = useState(false);

  const cardBg = dark ? '#14201E' : '#FFFFFF';
  const subtleBg = dark ? '#1B2B28' : '#ECEAE4';
  const textPrimary = dark ? '#F1F5F4' : '#0F172A';
  const textMuted = dark ? '#94A3B8' : '#475569';
  const borderHairline = dark ? 'rgba(255,255,255,0.09)' : 'rgba(15,23,42,0.08)';

  const runCheck = async () => {
    const p = parseMoneyInput(price);
    if (!item.trim() || !p || p <= 0) {
      setErrorMsg('Enter what you want to buy and its price.');
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    setResult(null);
    try {
      const summary = computeFinancialSummary(profile, incomes, expenses, budgets, goals);
      const res = await fetch(apiUrl('/api/ai/purchase-check'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          item: item.trim(),
          price: p,
          category,
          financialSnapshot: {
            currency: profile.currency,
            effectiveMonthlyIncome: summary.effectiveMonthlyIncome,
            totalMonthlyExpenses: summary.totalMonthlyExpenses,
            availableBalance: summary.availableBalance,
            safeToSpendDaily: summary.safeToSpendDaily,
            daysLeft: summary.daysLeft,
            budgetComparisons: summary.budgetComparisons,
            goals,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not evaluate purchase.');
      setResult(data);
      void triggerHaptic(data.verdict === 'comfortable' ? 'success' : 'light');
    } catch (err) {
      setErrorMsg(getReadableErrorMessage(err, 'Unable to check purchase right now.'));
    } finally {
      setLoading(false);
    }
  };

  const handleSkipWin = async () => {
    const p = parseMoneyInput(price) || 0;
    if (p <= 0) {
      setErrorMsg('Enter a valid price first.');
      return;
    }
    setErrorMsg(null);
    setLoading(true);
    try {
      await onSkipAndSave(item.trim() || 'Skipped purchase', p);
      setSavedToJar(true);
      void triggerHaptic('success');
      setTimeout(() => {
        setSavedToJar(false);
        setResult(null);
        setItem('');
        setPrice('');
        onClose();
      }, 1200);
    } catch (err) {
      setErrorMsg(getReadableErrorMessage(err));
      void triggerHaptic('warning');
    } finally {
      setLoading(false);
    }
  };

  const activeMood: NemoExpression = savedToJar
    ? 'celebrating'
    : loading
    ? 'thinking'
    : result?.nemoExpression || 'calm';

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={() => {
        if (!loading) onClose();
      }}
    >
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { backgroundColor: cardBg }]}>
          <View style={styles.sheetHeader}>
            <Text style={[styles.sheetTitle, { color: textPrimary }]} className="font-display">
              Should I buy this?
            </Text>
            <Pressable
              onPress={() => {
                if (!loading) onClose();
              }}
              style={styles.closeBtn}
            >
              <X size={20} color={textMuted} />
            </Pressable>
          </View>

          <View style={{ alignItems: 'center' }}>
            <NemoCharacter
              variant="companion"
              expression={activeMood}
              size={92}
              dark={dark}
              showCoinDrop={savedToJar}
            />
          </View>

          {!result ? (
            <View style={{ gap: 10 }}>
              <TextInput
                value={item}
                onChangeText={setItem}
                placeholder="What are you eyeing? (e.g. Noise-cancelling headphones)"
                placeholderTextColor={textMuted}
                style={[styles.input, { color: textPrimary, borderColor: borderHairline }]}
              />
              <TextInput
                value={price}
                onChangeText={setPrice}
                keyboardType="numeric"
                placeholder={`Price (${CURRENCY_SYMBOLS[profile.currency]})`}
                placeholderTextColor={textMuted}
                style={[styles.input, { color: textPrimary, borderColor: borderHairline }]}
              />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {EXPENSE_CATEGORIES.map((c) => (
                  <Pressable
                    key={c}
                    onPress={() => setCategory(c)}
                    style={[
                      styles.chipBtn,
                      {
                        borderColor: category === c ? '#0D7A6F' : borderHairline,
                        backgroundColor: category === c ? 'rgba(13, 122, 111, 0.1)' : 'transparent',
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '600', color: textPrimary }}>{c}</Text>
                  </Pressable>
                ))}
              </ScrollView>
              {errorMsg && <Text style={styles.errText}>{errorMsg}</Text>}
              <Pressable onPress={runCheck} disabled={loading} style={styles.primaryBtn}>
                {loading ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <>
                    <ShoppingBag size={16} color="#FFFFFF" />
                    <Text style={styles.primaryBtnText}>Ask Nemo</Text>
                  </>
                )}
              </Pressable>
            </View>
          ) : (
            <View style={{ gap: 10 }}>
              <View style={[styles.verdictCard, { backgroundColor: subtleBg }]}>
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: '700',
                    color:
                      result.verdict === 'comfortable'
                        ? '#0D7A6F'
                        : result.verdict === 'wait'
                        ? '#BE123C'
                        : '#D97706',
                  }}
                >
                  {result.verdict === 'comfortable'
                    ? 'Fits comfortably'
                    : result.verdict === 'wait'
                    ? 'Better to pause'
                    : 'Possible with trade-off'}
                </Text>
                <Text style={[styles.verdictTitle, { color: textPrimary }]} className="font-display">
                  {result.headline}
                </Text>
                <Text style={{ fontSize: 13, lineHeight: 19, color: textPrimary }}>
                  {result.explanation}
                </Text>
                <Text style={{ fontSize: 12, lineHeight: 17, color: textMuted }}>
                  Daily impact: {result.dailyImpact}
                </Text>
                <Text style={{ fontSize: 12, lineHeight: 17, color: '#0D7A6F', fontWeight: '600' }}>
                  Tip: {result.tradeOffTip}
                </Text>
              </View>

              {errorMsg && <Text style={styles.errText}>{errorMsg}</Text>}
              <Pressable onPress={() => void handleSkipWin()} disabled={loading} style={[styles.primaryBtn, { backgroundColor: '#D97706' }]}>
                <Coins size={16} color="#FFFFFF" />
                <Text style={styles.primaryBtnText}>
                  Skip & save {formatMoney(parseMoneyInput(price) || 0, profile.currency, 0)} to coin jar
                </Text>
              </Pressable>

              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Pressable
                  onPress={() => setResult(null)}
                  disabled={loading}
                  style={[styles.cancelBtn, { borderColor: borderHairline }]}
                >
                  <Text style={{ color: textPrimary, fontWeight: '600' }}>Check another</Text>
                </Pressable>
                <Pressable
                  disabled={loading}
                  onPress={async () => {
                    const p = parseMoneyInput(price) || 0;
                    if (p <= 0) {
                      setErrorMsg('Enter a valid price first.');
                      return;
                    }
                    setLoading(true);
                    setErrorMsg(null);
                    try {
                      await onLogPurchase(item.trim(), p, category);
                      setResult(null);
                      setItem('');
                      setPrice('');
                      void triggerHaptic('success');
                      onClose();
                    } catch (err) {
                      setErrorMsg(getReadableErrorMessage(err));
                      void triggerHaptic('warning');
                    } finally {
                      setLoading(false);
                    }
                  }}
                  style={styles.primaryBtn}
                >
                  {loading ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.primaryBtnText}>Log purchase</Text>
                  )}
                </Pressable>
              </View>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
};

/* ------------------------------------------------------------------
   3. Alerts & Notification Center Modal
------------------------------------------------------------------ */
interface AlertsModalProps {
  visible: boolean;
  notifications: AppNotification[];
  dark: boolean;
  onClose: () => void;
  onTapNotification: (notif: AppNotification) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
}

const NOTIF_LABELS: Record<AppNotification['type'], string> = {
  budget_reminder: 'Budget reminder',
  goal_reminder: 'Savings goal',
  spending_alert: 'Spending alert',
  monthly_summary: 'Monthly summary',
};

export const AlertsModal: React.FC<AlertsModalProps> = ({
  visible,
  notifications,
  dark,
  onClose,
  onTapNotification,
  onMarkAllRead,
}) => {
  const cardBg = dark ? '#14201E' : '#FFFFFF';
  const subtleBg = dark ? '#1B2B28' : '#ECEAE4';
  const textPrimary = dark ? '#F1F5F4' : '#0F172A';
  const textMuted = dark ? '#94A3B8' : '#475569';
  const borderHairline = dark ? 'rgba(255,255,255,0.09)' : 'rgba(15,23,42,0.08)';
  const hasUnread = notifications.some((n) => !n.isRead);

  const [alertError, setAlertError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { backgroundColor: cardBg }]}>
          <View style={styles.sheetHeader}>
            <Text style={[styles.sheetTitle, { color: textPrimary }]} className="font-display">
              Alerts & reminders
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              {hasUnread && (
                <Pressable
                  disabled={busy}
                  onPress={async () => {
                    if (busy) return;
                    setBusy(true);
                    setAlertError(null);
                    try {
                      await onMarkAllRead();
                    } catch (err) {
                      setAlertError(getReadableErrorMessage(err, 'Could not mark alerts as read.'));
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <Text style={{ fontSize: 12, fontWeight: '600', color: '#0D7A6F' }}>Mark all read</Text>
                </Pressable>
              )}
              <Pressable onPress={onClose} style={styles.closeBtn}>
                <X size={20} color={textMuted} />
              </Pressable>
            </View>
          </View>

          {alertError && <Text style={styles.errText}>{alertError}</Text>}

          <ScrollView style={{ maxHeight: 400 }} contentContainerStyle={{ gap: 10 }}>
            {notifications.length === 0 ? (
              <Text style={{ fontSize: 13, color: textMuted, paddingVertical: 14 }}>
                No alerts yet. Nemo sends monthly budget reminders, goal milestones, and spending cap notices when enabled in Settings.
              </Text>
            ) : (
              notifications.map((n) => (
                <Pressable
                  key={n.id}
                  disabled={busy}
                  onPress={async () => {
                    if (busy) return;
                    setBusy(true);
                    setAlertError(null);
                    try {
                      await onTapNotification(n);
                      onClose();
                    } catch (err) {
                      setAlertError(getReadableErrorMessage(err, 'Could not update alert.'));
                    } finally {
                      setBusy(false);
                    }
                  }}
                  style={[
                    styles.alertRow,
                    {
                      backgroundColor: n.isRead ? 'transparent' : subtleBg,
                      borderColor: borderHairline,
                    },
                  ]}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Text style={{ fontSize: 11, fontWeight: '700', color: '#0D7A6F' }}>
                      {NOTIF_LABELS[n.type]} · {new Date(n.createdAtMs).toLocaleDateString()}
                    </Text>
                    {!n.isRead && <View style={styles.unreadDot} />}
                  </View>
                  <Text style={{ fontSize: 14, fontWeight: '600', color: textPrimary }}>{n.title}</Text>
                  <Text style={{ fontSize: 13, lineHeight: 18, color: textMuted }}>{n.body}</Text>
                </Pressable>
              ))
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

/* ------------------------------------------------------------------
   4. Comprehensive User Settings Modal (Section 9)
------------------------------------------------------------------ */
interface SettingsModalProps {
  visible: boolean;
  profile: UserProfile;
  userEmail: string | null;
  isDemoMode: boolean;
  threadCount: number;
  dark: boolean;
  onClose: () => void;
  onSaveProfile: (updated: UserProfile) => Promise<void>;
  onReopenOnboarding: () => void;
  onOpenChatHistory: () => void;
  onClearConversations: () => Promise<void>;
  onExportCsv: () => void;
  onExportReport: () => void;
  onExportJson: () => void;
  onResetSampleData: () => Promise<void>;
  onClearAllData: () => Promise<void>;
  onSendTestNotification: () => Promise<void>;
  onLogout: () => Promise<void>;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  visible,
  profile,
  userEmail,
  isDemoMode,
  threadCount,
  dark,
  onClose,
  onSaveProfile,
  onReopenOnboarding,
  onOpenChatHistory,
  onClearConversations,
  onExportCsv,
  onExportReport,
  onExportJson,
  onResetSampleData,
  onClearAllData,
  onSendTestNotification,
  onLogout,
}) => {
  const [name, setName] = useState(profile.displayName);
  const [currency, setCurrency] = useState<CurrencyCode>(profile.currency);
  const [goal, setGoal] = useState(profile.primaryGoal);
  const [estIncome, setEstIncome] = useState(String(profile.estimatedMonthlyIncome));
  const [overallBudget, setOverallBudget] = useState(String(profile.overallMonthlyBudget));
  const [savingsTarget, setSavingsTarget] = useState(String(profile.savingsTargetAmount));
  const [notifPerm, setNotifPerm] = useState(getNotificationPermissionState());
  const [confirmClearChats, setConfirmClearChats] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [saving, setSaving] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);

  useEffect(() => {
    setName(profile.displayName);
    setCurrency(profile.currency);
    setGoal(profile.primaryGoal);
    setEstIncome(String(profile.estimatedMonthlyIncome));
    setOverallBudget(String(profile.overallMonthlyBudget));
    setSavingsTarget(String(profile.savingsTargetAmount));
    setSettingsError(null);
  }, [profile, visible]);

  const cardBg = dark ? '#14201E' : '#FFFFFF';
  const subtleBg = dark ? '#1B2B28' : '#ECEAE4';
  const textPrimary = dark ? '#F1F5F4' : '#0F172A';
  const textMuted = dark ? '#94A3B8' : '#475569';
  const borderHairline = dark ? 'rgba(255,255,255,0.09)' : 'rgba(15,23,42,0.08)';

  const saveAllFields = async () => {
    if (saving) return;
    const parsedIncome = parseMoneyInput(estIncome);
    const parsedBudget = parseMoneyInput(overallBudget);
    const parsedSavings = parseMoneyInput(savingsTarget);
    if (
      parsedIncome === null ||
      parsedIncome < 0 ||
      parsedBudget === null ||
      parsedBudget < 0 ||
      parsedSavings === null ||
      parsedSavings < 0
    ) {
      setSettingsError('Enter valid non-negative numbers for income, budget, and savings target.');
      void triggerHaptic('warning');
      return;
    }

    setSaving(true);
    setSettingsError(null);
    try {
      await onSaveProfile({
        ...profile,
        displayName: name.trim() || profile.displayName,
        currency,
        primaryGoal: goal.trim() || profile.primaryGoal,
        estimatedMonthlyIncome: parsedIncome,
        overallMonthlyBudget: parsedBudget,
        savingsTargetAmount: parsedSavings,
      });
      void triggerHaptic('success');
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 1800);
    } catch (err) {
      setSettingsError(getReadableErrorMessage(err, 'Could not save profile changes.'));
      void triggerHaptic('warning');
    } finally {
      setSaving(false);
    }
  };

  const toggleTheme = async () => {
    if (saving) return;
    const nextTheme = profile.theme === 'dark' ? 'light' : 'dark';
    setSaving(true);
    setSettingsError(null);
    try {
      await onSaveProfile({ ...profile, theme: nextTheme });
      void triggerHaptic('light');
    } catch (err) {
      setSettingsError(getReadableErrorMessage(err, 'Could not update appearance.'));
    } finally {
      setSaving(false);
    }
  };

  const toggleNotifPref = async (
    key: 'notifBudget' | 'notifGoals' | 'notifLimits' | 'notifSummary',
    val: boolean
  ) => {
    if (saving) return;
    setSaving(true);
    setSettingsError(null);
    try {
      await onSaveProfile({ ...profile, [key]: val });
      void triggerHaptic('light');
    } catch (err) {
      setSettingsError(getReadableErrorMessage(err, 'Could not save notification preference.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { backgroundColor: cardBg, maxHeight: '92%' }]}>
          <View style={styles.sheetHeader}>
            <Text style={[styles.sheetTitle, { color: textPrimary }]} className="font-display">
              Settings & account
            </Text>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <X size={20} color={textMuted} />
            </Pressable>
          </View>

          {settingsError && <Text style={styles.errText}>{settingsError}</Text>}

          <ScrollView contentContainerStyle={{ gap: 18, paddingBottom: 18 }}>
            {/* 1. Profile & Theme */}
            <View style={{ gap: 10 }}>
              <Text style={[styles.sectionKicker, { color: '#0D7A6F' }]}>Profile & appearance</Text>
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder="Display name"
                style={[styles.input, { color: textPrimary, borderColor: borderHairline }]}
              />
              <TextInput
                value={goal}
                onChangeText={setGoal}
                placeholder="Primary money goal"
                style={[styles.input, { color: textPrimary, borderColor: borderHairline }]}
              />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {(Object.keys(CURRENCY_SYMBOLS) as CurrencyCode[]).map((c) => (
                  <Pressable
                    key={c}
                    onPress={() => setCurrency(c)}
                    style={[
                      styles.chipBtn,
                      {
                        borderColor: currency === c ? '#0D7A6F' : borderHairline,
                        backgroundColor: currency === c ? 'rgba(13, 122, 111, 0.1)' : 'transparent',
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '600', color: textPrimary }}>
                      {c} ({CURRENCY_SYMBOLS[c]})
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>

              <Pressable onPress={toggleTheme} style={[styles.settingRow, { borderColor: borderHairline }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  {dark ? <Moon size={16} color="#4FD1C5" /> : <Sun size={16} color="#D97706" />}
                  <Text style={{ fontSize: 14, fontWeight: '600', color: textPrimary }}>
                    {dark ? 'Dark appearance' : 'Light appearance'}
                  </Text>
                </View>
                <Switch value={dark} onValueChange={toggleTheme} trackColor={{ true: '#0D7A6F' }} />
              </Pressable>
            </View>

            {/* 2. Financial Information */}
            <View style={{ gap: 10 }}>
              <Text style={[styles.sectionKicker, { color: '#0D7A6F' }]}>Financial baseline</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={{ fontSize: 11, color: textMuted }}>Monthly income est.</Text>
                  <TextInput
                    value={estIncome}
                    onChangeText={setEstIncome}
                    keyboardType="numeric"
                    style={[styles.input, { color: textPrimary, borderColor: borderHairline }]}
                  />
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={{ fontSize: 11, color: textMuted }}>Monthly budget</Text>
                  <TextInput
                    value={overallBudget}
                    onChangeText={setOverallBudget}
                    keyboardType="numeric"
                    style={[styles.input, { color: textPrimary, borderColor: borderHairline }]}
                  />
                </View>
              </View>
              <View style={{ gap: 4 }}>
                <Text style={{ fontSize: 11, color: textMuted }}>Monthly savings target</Text>
                <TextInput
                  value={savingsTarget}
                  onChangeText={setSavingsTarget}
                  keyboardType="numeric"
                  style={[styles.input, { color: textPrimary, borderColor: borderHairline }]}
                />
              </View>

              <Pressable
                onPress={() => void saveAllFields()}
                disabled={saving}
                style={[styles.primaryBtn, { opacity: saving ? 0.75 : 1 }]}
              >
                {saving ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.primaryBtnText}>
                    {savedNotice ? 'Profile & baseline saved ✓' : 'Save profile & financial info'}
                  </Text>
                )}
              </Pressable>

              <Pressable
                onPress={() => {
                  onClose();
                  onReopenOnboarding();
                }}
                style={[styles.outlineBtn, { borderColor: borderHairline }]}
              >
                <FileSpreadsheet size={16} color="#0D7A6F" />
                <Text style={{ fontSize: 13, fontWeight: '600', color: '#0D7A6F' }}>
                  Re-open guided setup / upload bank statement
                </Text>
              </Pressable>
            </View>

            {/* 3. Notification Preferences */}
            <View style={{ gap: 8 }}>
              <Text style={[styles.sectionKicker, { color: '#0D7A6F' }]}>Notifications & reminders</Text>
              {(
                [
                  { key: 'notifBudget', label: 'Monthly budget reminders' },
                  { key: 'notifGoals', label: 'Savings goal reminders' },
                  { key: 'notifLimits', label: 'Spending limit alerts' },
                  { key: 'notifSummary', label: 'Monthly financial summaries' },
                ] as const
              ).map((item) => (
                <View key={item.key} style={[styles.settingRow, { borderColor: borderHairline }]}>
                  <Text style={{ fontSize: 13, fontWeight: '500', color: textPrimary }}>{item.label}</Text>
                  <Switch
                    value={profile[item.key]}
                    onValueChange={(v: boolean) => toggleNotifPref(item.key, v)}
                    trackColor={{ true: '#0D7A6F' }}
                  />
                </View>
              ))}

              <View style={{ flexDirection: 'row', gap: 8 }}>
                {notifPerm !== 'granted' && (
                  <Pressable
                    onPress={async () => {
                      const next = await requestNotificationPermission();
                      setNotifPerm(next);
                    }}
                    style={[styles.outlineBtn, { flex: 1, borderColor: borderHairline }]}
                  >
                    <Bell size={15} color={textPrimary} />
                    <Text style={{ fontSize: 12, fontWeight: '600', color: textPrimary }}>
                      Enable browser alerts
                    </Text>
                  </Pressable>
                )}
                <Pressable
                  onPress={onSendTestNotification}
                  style={[styles.outlineBtn, { flex: 1, borderColor: borderHairline }]}
                >
                  <Bell size={15} color="#0D7A6F" />
                  <Text style={{ fontSize: 12, fontWeight: '600', color: '#0D7A6F' }}>
                    Send test reminder
                  </Text>
                </Pressable>
              </View>
            </View>

            {/* 4. Install App (PWA) */}
            <PWAInstallCard dark={dark} />

            {/* 5. Conversation History Management */}
            <View style={{ gap: 8 }}>
              <Text style={[styles.sectionKicker, { color: '#0D7A6F' }]}>Conversation history</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Pressable
                  onPress={() => {
                    onClose();
                    onOpenChatHistory();
                  }}
                  style={[styles.outlineBtn, { flex: 1, borderColor: borderHairline }]}
                >
                  <Text style={{ fontSize: 12, fontWeight: '600', color: textPrimary }}>
                    View threads ({threadCount})
                  </Text>
                </Pressable>
                {!confirmClearChats ? (
                  <Pressable
                    onPress={() => setConfirmClearChats(true)}
                    style={[styles.outlineBtn, { flex: 1, borderColor: borderHairline }]}
                  >
                    <Trash2 size={14} color="#BE123C" />
                    <Text style={{ fontSize: 12, fontWeight: '600', color: '#BE123C' }}>
                      Clear conversations
                    </Text>
                  </Pressable>
                ) : (
                  <Pressable
                    onPress={async () => {
                      await onClearConversations();
                      setConfirmClearChats(false);
                    }}
                    style={[styles.outlineBtn, { flex: 1, borderColor: '#BE123C', backgroundColor: 'rgba(190,18,60,0.08)' }]}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#BE123C' }}>
                      Confirm delete all
                    </Text>
                  </Pressable>
                )}
              </View>
            </View>

            {/* 6. Account Management & Export */}
            <View style={{ gap: 8 }}>
              <Text style={[styles.sectionKicker, { color: '#0D7A6F' }]}>Account management</Text>
              <Text style={{ fontSize: 12, color: textMuted }}>
                Signed in as: {isDemoMode ? 'Sample Profile (local browser storage)' : userEmail || 'Google Account'}
              </Text>
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                <Pressable
                  onPress={onExportCsv}
                  style={[styles.outlineBtn, { flex: 1, minWidth: 120, borderColor: '#0D7A6F', backgroundColor: 'rgba(13, 122, 111, 0.08)' }]}
                >
                  <FileSpreadsheet size={14} color="#0D7A6F" />
                  <Text style={{ fontSize: 12, fontWeight: '600', color: '#0D7A6F' }}>Export CSV</Text>
                </Pressable>
                <Pressable
                  onPress={onExportReport}
                  style={[styles.outlineBtn, { flex: 1, minWidth: 120, borderColor: borderHairline }]}
                >
                  <Download size={14} color={textPrimary} />
                  <Text style={{ fontSize: 12, fontWeight: '600', color: textPrimary }}>Export Report</Text>
                </Pressable>
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Pressable onPress={onExportJson} style={[styles.outlineBtn, { flex: 1, borderColor: borderHairline }]}>
                  <Download size={13} color={textMuted} />
                  <Text style={{ fontSize: 11, fontWeight: '600', color: textMuted }}>Raw JSON Backup</Text>
                </Pressable>
                {isDemoMode && (
                  <Pressable onPress={onResetSampleData} style={[styles.outlineBtn, { flex: 1, borderColor: borderHairline }]}>
                    <RotateCcw size={14} color={textPrimary} />
                    <Text style={{ fontSize: 12, fontWeight: '600', color: textPrimary }}>Reset sample</Text>
                  </Pressable>
                )}
              </View>
              <Text style={{ fontSize: 11, color: textMuted, lineHeight: 15 }}>
                CSV opens directly in Excel or Google Sheets. Report opens as a formatted statement you can print or save as PDF.
              </Text>
              {!confirmClearAll ? (
                <Pressable
                  onPress={() => setConfirmClearAll(true)}
                  style={[styles.outlineBtn, { borderColor: borderHairline }]}
                >
                  <Trash2 size={14} color="#BE123C" />
                  <Text style={{ fontSize: 12, fontWeight: '600', color: '#BE123C' }}>
                    Clear all financial records
                  </Text>
                </Pressable>
              ) : (
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Pressable
                    onPress={() => setConfirmClearAll(false)}
                    style={[styles.outlineBtn, { flex: 1, borderColor: borderHairline }]}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '600', color: textPrimary }}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    onPress={async () => {
                      await onClearAllData();
                      setConfirmClearAll(false);
                    }}
                    style={[styles.outlineBtn, { flex: 1, borderColor: '#BE123C', backgroundColor: 'rgba(190,18,60,0.1)' }]}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#BE123C' }}>Confirm erase</Text>
                  </Pressable>
                </View>
              )}
            </View>

            {/* 7. Privacy Information */}
            <View style={[styles.privacyBox, { backgroundColor: subtleBg }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                <Shield size={15} color="#0D7A6F" />
                <Text style={{ fontSize: 13, fontWeight: '700', color: textPrimary }}>Privacy & data protection</Text>
              </View>
              <Text style={{ fontSize: 12, lineHeight: 18, color: textMuted }}>
                Your financial records and bank statements are isolated to your account and processed only to answer your questions and compute your dashboard. We never sell your financial data or share it with third-party advertisers.
              </Text>
            </View>

            {/* 8. Log Out */}
            <Pressable
              onPress={async () => {
                onClose();
                await onLogout();
              }}
              style={[styles.logoutBtn, { borderColor: 'rgba(190, 18, 60, 0.35)' }]}
            >
              <LogOut size={16} color="#BE123C" />
              <Text style={{ fontSize: 14, fontWeight: '700', color: '#BE123C' }}>
                {isDemoMode ? 'Exit sample profile' : 'Log out'}
              </Text>
            </Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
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
  segmentWrap: {
    flexDirection: 'row',
    borderRadius: 12,
    padding: 4,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    minHeight: 38,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 14,
  },
  chipBtn: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
  },
  primaryBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 14,
    backgroundColor: '#0D7A6F',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 14,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  cancelBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errText: {
    fontSize: 12,
    color: '#BE123C',
  },
  verdictCard: {
    borderRadius: 16,
    padding: 14,
    gap: 6,
  },
  verdictTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  alertRow: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 4,
  },
  unreadDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#0D7A6F',
  },
  sectionKicker: {
    fontSize: 12,
    fontWeight: '700',
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
    borderBottomWidth: 1,
  },
  outlineBtn: {
    minHeight: 42,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 12,
  },
  privacyBox: {
    borderRadius: 14,
    padding: 14,
    gap: 6,
  },
  logoutBtn: {
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
});
