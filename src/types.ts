export type CurrencyCode = 'USD' | 'EUR' | 'GBP' | 'INR' | 'CAD' | 'AUD';

export type OnboardingStepId = 'goals' | 'income' | 'bills' | 'statement' | 'savings' | 'summary';

export type AppTab = 'dashboard' | 'activity' | 'nemo' | 'budgets';

export type NemoExpression = 'calm' | 'thinking' | 'celebrating' | 'cautious' | 'alert' | 'speaking';

export type DataProvenance = 'actual' | 'estimate';

export type ExpenseCategory =
  | 'Housing'
  | 'Groceries'
  | 'Dining'
  | 'Transport'
  | 'Utilities'
  | 'Subscriptions'
  | 'Shopping'
  | 'Wellness'
  | 'Other';

export type IncomeSource =
  | 'Salary'
  | 'Freelance'
  | 'Bonus'
  | 'Side Hustle'
  | 'Investment'
  | 'Gift'
  | 'Other';

export type PaymentFrequency = 'Monthly' | 'Bi-weekly' | 'Weekly' | 'One-time';

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Housing',
  'Groceries',
  'Dining',
  'Transport',
  'Utilities',
  'Subscriptions',
  'Shopping',
  'Wellness',
  'Other',
];

export const INCOME_SOURCES: IncomeSource[] = [
  'Salary',
  'Freelance',
  'Bonus',
  'Side Hustle',
  'Investment',
  'Gift',
  'Other',
];

export const PAYMENT_FREQUENCIES: PaymentFrequency[] = [
  'Monthly',
  'Bi-weekly',
  'Weekly',
  'One-time',
];

export interface UserProfile {
  userId: string;
  displayName: string;
  currency: CurrencyCode;
  primaryGoal: string;
  onboardingComplete: boolean;
  onboardingStep: OnboardingStepId;
  completedSections: OnboardingStepId[];
  estimatedMonthlyIncome: number;
  overallMonthlyBudget: number;
  savingsTargetAmount: number;
  theme: 'light' | 'dark';
  notifBudget: boolean;
  notifGoals: boolean;
  notifLimits: boolean;
  notifSummary: boolean;
}

export interface IncomeEntry {
  id: string;
  userId: string;
  amount: number;
  source: IncomeSource | string;
  frequency: PaymentFrequency;
  date: string;
  description: string;
  provenance: DataProvenance;
}

export interface ExpenseEntry {
  id: string;
  userId: string;
  amount: number;
  category: ExpenseCategory | string;
  date: string;
  description: string;
  source: 'manual' | 'statement' | 'voice' | 'ai_chat' | 'skipped_win';
  provenance: DataProvenance;
  isRecurring: boolean;
}

export interface CategoryBudget {
  id: string;
  userId: string;
  category: ExpenseCategory | string;
  monthlyLimit: number;
}

export interface SavingsGoal {
  id: string;
  userId: string;
  title: string;
  targetAmount: number;
  savedAmount: number;
  targetDate: string;
}

export interface ChatActionProposal {
  actionType: 'add_expense' | 'add_income' | 'add_goal_saving' | 'none';
  actionLabel: string;
  actionAmount: number;
  actionCategory: string;
  actionDescription: string;
  actionApplied: boolean;
}

export interface ChatMessage {
  id: string;
  userId: string;
  threadId: string;
  role: 'user' | 'assistant';
  content: string;
  expression: NemoExpression;
  actionType: 'add_expense' | 'add_income' | 'add_goal_saving' | 'none';
  actionLabel: string;
  actionAmount: number;
  actionCategory: string;
  actionDescription: string;
  actionApplied: boolean;
  createdAtMs: number;
}

export interface ConversationThread {
  id: string;
  userId: string;
  title: string;
  summary: string;
  messageCount: number;
  updatedAtMs: number;
}

export interface AppNotification {
  id: string;
  userId: string;
  type: 'budget_reminder' | 'goal_reminder' | 'spending_alert' | 'monthly_summary';
  title: string;
  body: string;
  targetScreen: AppTab;
  targetFilter: string;
  isRead: boolean;
  createdAtMs: number;
}

export interface ExtractedStatementRow {
  id: string;
  date: string;
  description: string;
  amount: number;
  type: 'income' | 'expense';
  category: string;
  isRecurring: boolean;
}

export interface FinancialInsightItem {
  title: string;
  detail: string;
  targetScreen: AppTab;
}

export const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  USD: '$',
  EUR: '€',
  GBP: '£',
  INR: '₹',
  CAD: 'CA$',
  AUD: 'A$',
};

export function formatMoney(amount: number, currency: CurrencyCode = 'USD', decimals = 2): string {
  const sym = CURRENCY_SYMBOLS[currency] || '$';
  const abs = Math.abs(amount);
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return amount < 0 ? `-${sym}${formatted}` : `${sym}${formatted}`;
}

export function normalizeMonthlyIncome(entry: IncomeEntry): number {
  switch (entry.frequency) {
    case 'Weekly':
      return entry.amount * 4.33;
    case 'Bi-weekly':
      return entry.amount * 2.17;
    case 'Monthly':
    case 'One-time':
    default:
      return entry.amount;
  }
}

export function computeFinancialSummary(
  profile: UserProfile,
  incomes: IncomeEntry[],
  expenses: ExpenseEntry[],
  budgets: CategoryBudget[],
  goals: SavingsGoal[]
) {
  const now = new Date();
  const currentMonthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysLeft = Math.max(1, daysInMonth - now.getDate() + 1);

  const actualIncomes = incomes.filter((i) => i.provenance === 'actual');
  const totalActualIncome = actualIncomes.reduce((sum, i) => sum + normalizeMonthlyIncome(i), 0);
  const totalRecordedIncome = incomes.reduce((sum, i) => sum + normalizeMonthlyIncome(i), 0);

  const hasActualIncome = totalActualIncome > 0;
  const effectiveMonthlyIncome =
    totalRecordedIncome > 0 ? totalRecordedIncome : profile.estimatedMonthlyIncome;
  const incomeProvenance: DataProvenance =
    hasActualIncome ? 'actual' : 'estimate';

  const monthlyExpenses = expenses.filter(
    (e) => e.source !== 'skipped_win' && (e.date.startsWith(currentMonthPrefix) || expenses.length <= 25)
  );
  const actualExpenseItems = monthlyExpenses.filter((e) => e.provenance === 'actual');
  const totalMonthlyExpenses = monthlyExpenses.reduce((sum, e) => sum + e.amount, 0);
  const expenseProvenance: DataProvenance =
    actualExpenseItems.length > 0 || monthlyExpenses.length === 0 ? 'actual' : 'estimate';

  const totalSavingsSaved = goals.reduce((sum, g) => sum + g.savedAmount, 0);
  const savingsTarget = profile.savingsTargetAmount;

  const availableBalance = Math.max(0, effectiveMonthlyIncome - totalMonthlyExpenses - savingsTarget);
  const safeToSpendDaily = availableBalance / daysLeft;

  const categoryTotals: Record<string, number> = {};
  for (const exp of monthlyExpenses) {
    categoryTotals[exp.category] = (categoryTotals[exp.category] || 0) + exp.amount;
  }

  const budgetComparisons = budgets.map((b) => {
    const spent = categoryTotals[b.category] || 0;
    const ratio = b.monthlyLimit > 0 ? spent / b.monthlyLimit : 0;
    return {
      ...b,
      spent,
      remaining: b.monthlyLimit - spent,
      ratio,
    };
  });

  const recurringSubscriptions = monthlyExpenses.filter(
    (e) => e.isRecurring && (e.category === 'Subscriptions' || e.category === 'Utilities')
  );
  const subscriptionTotal = monthlyExpenses
    .filter((e) => e.category === 'Subscriptions')
    .reduce((sum, e) => sum + e.amount, 0);

  // Deterministic pattern insights
  const patternInsights: FinancialInsightItem[] = [];
  const sortedCategories = Object.entries(categoryTotals).sort((a, b) => b[1] - a[1]);
  if (sortedCategories.length > 0) {
    const [topCat, topAmt] = sortedCategories[0];
    patternInsights.push({
      title: `Largest monthly expense is ${topCat}`,
      detail: `${topCat} accounts for ${formatMoney(topAmt, profile.currency, 0)} of your recorded spending this month.`,
      targetScreen: 'activity',
    });
  }

  const overBudget = budgetComparisons.find((b) => b.monthlyLimit > 0 && b.spent > b.monthlyLimit);
  if (overBudget) {
    patternInsights.push({
      title: `Spending above planned ${overBudget.category} budget`,
      detail: `You've spent ${formatMoney(overBudget.spent, profile.currency, 0)} against a ${formatMoney(overBudget.monthlyLimit, profile.currency, 0)} cap.`,
      targetScreen: 'budgets',
    });
  }

  if (subscriptionTotal > 0) {
    const subCount = monthlyExpenses.filter((e) => e.category === 'Subscriptions').length;
    patternInsights.push({
      title: `${subCount} recurring subscription${subCount > 1 ? 's' : ''} detected`,
      detail: `Subscriptions total ${formatMoney(subscriptionTotal, profile.currency)}/mo. Review unused services to boost savings.`,
      targetScreen: 'activity',
    });
  }

  if (availableBalance > 100 && patternInsights.length < 3) {
    patternInsights.push({
      title: 'Unallocated cash available to save',
      detail: `You have ${formatMoney(availableBalance, profile.currency, 0)} remaining after expenses and targets—consider topping up a goal.`,
      targetScreen: 'budgets',
    });
  }

  const overallBudgetRatio =
    profile.overallMonthlyBudget > 0 ? totalMonthlyExpenses / profile.overallMonthlyBudget : 0;

  let autoMood: NemoExpression = 'calm';
  if (overBudget || overallBudgetRatio > 1) {
    autoMood = 'alert';
  } else if (overallBudgetRatio > 0.85 || budgetComparisons.some((b) => b.ratio > 0.85)) {
    autoMood = 'cautious';
  } else if (goals.some((g) => g.savedAmount >= g.targetAmount)) {
    autoMood = 'celebrating';
  }

  return {
    effectiveMonthlyIncome,
    incomeProvenance,
    totalActualIncome,
    totalMonthlyExpenses,
    expenseProvenance,
    availableBalance,
    safeToSpendDaily,
    daysLeft,
    totalSavingsSaved,
    savingsTarget,
    categoryTotals,
    budgetComparisons,
    recurringSubscriptions,
    subscriptionTotal,
    patternInsights,
    overallBudgetRatio,
    autoMood,
    monthlyExpenses,
  };
}
