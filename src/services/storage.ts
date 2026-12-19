import {
  collection,
  deleteDoc,
  doc,
  enableNetwork,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AppNotification,
  CategoryBudget,
  ChatMessage,
  ConversationThread,
  ExpenseEntry,
  IncomeEntry,
  OnboardingStepId,
  SavingsGoal,
  UserProfile,
} from '../types';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { buildSampleDataset } from './sampleData';
import { isValidIsoDate, isValidSafeId, todayIsoDate } from '../utils/financeValidation';

export interface WorkspaceSnapshot {
  profile: UserProfile;
  incomes: IncomeEntry[];
  expenses: ExpenseEntry[];
  budgets: CategoryBudget[];
  goals: SavingsGoal[];
  threads: ConversationThread[];
  messagesByThread: Record<string, ChatMessage[]>;
  notifications: AppNotification[];
}

const DEMO_STORAGE_KEY = 'nemo_demo_workspace_v1';

export function makeSafeId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20) || 'item';
  const rand = Math.random().toString(36).slice(2, 8);
  return `${cleanPrefix}-${Date.now()}-${rand}`;
}

function clampStr(val: string | undefined | null, maxLen: number, fallback = ''): string {
  const s = (val ?? fallback).trim();
  return s.slice(0, maxLen) || fallback.slice(0, maxLen);
}

function clampNum(val: number | undefined | null, min = 0, max = 100000000): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, Math.round(n * 100) / 100));
}

function tsToMs(v: unknown): number {
  if (v instanceof Timestamp) return v.toMillis();
  if (typeof v === 'number') return v;
  return Date.now();
}

export function createEmptyProfile(userId: string, displayName: string): UserProfile {
  return {
    userId,
    displayName: clampStr(displayName, 80, 'Friend'),
    currency: 'USD',
    primaryGoal: 'Know what is safe to spend daily',
    onboardingComplete: false,
    onboardingStep: 'goals',
    completedSections: [],
    estimatedMonthlyIncome: 0,
    overallMonthlyBudget: 0,
    savingsTargetAmount: 0,
    theme: 'light',
    notifBudget: true,
    notifGoals: true,
    notifLimits: true,
    notifSummary: true,
  };
}

export function defaultCategoryBudgets(userId: string): CategoryBudget[] {
  return [
    { id: 'bud-housing', userId, category: 'Housing', monthlyLimit: 1500 },
    { id: 'bud-groceries', userId, category: 'Groceries', monthlyLimit: 450 },
    { id: 'bud-dining', userId, category: 'Dining', monthlyLimit: 250 },
    { id: 'bud-transport', userId, category: 'Transport', monthlyLimit: 180 },
    { id: 'bud-utilities', userId, category: 'Utilities', monthlyLimit: 150 },
    { id: 'bud-subscriptions', userId, category: 'Subscriptions', monthlyLimit: 80 },
    { id: 'bud-shopping', userId, category: 'Shopping', monthlyLimit: 200 },
  ];
}

// Local Demo Persistence
export function loadDemoWorkspace(): WorkspaceSnapshot {
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as WorkspaceSnapshot;
      if (parsed && parsed.profile) return parsed;
    }
  } catch {
    // Fall back to fresh sample data
  }
  const fresh = buildSampleDataset('demo-user', 'Alex');
  try {
    saveDemoWorkspace(fresh);
  } catch {
    // Allow initial sample read even if storage is restricted
  }
  return fresh;
}

export function saveDemoWorkspace(snapshot: WorkspaceSnapshot): void {
  if (typeof localStorage === 'undefined') {
    throw new Error('Browser storage (localStorage) is unavailable. Sign in with Google to save changes.');
  }
  try {
    const serialized = JSON.stringify(snapshot);
    localStorage.setItem(DEMO_STORAGE_KEY, serialized);
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Unable to write to browser storage';
    throw new Error(`Could not save to browser storage: ${detail}`);
  }
}

export function resetDemoWorkspace(empty = false): WorkspaceSnapshot {
  if (empty) {
    const uid = 'demo-user';
    const blank: WorkspaceSnapshot = {
      profile: createEmptyProfile(uid, 'Alex'),
      incomes: [],
      expenses: [],
      budgets: defaultCategoryBudgets(uid),
      goals: [],
      threads: [],
      messagesByThread: {},
      notifications: [],
    };
    saveDemoWorkspace(blank);
    return blank;
  }
  const fresh = buildSampleDataset('demo-user', 'Alex');
  saveDemoWorkspace(fresh);
  return fresh;
}

// Firestore Cloud Persistence
export async function loadFirestoreWorkspace(userId: string, fallbackName: string): Promise<WorkspaceSnapshot> {
  assertVerifiedFirestoreUser(userId);
  if (!isValidSafeId(userId)) {
    throw new Error('Invalid user account identifier.');
  }
  const userDocPath = `users/${userId}`;
  let profile: UserProfile | null = null;

  try {
    let snap;
    try {
      snap = await getDoc(doc(db, 'users', userId));
    } catch (firstErr) {
      const firstMsg = firstErr instanceof Error ? firstErr.message.toLowerCase() : '';
      if (firstMsg.includes('offline') || firstMsg.includes('unavailable')) {
        await enableNetwork(db).catch(() => {});
        await new Promise((r) => setTimeout(r, 800));
        snap = await getDoc(doc(db, 'users', userId));
      } else {
        throw firstErr;
      }
    }
    if (snap.exists()) {
      const d = snap.data();
      profile = {
        userId,
        displayName: String(d.displayName || fallbackName),
        currency: (d.currency as UserProfile['currency']) || 'USD',
        primaryGoal: String(d.primaryGoal || ''),
        onboardingComplete: Boolean(d.onboardingComplete),
        onboardingStep: (d.onboardingStep as OnboardingStepId) || 'goals',
        completedSections: Array.isArray(d.completedSections) ? d.completedSections : [],
        estimatedMonthlyIncome: Number(d.estimatedMonthlyIncome || 0),
        overallMonthlyBudget: Number(d.overallMonthlyBudget || 0),
        savingsTargetAmount: Number(d.savingsTargetAmount || 0),
        theme: d.theme === 'dark' ? 'dark' : 'light',
        notifBudget: d.notifBudget !== false,
        notifGoals: d.notifGoals !== false,
        notifLimits: d.notifLimits !== false,
        notifSummary: d.notifSummary !== false,
      };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userDocPath);
  }

  if (!profile) {
    profile = createEmptyProfile(userId, fallbackName);
    await saveUserProfile(profile, true);
    const starterBudgets = defaultCategoryBudgets(userId);
    for (const b of starterBudgets) {
      await upsertCategoryBudget(b, true);
    }
    return {
      profile,
      incomes: [],
      expenses: [],
      budgets: starterBudgets,
      goals: [],
      threads: [],
      messagesByThread: {},
      notifications: [],
    };
  }

  const [incomesSnap, expensesSnap, budgetsSnap, goalsSnap, threadsSnap, notifsSnap] = await Promise.all([
    getDocs(query(collection(db, `users/${userId}/incomes`), where('userId', '==', userId), limit(150))).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, `users/${userId}/incomes`)
    ),
    getDocs(query(collection(db, `users/${userId}/expenses`), where('userId', '==', userId), limit(300))).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, `users/${userId}/expenses`)
    ),
    getDocs(query(collection(db, `users/${userId}/budgets`), where('userId', '==', userId), limit(50))).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, `users/${userId}/budgets`)
    ),
    getDocs(query(collection(db, `users/${userId}/goals`), where('userId', '==', userId), limit(50))).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, `users/${userId}/goals`)
    ),
    getDocs(query(collection(db, `users/${userId}/conversations`), where('userId', '==', userId), limit(50))).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, `users/${userId}/conversations`)
    ),
    getDocs(query(collection(db, `users/${userId}/notifications`), where('userId', '==', userId), limit(50))).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, `users/${userId}/notifications`)
    ),
  ]);

  const incomes: IncomeEntry[] = incomesSnap.docs.map((d) => {
    const v = d.data();
    return {
      id: v.id,
      userId,
      amount: Number(v.amount),
      source: v.source,
      frequency: v.frequency,
      date: v.date,
      description: v.description || '',
      provenance: v.provenance === 'estimate' ? 'estimate' : 'actual',
    };
  });

  const expenses: ExpenseEntry[] = expensesSnap.docs
    .map((d) => {
      const v = d.data();
      return {
        id: v.id,
        userId,
        amount: Number(v.amount),
        category: v.category,
        date: v.date,
        description: v.description,
        source: v.source || 'manual',
        provenance: v.provenance === 'estimate' ? 'estimate' : 'actual',
        isRecurring: Boolean(v.isRecurring),
      } as ExpenseEntry;
    })
    .sort((a, b) => b.date.localeCompare(a.date));

  const budgets: CategoryBudget[] = budgetsSnap.docs.map((d) => {
    const v = d.data();
    return {
      id: v.id,
      userId,
      category: v.category,
      monthlyLimit: Number(v.monthlyLimit),
    };
  });

  const goals: SavingsGoal[] = goalsSnap.docs.map((d) => {
    const v = d.data();
    return {
      id: v.id,
      userId,
      title: v.title,
      targetAmount: Number(v.targetAmount),
      savedAmount: Number(v.savedAmount),
      targetDate: v.targetDate || '',
    };
  });

  const threads: ConversationThread[] = threadsSnap.docs
    .map((d) => {
      const v = d.data();
      return {
        id: v.id,
        userId,
        title: v.title,
        summary: v.summary || '',
        messageCount: Number(v.messageCount || 0),
        updatedAtMs: tsToMs(v.updatedAt),
      };
    })
    .sort((a, b) => b.updatedAtMs - a.updatedAtMs);

  const notifications: AppNotification[] = notifsSnap.docs
    .map((d) => {
      const v = d.data();
      return {
        id: v.id,
        userId,
        type: v.type,
        title: v.title,
        body: v.body,
        targetScreen: v.targetScreen,
        targetFilter: v.targetFilter || '',
        isRead: Boolean(v.isRead),
        createdAtMs: tsToMs(v.createdAt),
      } as AppNotification;
    })
    .sort((a, b) => b.createdAtMs - a.createdAtMs);

  const messagesByThread: Record<string, ChatMessage[]> = {};
  if (threads.length > 0) {
    const firstThread = threads[0];
    messagesByThread[firstThread.id] = await loadThreadMessages(userId, firstThread.id);
  }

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

export async function loadThreadMessages(userId: string, threadId: string): Promise<ChatMessage[]> {
  assertVerifiedFirestoreUser(userId);
  if (!isValidSafeId(userId) || !isValidSafeId(threadId)) {
    throw new Error('Invalid conversation thread identifier.');
  }
  const path = `users/${userId}/conversations/${threadId}/messages`;
  try {
    const snap = await getDocs(
      query(
        collection(db, path),
        where('userId', '==', userId),
        where('threadId', '==', threadId),
        limit(120)
      )
    );
    return snap.docs
      .map((d) => {
        const v = d.data();
        return {
          id: v.id,
          userId,
          threadId,
          role: v.role,
          content: v.content,
          expression: v.expression || 'calm',
          actionType: v.actionType || 'none',
          actionLabel: v.actionLabel || '',
          actionAmount: Number(v.actionAmount || 0),
          actionCategory: v.actionCategory || '',
          actionDescription: v.actionDescription || '',
          actionApplied: Boolean(v.actionApplied),
          createdAtMs: tsToMs(v.createdAt),
        } as ChatMessage;
      })
      .sort((a, b) => a.createdAtMs - b.createdAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveUserProfile(profile: UserProfile, isCreate = false): Promise<void> {
  assertVerifiedFirestoreUser(profile.userId);
  if (!isValidSafeId(profile.userId)) {
    throw new Error('Invalid user profile identifier.');
  }
  const path = `users/${profile.userId}`;
  const validSections = profile.completedSections.filter((s) =>
    ['goals', 'income', 'bills', 'statement', 'savings'].includes(s)
  ).slice(0, 6);

  const basePayload = {
    displayName: clampStr(profile.displayName, 80, 'Friend'),
    currency: profile.currency,
    primaryGoal: clampStr(profile.primaryGoal, 80, ''),
    onboardingComplete: Boolean(profile.onboardingComplete),
    onboardingStep: profile.onboardingStep,
    completedSections: validSections,
    estimatedMonthlyIncome: clampNum(profile.estimatedMonthlyIncome, 0),
    overallMonthlyBudget: clampNum(profile.overallMonthlyBudget, 0),
    savingsTargetAmount: clampNum(profile.savingsTargetAmount, 0),
    theme: profile.theme,
    notifBudget: Boolean(profile.notifBudget),
    notifGoals: Boolean(profile.notifGoals),
    notifLimits: Boolean(profile.notifLimits),
    notifSummary: Boolean(profile.notifSummary),
    updatedAt: serverTimestamp(),
  };

  try {
    if (isCreate) {
      await setDoc(doc(db, 'users', profile.userId), {
        userId: profile.userId,
        ...basePayload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'users', profile.userId), basePayload);
    }
  } catch (err) {
    handleFirestoreError(err, isCreate ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export function assertVerifiedFirestoreUser(
  expectedUserId: string,
  currentUser: { uid: string; emailVerified: boolean } | null = auth.currentUser
): void {
  if (!currentUser) {
    throw new Error('Your sign-in session is missing or expired. Please sign in again to save.');
  }
  if (currentUser.uid !== expectedUserId) {
    throw new Error('Signed-in account does not match this workspace. Please sign in again.');
  }
  if (!currentUser.emailVerified) {
    throw new Error('Your account email is not verified yet. Please verify your email or use the Sample Profile.');
  }
}

export async function upsertIncomeEntry(entry: IncomeEntry, isNew: boolean): Promise<void> {
  assertVerifiedFirestoreUser(entry.userId);
  if (!isValidSafeId(entry.id) || !isValidSafeId(entry.userId)) {
    throw new Error('Invalid record identifier for income entry.');
  }
  const amount = clampNum(entry.amount, 0);
  if (amount <= 0 || amount > 100000000) {
    throw new Error('Income amount must be greater than 0.');
  }
  const normalizedDate = isValidIsoDate(entry.date) ? entry.date.trim() : todayIsoDate();
  const path = `users/${entry.userId}/incomes/${entry.id}`;
  const fields = {
    amount,
    source: clampStr(entry.source, 60, 'Salary'),
    frequency: entry.frequency,
    date: clampStr(normalizedDate, 20, todayIsoDate()),
    description: clampStr(entry.description, 160, ''),
    provenance: entry.provenance,
    updatedAt: serverTimestamp(),
  };
  try {
    if (isNew) {
      await setDoc(doc(db, path), {
        id: entry.id,
        userId: entry.userId,
        ...fields,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, path), fields);
    }
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteIncomeEntry(userId: string, incomeId: string): Promise<void> {
  assertVerifiedFirestoreUser(userId);
  if (!isValidSafeId(userId) || !isValidSafeId(incomeId)) {
    throw new Error('Invalid record identifier for income entry.');
  }
  const path = `users/${userId}/incomes/${incomeId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function upsertExpenseEntry(entry: ExpenseEntry, isNew: boolean): Promise<void> {
  assertVerifiedFirestoreUser(entry.userId);
  if (!isValidSafeId(entry.id) || !isValidSafeId(entry.userId)) {
    throw new Error('Invalid record identifier for expense entry.');
  }
  const amount = clampNum(entry.amount, 0);
  if (amount <= 0 || amount > 100000000) {
    throw new Error('Expense amount must be greater than 0.');
  }
  const description = entry.description.trim();
  if (!description || description.length > 160) {
    throw new Error('Expense description is required (max 160 characters).');
  }
  const normalizedDate = isValidIsoDate(entry.date) ? entry.date.trim() : todayIsoDate();
  const path = `users/${entry.userId}/expenses/${entry.id}`;
  const fields = {
    amount,
    category: clampStr(entry.category, 40, 'Other'),
    date: clampStr(normalizedDate, 20, todayIsoDate()),
    description: clampStr(description, 160, 'Expense'),
    source: entry.source,
    provenance: entry.provenance,
    isRecurring: Boolean(entry.isRecurring),
    updatedAt: serverTimestamp(),
  };
  try {
    if (isNew) {
      await setDoc(doc(db, path), {
        id: entry.id,
        userId: entry.userId,
        ...fields,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, path), fields);
    }
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteExpenseEntry(userId: string, expenseId: string): Promise<void> {
  assertVerifiedFirestoreUser(userId);
  if (!isValidSafeId(userId) || !isValidSafeId(expenseId)) {
    throw new Error('Invalid record identifier for expense entry.');
  }
  const path = `users/${userId}/expenses/${expenseId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function upsertCategoryBudget(budget: CategoryBudget, isNew: boolean): Promise<void> {
  assertVerifiedFirestoreUser(budget.userId);
  if (!isValidSafeId(budget.id) || !isValidSafeId(budget.userId)) {
    throw new Error('Invalid record identifier for category budget.');
  }
  const monthlyLimit = clampNum(budget.monthlyLimit, 0);
  if (monthlyLimit < 0 || monthlyLimit > 100000000) {
    throw new Error('Budget limit must be between 0 and 100,000,000.');
  }
  const path = `users/${budget.userId}/budgets/${budget.id}`;
  const fields = {
    category: clampStr(budget.category, 40, 'Other'),
    monthlyLimit,
    updatedAt: serverTimestamp(),
  };
  try {
    if (isNew) {
      await setDoc(doc(db, path), {
        id: budget.id,
        userId: budget.userId,
        ...fields,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, path), fields);
    }
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function upsertSavingsGoal(goal: SavingsGoal, isNew: boolean): Promise<void> {
  assertVerifiedFirestoreUser(goal.userId);
  if (!isValidSafeId(goal.id) || !isValidSafeId(goal.userId)) {
    throw new Error('Invalid record identifier for savings goal.');
  }
  const title = goal.title.trim();
  if (!title || title.length > 80) {
    throw new Error('Goal title is required (max 80 characters).');
  }
  const targetAmount = clampNum(goal.targetAmount, 0);
  if (targetAmount < 1 || targetAmount > 100000000) {
    throw new Error('Goal target amount must be at least 1.');
  }
  const savedAmount = clampNum(goal.savedAmount, 0);
  const path = `users/${goal.userId}/goals/${goal.id}`;
  const fields = {
    title: clampStr(title, 80, 'Savings Goal'),
    targetAmount,
    savedAmount,
    targetDate: clampStr(goal.targetDate, 20, ''),
    updatedAt: serverTimestamp(),
  };
  try {
    if (isNew) {
      await setDoc(doc(db, path), {
        id: goal.id,
        userId: goal.userId,
        ...fields,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, path), fields);
    }
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteSavingsGoal(userId: string, goalId: string): Promise<void> {
  assertVerifiedFirestoreUser(userId);
  if (!isValidSafeId(userId) || !isValidSafeId(goalId)) {
    throw new Error('Invalid record identifier for savings goal.');
  }
  const path = `users/${userId}/goals/${goalId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function upsertConversationThread(thread: ConversationThread, isNew: boolean): Promise<void> {
  assertVerifiedFirestoreUser(thread.userId);
  if (!isValidSafeId(thread.id) || !isValidSafeId(thread.userId)) {
    throw new Error('Invalid identifier for conversation thread.');
  }
  const path = `users/${thread.userId}/conversations/${thread.id}`;
  const fields = {
    title: clampStr(thread.title, 120, 'Chat with Nemo'),
    summary: clampStr(thread.summary, 400, ''),
    messageCount: clampNum(thread.messageCount, 0, 10000),
    updatedAt: serverTimestamp(),
  };
  try {
    if (isNew) {
      await setDoc(doc(db, path), {
        id: thread.id,
        userId: thread.userId,
        ...fields,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, path), fields);
    }
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function addChatMessageDoc(msg: ChatMessage): Promise<void> {
  assertVerifiedFirestoreUser(msg.userId);
  if (!isValidSafeId(msg.userId) || !isValidSafeId(msg.threadId) || !isValidSafeId(msg.id)) {
    throw new Error('Invalid identifier for chat message.');
  }
  const path = `users/${msg.userId}/conversations/${msg.threadId}/messages/${msg.id}`;
  try {
    await setDoc(doc(db, path), {
      id: msg.id,
      userId: msg.userId,
      threadId: msg.threadId,
      role: msg.role,
      content: clampStr(msg.content, 4000, '...'),
      expression: clampStr(msg.expression, 30, 'calm'),
      actionType: clampStr(msg.actionType, 30, 'none'),
      actionLabel: clampStr(msg.actionLabel, 80, ''),
      actionAmount: clampNum(msg.actionAmount, 0),
      actionCategory: clampStr(msg.actionCategory, 40, ''),
      actionDescription: clampStr(msg.actionDescription, 160, ''),
      actionApplied: Boolean(msg.actionApplied),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function markChatMessageActionApplied(
  userId: string,
  threadId: string,
  messageId: string
): Promise<void> {
  assertVerifiedFirestoreUser(userId);
  if (!isValidSafeId(userId) || !isValidSafeId(threadId) || !isValidSafeId(messageId)) {
    throw new Error('Invalid identifier for chat message action.');
  }
  const path = `users/${userId}/conversations/${threadId}/messages/${messageId}`;
  try {
    await updateDoc(doc(db, path), { actionApplied: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteConversationThread(userId: string, threadId: string): Promise<void> {
  assertVerifiedFirestoreUser(userId);
  if (!isValidSafeId(userId) || !isValidSafeId(threadId)) {
    throw new Error('Invalid identifier for conversation thread.');
  }
  const messagesPath = `users/${userId}/conversations/${threadId}/messages`;
  try {
    const msgs = await getDocs(
      query(collection(db, messagesPath), where('userId', '==', userId), where('threadId', '==', threadId), limit(150))
    );
    const batch = writeBatch(db);
    msgs.docs.forEach((m) => batch.delete(m.ref));
    batch.delete(doc(db, `users/${userId}/conversations/${threadId}`));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${userId}/conversations/${threadId}`);
  }
}

export async function createNotificationDoc(notif: AppNotification): Promise<void> {
  assertVerifiedFirestoreUser(notif.userId);
  if (!isValidSafeId(notif.userId) || !isValidSafeId(notif.id)) {
    throw new Error('Invalid identifier for notification.');
  }
  const path = `users/${notif.userId}/notifications/${notif.id}`;
  try {
    await setDoc(doc(db, path), {
      id: notif.id,
      userId: notif.userId,
      type: notif.type,
      title: clampStr(notif.title, 100, 'Nemo Reminder'),
      body: clampStr(notif.body, 280, ''),
      targetScreen: notif.targetScreen,
      targetFilter: clampStr(notif.targetFilter, 60, ''),
      isRead: Boolean(notif.isRead),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function markNotificationReadDoc(userId: string, notifId: string): Promise<void> {
  assertVerifiedFirestoreUser(userId);
  if (!isValidSafeId(userId) || !isValidSafeId(notifId)) {
    throw new Error('Invalid identifier for notification.');
  }
  const path = `users/${userId}/notifications/${notifId}`;
  try {
    await updateDoc(doc(db, path), { isRead: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteNotificationDoc(userId: string, notifId: string): Promise<void> {
  assertVerifiedFirestoreUser(userId);
  if (!isValidSafeId(userId) || !isValidSafeId(notifId)) {
    throw new Error('Invalid identifier for notification.');
  }
  const path = `users/${userId}/notifications/${notifId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
