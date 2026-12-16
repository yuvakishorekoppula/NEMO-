import { CheckCircle2, Coins, Edit3, Plus, Trash2, X } from 'lucide-react';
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
  CategoryBudget,
  computeFinancialSummary,
  EXPENSE_CATEGORIES,
  ExpenseEntry,
  formatMoney,
  IncomeEntry,
  SavingsGoal,
  UserProfile,
} from '../types';
import {
  getReadableErrorMessage,
  parseMoneyInput,
  validateGoalDraft,
} from '../utils/financeValidation';

interface BudgetsViewProps {
  profile: UserProfile;
  incomes: IncomeEntry[];
  expenses: ExpenseEntry[];
  budgets: CategoryBudget[];
  goals: SavingsGoal[];
  dark: boolean;
  onUpdateOverallBudget: (amount: number) => Promise<void>;
  onUpsertCategoryBudget: (budget: CategoryBudget, isNew: boolean) => Promise<void>;
  onUpsertGoal: (goal: SavingsGoal, isNew: boolean) => Promise<void>;
  onDeleteGoal: (goalId: string) => Promise<void>;
  onBoostGoal: (goalId: string, amount: number) => Promise<void>;
}

export const BudgetsView: React.FC<BudgetsViewProps> = ({
  profile,
  incomes,
  expenses,
  budgets,
  goals,
  dark,
  onUpdateOverallBudget,
  onUpsertCategoryBudget,
  onUpsertGoal,
  onDeleteGoal,
  onBoostGoal,
}) => {
  const summary = useMemo(
    () => computeFinancialSummary(profile, incomes, expenses, budgets, goals),
    [profile, incomes, expenses, budgets, goals]
  );

  // DB-verified status banner
  const [statusNotice, setStatusNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [busyGoalId, setBusyGoalId] = useState<string | null>(null);

  useEffect(() => {
    if (!statusNotice) return;
    const t = setTimeout(() => setStatusNotice(null), 4500);
    return () => clearTimeout(t);
  }, [statusNotice]);

  // Overall budget edit modal
  const [overallModal, setOverallModal] = useState(false);
  const [overallText, setOverallText] = useState(String(profile.overallMonthlyBudget));
  const [overallSaving, setOverallSaving] = useState(false);
  const [overallError, setOverallError] = useState<string | null>(null);

  // Category budget edit modal
  const [catModal, setCatModal] = useState(false);
  const [editingCat, setEditingCat] = useState<CategoryBudget | null>(null);
  const [catName, setCatName] = useState('Groceries');
  const [catLimit, setCatLimit] = useState('');
  const [catSaving, setCatSaving] = useState(false);
  const [catError, setCatError] = useState<string | null>(null);

  // Goal modal
  const [goalModal, setGoalModal] = useState(false);
  const [editingGoal, setEditingGoal] = useState<SavingsGoal | null>(null);
  const [goalTitle, setGoalTitle] = useState('');
  const [goalTarget, setGoalTarget] = useState('');
  const [goalSaved, setGoalSaved] = useState('');
  const [goalDate, setGoalDate] = useState('2027-06-01');
  const [goalSaving, setGoalSaving] = useState(false);
  const [goalError, setGoalError] = useState<string | null>(null);

  const overallRatio =
    profile.overallMonthlyBudget > 0
      ? summary.totalMonthlyExpenses / profile.overallMonthlyBudget
      : 0;

  const cardBg = dark ? '#14201E' : '#FFFFFF';
  const subtleBg = dark ? '#1B2B28' : '#ECEAE4';
  const textPrimary = dark ? '#F1F5F4' : '#0F172A';
  const textMuted = dark ? '#94A3B8' : '#475569';
  const borderHairline = dark ? 'rgba(255,255,255,0.09)' : 'rgba(15,23,42,0.08)';
  const accentTeal = dark ? '#4FD1C5' : '#0D7A6F';
  const amberAccent = dark ? '#FBBF24' : '#D97706';

  const handleSaveOverall = async () => {
    if (overallSaving) return;
    const parsed = parseMoneyInput(overallText);
    if (parsed === null || parsed < 0 || parsed > 100000000) {
      setOverallError('Please enter a valid monthly budget (0 or greater, for example 3200).');
      void triggerHaptic('warning');
      return;
    }
    setOverallSaving(true);
    setOverallError(null);
    try {
      await onUpdateOverallBudget(parsed);
      setOverallModal(false);
      setStatusNotice({
        kind: 'success',
        text: `Updated monthly budget cap to ${formatMoney(parsed, profile.currency, 0)}.`,
      });
      void triggerHaptic('success');
    } catch (err) {
      setOverallError(getReadableErrorMessage(err));
      void triggerHaptic('warning');
    } finally {
      setOverallSaving(false);
    }
  };

  const handleSaveCategoryBudget = async () => {
    if (catSaving) return;
    const parsed = parseMoneyInput(catLimit);
    if (parsed === null || parsed < 0 || parsed > 100000000) {
      setCatError('Please enter a valid monthly category limit (0 or greater).');
      void triggerHaptic('warning');
      return;
    }
    const existingMatch = budgets.find((b) => b.category === catName);
    const target = editingCat || existingMatch;
    setCatSaving(true);
    setCatError(null);
    try {
      await onUpsertCategoryBudget(
        {
          id: target ? target.id : makeSafeId('bud'),
          userId: profile.userId,
          category: catName,
          monthlyLimit: parsed,
        },
        !target
      );
      setCatModal(false);
      setStatusNotice({
        kind: 'success',
        text: `Saved ${catName} budget cap (${formatMoney(parsed, profile.currency, 0)}).`,
      });
      void triggerHaptic('success');
    } catch (err) {
      setCatError(getReadableErrorMessage(err));
      void triggerHaptic('warning');
    } finally {
      setCatSaving(false);
    }
  };

  const handleSaveGoal = async () => {
    if (goalSaving) return;
    const validation = validateGoalDraft({
      title: goalTitle,
      targetInput: goalTarget,
      savedInput: goalSaved,
      targetDate: goalDate,
    });
    if (!validation.ok) {
      setGoalError(validation.error);
      void triggerHaptic('warning');
      return;
    }
    setGoalSaving(true);
    setGoalError(null);
    try {
      await onUpsertGoal(
        {
          id: editingGoal ? editingGoal.id : makeSafeId('goal'),
          userId: profile.userId,
          title: validation.value.title,
          targetAmount: validation.value.targetAmount,
          savedAmount: validation.value.savedAmount,
          targetDate: validation.value.targetDate,
        },
        !editingGoal
      );
      setGoalModal(false);
      setStatusNotice({
        kind: 'success',
        text: `${editingGoal ? 'Updated' : 'Created'} savings goal: ${validation.value.title}.`,
      });
      void triggerHaptic('success');
    } catch (err) {
      setGoalError(getReadableErrorMessage(err));
      void triggerHaptic('warning');
    } finally {
      setGoalSaving(false);
    }
  };

  const handleGoalBoost = async (g: SavingsGoal, amt: number) => {
    if (busyGoalId) return;
    setBusyGoalId(g.id);
    try {
      await onBoostGoal(g.id, amt);
      setStatusNotice({
        kind: 'success',
        text: `Added ${formatMoney(amt, profile.currency, 0)} to "${g.title}".`,
      });
    } catch (err) {
      setStatusNotice({
        kind: 'error',
        text: getReadableErrorMessage(err, 'Could not update your savings jar.'),
      });
      void triggerHaptic('warning');
    } finally {
      setBusyGoalId(null);
    }
  };

  const handleGoalDelete = async (g: SavingsGoal) => {
    if (busyGoalId) return;
    setBusyGoalId(g.id);
    try {
      await onDeleteGoal(g.id);
      setStatusNotice({ kind: 'success', text: `Deleted savings goal: ${g.title}.` });
      void triggerHaptic('light');
    } catch (err) {
      setStatusNotice({
        kind: 'error',
        text: getReadableErrorMessage(err, 'Could not delete savings goal.'),
      });
      void triggerHaptic('warning');
    } finally {
      setBusyGoalId(null);
    }
  };

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scrollContent}>
      <View style={styles.container}>
        {statusNotice && (
          <View
            style={[
              styles.noticeBanner,
              statusNotice.kind === 'success' ? styles.successBanner : styles.errorBanner,
            ]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
              {statusNotice.kind === 'success' && <CheckCircle2 size={16} color={accentTeal} />}
              <Text
                style={{
                  fontSize: 13,
                  fontWeight: '600',
                  color: statusNotice.kind === 'success' ? accentTeal : '#BE123C',
                  flex: 1,
                }}
              >
                {statusNotice.text}
              </Text>
            </View>
            <Pressable onPress={() => setStatusNotice(null)} style={styles.iconBtn}>
              <X size={15} color={textMuted} />
            </Pressable>
          </View>
        )}

        {/* Overall Monthly Budget */}
        <View style={[styles.card, { backgroundColor: cardBg, borderColor: borderHairline }]}>
          <View style={styles.headerRow}>
            <View style={{ flex: 1, flexShrink: 1 }}>
              <Text style={[styles.kicker, { color: textMuted }]}>Monthly budget cap · Target</Text>
              <Text style={[styles.bigBudget, { color: textPrimary }]} className="font-display tabular-nums">
                {formatMoney(profile.overallMonthlyBudget, profile.currency, 0)}
              </Text>
            </View>
            <Pressable
              onPress={() => {
                setOverallText(String(profile.overallMonthlyBudget));
                setOverallError(null);
                setOverallModal(true);
              }}
              style={[styles.editBtn, { borderColor: borderHairline }]}
            >
              <Edit3 size={15} color={textPrimary} />
              <Text style={[styles.editBtnText, { color: textPrimary }]}>Edit cap</Text>
            </Pressable>
          </View>

          <View style={[styles.track, { backgroundColor: subtleBg }]}>
            <View
              style={[
                styles.fill,
                {
                  width: `${Math.min(100, Math.round(overallRatio * 100))}%`,
                  backgroundColor: overallRatio > 1 ? '#BE123C' : overallRatio > 0.85 ? '#D97706' : '#0D7A6F',
                },
              ]}
            />
          </View>
          <Text style={[styles.subText, { color: textMuted }]} className="tabular-nums">
            {formatMoney(summary.totalMonthlyExpenses, profile.currency)} spent of{' '}
            {formatMoney(profile.overallMonthlyBudget, profile.currency, 0)} ({Math.round(overallRatio * 100)}%)
          </Text>
        </View>

        {/* Individual Category Budgets */}
        <View style={[styles.card, { backgroundColor: cardBg, borderColor: borderHairline }]}>
          <View style={styles.headerRow}>
            <Text style={[styles.sectionTitle, { color: textPrimary }]} className="font-display">
              Category budgets
            </Text>
            <Pressable
              onPress={() => {
                setEditingCat(null);
                setCatName('Wellness');
                setCatLimit('120');
                setCatError(null);
                setCatModal(true);
              }}
              style={styles.smallPrimaryBtn}
            >
              <Plus size={15} color="#FFFFFF" />
              <Text style={styles.smallPrimaryText}>Add</Text>
            </Pressable>
          </View>

          <View style={{ gap: 14 }}>
            {summary.budgetComparisons.map((b) => {
              const pct = Math.min(100, Math.round(b.ratio * 100));
              const statusLabel =
                b.ratio > 1 ? 'Over cap' : b.ratio > 0.85 ? 'Near limit' : 'On track';
              const barColor =
                b.ratio > 1 ? '#FB7185' : b.ratio > 0.85 ? '#FBBF24' : accentTeal;
              const fillTrackColor =
                b.ratio > 1 ? '#BE123C' : b.ratio > 0.85 ? '#D97706' : '#0D7A6F';
              return (
                <Pressable
                  key={b.id}
                  onPress={() => {
                    setEditingCat(b);
                    setCatName(b.category);
                    setCatLimit(String(b.monthlyLimit));
                    setCatError(null);
                    setCatModal(true);
                  }}
                  style={{ gap: 6 }}
                >
                  <View style={styles.catTop}>
                    <Text style={[styles.catName, { color: textPrimary, flex: 1, flexShrink: 1 }]}>
                      {b.category}
                    </Text>
                    <Text
                      style={[
                        styles.catMeta,
                        { color: dark ? barColor : b.ratio > 1 ? '#BE123C' : b.ratio > 0.85 ? '#D97706' : '#0D7A6F' },
                      ]}
                      className="tabular-nums"
                    >
                      {formatMoney(b.spent, profile.currency, 0)} / {formatMoney(b.monthlyLimit, profile.currency, 0)} · {statusLabel}
                    </Text>
                  </View>
                  <View style={[styles.track, { backgroundColor: subtleBg }]}>
                    <View style={[styles.fill, { width: `${pct}%`, backgroundColor: fillTrackColor }]} />
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Savings Goals */}
        <View style={[styles.card, { backgroundColor: cardBg, borderColor: borderHairline }]}>
          <View style={styles.headerRow}>
            <Text style={[styles.sectionTitle, { color: textPrimary }]} className="font-display">
              Savings goals & coin jar
            </Text>
            <Pressable
              onPress={() => {
                setEditingGoal(null);
                setGoalTitle('');
                setGoalTarget('1500');
                setGoalSaved('0');
                setGoalDate('2027-06-01');
                setGoalError(null);
                setGoalModal(true);
              }}
              style={styles.smallPrimaryBtn}
            >
              <Plus size={15} color="#FFFFFF" />
              <Text style={styles.smallPrimaryText}>New goal</Text>
            </Pressable>
          </View>

          {goals.length === 0 ? (
            <Text style={[styles.subText, { color: textMuted }]}>
              No savings goals yet. Tap New goal above to start filling Nemo's coin jar.
            </Text>
          ) : (
            <View style={{ gap: 14 }}>
              {goals.map((g) => {
                const pct = Math.min(100, Math.round((g.savedAmount / Math.max(1, g.targetAmount)) * 100));
                const isBusy = busyGoalId === g.id;
                return (
                  <View key={g.id} style={[styles.goalCard, { borderColor: borderHairline }]}>
                    <View style={styles.headerRow}>
                      <View style={{ flex: 1, flexShrink: 1 }}>
                        <Text style={[styles.catName, { color: textPrimary }]}>{g.title}</Text>
                        <Text style={[styles.subText, { color: textMuted }]} className="tabular-nums">
                          {formatMoney(g.savedAmount, profile.currency, 0)} saved of{' '}
                          {formatMoney(g.targetAmount, profile.currency, 0)} ({pct}%) · Target {g.targetDate || 'Flexible'}
                        </Text>
                      </View>
                      <Pressable
                        disabled={isBusy}
                        onPress={() => {
                          setEditingGoal(g);
                          setGoalTitle(g.title);
                          setGoalTarget(String(g.targetAmount));
                          setGoalSaved(String(g.savedAmount));
                          setGoalDate(g.targetDate);
                          setGoalError(null);
                          setGoalModal(true);
                        }}
                        style={styles.iconBtn}
                        accessibilityLabel={`Edit ${g.title}`}
                      >
                        <Edit3 size={15} color={textMuted} />
                      </Pressable>
                      <Pressable
                        disabled={isBusy}
                        onPress={() => void handleGoalDelete(g)}
                        style={styles.iconBtn}
                        accessibilityLabel={`Delete ${g.title}`}
                      >
                        {isBusy ? (
                          <ActivityIndicator size="small" color="#94A3B8" />
                        ) : (
                          <Trash2 size={15} color="#94A3B8" />
                        )}
                      </Pressable>
                    </View>

                    <View style={[styles.track, { backgroundColor: subtleBg }]}>
                      <View style={[styles.fill, { width: `${pct}%`, backgroundColor: '#D97706' }]} />
                    </View>

                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      {[25, 100].map((amt) => (
                        <Pressable
                          key={amt}
                          disabled={isBusy}
                          onPress={() => void handleGoalBoost(g, amt)}
                          style={[
                            styles.boostChip,
                            { borderColor: 'rgba(217, 119, 6, 0.35)', opacity: isBusy ? 0.6 : 1 },
                          ]}
                        >
                          <Coins size={13} color={amberAccent} />
                          <Text style={[styles.boostChipText, { color: amberAccent }]}>
                            + {formatMoney(amt, profile.currency, 0)}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </View>
      </View>

      {/* Overall Budget Modal */}
      <Modal
        visible={overallModal}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!overallSaving) setOverallModal(false);
        }}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.sheet, { backgroundColor: cardBg }]}>
            <View style={styles.headerRow}>
              <Text style={[styles.sheetTitle, { color: textPrimary }]} className="font-display">
                Set monthly spending budget
              </Text>
              <Pressable
                onPress={() => {
                  if (!overallSaving) setOverallModal(false);
                }}
                style={styles.iconBtn}
              >
                <X size={20} color={textMuted} />
              </Pressable>
            </View>
            <TextInput
              value={overallText}
              onChangeText={(v: string) => {
                setOverallText(v);
                if (overallError) setOverallError(null);
              }}
              keyboardType="decimal-pad"
              placeholder="e.g. 3200"
              placeholderTextColor={textMuted}
              style={[styles.input, { color: textPrimary, borderColor: borderHairline }]}
            />
            {overallError && (
              <View style={[styles.noticeBanner, styles.errorBanner]}>
                <Text style={styles.errText}>{overallError}</Text>
              </View>
            )}
            <View style={styles.sheetActions}>
              <Pressable
                onPress={() => setOverallModal(false)}
                disabled={overallSaving}
                style={[styles.cancelBtn, { borderColor: borderHairline, opacity: overallSaving ? 0.6 : 1 }]}
              >
                <Text style={{ color: textPrimary, fontWeight: '600' }}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={() => void handleSaveOverall()}
                disabled={overallSaving}
                style={[styles.saveBtn, { opacity: overallSaving ? 0.75 : 1 }]}
              >
                {overallSaving ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={{ color: '#FFFFFF', fontWeight: '600' }}>Save budget</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Category Budget Modal */}
      <Modal
        visible={catModal}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!catSaving) setCatModal(false);
        }}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.sheet, { backgroundColor: cardBg }]}>
            <View style={styles.headerRow}>
              <Text style={[styles.sheetTitle, { color: textPrimary }]} className="font-display">
                {editingCat ? `Edit ${editingCat.category} budget` : 'Set category budget'}
              </Text>
              <Pressable
                onPress={() => {
                  if (!catSaving) setCatModal(false);
                }}
                style={styles.iconBtn}
              >
                <X size={20} color={textMuted} />
              </Pressable>
            </View>
            {!editingCat && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {EXPENSE_CATEGORIES.map((c) => (
                  <Pressable
                    key={c}
                    onPress={() => setCatName(c)}
                    style={[
                      styles.chipBtn,
                      {
                        borderColor: catName === c ? '#0D7A6F' : borderHairline,
                        backgroundColor: catName === c ? 'rgba(13, 122, 111, 0.1)' : 'transparent',
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 13, fontWeight: '600', color: textPrimary }}>{c}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            )}
            <TextInput
              value={catLimit}
              onChangeText={(v: string) => {
                setCatLimit(v);
                if (catError) setCatError(null);
              }}
              keyboardType="decimal-pad"
              placeholder="Monthly limit (e.g. 450)"
              placeholderTextColor={textMuted}
              style={[styles.input, { color: textPrimary, borderColor: borderHairline }]}
            />
            {catError && (
              <View style={[styles.noticeBanner, styles.errorBanner]}>
                <Text style={styles.errText}>{catError}</Text>
              </View>
            )}
            <View style={styles.sheetActions}>
              <Pressable
                onPress={() => setCatModal(false)}
                disabled={catSaving}
                style={[styles.cancelBtn, { borderColor: borderHairline, opacity: catSaving ? 0.6 : 1 }]}
              >
                <Text style={{ color: textPrimary, fontWeight: '600' }}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={() => void handleSaveCategoryBudget()}
                disabled={catSaving}
                style={[styles.saveBtn, { opacity: catSaving ? 0.75 : 1 }]}
              >
                {catSaving ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={{ color: '#FFFFFF', fontWeight: '600' }}>Save limit</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Savings Goal Modal */}
      <Modal
        visible={goalModal}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!goalSaving) setGoalModal(false);
        }}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.sheet, { backgroundColor: cardBg }]}>
            <View style={styles.headerRow}>
              <Text style={[styles.sheetTitle, { color: textPrimary }]} className="font-display">
                {editingGoal ? 'Edit savings goal' : 'Create savings goal'}
              </Text>
              <Pressable
                onPress={() => {
                  if (!goalSaving) setGoalModal(false);
                }}
                style={styles.iconBtn}
              >
                <X size={20} color={textMuted} />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ gap: 12 }}
            >
              <TextInput
                value={goalTitle}
                onChangeText={(v: string) => {
                  setGoalTitle(v);
                  if (goalError) setGoalError(null);
                }}
                placeholder="Goal title (e.g. Emergency fund)"
                placeholderTextColor={textMuted}
                style={[styles.input, { color: textPrimary, borderColor: borderHairline }]}
              />
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <TextInput
                  value={goalTarget}
                  onChangeText={(v: string) => {
                    setGoalTarget(v);
                    if (goalError) setGoalError(null);
                  }}
                  keyboardType="decimal-pad"
                  placeholder="Target amount"
                  placeholderTextColor={textMuted}
                  style={[styles.input, { flex: 1, color: textPrimary, borderColor: borderHairline }]}
                />
                <TextInput
                  value={goalSaved}
                  onChangeText={(v: string) => {
                    setGoalSaved(v);
                    if (goalError) setGoalError(null);
                  }}
                  keyboardType="decimal-pad"
                  placeholder="Saved so far"
                  placeholderTextColor={textMuted}
                  style={[styles.input, { flex: 1, color: textPrimary, borderColor: borderHairline }]}
                />
              </View>
              <TextInput
                value={goalDate}
                onChangeText={(v: string) => {
                  setGoalDate(v);
                  if (goalError) setGoalError(null);
                }}
                placeholder="Target date (YYYY-MM-DD)"
                placeholderTextColor={textMuted}
                style={[styles.input, { color: textPrimary, borderColor: borderHairline }]}
              />
              {goalError && (
                <View style={[styles.noticeBanner, styles.errorBanner]}>
                  <Text style={styles.errText}>{goalError}</Text>
                </View>
              )}
            </ScrollView>

            <View style={styles.sheetActions}>
              <Pressable
                onPress={() => setGoalModal(false)}
                disabled={goalSaving}
                style={[styles.cancelBtn, { borderColor: borderHairline, opacity: goalSaving ? 0.6 : 1 }]}
              >
                <Text style={{ color: textPrimary, fontWeight: '600' }}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={() => void handleSaveGoal()}
                disabled={goalSaving}
                style={[styles.saveBtn, { opacity: goalSaving ? 0.75 : 1 }]}
              >
                {goalSaving ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <ActivityIndicator size="small" color="#FFFFFF" />
                    <Text style={{ color: '#FFFFFF', fontWeight: '600' }}>Saving…</Text>
                  </View>
                ) : (
                  <Text style={{ color: '#FFFFFF', fontWeight: '600' }}>Save goal</Text>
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
    maxWidth: 820,
    alignSelf: 'center',
    gap: 14,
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
  errText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: '#BE123C',
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  kicker: {
    fontSize: 12,
  },
  bigBudget: {
    fontSize: 28,
    fontWeight: '700',
  },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
  },
  editBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  track: {
    height: 9,
    borderRadius: 5,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 5,
  },
  subText: {
    fontSize: 13,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  smallPrimaryBtn: {
    minHeight: 38,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: '#0D7A6F',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  smallPrimaryText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  catTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  catName: {
    fontSize: 14,
    fontWeight: '600',
  },
  catMeta: {
    fontSize: 12,
    fontWeight: '600',
  },
  goalCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    gap: 10,
  },
  iconBtn: {
    minWidth: 34,
    minHeight: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boostChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    backgroundColor: 'rgba(217, 119, 6, 0.08)',
  },
  boostChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#D97706',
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
    maxWidth: 520,
    maxHeight: '90%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 22,
    gap: 14,
  },
  sheetTitle: {
    fontSize: 20,
    fontWeight: '700',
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
    marginTop: 4,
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
