import { CheckCircle2, Edit3, Plus, Sparkles, Trash2, X } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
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
  DataProvenance,
  EXPENSE_CATEGORIES,
  ExpenseEntry,
  formatMoney,
  INCOME_SOURCES,
  IncomeEntry,
  normalizeMonthlyIncome,
  PAYMENT_FREQUENCIES,
  PaymentFrequency,
  UserProfile,
} from '../types';
import { apiUrl } from '../utils/api';
import {
  getReadableErrorMessage,
  todayIsoDate,
  validateExpenseDraft,
  validateIncomeDraft,
} from '../utils/financeValidation';

interface ActivityViewProps {
  profile: UserProfile;
  incomes: IncomeEntry[];
  expenses: ExpenseEntry[];
  initialCategoryFilter?: string;
  dark: boolean;
  onUpsertExpense: (entry: ExpenseEntry, isNew: boolean) => Promise<void>;
  onDeleteExpense: (id: string) => Promise<void>;
  onUpsertIncome: (entry: IncomeEntry, isNew: boolean) => Promise<void>;
  onDeleteIncome: (id: string) => Promise<void>;
}

type TimePeriod = 'week' | 'month' | 'last_month' | 'all';

export const ActivityView: React.FC<ActivityViewProps> = ({
  profile,
  incomes,
  expenses,
  initialCategoryFilter = 'All',
  dark,
  onUpsertExpense,
  onDeleteExpense,
  onUpsertIncome,
  onDeleteIncome,
}) => {
  const [ledgerTab, setLedgerTab] = useState<'expenses' | 'income'>('expenses');
  const [categoryFilter, setCategoryFilter] = useState<string>(initialCategoryFilter || 'All');
  const [period, setPeriod] = useState<TimePeriod>('month');

  // Natural language quick add
  const [nlInput, setNlInput] = useState('');
  const [nlLoading, setNlLoading] = useState(false);
  const [nlError, setNlError] = useState<string | null>(null);

  // Expense Modal state
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<ExpenseEntry | null>(null);
  const [expAmt, setExpAmt] = useState('');
  const [expCat, setExpCat] = useState<string>('Groceries');
  const [expDate, setExpDate] = useState(todayIsoDate());
  const [expDesc, setExpDesc] = useState('');
  const [expRecurring, setExpRecurring] = useState(false);
  const [expSaving, setExpSaving] = useState(false);
  const [expError, setExpError] = useState<string | null>(null);

  // Income Modal state
  const [incomeModalOpen, setIncomeModalOpen] = useState(false);
  const [editingIncome, setEditingIncome] = useState<IncomeEntry | null>(null);
  const [incAmt, setIncAmt] = useState('');
  const [incSource, setIncSource] = useState<string>('Salary');
  const [incFreq, setIncFreq] = useState<PaymentFrequency>('Monthly');
  const [incDate, setIncDate] = useState(todayIsoDate());
  const [incDesc, setIncDesc] = useState('');
  const [incProvenance, setIncProvenance] = useState<DataProvenance>('actual');
  const [incSaving, setIncSaving] = useState(false);
  const [incError, setIncError] = useState<string | null>(null);

  // DB-verified action feedback banner
  const [statusNotice, setStatusNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    if (!statusNotice) return;
    const timer = setTimeout(() => setStatusNotice(null), 4500);
    return () => clearTimeout(timer);
  }, [statusNotice]);

  const matchesPeriod = (dateStr: string, targetPeriod: TimePeriod): boolean => {
    const now = new Date();
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const lastMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const lastYm = `${lastMonthDate.getFullYear()}-${String(lastMonthDate.getMonth() + 1).padStart(2, '0')}`;
    const sevenDaysAgo = new Date(now.getTime() - 7 * 86400000).toISOString().slice(0, 10);
    if (targetPeriod === 'week') return dateStr >= sevenDaysAgo;
    if (targetPeriod === 'month') return dateStr.startsWith(ym);
    if (targetPeriod === 'last_month') return dateStr.startsWith(lastYm);
    return true;
  };

  const filteredExpenses = useMemo(() => {
    return expenses
      .filter((e) => e.source !== 'skipped_win')
      .filter((e) => (categoryFilter === 'All' ? true : e.category === categoryFilter))
      .filter((e) => matchesPeriod(e.date, period))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [expenses, categoryFilter, period]);

  const filteredExpenseTotal = filteredExpenses.reduce((s, e) => s + e.amount, 0);
  const monthlyIncomeTotal = incomes.reduce((s, i) => s + normalizeMonthlyIncome(i), 0);

  const openNewExpense = () => {
    setEditingExpense(null);
    setExpAmt('');
    setExpCat(categoryFilter !== 'All' ? categoryFilter : 'Groceries');
    setExpDate(todayIsoDate());
    setExpDesc('');
    setExpRecurring(false);
    setExpError(null);
    setExpSaving(false);
    setExpenseModalOpen(true);
  };

  const openEditExpense = (exp: ExpenseEntry) => {
    setEditingExpense(exp);
    setExpAmt(String(exp.amount));
    setExpCat(exp.category);
    setExpDate(exp.date);
    setExpDesc(exp.description);
    setExpRecurring(exp.isRecurring);
    setExpError(null);
    setExpSaving(false);
    setExpenseModalOpen(true);
  };

  const saveExpenseModal = async () => {
    if (expSaving) return;

    const validation = validateExpenseDraft({
      amountInput: expAmt,
      description: expDesc,
      category: expCat,
      date: expDate,
    });

    if (!validation.ok) {
      setExpError(validation.error);
      void triggerHaptic('warning');
      return;
    }

    const entry: ExpenseEntry = {
      id: editingExpense ? editingExpense.id : makeSafeId('exp'),
      userId: profile.userId,
      amount: validation.value.amount,
      category: validation.value.category,
      date: validation.value.date,
      description: validation.value.description,
      source: editingExpense ? editingExpense.source : 'manual',
      provenance: 'actual',
      isRecurring: expRecurring,
    };

    setExpSaving(true);
    setExpError(null);
    try {
      await onUpsertExpense(entry, !editingExpense);
      if (categoryFilter !== 'All' && categoryFilter !== entry.category) {
        setCategoryFilter('All');
      }
      if (!matchesPeriod(entry.date, period)) {
        setPeriod('all');
      }
      setExpenseModalOpen(false);
      setStatusNotice({
        kind: 'success',
        text: `${editingExpense ? 'Updated' : 'Saved'} expense: ${entry.description} (${formatMoney(entry.amount, profile.currency)})`,
      });
      void triggerHaptic('success');
    } catch (err) {
      setExpError(getReadableErrorMessage(err));
      void triggerHaptic('warning');
    } finally {
      setExpSaving(false);
    }
  };

  const openNewIncome = () => {
    setEditingIncome(null);
    setIncAmt('');
    setIncSource('Salary');
    setIncFreq('Monthly');
    setIncDate(todayIsoDate());
    setIncDesc('');
    setIncProvenance('actual');
    setIncError(null);
    setIncSaving(false);
    setIncomeModalOpen(true);
  };

  const openEditIncome = (inc: IncomeEntry) => {
    setEditingIncome(inc);
    setIncAmt(String(inc.amount));
    setIncSource(inc.source);
    setIncFreq(inc.frequency);
    setIncDate(inc.date);
    setIncDesc(inc.description);
    setIncProvenance(inc.provenance);
    setIncError(null);
    setIncSaving(false);
    setIncomeModalOpen(true);
  };

  const saveIncomeModal = async () => {
    if (incSaving) return;

    const validation = validateIncomeDraft({
      amountInput: incAmt,
      source: incSource,
      frequency: incFreq,
      date: incDate,
      description: incDesc,
    });

    if (!validation.ok) {
      setIncError(validation.error);
      void triggerHaptic('warning');
      return;
    }

    const entry: IncomeEntry = {
      id: editingIncome ? editingIncome.id : makeSafeId('inc'),
      userId: profile.userId,
      amount: validation.value.amount,
      source: validation.value.source,
      frequency: validation.value.frequency,
      date: validation.value.date,
      description: validation.value.description,
      provenance: incProvenance,
    };

    setIncSaving(true);
    setIncError(null);
    try {
      await onUpsertIncome(entry, !editingIncome);
      setIncomeModalOpen(false);
      setStatusNotice({
        kind: 'success',
        text: `${editingIncome ? 'Updated' : 'Saved'} income: ${entry.description} (${formatMoney(entry.amount, profile.currency)})`,
      });
      void triggerHaptic('success');
    } catch (err) {
      setIncError(getReadableErrorMessage(err));
      void triggerHaptic('warning');
    } finally {
      setIncSaving(false);
    }
  };

  const handleDeleteExpenseClick = async (exp: ExpenseEntry) => {
    if (deletingId) return;
    setDeletingId(exp.id);
    try {
      await onDeleteExpense(exp.id);
      setStatusNotice({ kind: 'success', text: `Deleted expense: ${exp.description}` });
      void triggerHaptic('light');
    } catch (err) {
      setStatusNotice({ kind: 'error', text: getReadableErrorMessage(err, 'Could not delete expense.') });
      void triggerHaptic('warning');
    } finally {
      setDeletingId(null);
    }
  };

  const handleDeleteIncomeClick = async (inc: IncomeEntry) => {
    if (deletingId) return;
    setDeletingId(inc.id);
    try {
      await onDeleteIncome(inc.id);
      setStatusNotice({ kind: 'success', text: `Deleted income: ${inc.description || inc.source}` });
      void triggerHaptic('light');
    } catch (err) {
      setStatusNotice({ kind: 'error', text: getReadableErrorMessage(err, 'Could not delete income.') });
      void triggerHaptic('warning');
    } finally {
      setDeletingId(null);
    }
  };

  const handleSmartLog = async () => {
    if (!nlInput.trim() || nlLoading) return;
    setNlLoading(true);
    setNlError(null);
    try {
      const res = await fetch(apiUrl('/api/ai/parse-expense'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: nlInput.trim(), currency: profile.currency }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNlError(data.error || 'Could not understand that entry.');
        return;
      }
      const parsedAmount = Number(data.amount);
      if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
        setNlError('Could not detect a valid amount. Try including a number like "$18 lunch".');
        return;
      }
      if (data.type === 'income') {
        const entry: IncomeEntry = {
          id: makeSafeId('inc'),
          userId: profile.userId,
          amount: parsedAmount,
          source: data.category || 'Other',
          frequency: data.isRecurring ? 'Monthly' : 'One-time',
          date: data.date || todayIsoDate(),
          description: data.description || nlInput.trim(),
          provenance: 'actual',
        };
        await onUpsertIncome(entry, true);
        setStatusNotice({
          kind: 'success',
          text: `Saved income: ${entry.description} (${formatMoney(entry.amount, profile.currency)})`,
        });
      } else {
        const entry: ExpenseEntry = {
          id: makeSafeId('exp'),
          userId: profile.userId,
          amount: parsedAmount,
          category: data.category || 'Other',
          date: data.date || todayIsoDate(),
          description: data.description || nlInput.trim(),
          source: 'ai_chat',
          provenance: 'actual',
          isRecurring: Boolean(data.isRecurring),
        };
        await onUpsertExpense(entry, true);
        if (categoryFilter !== 'All' && categoryFilter !== entry.category) {
          setCategoryFilter('All');
        }
        if (!matchesPeriod(entry.date, period)) {
          setPeriod('all');
        }
        setStatusNotice({
          kind: 'success',
          text: `Saved expense: ${entry.description} (${formatMoney(entry.amount, profile.currency)})`,
        });
      }
      setNlInput('');
      void triggerHaptic('success');
    } catch (err) {
      setNlError(getReadableErrorMessage(err, 'Unable to save entry right now.'));
    } finally {
      setNlLoading(false);
    }
  };

  const cardBg = dark ? '#14201E' : '#FFFFFF';
  const subtleBg = dark ? '#1B2B28' : '#ECEAE4';
  const textPrimary = dark ? '#F1F5F4' : '#0F172A';
  const textMuted = dark ? '#94A3B8' : '#475569';
  const borderHairline = dark ? 'rgba(255,255,255,0.09)' : 'rgba(15,23,42,0.08)';

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scrollContent}>
      <View style={styles.container}>
        {/* Top Segmented Switch: Expenses vs Income */}
        <View style={styles.topActionsRow}>
          <View style={[styles.segmentWrap, { backgroundColor: subtleBg }]}>
            <Pressable
              onPress={() => {
                void triggerHaptic('light');
                setLedgerTab('expenses');
              }}
              style={[styles.segmentBtn, ledgerTab === 'expenses' && { backgroundColor: cardBg }]}
            >
              <Text style={[styles.segmentText, { color: ledgerTab === 'expenses' ? textPrimary : textMuted }]}>
                Expenses ({expenses.filter((e) => e.source !== 'skipped_win').length})
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                void triggerHaptic('light');
                setLedgerTab('income');
              }}
              style={[styles.segmentBtn, ledgerTab === 'income' && { backgroundColor: cardBg }]}
            >
              <Text style={[styles.segmentText, { color: ledgerTab === 'income' ? textPrimary : textMuted }]}>
                Income ({incomes.length})
              </Text>
            </Pressable>
          </View>

          <Pressable
            onPress={() => {
              void triggerHaptic('medium');
              if (ledgerTab === 'expenses') openNewExpense();
              else openNewIncome();
            }}
            style={styles.addBtn}
          >
            <Plus size={17} color="#FFFFFF" />
            <Text style={styles.addBtnText}>{ledgerTab === 'expenses' ? 'Add expense' : 'Add income'}</Text>
          </Pressable>
        </View>

        {statusNotice && (
          <View
            style={[
              styles.noticeBanner,
              statusNotice.kind === 'success' ? styles.successBanner : styles.errorBanner,
            ]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
              {statusNotice.kind === 'success' && <CheckCircle2 size={16} color="#0D7A6F" />}
              <Text
                style={{
                  fontSize: 13,
                  fontWeight: '600',
                  color: statusNotice.kind === 'success' ? (dark ? '#5EEAD4' : '#0D7A6F') : '#BE123C',
                  flex: 1,
                }}
              >
                {statusNotice.text}
              </Text>
            </View>
            <Pressable onPress={() => setStatusNotice(null)} style={styles.noticeCloseBtn}>
              <X size={15} color={textMuted} />
            </Pressable>
          </View>
        )}

        {/* Smart AI Natural-Language Quick Add */}
        <View style={[styles.card, { backgroundColor: cardBg, borderColor: borderHairline }]}>
          <View style={styles.smartRow}>
            <Sparkles size={16} color="#0D7A6F" />
            <TextInput
              value={nlInput}
              onChangeText={setNlInput}
              placeholder='Quick log with Nemo (e.g. "$18 lunch at Cafe" or "Freelance $400")'
              placeholderTextColor={textMuted}
              onSubmitEditing={handleSmartLog}
              style={[styles.smartInput, { color: textPrimary }]}
            />
            <Pressable onPress={handleSmartLog} disabled={nlLoading} style={styles.smartSubmitBtn}>
              {nlLoading ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <Text style={styles.smartSubmitText}>Log</Text>
              )}
            </Pressable>
          </View>
          {nlError && <Text style={styles.errMsg}>{nlError}</Text>}
        </View>

        {ledgerTab === 'expenses' ? (
          <>
            {/* Time Period & Category Filters */}
            <View style={{ gap: 10 }}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
                {(
                  [
                    { id: 'week', label: 'This week' },
                    { id: 'month', label: 'This month' },
                    { id: 'last_month', label: 'Last month' },
                    { id: 'all', label: 'All time' },
                  ] as Array<{ id: TimePeriod; label: string }>
                ).map((p) => {
                  const active = period === p.id;
                  return (
                    <Pressable
                      key={p.id}
                      onPress={() => setPeriod(p.id)}
                      style={[
                        styles.filterBtn,
                        {
                          backgroundColor: active ? '#0D7A6F' : cardBg,
                          borderColor: active ? '#0D7A6F' : borderHairline,
                        },
                      ]}
                    >
                      <Text style={{ fontSize: 13, fontWeight: '600', color: active ? '#FFFFFF' : textPrimary }}>
                        {p.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
                {['All', ...EXPENSE_CATEGORIES].map((cat) => {
                  const active = categoryFilter === cat;
                  return (
                    <Pressable
                      key={cat}
                      onPress={() => setCategoryFilter(cat)}
                      style={[
                        styles.filterBtn,
                        {
                          backgroundColor: active ? '#0F172A' : cardBg,
                          borderColor: active ? '#0F172A' : borderHairline,
                        },
                      ]}
                    >
                      <Text style={{ fontSize: 12, fontWeight: '600', color: active ? '#FFFFFF' : textMuted }}>
                        {cat}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            {/* Filtered Summary & List */}
            <View style={[styles.card, { backgroundColor: cardBg, borderColor: borderHairline }]}>
              <View style={styles.listHeaderRow}>
                <Text style={[styles.listSummaryText, { color: textMuted }]}>
                  {filteredExpenses.length} expense{filteredExpenses.length === 1 ? '' : 's'} · Filtered total
                </Text>
                <Text style={[styles.listTotalAmt, { color: textPrimary }]} className="tabular-nums">
                  {formatMoney(filteredExpenseTotal, profile.currency)}
                </Text>
              </View>

              {filteredExpenses.length === 0 ? (
                <View style={styles.emptyWrap}>
                  <Text style={[styles.emptyTitle, { color: textPrimary }]}>No matching expenses</Text>
                  <Text style={[styles.emptySub, { color: textMuted }]}>
                    Try switching the time period or category filter, or add a new expense above.
                  </Text>
                </View>
              ) : (
                <View>
                  {filteredExpenses.map((exp, idx) => (
                    <View
                      key={exp.id}
                      style={[
                        styles.itemRow,
                        idx > 0 && { borderTopWidth: 1, borderTopColor: borderHairline },
                      ]}
                    >
                      <Pressable onPress={() => openEditExpense(exp)} style={{ flex: 1, gap: 3 }}>
                        <Text style={[styles.itemTitle, { color: textPrimary }]}>{exp.description}</Text>
                        <Text style={[styles.itemMeta, { color: textMuted }]}>
                          {exp.category} · {exp.date} · {exp.isRecurring ? 'Recurring' : 'One-off'} ·{' '}
                          {exp.provenance === 'actual' ? 'Actual' : 'Estimate'}
                        </Text>
                      </Pressable>
                      <Text style={[styles.itemAmt, { color: textPrimary }]} className="tabular-nums">
                        -{formatMoney(exp.amount, profile.currency)}
                      </Text>
                      <Pressable onPress={() => openEditExpense(exp)} style={styles.iconBtn}>
                        <Edit3 size={15} color={textMuted} />
                      </Pressable>
                      <Pressable
                        onPress={() => void handleDeleteExpenseClick(exp)}
                        disabled={deletingId === exp.id}
                        style={styles.iconBtn}
                      >
                        {deletingId === exp.id ? (
                          <ActivityIndicator size="small" color="#94A3B8" />
                        ) : (
                          <Trash2 size={15} color="#94A3B8" />
                        )}
                      </Pressable>
                    </View>
                  ))}
                </View>
              )}
            </View>
          </>
        ) : (
          /* INCOME MANAGEMENT LIST */
          <View style={[styles.card, { backgroundColor: cardBg, borderColor: borderHairline }]}>
            <View style={styles.listHeaderRow}>
              <Text style={[styles.listSummaryText, { color: textMuted }]}>
                Normalized monthly income
              </Text>
              <Text style={[styles.listTotalAmt, { color: '#0D7A6F' }]} className="tabular-nums">
                {formatMoney(monthlyIncomeTotal, profile.currency)}
              </Text>
            </View>

            {incomes.length === 0 ? (
              <View style={styles.emptyWrap}>
                <Text style={[styles.emptyTitle, { color: textPrimary }]}>No income entries recorded yet</Text>
                <Text style={[styles.emptySub, { color: textMuted }]}>
                  Your dashboard currently uses your onboarding estimate ({formatMoney(profile.estimatedMonthlyIncome, profile.currency, 0)}). Add an actual paycheck or side income here.
                </Text>
              </View>
            ) : (
              <View>
                {incomes.map((inc, idx) => (
                  <View
                    key={inc.id}
                    style={[
                      styles.itemRow,
                      idx > 0 && { borderTopWidth: 1, borderTopColor: borderHairline },
                    ]}
                  >
                    <Pressable onPress={() => openEditIncome(inc)} style={{ flex: 1, gap: 3 }}>
                      <Text style={[styles.itemTitle, { color: textPrimary }]}>
                        {inc.description || inc.source}
                      </Text>
                      <Text style={[styles.itemMeta, { color: textMuted }]}>
                        {inc.source} · {inc.frequency} · {inc.date} ·{' '}
                        {inc.provenance === 'actual' ? 'Actual' : 'Estimate'}
                      </Text>
                    </Pressable>
                    <Text style={[styles.itemAmt, { color: '#0D7A6F' }]} className="tabular-nums">
                      +{formatMoney(inc.amount, profile.currency)}
                    </Text>
                    <Pressable onPress={() => openEditIncome(inc)} style={styles.iconBtn}>
                      <Edit3 size={15} color={textMuted} />
                    </Pressable>
                    <Pressable
                      onPress={() => void handleDeleteIncomeClick(inc)}
                      disabled={deletingId === inc.id}
                      style={styles.iconBtn}
                    >
                      {deletingId === inc.id ? (
                        <ActivityIndicator size="small" color="#94A3B8" />
                      ) : (
                        <Trash2 size={15} color="#94A3B8" />
                      )}
                    </Pressable>
                  </View>
                ))}
              </View>
            )}
          </View>
        )}
      </View>

      {/* EXPENSE CRUD MODAL */}
      <Modal
        visible={expenseModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!expSaving) setExpenseModalOpen(false);
        }}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.sheet, { backgroundColor: cardBg }]}>
            <View style={styles.sheetHeaderRow}>
              <Text style={[styles.sheetTitle, { color: textPrimary }]} className="font-display">
                {editingExpense ? 'Edit expense' : 'Add expense'}
              </Text>
              <Pressable
                onPress={() => {
                  if (!expSaving) setExpenseModalOpen(false);
                }}
                style={styles.iconBtn}
                accessibilityLabel="Close add expense dialog"
              >
                <X size={20} color={textMuted} />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ gap: 14 }}
            >
              <View style={{ gap: 6 }}>
                <Text style={[styles.label, { color: textMuted }]}>Amount *</Text>
                <TextInput
                  value={expAmt}
                  onChangeText={(v: string) => {
                    setExpAmt(v);
                    if (expError) setExpError(null);
                  }}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  placeholderTextColor={textMuted}
                  style={[styles.input, { color: textPrimary, borderColor: borderHairline }]}
                />
              </View>

              <View style={{ gap: 6 }}>
                <Text style={[styles.label, { color: textMuted }]}>Description *</Text>
                <TextInput
                  value={expDesc}
                  onChangeText={(v: string) => {
                    setExpDesc(v);
                    if (expError) setExpError(null);
                  }}
                  placeholder="e.g. Trader Joe's groceries"
                  placeholderTextColor={textMuted}
                  style={[styles.input, { color: textPrimary, borderColor: borderHairline }]}
                />
              </View>

              <View style={{ gap: 6 }}>
                <Text style={[styles.label, { color: textMuted }]}>Category</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  {EXPENSE_CATEGORIES.map((c) => (
                    <Pressable
                      key={c}
                      onPress={() => {
                        setExpCat(c);
                        if (expError) setExpError(null);
                      }}
                      style={[
                        styles.chipBtn,
                        {
                          borderColor: expCat === c ? '#0D7A6F' : borderHairline,
                          backgroundColor: expCat === c ? 'rgba(13, 122, 111, 0.1)' : 'transparent',
                        },
                      ]}
                    >
                      <Text style={{ fontSize: 13, fontWeight: '600', color: expCat === c ? '#0D7A6F' : textPrimary }}>
                        {c}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>

              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1, gap: 6 }}>
                  <Text style={[styles.label, { color: textMuted }]}>Date (YYYY-MM-DD)</Text>
                  <TextInput
                    value={expDate}
                    onChangeText={(v: string) => {
                      setExpDate(v);
                      if (expError) setExpError(null);
                    }}
                    placeholder={todayIsoDate()}
                    placeholderTextColor={textMuted}
                    style={[styles.input, { color: textPrimary, borderColor: borderHairline }]}
                  />
                </View>
                <View style={{ justifyContent: 'flex-end' }}>
                  <Pressable
                    onPress={() => setExpRecurring(!expRecurring)}
                    style={[
                      styles.input,
                      {
                        justifyContent: 'center',
                        borderColor: expRecurring ? '#0D7A6F' : borderHairline,
                        backgroundColor: expRecurring ? 'rgba(13, 122, 111, 0.08)' : 'transparent',
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 13, fontWeight: '600', color: expRecurring ? '#0D7A6F' : textMuted }}>
                      {expRecurring ? 'Recurring ✓' : 'One-time'}
                    </Text>
                  </Pressable>
                </View>
              </View>

              {expError && (
                <View style={[styles.noticeBanner, styles.errorBanner]}>
                  <Text style={styles.errMsg}>{expError}</Text>
                </View>
              )}
            </ScrollView>

            <View style={styles.sheetActions}>
              <Pressable
                onPress={() => setExpenseModalOpen(false)}
                disabled={expSaving}
                style={[styles.cancelBtn, { borderColor: borderHairline, opacity: expSaving ? 0.6 : 1 }]}
              >
                <Text style={{ fontWeight: '600', color: textPrimary }}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={() => void saveExpenseModal()}
                disabled={expSaving}
                style={[styles.saveBtn, { opacity: expSaving ? 0.75 : 1 }]}
              >
                {expSaving ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <ActivityIndicator size="small" color="#FFFFFF" />
                    <Text style={{ fontWeight: '600', color: '#FFFFFF' }}>Saving…</Text>
                  </View>
                ) : (
                  <Text style={{ fontWeight: '600', color: '#FFFFFF' }}>Save expense</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* INCOME CRUD MODAL */}
      <Modal
        visible={incomeModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!incSaving) setIncomeModalOpen(false);
        }}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.sheet, { backgroundColor: cardBg }]}>
            <View style={styles.sheetHeaderRow}>
              <Text style={[styles.sheetTitle, { color: textPrimary }]} className="font-display">
                {editingIncome ? 'Edit income' : 'Add income'}
              </Text>
              <Pressable
                onPress={() => {
                  if (!incSaving) setIncomeModalOpen(false);
                }}
                style={styles.iconBtn}
                accessibilityLabel="Close add income dialog"
              >
                <X size={20} color={textMuted} />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ gap: 14 }}
            >
              <View style={{ gap: 6 }}>
                <Text style={[styles.label, { color: textMuted }]}>Amount *</Text>
                <TextInput
                  value={incAmt}
                  onChangeText={(v: string) => {
                    setIncAmt(v);
                    if (incError) setIncError(null);
                  }}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  placeholderTextColor={textMuted}
                  style={[styles.input, { color: textPrimary, borderColor: borderHairline }]}
                />
              </View>

              <View style={{ gap: 6 }}>
                <Text style={[styles.label, { color: textMuted }]}>Income source</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  {INCOME_SOURCES.map((s) => (
                    <Pressable
                      key={s}
                      onPress={() => setIncSource(s)}
                      style={[
                        styles.chipBtn,
                        {
                          borderColor: incSource === s ? '#0D7A6F' : borderHairline,
                          backgroundColor: incSource === s ? 'rgba(13, 122, 111, 0.1)' : 'transparent',
                        },
                      ]}
                    >
                      <Text style={{ fontSize: 13, fontWeight: '600', color: incSource === s ? '#0D7A6F' : textPrimary }}>
                        {s}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>

              <View style={{ gap: 6 }}>
                <Text style={[styles.label, { color: textMuted }]}>Payment frequency</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  {PAYMENT_FREQUENCIES.map((f) => (
                    <Pressable
                      key={f}
                      onPress={() => setIncFreq(f)}
                      style={[
                        styles.chipBtn,
                        {
                          borderColor: incFreq === f ? '#0D7A6F' : borderHairline,
                          backgroundColor: incFreq === f ? 'rgba(13, 122, 111, 0.1)' : 'transparent',
                        },
                      ]}
                    >
                      <Text style={{ fontSize: 13, fontWeight: '600', color: incFreq === f ? '#0D7A6F' : textPrimary }}>
                        {f}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>

              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1, gap: 6 }}>
                  <Text style={[styles.label, { color: textMuted }]}>Description</Text>
                  <TextInput
                    value={incDesc}
                    onChangeText={(v: string) => {
                      setIncDesc(v);
                      if (incError) setIncError(null);
                    }}
                    placeholder="Optional note"
                    placeholderTextColor={textMuted}
                    style={[styles.input, { color: textPrimary, borderColor: borderHairline }]}
                  />
                </View>
                <View style={{ width: 130, gap: 6 }}>
                  <Text style={[styles.label, { color: textMuted }]}>Date</Text>
                  <TextInput
                    value={incDate}
                    onChangeText={(v: string) => {
                      setIncDate(v);
                      if (incError) setIncError(null);
                    }}
                    placeholder={todayIsoDate()}
                    placeholderTextColor={textMuted}
                    style={[styles.input, { color: textPrimary, borderColor: borderHairline }]}
                  />
                </View>
              </View>

              <View style={{ flexDirection: 'row', gap: 8 }}>
                {(['actual', 'estimate'] as DataProvenance[]).map((prov) => (
                  <Pressable
                    key={prov}
                    onPress={() => setIncProvenance(prov)}
                    style={[
                      styles.chipBtn,
                      {
                        flex: 1,
                        alignItems: 'center',
                        borderColor: incProvenance === prov ? '#0D7A6F' : borderHairline,
                        backgroundColor: incProvenance === prov ? 'rgba(13, 122, 111, 0.08)' : 'transparent',
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 13, fontWeight: '600', color: textPrimary }}>
                      {prov === 'actual' ? 'Actual received' : 'Expected estimate'}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {incError && (
                <View style={[styles.noticeBanner, styles.errorBanner]}>
                  <Text style={styles.errMsg}>{incError}</Text>
                </View>
              )}
            </ScrollView>

            <View style={styles.sheetActions}>
              <Pressable
                onPress={() => setIncomeModalOpen(false)}
                disabled={incSaving}
                style={[styles.cancelBtn, { borderColor: borderHairline, opacity: incSaving ? 0.6 : 1 }]}
              >
                <Text style={{ fontWeight: '600', color: textPrimary }}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={() => void saveIncomeModal()}
                disabled={incSaving}
                style={[styles.saveBtn, { opacity: incSaving ? 0.75 : 1 }]}
              >
                {incSaving ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <ActivityIndicator size="small" color="#FFFFFF" />
                    <Text style={{ fontWeight: '600', color: '#FFFFFF' }}>Saving…</Text>
                  </View>
                ) : (
                  <Text style={{ fontWeight: '600', color: '#FFFFFF' }}>Save income</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  scrollContent: {
    padding: 16,
    paddingBottom: 96,
  },
  container: {
    width: '100%',
    maxWidth: 880,
    alignSelf: 'center',
    gap: 14,
  },
  topActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    flexWrap: 'wrap',
  },
  segmentWrap: {
    flexDirection: 'row',
    borderRadius: 12,
    padding: 4,
    gap: 4,
  },
  segmentBtn: {
    minHeight: 38,
    paddingHorizontal: 14,
    borderRadius: 9,
    justifyContent: 'center',
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '600',
  },
  addBtn: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: '#0D7A6F',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  addBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  smartRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  smartInput: {
    flex: 1,
    minHeight: 40,
    fontSize: 14,
  },
  smartSubmitBtn: {
    minHeight: 38,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: '#0D7A6F',
    justifyContent: 'center',
    alignItems: 'center',
  },
  smartSubmitText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  errMsg: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: '#BE123C',
  },
  noticeBanner: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  successBanner: {
    backgroundColor: 'rgba(13, 122, 111, 0.1)',
    borderColor: 'rgba(13, 122, 111, 0.28)',
  },
  errorBanner: {
    backgroundColor: 'rgba(225, 29, 72, 0.08)',
    borderColor: 'rgba(225, 29, 72, 0.25)',
  },
  noticeCloseBtn: {
    minWidth: 28,
    minHeight: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterRow: {
    gap: 8,
  },
  filterBtn: {
    minHeight: 38,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
  },
  listHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  listSummaryText: {
    fontSize: 13,
  },
  listTotalAmt: {
    fontSize: 16,
    fontWeight: '700',
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 58,
    paddingVertical: 10,
    gap: 8,
  },
  itemTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  itemMeta: {
    fontSize: 12,
  },
  itemAmt: {
    fontSize: 15,
    fontWeight: '700',
  },
  iconBtn: {
    minWidth: 36,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyWrap: {
    paddingVertical: 20,
    gap: 6,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  emptySub: {
    fontSize: 13,
    lineHeight: 19,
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
    maxWidth: 540,
    maxHeight: '90%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 22,
    gap: 14,
  },
  sheetHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sheetTitle: {
    fontSize: 20,
    fontWeight: '700',
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
  },
  input: {
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 15,
  },
  chipBtn: {
    minHeight: 38,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
  },
  sheetActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  cancelBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: '#0D7A6F',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
