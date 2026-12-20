import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import {
  ArrowLeftRight,
  Bell,
  LayoutGrid,
  PiggyBank,
  Settings,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import React, { Component, ErrorInfo, ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { ActivityView } from './components/ActivityView';
import { AuthScreen } from './components/AuthScreen';
import { BudgetsView } from './components/BudgetsView';
import { DashboardView } from './components/DashboardView';
import {
  AlertsModal,
  PurchaseCheckModal,
  QuickLogModal,
  SettingsModal,
} from './components/ModalsAndSettings';
import { NemoCharacter } from './components/NemoCharacter';
import { NemoChatView } from './components/NemoChatView';
import { OnboardingFlow } from './components/OnboardingFlow';
import { OfflineIndicator } from './components/PWAHelpers';
import { WelcomeScreen } from './components/WelcomeScreen';
import { auth } from './services/firebase';
import { showSystemNotification, triggerHaptic } from './services/hapticsAndNotifications';
import {
  addChatMessageDoc,
  createEmptyProfile,
  createNotificationDoc,
  defaultCategoryBudgets,
  deleteConversationThread,
  deleteExpenseEntry,
  deleteIncomeEntry,
  deleteNotificationDoc,
  deleteSavingsGoal,
  loadDemoWorkspace,
  loadFirestoreWorkspace,
  loadThreadMessages,
  makeSafeId,
  markChatMessageActionApplied,
  markNotificationReadDoc,
  resetDemoWorkspace,
  saveDemoWorkspace,
  saveUserProfile,
  upsertCategoryBudget,
  upsertConversationThread,
  upsertExpenseEntry,
  upsertIncomeEntry,
  upsertSavingsGoal,
  WorkspaceSnapshot,
} from './services/storage';
import {
  AppNotification,
  AppTab,
  CategoryBudget,
  ChatMessage,
  computeFinancialSummary,
  ConversationThread,
  ExpenseEntry,
  ExtractedStatementRow,
  FinancialInsightItem,
  IncomeEntry,
  SavingsGoal,
  UserProfile,
} from './types';
import { apiUrl } from './utils/api';
import {
  downloadFinanceCsv,
  downloadFinanceJsonBackup,
  downloadFinanceReport,
} from './utils/exportFinance';
import { getReadableErrorMessage } from './utils/financeValidation';

/* ------------------------------------------------------------------
   Error Boundary
------------------------------------------------------------------ */
interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'Unexpected application error' };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('NEMO ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <View style={styles.centerScreen}>
          <NemoCharacter variant="companion" expression="cautious" size={110} />
          <Text style={styles.errorHeading} className="font-display">
            Nemo ran into a hiccup
          </Text>
          <Text style={styles.errorSub}>
            {this.state.message.startsWith('{')
              ? 'We had trouble syncing with your cloud database. Please try signing in again.'
              : this.state.message}
          </Text>
          <Pressable
            onPress={() => {
              this.setState({ hasError: false, message: '' });
            }}
            style={styles.retryBtn}
          >
            <Text style={styles.retryBtnText}>Reload NEMO</Text>
          </Pressable>
        </View>
      );
    }
    return this.props.children;
  }
}

/* ------------------------------------------------------------------
   Main Application
------------------------------------------------------------------ */
const CURRENT_MONTH_LABEL = new Date().toLocaleDateString('en-US', {
  month: 'long',
  year: 'numeric',
});

function NemoAppInner() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [unauthScreen, setUnauthScreen] = useState<'welcome' | 'auth'>('welcome');

  const [workspace, setWorkspace] = useState<WorkspaceSnapshot | null>(null);
  const workspaceRef = useRef<WorkspaceSnapshot | null>(null);
  workspaceRef.current = workspace;
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [workspaceLoadError, setWorkspaceLoadError] = useState<string | null>(null);
  const [forceOnboarding, setForceOnboarding] = useState(false);

  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [activityFilter, setActivityFilter] = useState<string>('All');
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);

  const [quickLogOpen, setQuickLogOpen] = useState(false);
  const [purchaseCheckOpen, setPurchaseCheckOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [phonePreview, setPhonePreview] = useState(false);
  const [isWideDesktop, setIsWideDesktop] = useState(
    typeof window !== 'undefined' ? window.innerWidth >= 900 : false
  );

  const [aiBriefing, setAiBriefing] = useState<string | null>(null);
  const [aiInsights, setAiInsights] = useState<FinancialInsightItem[]>([]);
  const [loadingAiInsights, setLoadingAiInsights] = useState(false);
  const [showCoinCelebration, setShowCoinCelebration] = useState(false);
  const lastInsightsRefreshKey = useRef<string>('');

  // Track responsive viewport width for optional 390px phone frame toggle
  useEffect(() => {
    const onResize = () => setIsWideDesktop(window.innerWidth >= 900);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Handle URL deep links (?screen=...&filter=...) & Service Worker notification taps
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const screen = params.get('screen') as AppTab | null;
    const filter = params.get('filter');
    const action = params.get('action');
    if (screen && ['dashboard', 'activity', 'nemo', 'budgets'].includes(screen)) {
      setActiveTab(screen);
      if (filter) setActivityFilter(filter);
    }
    if (action === 'quicklog') {
      setQuickLogOpen(true);
    }

    const onSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'NEMO_NOTIFICATION_TAP') {
        const target = event.data.targetScreen as AppTab;
        if (target && ['dashboard', 'activity', 'nemo', 'budgets'].includes(target)) {
          setActiveTab(target);
          if (event.data.targetFilter) {
            setActivityFilter(String(event.data.targetFilter));
          }
        }
      }
    };
    navigator.serviceWorker?.addEventListener('message', onSwMessage);
    return () => navigator.serviceWorker?.removeEventListener('message', onSwMessage);
  }, []);

  const loadUserWorkspace = useCallback(async (user: User) => {
    setIsDemoMode(false);
    setLoadingWorkspace(true);
    setWorkspaceLoadError(null);
    try {
      const snap = await loadFirestoreWorkspace(
        user.uid,
        user.displayName || user.email?.split('@')[0] || 'Friend'
      );
      workspaceRef.current = snap;
      setWorkspace(snap);
      setActiveThreadId(snap.threads[0]?.id || null);
    } catch (err) {
      setWorkspaceLoadError(
        getReadableErrorMessage(err, 'Unable to load your financial workspace right now.')
      );
    } finally {
      setLoadingWorkspace(false);
      setAuthReady(true);
    }
  }, []);

  // Listen to Firebase Authentication
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        await loadUserWorkspace(user);
      } else {
        setWorkspaceLoadError(null);
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, [loadUserWorkspace]);

  // Sync dark theme class & browser theme-color meta tag
  const dark = workspace?.profile.theme === 'dark';
  useEffect(() => {
    document.documentElement.classList.toggle('dark', Boolean(dark));
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', dark ? '#0D1514' : '#FAF8F5');
    }
  }, [dark]);

  // Persist to database FIRST, then update React state only after persistence succeeds
  const commitWorkspace = useCallback(
    async (
      updater: (prev: WorkspaceSnapshot) => WorkspaceSnapshot,
      persistFirestore?: (prev: WorkspaceSnapshot, next: WorkspaceSnapshot) => Promise<void>
    ): Promise<WorkspaceSnapshot> => {
      const prev = workspaceRef.current;
      if (!prev) {
        throw new Error('Your workspace is not loaded yet.');
      }
      const next = updater(prev);
      if (isDemoMode) {
        saveDemoWorkspace(next);
      } else if (persistFirestore) {
        await persistFirestore(prev, next);
      }
      workspaceRef.current = next;
      setWorkspace(next);
      return next;
    },
    [isDemoMode]
  );

  // Start Sample Profile (Demo Mode)
  const handleStartDemo = () => {
    const snap = loadDemoWorkspace();
    setWorkspaceLoadError(null);
    setIsDemoMode(true);
    workspaceRef.current = snap;
    setWorkspace(snap);
    setActiveThreadId(snap.threads[0]?.id || null);
  };

  // Refresh AI Insights from /api/ai/insights
  const fetchAiInsights = useCallback(
    async (snap: WorkspaceSnapshot) => {
      setLoadingAiInsights(true);
      try {
        const summary = computeFinancialSummary(
          snap.profile,
          snap.incomes,
          snap.expenses,
          snap.budgets,
          snap.goals
        );
        const res = await fetch(apiUrl('/api/ai/insights'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            financialSnapshot: {
              currency: snap.profile.currency,
              primaryGoal: snap.profile.primaryGoal,
              effectiveMonthlyIncome: summary.effectiveMonthlyIncome,
              incomeProvenance: summary.incomeProvenance,
              totalMonthlyExpenses: summary.totalMonthlyExpenses,
              availableBalance: summary.availableBalance,
              safeToSpendDaily: summary.safeToSpendDaily,
              overallMonthlyBudget: snap.profile.overallMonthlyBudget,
              categoryTotals: summary.categoryTotals,
              budgetComparisons: summary.budgetComparisons,
              subscriptionTotal: summary.subscriptionTotal,
              goals: snap.goals,
            },
          }),
        });
        if (!res.ok) return;
        const data = await res.json();
        if (data.dailyBriefing) setAiBriefing(data.dailyBriefing);
        if (Array.isArray(data.insights)) setAiInsights(data.insights);
      } catch {
        // Deterministic insights inside DashboardView serve as clean fallback
      } finally {
        setLoadingAiInsights(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!workspace || !workspace.profile.onboardingComplete || forceOnboarding) return;
    const key = `${workspace.profile.userId}-${workspace.expenses.length}-${workspace.incomes.length}`;
    if (lastInsightsRefreshKey.current !== key) {
      lastInsightsRefreshKey.current = key;
      void fetchAiInsights(workspace);
    }
  }, [workspace, forceOnboarding, fetchAiInsights]);

  // Trigger real notifications when spending crosses thresholds
  const evaluateAlerts = useCallback(
    async (snap: WorkspaceSnapshot) => {
      const summary = computeFinancialSummary(
        snap.profile,
        snap.incomes,
        snap.expenses,
        snap.budgets,
        snap.goals
      );

      if (snap.profile.notifLimits) {
        const overCat = summary.budgetComparisons.find(
          (b) => b.monthlyLimit > 0 && b.ratio >= 0.9
        );
        if (overCat) {
          const title =
            overCat.ratio > 1
              ? `${overCat.category} budget exceeded`
              : `${overCat.category} near monthly cap`;
          const alreadyExists = snap.notifications.some((n) => n.title === title);
          if (!alreadyExists) {
            const notif: AppNotification = {
              id: makeSafeId('notif'),
              userId: snap.profile.userId,
              type: 'spending_alert',
              title,
              body: `You've spent ${Math.round(overCat.ratio * 100)}% of your ${overCat.category} limit.`,
              targetScreen: 'budgets',
              targetFilter: overCat.category,
              isRead: false,
              createdAtMs: Date.now(),
            };
            await commitWorkspace(
              (prev) => ({
                ...prev,
                notifications: [notif, ...prev.notifications],
              }),
              async () => {
                await createNotificationDoc(notif);
              }
            );
            void showSystemNotification({
              title: notif.title,
              body: notif.body,
              targetScreen: notif.targetScreen,
              targetFilter: notif.targetFilter,
              onTapFallback: (s, f) => {
                setActiveTab(s);
                if (f) setActivityFilter(f);
              },
            });
          }
        }
      }
    },
    [commitWorkspace]
  );

  // Onboarding draft save
  const handleSaveOnboardingDraft = async (updatedProfile: UserProfile) => {
    await commitWorkspace(
      (prev) => ({ ...prev, profile: updatedProfile }),
      async () => {
        await saveUserProfile(updatedProfile, false);
      }
    );
  };

  // Onboarding completion
  const handleCompleteOnboarding = async (payload: {
    profile: UserProfile;
    manualBills: Array<{ description: string; amount: number; category: string }>;
    statementRows: ExtractedStatementRow[];
  }) => {
    if (!workspace) return;
    const uid = workspace.profile.userId;
    const today = new Date().toISOString().slice(0, 10);

    const newIncomes: IncomeEntry[] = [];
    const newExpenses: ExpenseEntry[] = [];

    for (const bill of payload.manualBills) {
      newExpenses.push({
        id: makeSafeId('exp'),
        userId: uid,
        amount: bill.amount,
        category: bill.category,
        date: today,
        description: bill.description,
        source: 'manual',
        provenance: 'estimate',
        isRecurring: true,
      });
    }

    for (const row of payload.statementRows) {
      if (row.type === 'income') {
        newIncomes.push({
          id: makeSafeId('inc'),
          userId: uid,
          amount: row.amount,
          source: row.category || 'Salary',
          frequency: row.isRecurring ? 'Monthly' : 'One-time',
          date: row.date || today,
          description: row.description,
          provenance: 'actual',
        });
      } else {
        newExpenses.push({
          id: makeSafeId('exp'),
          userId: uid,
          amount: row.amount,
          category: row.category || 'Other',
          date: row.date || today,
          description: row.description,
          source: 'statement',
          provenance: 'actual',
          isRecurring: row.isRecurring,
        });
      }
    }

    const starterGoal: SavingsGoal | null =
      workspace.goals.length === 0 && payload.profile.savingsTargetAmount > 0
        ? {
            id: makeSafeId('goal'),
            userId: uid,
            title: 'Monthly Savings Jar',
            targetAmount: Math.max(500, payload.profile.savingsTargetAmount * 6),
            savedAmount: 0,
            targetDate: '2027-06-01',
          }
        : null;

    const completedNotif: AppNotification = {
      id: makeSafeId('notif'),
      userId: uid,
      type: 'budget_reminder',
      title: 'Welcome to your personalised NEMO plan',
      body: 'Your dashboard and daily safe-to-spend balance are ready.',
      targetScreen: 'dashboard',
      targetFilter: '',
      isRead: false,
      createdAtMs: Date.now(),
    };

    await commitWorkspace(
      (prev) => ({
        ...prev,
        profile: payload.profile,
        incomes: [...newIncomes, ...prev.incomes],
        expenses: [...newExpenses, ...prev.expenses],
        goals: starterGoal ? [...prev.goals, starterGoal] : prev.goals,
        notifications: [completedNotif, ...prev.notifications],
      }),
      async () => {
        await saveUserProfile(payload.profile, false);
        if (starterGoal) await upsertSavingsGoal(starterGoal, true);
        for (const inc of newIncomes) await upsertIncomeEntry(inc, true);
        for (const exp of newExpenses) await upsertExpenseEntry(exp, true);
        await createNotificationDoc(completedNotif);
      }
    );

    setForceOnboarding(false);
    setActiveTab('dashboard');
  };

  // Ledger CRUD Handlers (Database-first: persist succeeds BEFORE React state updates)
  const handleUpsertExpense = async (entry: ExpenseEntry, isNew: boolean) => {
    const nextSnap = await commitWorkspace(
      (prev) => ({
        ...prev,
        expenses: isNew
          ? [entry, ...prev.expenses]
          : prev.expenses.map((e) => (e.id === entry.id ? entry : e)),
      }),
      async () => {
        await upsertExpenseEntry(entry, isNew);
      }
    );
    void evaluateAlerts(nextSnap).catch(() => {
      // Alert creation is non-blocking; expense already saved cleanly
    });
  };

  const handleDeleteExpense = async (id: string) => {
    await commitWorkspace(
      (prev) => ({
        ...prev,
        expenses: prev.expenses.filter((e) => e.id !== id),
      }),
      async (prev) => {
        await deleteExpenseEntry(prev.profile.userId, id);
      }
    );
  };

  const handleUpsertIncome = async (entry: IncomeEntry, isNew: boolean) => {
    await commitWorkspace(
      (prev) => ({
        ...prev,
        incomes: isNew
          ? [entry, ...prev.incomes]
          : prev.incomes.map((i) => (i.id === entry.id ? entry : i)),
      }),
      async () => {
        await upsertIncomeEntry(entry, isNew);
      }
    );
  };

  const handleDeleteIncome = async (id: string) => {
    await commitWorkspace(
      (prev) => ({
        ...prev,
        incomes: prev.incomes.filter((i) => i.id !== id),
      }),
      async (prev) => {
        await deleteIncomeEntry(prev.profile.userId, id);
      }
    );
  };

  const handleSaveProfile = async (updated: UserProfile) => {
    await commitWorkspace(
      (prev) => ({ ...prev, profile: updated }),
      async () => {
        await saveUserProfile(updated, false);
      }
    );
  };

  const handleUpsertBudget = async (budget: CategoryBudget, isNew: boolean) => {
    await commitWorkspace(
      (prev) => ({
        ...prev,
        budgets: isNew
          ? [...prev.budgets, budget]
          : prev.budgets.map((b) => (b.id === budget.id ? budget : b)),
      }),
      async () => {
        await upsertCategoryBudget(budget, isNew);
      }
    );
  };

  const handleUpsertGoal = async (goal: SavingsGoal, isNew: boolean) => {
    await commitWorkspace(
      (prev) => ({
        ...prev,
        goals: isNew ? [...prev.goals, goal] : prev.goals.map((g) => (g.id === goal.id ? goal : g)),
      }),
      async () => {
        await upsertSavingsGoal(goal, isNew);
      }
    );
  };

  const handleDeleteGoal = async (goalId: string) => {
    await commitWorkspace(
      (prev) => ({
        ...prev,
        goals: prev.goals.filter((g) => g.id !== goalId),
      }),
      async (prev) => {
        await deleteSavingsGoal(prev.profile.userId, goalId);
      }
    );
  };

  const handleBoostGoal = async (goalId: string, amount: number) => {
    if (!workspace) return;
    const goal = workspace.goals.find((g) => g.id === goalId);
    if (!goal) return;
    const updated: SavingsGoal = {
      ...goal,
      savedAmount: Math.round((goal.savedAmount + amount) * 100) / 100,
    };
    await handleUpsertGoal(updated, false);
    setShowCoinCelebration(true);
    void triggerHaptic('success');
    setTimeout(() => setShowCoinCelebration(false), 2400);
  };

  // Chat Thread & Message Handlers
  const handleSelectThread = async (threadId: string) => {
    const current = workspaceRef.current;
    if (!current) return;
    if (!isDemoMode && !current.messagesByThread[threadId]) {
      const msgs = await loadThreadMessages(current.profile.userId, threadId);
      await commitWorkspace((prev) => ({
        ...prev,
        messagesByThread: { ...prev.messagesByThread, [threadId]: msgs },
      }));
    }
    setActiveThreadId(threadId);
  };

  const handleCreateThread = async (title: string): Promise<ConversationThread> => {
    const current = workspaceRef.current;
    if (!current) throw new Error('Workspace unavailable');
    const thread: ConversationThread = {
      id: makeSafeId('thr'),
      userId: current.profile.userId,
      title,
      summary: '',
      messageCount: 0,
      updatedAtMs: Date.now(),
    };
    await commitWorkspace(
      (prev) => ({
        ...prev,
        threads: [thread, ...prev.threads],
        messagesByThread: { ...prev.messagesByThread, [thread.id]: [] },
      }),
      async () => {
        await upsertConversationThread(thread, true);
      }
    );
    setActiveThreadId(thread.id);
    return thread;
  };

  const handleSaveMessage = async (msg: ChatMessage, threadSummary?: string) => {
    if (!workspaceRef.current) return;
    let updatedThread: ConversationThread | null = null;
    await commitWorkspace(
      (prev) => {
        const existingMsgs = prev.messagesByThread[msg.threadId] || [];
        const nextMsgs = [...existingMsgs, msg];
        const threads = prev.threads.map((t) => {
          if (t.id !== msg.threadId) return t;
          updatedThread = {
            ...t,
            summary: threadSummary || t.summary,
            messageCount: nextMsgs.length,
            updatedAtMs: Date.now(),
          };
          return updatedThread;
        });
        return {
          ...prev,
          threads: threads.sort((a, b) => b.updatedAtMs - a.updatedAtMs),
          messagesByThread: { ...prev.messagesByThread, [msg.threadId]: nextMsgs },
        };
      },
      async () => {
        await addChatMessageDoc(msg);
        if (updatedThread) await upsertConversationThread(updatedThread, false);
      }
    );
  };

  const handleDeleteThread = async (threadId: string) => {
    if (!workspaceRef.current) return;
    await commitWorkspace(
      (prev) => {
        const remaining = prev.threads.filter((t) => t.id !== threadId);
        const nextMsgs = { ...prev.messagesByThread };
        delete nextMsgs[threadId];
        return { ...prev, threads: remaining, messagesByThread: nextMsgs };
      },
      async (prev) => {
        await deleteConversationThread(prev.profile.userId, threadId);
      }
    );
    if (activeThreadId === threadId) {
      setActiveThreadId(null);
    }
  };

  const handleApplyChatAction = async (msg: ChatMessage) => {
    const current = workspaceRef.current;
    if (!current || msg.actionApplied) return;
    const today = new Date().toISOString().slice(0, 10);

    if (msg.actionType === 'add_expense') {
      await handleUpsertExpense(
        {
          id: makeSafeId('exp'),
          userId: current.profile.userId,
          amount: msg.actionAmount > 0 ? msg.actionAmount : 10,
          category: msg.actionCategory || 'Other',
          date: today,
          description: msg.actionDescription || msg.actionLabel || 'Expense from Nemo chat',
          source: 'ai_chat',
          provenance: 'actual',
          isRecurring: false,
        },
        true
      );
    } else if (msg.actionType === 'add_income') {
      await handleUpsertIncome(
        {
          id: makeSafeId('inc'),
          userId: current.profile.userId,
          amount: msg.actionAmount > 0 ? msg.actionAmount : 100,
          source: msg.actionCategory || 'Other',
          frequency: 'One-time',
          date: today,
          description: msg.actionDescription || msg.actionLabel || 'Income from Nemo chat',
          provenance: 'actual',
        },
        true
      );
    } else if (msg.actionType === 'add_goal_saving') {
      const targetGoal = current.goals[0];
      if (!targetGoal) {
        throw new Error('Create a savings goal in Budgets first before adding coins to your jar.');
      }
      await handleBoostGoal(targetGoal.id, msg.actionAmount > 0 ? msg.actionAmount : 25);
    } else {
      throw new Error('This suggestion does not have a supported ledger action.');
    }

    await commitWorkspace(
      (prev) => ({
        ...prev,
        messagesByThread: {
          ...prev.messagesByThread,
          [msg.threadId]: (prev.messagesByThread[msg.threadId] || []).map((m) =>
            m.id === msg.id ? { ...m, actionApplied: true } : m
          ),
        },
      }),
      async (prev) => {
        await markChatMessageActionApplied(prev.profile.userId, msg.threadId, msg.id);
      }
    );
  };

  // Settings Actions
  const handleClearConversations = async () => {
    if (!workspaceRef.current) return;
    await commitWorkspace(
      (prev) => ({ ...prev, threads: [], messagesByThread: {} }),
      async (prev) => {
        for (const t of prev.threads) {
          await deleteConversationThread(prev.profile.userId, t.id);
        }
      }
    );
    setActiveThreadId(null);
  };

  const handleClearAllData = async () => {
    if (!workspaceRef.current) return;
    if (isDemoMode) {
      const blank = resetDemoWorkspace(true);
      workspaceRef.current = blank;
      setWorkspace(blank);
      setActiveThreadId(null);
      setForceOnboarding(false);
      setSettingsOpen(false);
      return;
    }
    await commitWorkspace(
      (prev) => {
        const resetProfile: UserProfile = {
          ...createEmptyProfile(prev.profile.userId, prev.profile.displayName),
          theme: prev.profile.theme,
          currency: prev.profile.currency,
        };
        return {
          ...prev,
          profile: resetProfile,
          incomes: [],
          expenses: [],
          budgets: prev.budgets.length ? prev.budgets : defaultCategoryBudgets(prev.profile.userId),
          goals: [],
          threads: [],
          messagesByThread: {},
          notifications: [],
        };
      },
      async (prev, next) => {
        const uid = prev.profile.userId;
        for (const e of prev.expenses) await deleteExpenseEntry(uid, e.id);
        for (const i of prev.incomes) await deleteIncomeEntry(uid, i.id);
        for (const g of prev.goals) await deleteSavingsGoal(uid, g.id);
        for (const t of prev.threads) await deleteConversationThread(uid, t.id);
        for (const n of prev.notifications) await deleteNotificationDoc(uid, n.id);
        await saveUserProfile(next.profile, false);
      }
    );
    setActiveThreadId(null);
    setForceOnboarding(false);
    setSettingsOpen(false);
  };

  const handleExportCsv = () => {
    if (!workspace) return;
    downloadFinanceCsv(workspace);
  };

  const handleExportReport = () => {
    if (!workspace) return;
    downloadFinanceReport(workspace);
  };

  const handleExportJson = () => {
    if (!workspace) return;
    downloadFinanceJsonBackup(workspace);
  };

  const handleSendTestNotification = async () => {
    const current = workspaceRef.current;
    if (!current) return;
    const notif: AppNotification = {
      id: makeSafeId('notif'),
      userId: current.profile.userId,
      type: 'monthly_summary',
      title: 'Nemo Monthly Check-in',
      body: 'Tap to inspect your budget pacing and safe-to-spend balance.',
      targetScreen: 'budgets',
      targetFilter: '',
      isRead: false,
      createdAtMs: Date.now(),
    };
    await commitWorkspace(
      (prev) => ({ ...prev, notifications: [notif, ...prev.notifications] }),
      async () => {
        await createNotificationDoc(notif);
      }
    );
    await showSystemNotification({
      title: notif.title,
      body: notif.body,
      targetScreen: notif.targetScreen,
      targetFilter: notif.targetFilter,
      onTapFallback: (s, f) => {
        setActiveTab(s);
        if (f) setActivityFilter(f);
      },
    });
  };

  const handleLogout = async () => {
    if (isDemoMode) {
      setIsDemoMode(false);
      setWorkspace(null);
      setUnauthScreen('welcome');
      return;
    }
    await signOut(auth);
    setWorkspace(null);
    setUnauthScreen('welcome');
  };

  /* ------------------------------------------------------------------
     Render Gates
  ------------------------------------------------------------------ */
  if (!authReady || loadingWorkspace) {
    return (
      <View style={styles.centerScreen}>
        <NemoCharacter variant="hero" expression="thinking" size={130} />
        <Text style={styles.loadingTitle} className="font-display">
          Waking up Nemo…
        </Text>
        <ActivityIndicator size="small" color="#0D7A6F" />
      </View>
    );
  }

  if (workspaceLoadError && !workspace) {
    return (
      <View style={styles.centerScreen}>
        <NemoCharacter variant="companion" expression="cautious" size={110} />
        <Text style={styles.errorHeading} className="font-display">
          Could not open your account
        </Text>
        <Text style={styles.errorSub}>{workspaceLoadError}</Text>
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
          {firebaseUser && (
            <Pressable onPress={() => void loadUserWorkspace(firebaseUser)} style={styles.retryBtn}>
              <Text style={styles.retryBtnText}>Retry sync</Text>
            </Pressable>
          )}
          <Pressable
            onPress={handleStartDemo}
            style={[styles.retryBtn, { backgroundColor: '#ECEAE4' }]}
          >
            <Text style={[styles.retryBtnText, { color: '#0F172A' }]}>Use sample profile</Text>
          </Pressable>
          <Pressable
            onPress={() => void handleLogout()}
            style={[styles.retryBtn, { backgroundColor: '#ECEAE4' }]}
          >
            <Text style={[styles.retryBtnText, { color: '#BE123C' }]}>Sign out</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  if (!workspace) {
    if (unauthScreen === 'auth') {
      return (
        <AuthScreen
          onBack={() => setUnauthScreen('welcome')}
          onStartDemo={handleStartDemo}
        />
      );
    }
    return (
      <WelcomeScreen
        onGetStarted={() => setUnauthScreen('auth')}
        onSignIn={() => setUnauthScreen('auth')}
      />
    );
  }

  if (!workspace.profile.onboardingComplete || forceOnboarding) {
    return (
      <OnboardingFlow
        profile={workspace.profile}
        dark={dark}
        onSaveDraft={handleSaveOnboardingDraft}
        onComplete={handleCompleteOnboarding}
      />
    );
  }

  const unreadAlerts = workspace.notifications.filter((n) => !n.isRead).length;
  const pageBg = dark ? '#0D1514' : '#FAF8F5';
  const navBg = dark ? '#121E1C' : '#FFFFFF';
  const textPrimary = dark ? '#F1F5F4' : '#0F172A';
  const textMuted = dark ? '#94A3B8' : '#475569';
  const borderHairline = dark ? 'rgba(255,255,255,0.09)' : 'rgba(15,23,42,0.08)';
  const accentTeal = dark ? '#4FD1C5' : '#0D7A6F';

  const appShell = (
    <View style={[styles.appShell, { backgroundColor: pageBg }]}>
      {/* Sticky Top App Bar */}
      <View style={[styles.topBar, { backgroundColor: navBg, borderBottomColor: borderHairline }]}>
        <View style={styles.topBrandWrap}>
          <Text style={[styles.brandWordmark, { color: accentTeal }]} className="font-display">
            NEMO
          </Text>
          <Text style={[styles.monthText, { color: textMuted }]}>· {CURRENT_MONTH_LABEL}</Text>
        </View>

        <View style={styles.topUtilityRow}>
          {isWideDesktop && (
            <Pressable
              onPress={() => {
                void triggerHaptic('light');
                setPhonePreview(!phonePreview);
              }}
              style={[
                styles.utilityBtn,
                phonePreview && { backgroundColor: 'rgba(13, 122, 111, 0.12)', borderRadius: 10 },
              ]}
              accessibilityLabel="Toggle 390px mobile preview frame"
            >
              <Smartphone size={18} color={phonePreview ? accentTeal : textMuted} />
            </Pressable>
          )}

          <Pressable
            onPress={() => {
              void triggerHaptic('light');
              setAlertsOpen(true);
            }}
            style={styles.utilityBtn}
            accessibilityLabel="Alerts and reminders"
          >
            <Bell size={19} color={textPrimary} />
            {unreadAlerts > 0 && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{unreadAlerts > 9 ? '9+' : unreadAlerts}</Text>
              </View>
            )}
          </Pressable>

          <Pressable
            onPress={() => {
              void triggerHaptic('light');
              setSettingsOpen(true);
            }}
            style={styles.utilityBtn}
            accessibilityLabel="Settings"
          >
            <Settings size={19} color={textPrimary} />
          </Pressable>
        </View>
      </View>

      <OfflineIndicator dark={Boolean(dark)} />

      {/* Main Active Screen */}
      <View style={styles.mainContent}>
        {activeTab === 'dashboard' && (
          <DashboardView
            profile={workspace.profile}
            incomes={workspace.incomes}
            expenses={workspace.expenses}
            budgets={workspace.budgets}
            goals={workspace.goals}
            dark={Boolean(dark)}
            aiBriefing={aiBriefing}
            aiInsights={aiInsights}
            loadingAiInsights={loadingAiInsights}
            showCoinCelebration={showCoinCelebration}
            onRefreshInsights={() => fetchAiInsights(workspace)}
            onOpenQuickLog={() => setQuickLogOpen(true)}
            onOpenPurchaseCheck={() => setPurchaseCheckOpen(true)}
            onNavigateTab={(tab, filter) => {
              if (filter) setActivityFilter(filter);
              setActiveTab(tab);
            }}
            onBoostGoal={handleBoostGoal}
            onSelectExpense={() => setActiveTab('activity')}
          />
        )}

        {activeTab === 'activity' && (
          <ActivityView
            key={`act-${activityFilter}`}
            profile={workspace.profile}
            incomes={workspace.incomes}
            expenses={workspace.expenses}
            initialCategoryFilter={activityFilter}
            dark={Boolean(dark)}
            onUpsertExpense={handleUpsertExpense}
            onDeleteExpense={handleDeleteExpense}
            onUpsertIncome={handleUpsertIncome}
            onDeleteIncome={handleDeleteIncome}
          />
        )}

        {activeTab === 'nemo' && (
          <NemoChatView
            profile={workspace.profile}
            incomes={workspace.incomes}
            expenses={workspace.expenses}
            budgets={workspace.budgets}
            goals={workspace.goals}
            threads={workspace.threads}
            activeThreadId={activeThreadId}
            messagesByThread={workspace.messagesByThread}
            dark={Boolean(dark)}
            onSelectThread={handleSelectThread}
            onStartNewThread={() => setActiveThreadId(null)}
            onDeleteThread={handleDeleteThread}
            onCreateThread={handleCreateThread}
            onSaveMessage={handleSaveMessage}
            onApplyAction={handleApplyChatAction}
            onOpenPurchaseCheck={() => setPurchaseCheckOpen(true)}
          />
        )}

        {activeTab === 'budgets' && (
          <BudgetsView
            profile={workspace.profile}
            incomes={workspace.incomes}
            expenses={workspace.expenses}
            budgets={workspace.budgets}
            goals={workspace.goals}
            dark={Boolean(dark)}
            onUpdateOverallBudget={async (amt) => {
              await handleSaveProfile({ ...workspace.profile, overallMonthlyBudget: amt });
            }}
            onUpsertCategoryBudget={handleUpsertBudget}
            onUpsertGoal={handleUpsertGoal}
            onDeleteGoal={handleDeleteGoal}
            onBoostGoal={handleBoostGoal}
          />
        )}
      </View>

      {/* Bottom 4-Tab Mobile Navigation */}
      <View style={[styles.bottomNav, { backgroundColor: navBg, borderTopColor: borderHairline }]}>
        {(
          [
            { id: 'dashboard', label: 'Dashboard', icon: LayoutGrid },
            { id: 'activity', label: 'Activity', icon: ArrowLeftRight },
            { id: 'nemo', label: 'Nemo', icon: Sparkles },
            { id: 'budgets', label: 'Budgets', icon: PiggyBank },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <Pressable
              key={tab.id}
              onPress={() => {
                void triggerHaptic('light');
                if (tab.id === 'activity' && activeTab !== 'activity') {
                  setActivityFilter('All');
                }
                setActiveTab(tab.id);
              }}
              style={styles.navItem}
            >
              <Icon size={20} color={active ? accentTeal : textMuted} />
              <Text
                style={[
                  styles.navLabel,
                  { color: active ? accentTeal : textMuted, fontWeight: active ? '700' : '500' },
                ]}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Shared Modals */}
      <QuickLogModal
        visible={quickLogOpen}
        profile={workspace.profile}
        dark={Boolean(dark)}
        onClose={() => setQuickLogOpen(false)}
        onAddExpense={(e) => handleUpsertExpense(e, true)}
        onAddIncome={(i) => handleUpsertIncome(i, true)}
      />

      <PurchaseCheckModal
        visible={purchaseCheckOpen}
        profile={workspace.profile}
        incomes={workspace.incomes}
        expenses={workspace.expenses}
        budgets={workspace.budgets}
        goals={workspace.goals}
        dark={Boolean(dark)}
        onClose={() => setPurchaseCheckOpen(false)}
        onLogPurchase={async (item, price, category) => {
          await handleUpsertExpense(
            {
              id: makeSafeId('exp'),
              userId: workspace.profile.userId,
              amount: price,
              category,
              date: new Date().toISOString().slice(0, 10),
              description: item,
              source: 'ai_chat',
              provenance: 'actual',
              isRecurring: false,
            },
            true
          );
        }}
        onSkipAndSave={async (item, price) => {
          await handleUpsertExpense(
            {
              id: makeSafeId('win'),
              userId: workspace.profile.userId,
              amount: price,
              category: 'Other',
              date: new Date().toISOString().slice(0, 10),
              description: `Skipped: ${item}`,
              source: 'skipped_win',
              provenance: 'actual',
              isRecurring: false,
            },
            true
          );
          if (workspace.goals[0]) {
            await handleBoostGoal(workspace.goals[0].id, price);
          } else {
            setShowCoinCelebration(true);
            setTimeout(() => setShowCoinCelebration(false), 2400);
          }
        }}
      />

      <AlertsModal
        visible={alertsOpen}
        notifications={workspace.notifications}
        dark={Boolean(dark)}
        onClose={() => setAlertsOpen(false)}
        onTapNotification={async (n) => {
          if (!n.isRead) {
            await commitWorkspace(
              (prev) => ({
                ...prev,
                notifications: prev.notifications.map((x) =>
                  x.id === n.id ? { ...x, isRead: true } : x
                ),
              }),
              async (prev) => {
                await markNotificationReadDoc(prev.profile.userId, n.id);
              }
            );
          }
          if (n.targetFilter) setActivityFilter(n.targetFilter);
          setActiveTab(n.targetScreen);
        }}
        onMarkAllRead={async () => {
          await commitWorkspace(
            (prev) => ({
              ...prev,
              notifications: prev.notifications.map((x) => ({ ...x, isRead: true })),
            }),
            async (prev) => {
              const unread = prev.notifications.filter((n) => !n.isRead);
              for (const u of unread) {
                await markNotificationReadDoc(prev.profile.userId, u.id);
              }
            }
          );
        }}
      />

      <SettingsModal
        visible={settingsOpen}
        profile={workspace.profile}
        userEmail={firebaseUser?.email || null}
        isDemoMode={isDemoMode}
        threadCount={workspace.threads.length}
        dark={Boolean(dark)}
        onClose={() => setSettingsOpen(false)}
        onSaveProfile={handleSaveProfile}
        onReopenOnboarding={() => setForceOnboarding(true)}
        onOpenChatHistory={() => setActiveTab('nemo')}
        onClearConversations={handleClearConversations}
        onExportCsv={handleExportCsv}
        onExportReport={handleExportReport}
        onExportJson={handleExportJson}
        onResetSampleData={async () => {
          const fresh = resetDemoWorkspace(false);
          workspaceRef.current = fresh;
          setWorkspace(fresh);
          setActiveThreadId(fresh.threads[0]?.id || null);
        }}
        onClearAllData={handleClearAllData}
        onSendTestNotification={handleSendTestNotification}
        onLogout={handleLogout}
      />
    </View>
  );

  if (phonePreview && isWideDesktop) {
    return (
      <View style={[styles.desktopStage, { backgroundColor: dark ? '#080D0C' : '#EAE6DF' }]}>
        <View style={[styles.phoneFrame, { borderColor: borderHairline }]}>{appShell}</View>
      </View>
    );
  }

  return <View style={styles.fullStage}>{appShell}</View>;
}

export default function App() {
  return (
    <AppErrorBoundary>
      <NemoAppInner />
    </AppErrorBoundary>
  );
}

const styles = StyleSheet.create({
  fullStage: {
    flex: 1,
    height: '100vh' as unknown as number,
    width: '100%',
    overflow: 'hidden',
  },
  centerScreen: {
    flex: 1,
    minHeight: '100vh' as unknown as number,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: '#FAF8F5',
    gap: 14,
  },
  loadingTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
  },
  errorHeading: {
    fontSize: 22,
    fontWeight: '700',
    color: '#0F172A',
  },
  errorSub: {
    fontSize: 14,
    color: '#475569',
    textAlign: 'center',
    maxWidth: 360,
    lineHeight: 21,
  },
  retryBtn: {
    minHeight: 46,
    paddingHorizontal: 22,
    borderRadius: 14,
    backgroundColor: '#0D7A6F',
    justifyContent: 'center',
    alignItems: 'center',
  },
  retryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
  desktopStage: {
    flex: 1,
    height: '100vh' as unknown as number,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 18,
  },
  phoneFrame: {
    width: 390,
    height: '92vh' as unknown as number,
    maxHeight: 844,
    borderRadius: 34,
    borderWidth: 2,
    overflow: 'hidden',
  },
  appShell: {
    flex: 1,
    height: '100%' as unknown as number,
    position: 'relative',
    overflow: 'hidden',
  },
  mainContent: {
    flex: 1,
    minHeight: 0,
    overflow: 'hidden',
  },
  topBar: {
    height: 54,
    borderBottomWidth: 1,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topBrandWrap: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
  },
  brandWordmark: {
    fontSize: 19,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  monthText: {
    fontSize: 12,
    fontWeight: '500',
  },
  topUtilityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  utilityBtn: {
    minWidth: 40,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  badge: {
    position: 'absolute',
    top: 5,
    right: 5,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#E11D48',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  bottomNav: {
    height: 64,
    borderTopWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingBottom: 4,
  },
  navItem: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  navLabel: {
    fontSize: 11,
  },
});
