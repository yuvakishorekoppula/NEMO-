import {
  AppNotification,
  CategoryBudget,
  ChatMessage,
  ConversationThread,
  ExpenseEntry,
  IncomeEntry,
  SavingsGoal,
  UserProfile,
} from '../types';

export function buildSampleDataset(userId: string, displayName = 'Alex'): {
  profile: UserProfile;
  incomes: IncomeEntry[];
  expenses: ExpenseEntry[];
  budgets: CategoryBudget[];
  goals: SavingsGoal[];
  threads: ConversationThread[];
  messagesByThread: Record<string, ChatMessage[]>;
  notifications: AppNotification[];
} {
  const now = new Date();
  const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const today = now.toISOString().slice(0, 10);
  const d = (day: number) => `${ym}-${String(Math.min(day, Math.max(1, now.getDate()))).padStart(2, '0')}`;
  const ts = Date.now();

  const profile: UserProfile = {
    userId,
    displayName,
    currency: 'USD',
    primaryGoal: 'Know what is safe to spend daily',
    onboardingComplete: true,
    onboardingStep: 'summary',
    completedSections: ['goals', 'income', 'bills', 'savings'],
    estimatedMonthlyIncome: 4800,
    overallMonthlyBudget: 3500,
    savingsTargetAmount: 750,
    theme: 'light',
    notifBudget: true,
    notifGoals: true,
    notifLimits: true,
    notifSummary: true,
  };

  const incomes: IncomeEntry[] = [
    {
      id: 'inc-salary-1',
      userId,
      amount: 4650,
      source: 'Salary',
      frequency: 'Monthly',
      date: d(1),
      description: 'Primary Monthly Payroll',
      provenance: 'actual',
    },
    {
      id: 'inc-freelance-1',
      userId,
      amount: 320,
      source: 'Freelance',
      frequency: 'One-time',
      date: d(8),
      description: 'Design Consultation',
      provenance: 'actual',
    },
  ];

  const expenses: ExpenseEntry[] = [
    {
      id: 'exp-housing',
      userId,
      amount: 1620,
      category: 'Housing',
      date: d(1),
      description: 'Apartment Rent',
      source: 'statement',
      provenance: 'actual',
      isRecurring: true,
    },
    {
      id: 'exp-utilities',
      userId,
      amount: 118.4,
      category: 'Utilities',
      date: d(3),
      description: 'Electric & Fiber Internet',
      source: 'statement',
      provenance: 'actual',
      isRecurring: true,
    },
    {
      id: 'exp-groceries-1',
      userId,
      amount: 134.8,
      category: 'Groceries',
      date: d(4),
      description: "Trader Joe's Weekly Run",
      source: 'statement',
      provenance: 'actual',
      isRecurring: false,
    },
    {
      id: 'exp-sub-1',
      userId,
      amount: 15.99,
      category: 'Subscriptions',
      date: d(5),
      description: 'Cloud Storage & Music',
      source: 'statement',
      provenance: 'actual',
      isRecurring: true,
    },
    {
      id: 'exp-sub-2',
      userId,
      amount: 22.99,
      category: 'Subscriptions',
      date: d(6),
      description: 'Streaming Bundle',
      source: 'statement',
      provenance: 'actual',
      isRecurring: true,
    },
    {
      id: 'exp-sub-3',
      userId,
      amount: 29.0,
      category: 'Subscriptions',
      date: d(7),
      description: 'Fitness Membership',
      source: 'statement',
      provenance: 'actual',
      isRecurring: true,
    },
    {
      id: 'exp-dining-1',
      userId,
      amount: 48.5,
      category: 'Dining',
      date: d(9),
      description: 'Bistro Dinner with Friends',
      source: 'manual',
      provenance: 'actual',
      isRecurring: false,
    },
    {
      id: 'exp-transport-1',
      userId,
      amount: 54.0,
      category: 'Transport',
      date: d(10),
      description: 'Metro Pass & Rideshare',
      source: 'manual',
      provenance: 'actual',
      isRecurring: false,
    },
    {
      id: 'exp-shopping-1',
      userId,
      amount: 268.0,
      category: 'Shopping',
      date: d(11),
      description: 'Winter Jacket & Home Goods',
      source: 'statement',
      provenance: 'actual',
      isRecurring: false,
    },
    {
      id: 'exp-groceries-2',
      userId,
      amount: 92.25,
      category: 'Groceries',
      date: d(12),
      description: 'Fresh Market Produce',
      source: 'manual',
      provenance: 'actual',
      isRecurring: false,
    },
    {
      id: 'exp-dining-2',
      userId,
      amount: 14.5,
      category: 'Dining',
      date: today,
      description: 'Morning Matcha & Toast',
      source: 'manual',
      provenance: 'actual',
      isRecurring: false,
    },
  ];

  const budgets: CategoryBudget[] = [
    { id: 'bud-housing', userId, category: 'Housing', monthlyLimit: 1650 },
    { id: 'bud-groceries', userId, category: 'Groceries', monthlyLimit: 450 },
    { id: 'bud-dining', userId, category: 'Dining', monthlyLimit: 240 },
    { id: 'bud-shopping', userId, category: 'Shopping', monthlyLimit: 220 },
    { id: 'bud-transport', userId, category: 'Transport', monthlyLimit: 160 },
    { id: 'bud-subscriptions', userId, category: 'Subscriptions', monthlyLimit: 80 },
    { id: 'bud-utilities', userId, category: 'Utilities', monthlyLimit: 150 },
  ];

  const goals: SavingsGoal[] = [
    {
      id: 'goal-emergency',
      userId,
      title: '3-Month Peace Cushion',
      targetAmount: 6000,
      savedAmount: 3850,
      targetDate: '2027-06-01',
    },
    {
      id: 'goal-trip',
      userId,
      title: 'Kyoto Spring Trip',
      targetAmount: 2400,
      savedAmount: 1120,
      targetDate: '2027-04-15',
    },
  ];

  const threadId = 'thread-welcome-1';
  const threads: ConversationThread[] = [
    {
      id: threadId,
      userId,
      title: 'Monthly check-in & Shopping cap',
      summary: 'Reviewed current $4,970 income, $2,418.43 expenses, and Shopping overspend.',
      messageCount: 2,
      updatedAtMs: ts - 1800000,
    },
  ];

  const messagesByThread: Record<string, ChatMessage[]> = {
    [threadId]: [
      {
        id: 'msg-1',
        userId,
        threadId,
        role: 'user',
        content: 'How am I pacing this month?',
        expression: 'calm',
        actionType: 'none',
        actionLabel: '',
        actionAmount: 0,
        actionCategory: '',
        actionDescription: '',
        actionApplied: false,
        createdAtMs: ts - 1820000,
      },
      {
        id: 'msg-2',
        userId,
        threadId,
        role: 'assistant',
        content:
          'You have recorded $4,970.00 in actual income and $2,418.43 in expenses so far. After your $750 savings target, your calculated available balance is $1,801.57 for the rest of the month. One watch-out: Shopping ($268.00) is $48.00 over your $220.00 cap, while Groceries and Dining are well on track.',
        expression: 'cautious',
        actionType: 'add_goal_saving',
        actionLabel: 'Move $50 to Peace Cushion',
        actionAmount: 50,
        actionCategory: 'Savings',
        actionDescription: 'Extra check-in deposit',
        actionApplied: false,
        createdAtMs: ts - 1800000,
      },
    ],
  };

  const notifications: AppNotification[] = [
    {
      id: 'notif-shopping-1',
      userId,
      type: 'spending_alert',
      title: 'Shopping cap exceeded',
      body: 'Shopping is at $268.00 vs your $220.00 monthly limit. Tap to review transactions.',
      targetScreen: 'activity',
      targetFilter: 'Shopping',
      isRead: false,
      createdAtMs: ts - 3600000,
    },
    {
      id: 'notif-goal-1',
      userId,
      type: 'goal_reminder',
      title: 'Peace Cushion is 64% funded',
      body: 'Adding $75 this week brings you past $3,925. Tap to top up your coin jar.',
      targetScreen: 'budgets',
      targetFilter: 'goals',
      isRead: false,
      createdAtMs: ts - 7200000,
    },
  ];

  return {
    profile,
    incomes,
    expenses,
    budgets,
    goals,
    threads,
    messagesByThread,
    notifications,
  };
}
