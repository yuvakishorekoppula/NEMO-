import {
  ArrowRight,
  ChevronRight,
  Coins,
  Plus,
  RefreshCw,
  ShoppingBag,
  Sparkles,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { triggerHaptic } from '../services/hapticsAndNotifications';
import {
  AppTab,
  computeFinancialSummary,
  ExpenseEntry,
  FinancialInsightItem,
  formatMoney,
  IncomeEntry,
  NemoExpression,
  SavingsGoal,
  CategoryBudget,
  UserProfile,
} from '../types';
import { getReadableErrorMessage } from '../utils/financeValidation';
import { NemoCharacter } from './NemoCharacter';

interface DashboardViewProps {
  profile: UserProfile;
  incomes: IncomeEntry[];
  expenses: ExpenseEntry[];
  budgets: CategoryBudget[];
  goals: SavingsGoal[];
  dark: boolean;
  aiBriefing: string | null;
  aiInsights: FinancialInsightItem[];
  loadingAiInsights: boolean;
  showCoinCelebration: boolean;
  onRefreshInsights: () => void;
  onOpenQuickLog: () => void;
  onOpenPurchaseCheck: () => void;
  onNavigateTab: (tab: AppTab, categoryFilter?: string) => void;
  onBoostGoal: (goalId: string, amount: number) => Promise<void>;
  onSelectExpense: (expense: ExpenseEntry) => void;
}

const CHART_COLORS = ['#0D7A6F', '#D97706', '#2563EB', '#7C3AED', '#E11D48', '#64748B'];

export const DashboardView: React.FC<DashboardViewProps> = ({
  profile,
  incomes,
  expenses,
  budgets,
  goals,
  dark,
  aiBriefing,
  aiInsights,
  loadingAiInsights,
  showCoinCelebration,
  onRefreshInsights,
  onOpenQuickLog,
  onOpenPurchaseCheck,
  onNavigateTab,
  onBoostGoal,
  onSelectExpense,
}) => {
  const summary = useMemo(
    () => computeFinancialSummary(profile, incomes, expenses, budgets, goals),
    [profile, incomes, expenses, budgets, goals]
  );

  const [tapTipIndex, setTapTipIndex] = useState(0);
  const [boostingGoalId, setBoostingGoalId] = useState<string | null>(null);
  const [boostError, setBoostError] = useState<string | null>(null);

  const nemoTips = useMemo(() => {
    const tips: string[] = [];
    if (aiBriefing) tips.push(aiBriefing);
    tips.push(
      `You have ${formatMoney(summary.safeToSpendDaily, profile.currency)}/day safe to spend for the remaining ${summary.daysLeft} days this month.`
    );
    if (summary.patternInsights[0]) {
      tips.push(summary.patternInsights[0].detail);
    }
    tips.push('Tap "Should I buy?" anytime before an impulse purchase and we will check the math together.');
    return tips;
  }, [aiBriefing, summary, profile.currency]);

  const activeMood: NemoExpression = showCoinCelebration
    ? 'celebrating'
    : loadingAiInsights
    ? 'thinking'
    : summary.autoMood;

  const activeInsights = aiInsights.length > 0 ? aiInsights : summary.patternInsights;

  // Prepare SVG Donut Segments
  const categoryBreakdown = useMemo(() => {
    const entries = Object.entries(summary.categoryTotals).sort((a, b) => b[1] - a[1]);
    const total = entries.reduce((s, [, v]) => s + v, 0);
    const radius = 38;
    const circumference = 2 * Math.PI * radius;
    let offset = 0;

    return {
      total,
      circumference,
      segments: entries.slice(0, 6).map(([cat, amt], idx) => {
        const share = total > 0 ? amt / total : 0;
        const dash = share * circumference;
        const seg = {
          category: cat,
          amount: amt,
          share,
          dash,
          offset,
          color: CHART_COLORS[idx % CHART_COLORS.length],
        };
        offset += dash;
        return seg;
      }),
    };
  }, [summary.categoryTotals]);

  const cardBg = dark ? '#14201E' : '#FFFFFF';
  const subtleBg = dark ? '#1B2B28' : '#F2F0EB';
  const textPrimary = dark ? '#F1F5F4' : '#0F172A';
  const textMuted = dark ? '#94A3B8' : '#475569';
  const borderHairline = dark ? 'rgba(255,255,255,0.09)' : 'rgba(15,23,42,0.08)';
  const accentTeal = dark ? '#4FD1C5' : '#0D7A6F';
  const amberAccent = dark ? '#FBBF24' : '#D97706';

  const budgetPct =
    profile.overallMonthlyBudget > 0
      ? Math.min(100, Math.round((summary.totalMonthlyExpenses / profile.overallMonthlyBudget) * 100))
      : 0;

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scrollContent}>
      <View style={styles.gridWrap}>
        {/* Left/Main Column */}
        <View style={styles.mainCol}>
          {/* Living Nemo Companion Stage */}
          <View style={[styles.card, { backgroundColor: cardBg, borderColor: borderHairline }]}>
            <View style={styles.nemoStageRow}>
              <NemoCharacter
                variant="companion"
                expression={activeMood}
                size={96}
                dark={dark}
                showCoinDrop={showCoinCelebration}
                onPress={() => setTapTipIndex((prev) => (prev + 1) % nemoTips.length)}
              />
              <View style={styles.nemoStageBody}>
                <View style={styles.nemoStageHeader}>
                  <Text style={[styles.kickerLabel, { color: accentTeal }]}>
                    Nemo · {activeMood === 'celebrating' ? 'Celebrating' : activeMood === 'cautious' ? 'Watch pace' : activeMood === 'alert' ? 'Budget check' : 'Steady'}
                  </Text>
                  <Pressable
                    onPress={() => {
                      void triggerHaptic('light');
                      onRefreshInsights();
                    }}
                    style={styles.refreshHitbox}
                    accessibilityLabel="Refresh Nemo briefing"
                  >
                    {loadingAiInsights ? (
                      <ActivityIndicator size="small" color={accentTeal} />
                    ) : (
                      <RefreshCw size={15} color={textMuted} />
                    )}
                  </Pressable>
                </View>
                <Text style={[styles.nemoBriefingText, { color: textPrimary }]}>
                  {nemoTips[tapTipIndex % nemoTips.length]}
                </Text>
                <Pressable
                  onPress={() => {
                    void triggerHaptic('light');
                    onNavigateTab('nemo');
                  }}
                  style={styles.inlineLinkRow}
                >
                  <Text style={[styles.inlineLinkText, { color: accentTeal }]}>Ask Nemo a question</Text>
                  <ArrowRight size={14} color={accentTeal} />
                </Pressable>
              </View>
            </View>
          </View>

          {/* Primary Focal Anchor: Available Balance & Safe-to-Spend */}
          <View style={[styles.heroBalanceCard, { backgroundColor: cardBg, borderColor: borderHairline }]}>
            <View style={styles.balanceHeaderRow}>
              <View style={{ flex: 1, flexShrink: 1 }}>
                <Text style={[styles.provenanceText, { color: textMuted }]}>
                  Available balance · Calculated (Income − Expenses − Savings)
                </Text>
                <Text style={[styles.heroAmount, { color: textPrimary }]} className="font-display tabular-nums">
                  {formatMoney(summary.availableBalance, profile.currency)}
                </Text>
              </View>
              <View style={styles.dailyBox}>
                <Text style={[styles.dailyLabel, { color: accentTeal }]}>Safe daily</Text>
                <Text style={[styles.dailyAmt, { color: accentTeal }]} className="font-mono-num">
                  {formatMoney(summary.safeToSpendDaily, profile.currency)}
                </Text>
              </View>
            </View>

            {/* Quick Decision Action Row in Thumb Reach */}
            <View style={styles.quickActionRow}>
              <Pressable
                onPress={() => {
                  void triggerHaptic('medium');
                  onOpenQuickLog();
                }}
                style={styles.primaryActionBtn}
              >
                <Plus size={17} color="#FFFFFF" />
                <Text style={styles.primaryActionText}>Quick log</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  void triggerHaptic('light');
                  onOpenPurchaseCheck();
                }}
                style={[styles.secondaryActionBtn, { backgroundColor: subtleBg, borderColor: borderHairline }]}
              >
                <ShoppingBag size={16} color={textPrimary} />
                <Text style={[styles.secondaryActionText, { color: textPrimary }]}>Should I buy?</Text>
              </Pressable>
            </View>
          </View>

          {/* 2x2 Financial Metrics with Actual vs Estimate Provenance */}
          <View style={styles.kpiGrid}>
            <Pressable
              onPress={() => onNavigateTab('activity')}
              style={[styles.kpiCard, { backgroundColor: cardBg, borderColor: borderHairline }]}
            >
              <Text style={[styles.kpiLabel, { color: textMuted }]}>
                Monthly income · {summary.incomeProvenance === 'actual' ? 'Actual' : 'Estimate'}
              </Text>
              <Text style={[styles.kpiValue, { color: accentTeal }]} className="tabular-nums">
                {formatMoney(summary.effectiveMonthlyIncome, profile.currency, 0)}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => onNavigateTab('activity')}
              style={[styles.kpiCard, { backgroundColor: cardBg, borderColor: borderHairline }]}
            >
              <Text style={[styles.kpiLabel, { color: textMuted }]}>
                Monthly expenses · {summary.expenseProvenance === 'actual' ? 'Actual' : 'Estimate'}
              </Text>
              <Text style={[styles.kpiValue, { color: textPrimary }]} className="tabular-nums">
                {formatMoney(summary.totalMonthlyExpenses, profile.currency, 0)}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => onNavigateTab('budgets')}
              style={[styles.kpiCard, { backgroundColor: cardBg, borderColor: borderHairline }]}
            >
              <Text style={[styles.kpiLabel, { color: textMuted }]}>
                Monthly budget · Target ({budgetPct}%)
              </Text>
              <Text style={[styles.kpiValue, { color: budgetPct > 100 ? (dark ? '#FB7185' : '#BE123C') : textPrimary }]} className="tabular-nums">
                {formatMoney(profile.overallMonthlyBudget, profile.currency, 0)}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => onNavigateTab('budgets')}
              style={[styles.kpiCard, { backgroundColor: cardBg, borderColor: borderHairline }]}
            >
              <Text style={[styles.kpiLabel, { color: textMuted }]}>
                Savings jar · Actual saved
              </Text>
              <Text style={[styles.kpiValue, { color: amberAccent }]} className="tabular-nums">
                {formatMoney(summary.totalSavingsSaved, profile.currency, 0)}
              </Text>
            </Pressable>
          </View>

          {/* Expense Breakdown Visualization */}
          <View style={[styles.card, { backgroundColor: cardBg, borderColor: borderHairline }]}>
            <View style={styles.sectionHeader}>
              <Text style={[styles.sectionTitle, { color: textPrimary }]} className="font-display">
                Expense breakdown
              </Text>
              <Pressable onPress={() => onNavigateTab('activity')}>
                <Text style={[styles.sectionAction, { color: accentTeal }]}>View all</Text>
              </Pressable>
            </View>

            {categoryBreakdown.segments.length === 0 ? (
              <View style={styles.emptyBox}>
                <Text style={[styles.emptyTitle, { color: textPrimary }]}>No expenses recorded yet</Text>
                <Text style={[styles.emptySub, { color: textMuted }]}>
                  Add your first expense or upload a bank statement to see your category mix.
                </Text>
              </View>
            ) : (
              <View style={styles.donutWrap}>
                <View style={styles.donutContainer}>
                  <svg width="104" height="104" viewBox="0 0 104 104">
                    <circle
                      cx="52"
                      cy="52"
                      r="38"
                      stroke={dark ? '#233532' : '#ECEAE4'}
                      strokeWidth="13"
                      fill="none"
                    />
                    {categoryBreakdown.segments.map((seg) => (
                      <circle
                        key={seg.category}
                        cx="52"
                        cy="52"
                        r="38"
                        stroke={seg.color}
                        strokeWidth="13"
                        fill="none"
                        strokeDasharray={`${seg.dash} ${categoryBreakdown.circumference - seg.dash}`}
                        strokeDashoffset={-seg.offset}
                        transform="rotate(-90 52 52)"
                      />
                    ))}
                  </svg>
                  <View style={styles.donutCenter}>
                    <Text style={[styles.donutTotal, { color: textPrimary }]} className="tabular-nums">
                      {formatMoney(categoryBreakdown.total, profile.currency, 0)}
                    </Text>
                    <Text style={[styles.donutSub, { color: textMuted }]}>Spent</Text>
                  </View>
                </View>

                <View style={styles.legendCol}>
                  {categoryBreakdown.segments.map((seg) => (
                    <Pressable
                      key={seg.category}
                      onPress={() => onNavigateTab('activity', seg.category)}
                      style={styles.legendRow}
                    >
                      <View style={[styles.legendSwatch, { backgroundColor: seg.color }]} />
                      <Text style={[styles.legendCat, { color: textPrimary }]} numberOfLines={1}>
                        {seg.category}
                      </Text>
                      <Text style={[styles.legendAmt, { color: textMuted }]} className="tabular-nums">
                        {formatMoney(seg.amount, profile.currency, 0)} ({Math.round(seg.share * 100)}%)
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            )}
          </View>
        </View>

        {/* Right / Secondary Column */}
        <View style={styles.sideCol}>
          {/* AI-Generated Personalised Insights */}
          <View style={[styles.card, { backgroundColor: cardBg, borderColor: borderHairline }]}>
            <View style={styles.sectionHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Sparkles size={16} color="#0D7A6F" />
                <Text style={[styles.sectionTitle, { color: textPrimary }]} className="font-display">
                  Personalised insights
                </Text>
              </View>
            </View>
            <View style={{ gap: 10 }}>
              {activeInsights.map((ins, i) => (
                <Pressable
                  key={`${ins.title}-${i}`}
                  onPress={() => {
                    void triggerHaptic('light');
                    onNavigateTab(ins.targetScreen);
                  }}
                  style={[styles.insightRow, { backgroundColor: subtleBg }]}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[styles.insightTitle, { color: textPrimary }]}>{ins.title}</Text>
                    <Text style={[styles.insightDetail, { color: textMuted }]}>{ins.detail}</Text>
                  </View>
                  <ChevronRight size={16} color={textMuted} />
                </Pressable>
              ))}
            </View>
          </View>

          {/* Savings Goals Progress */}
          <View style={[styles.card, { backgroundColor: cardBg, borderColor: borderHairline }]}>
            <View style={styles.sectionHeader}>
              <Text style={[styles.sectionTitle, { color: textPrimary }]} className="font-display">
                Savings goals
              </Text>
              <Pressable onPress={() => onNavigateTab('budgets')}>
                <Text style={[styles.sectionAction, { color: accentTeal }]}>Manage</Text>
              </Pressable>
            </View>

            {boostError && (
              <Text style={{ fontSize: 12, color: '#BE123C' }}>{boostError}</Text>
            )}

            {goals.length === 0 ? (
              <Pressable onPress={() => onNavigateTab('budgets')} style={styles.emptyBox}>
                <Text style={[styles.emptyTitle, { color: textPrimary }]}>Start your first savings goal</Text>
                <Text style={[styles.emptySub, { color: textMuted }]}>
                  Tap to create a cushion or trip goal in Nemo's coin jar.
                </Text>
              </Pressable>
            ) : (
              <View style={{ gap: 12 }}>
                {goals.map((goal) => {
                  const pct = Math.min(100, Math.round((goal.savedAmount / Math.max(1, goal.targetAmount)) * 100));
                  const isBoosting = boostingGoalId === goal.id;
                  return (
                    <View key={goal.id} style={{ gap: 6 }}>
                      <View style={styles.goalHeaderRow}>
                        <Text style={[styles.goalTitle, { color: textPrimary, flex: 1, flexShrink: 1 }]}>
                          {goal.title}
                        </Text>
                        <Text style={[styles.goalFigures, { color: textMuted }]} className="tabular-nums">
                          {formatMoney(goal.savedAmount, profile.currency, 0)} / {formatMoney(goal.targetAmount, profile.currency, 0)} ({pct}%)
                        </Text>
                      </View>
                      <View style={[styles.progressTrack, { backgroundColor: subtleBg }]}>
                        <View style={[styles.progressFill, { width: `${pct}%`, backgroundColor: '#D97706' }]} />
                      </View>
                      <Pressable
                        disabled={isBoosting}
                        onPress={async () => {
                          if (boostingGoalId) return;
                          setBoostingGoalId(goal.id);
                          setBoostError(null);
                          try {
                            await onBoostGoal(goal.id, 25);
                          } catch (err) {
                            setBoostError(getReadableErrorMessage(err, 'Could not boost goal right now.'));
                            void triggerHaptic('warning');
                          } finally {
                            setBoostingGoalId(null);
                          }
                        }}
                        style={[styles.boostBtn, { opacity: isBoosting ? 0.6 : 1 }]}
                      >
                        <Coins size={13} color={amberAccent} />
                        <Text style={[styles.boostBtnText, { color: amberAccent }]}>
                          {isBoosting ? 'Saving…' : `+ ${formatMoney(25, profile.currency, 0)} to jar`}
                        </Text>
                      </Pressable>
                    </View>
                  );
                })}
              </View>
            )}
          </View>

          {/* Recent Transactions */}
          <View style={[styles.card, { backgroundColor: cardBg, borderColor: borderHairline }]}>
            <View style={styles.sectionHeader}>
              <Text style={[styles.sectionTitle, { color: textPrimary }]} className="font-display">
                Recent transactions
              </Text>
              <Pressable onPress={() => onNavigateTab('activity')}>
                <Text style={[styles.sectionAction, { color: accentTeal }]}>See all</Text>
              </Pressable>
            </View>

            {expenses.length === 0 ? (
              <Text style={[styles.emptySub, { color: textMuted }]}>
                No transactions logged yet. Use Quick Log above to add one.
              </Text>
            ) : (
              <View>
                {expenses.slice(0, 5).map((exp, idx) => (
                  <Pressable
                    key={exp.id}
                    onPress={() => onSelectExpense(exp)}
                    style={[
                      styles.txRow,
                      idx > 0 && { borderTopWidth: 1, borderTopColor: borderHairline },
                    ]}
                  >
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={[styles.txDesc, { color: textPrimary }]} numberOfLines={1}>
                        {exp.description}
                      </Text>
                      <Text style={[styles.txMeta, { color: textMuted }]}>
                        {exp.category} · {exp.date} · {exp.provenance === 'actual' ? 'Actual' : 'Estimate'}
                      </Text>
                    </View>
                    <Text style={[styles.txAmt, { color: textPrimary }]} className="tabular-nums">
                      -{formatMoney(exp.amount, profile.currency)}
                    </Text>
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        </View>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  scrollContent: {
    padding: 16,
    paddingBottom: 96,
  },
  gridWrap: {
    width: '100%',
    maxWidth: 1120,
    alignSelf: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 16,
  },
  mainCol: {
    flex: 1.2,
    minWidth: 300,
    gap: 14,
  },
  sideCol: {
    flex: 1,
    minWidth: 300,
    gap: 14,
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
    gap: 12,
  },
  nemoStageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  nemoStageBody: {
    flex: 1,
    gap: 6,
  },
  nemoStageHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  kickerLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  refreshHitbox: {
    minWidth: 34,
    minHeight: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nemoBriefingText: {
    fontSize: 14,
    lineHeight: 20,
  },
  inlineLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 32,
  },
  inlineLinkText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0D7A6F',
  },
  heroBalanceCard: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 18,
    gap: 16,
  },
  balanceHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  provenanceText: {
    fontSize: 12,
  },
  heroAmount: {
    fontSize: 32,
    fontWeight: '700',
    marginTop: 4,
  },
  dailyBox: {
    flexShrink: 0,
    alignItems: 'flex-end',
    backgroundColor: 'rgba(13, 122, 111, 0.09)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
  },
  dailyLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  dailyAmt: {
    fontSize: 17,
    fontWeight: '700',
  },
  quickActionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  primaryActionBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 14,
    backgroundColor: '#0D7A6F',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  primaryActionText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  secondaryActionBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  secondaryActionText: {
    fontSize: 14,
    fontWeight: '600',
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  kpiCard: {
    flexBasis: '48%',
    flexGrow: 1,
    minWidth: 145,
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 6,
  },
  kpiLabel: {
    fontSize: 12,
  },
  kpiValue: {
    fontSize: 21,
    fontWeight: '700',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  sectionAction: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0D7A6F',
  },
  donutWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    flexWrap: 'wrap',
  },
  donutContainer: {
    width: 104,
    height: 104,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  donutCenter: {
    position: 'absolute',
    alignItems: 'center',
  },
  donutTotal: {
    fontSize: 14,
    fontWeight: '700',
  },
  donutSub: {
    fontSize: 10,
  },
  legendCol: {
    flex: 1,
    minWidth: 170,
    gap: 8,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 28,
  },
  legendSwatch: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  legendCat: {
    flex: 1,
    fontSize: 13,
    fontWeight: '500',
  },
  legendAmt: {
    fontSize: 12,
  },
  insightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 14,
  },
  insightTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  insightDetail: {
    fontSize: 13,
    lineHeight: 18,
  },
  goalHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  goalTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  goalFigures: {
    fontSize: 12,
  },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  boostBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 4,
  },
  boostBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#D97706',
  },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 54,
    paddingVertical: 8,
    gap: 10,
  },
  txDesc: {
    fontSize: 14,
    fontWeight: '600',
  },
  txMeta: {
    fontSize: 12,
  },
  txAmt: {
    fontSize: 14,
    fontWeight: '700',
  },
  emptyBox: {
    paddingVertical: 12,
    gap: 4,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  emptySub: {
    fontSize: 13,
    lineHeight: 19,
  },
});
