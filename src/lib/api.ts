// Domain commands + export/import helpers. Every mutation is emitted as a
// single immutable operation in `users/{uid}/ops/{opId}`; balances and lists
// are always derived by the projection in `ops.ts`.

import { get, ref } from 'firebase/database';
import { db } from './firebase';
import { filterCollectionsByProfileId, normalizeFirebaseList } from './data-utils';
import { DATA_COLLECTIONS, type DataCollection, type DataOp } from './ops';
import {
  appendOp,
  generateUUID,
  getProjectionState,
  getSyncSession,
  getTransactionOrigin,
  resetRemoteAccount,
  subscribeProjection,
  subscribeSyncStatus,
  subscribeToList,
  type SyncStatus,
} from './sync';
import { checkTransactionMutable } from './family-utils';
import { findDuplicateBudget, normalizeBudgetCategory } from './budget-utils';
import { recurringOccurrenceId } from './recurring-schedule';
import type {
  CategoryBudget,
  Debt,
  DebtKind,
  Expense,
  Goal,
  Income,
  RecurringTransaction,
  Wallet,
} from '../types/index';

export { DATA_COLLECTIONS, generateUUID, subscribeProjection, subscribeSyncStatus, subscribeToList };
export type { DataCollection, DataOp, SyncStatus };

const WEB_SOURCE = 'web' as const;

function now(): number {
  return Date.now();
}

function sessionProfileId(uid: string): string {
  const session = getSyncSession(uid);
  if (!session) throw new Error('Sessão não iniciada. Inicie sessão novamente.');
  return session.profileId;
}

function withoutProfileId<T extends { profileId?: unknown }>(patch: T): Omit<T, 'profileId'> {
  const { profileId: _ignored, ...rest } = patch;
  return rest;
}

async function assertCanMutateTransaction(
  uid: string,
  kind: 'expense' | 'income',
  id: string
): Promise<void> {
  const session = getSyncSession(uid);
  if (!session) throw new Error('Sessão não iniciada. Inicie sessão novamente.');
  const origin = await getTransactionOrigin(uid, kind, id);
  const check = checkTransactionMutable(session.profileId, origin, Date.now(), session.role);
  if (!check.allowed) {
    throw new Error(check.reason ?? 'Não é possível alterar esta transação.');
  }
  if (origin?.type === 'transfer') {
    const state = await getProjectionState(uid);
    const expenses = kind === 'expense';
    const from = state.expenses.find(t => t.id === (expenses ? id : origin.mirrorId) && !t.isDeleted);
    const to = state.incomes.find(t => t.id === (expenses ? origin.mirrorId : id) && !t.isDeleted);
    const active = (walletId?: string | null) => state.wallets.some(w => w.id === walletId && !w.isDeleted);
    if (!from || !to || !active(from.walletId) || !active(to.walletId)) {
      throw new Error('Transferência incompleta. Verifique os dois movimentos e as carteiras.');
    }
  }
}

// ---------------------------------------------------------------------------
// Wallets
// ---------------------------------------------------------------------------

export async function createWallet(
  uid: string,
  input: { id?: string; name: string; currentBalance: number; profileId: string | null }
): Promise<DataOp> {
  const wallet: Wallet = {
    id: input.id ?? generateUUID(),
    name: input.name,
    currentBalance: Number(input.currentBalance) || 0,
    profileId: sessionProfileId(uid),
    isDeleted: false,
    updatedAt: now(),
    source: WEB_SOURCE,
  };
  return appendOp(uid, 'wallet.create', { wallet });
}

export async function deleteWallet(uid: string, id: string): Promise<DataOp> {
  return appendOp(uid, 'wallet.delete', { id });
}

// ---------------------------------------------------------------------------
// Expenses / incomes
// ---------------------------------------------------------------------------

export interface TransactionInput {
  id?: string;
  description: string;
  amount: number;
  category: string;
  timestamp?: number;
  profileId: string | null;
  walletId?: string | null;
}

export type TransactionPatch = Partial<
  Pick<Expense, 'description' | 'amount' | 'category' | 'timestamp' | 'walletId' | 'profileId'>
>;

export async function recordExpense(uid: string, input: TransactionInput): Promise<DataOp> {
  const timestamp = input.timestamp ?? now();
  const entity: Expense = {
    id: input.id ?? generateUUID(),
    description: input.description,
    amount: Number(input.amount) || 0,
    category: input.category,
    timestamp,
    profileId: sessionProfileId(uid),
    walletId: input.walletId || null,
    isDeleted: false,
    updatedAt: timestamp,
    source: WEB_SOURCE,
  };
  return appendOp(uid, 'expense.create', { entity });
}

export async function recordIncome(uid: string, input: TransactionInput): Promise<DataOp> {
  const timestamp = input.timestamp ?? now();
  const entity: Income = {
    id: input.id ?? generateUUID(),
    description: input.description,
    amount: Number(input.amount) || 0,
    category: input.category,
    timestamp,
    profileId: sessionProfileId(uid),
    walletId: input.walletId || null,
    isDeleted: false,
    updatedAt: timestamp,
    source: WEB_SOURCE,
  };
  return appendOp(uid, 'income.create', { entity });
}

function transactionPatch(patch: TransactionPatch) {
  const changes = withoutProfileId(patch);
  // Igual a debt.update, para a remoção da carteira sobreviver à sincronização.
  if (changes.walletId === null) changes.walletId = '';
  return changes;
}

export async function updateExpense(
  uid: string,
  id: string,
  patch: TransactionPatch
): Promise<DataOp> {
  await assertCanMutateTransaction(uid, 'expense', id);
  return appendOp(uid, 'expense.update', { id, patch: transactionPatch(patch) });
}

export async function updateIncome(
  uid: string,
  id: string,
  patch: TransactionPatch
): Promise<DataOp> {
  await assertCanMutateTransaction(uid, 'income', id);
  return appendOp(uid, 'income.update', { id, patch: transactionPatch(patch) });
}

export async function deleteExpense(uid: string, id: string): Promise<DataOp> {
  await assertCanMutateTransaction(uid, 'expense', id);
  return appendOp(uid, 'expense.delete', { id });
}

export async function deleteIncome(uid: string, id: string): Promise<DataOp> {
  await assertCanMutateTransaction(uid, 'income', id);
  return appendOp(uid, 'income.delete', { id });
}

export async function transferBetweenWallets(
  uid: string,
  input: {
    fromWalletId: string;
    toWalletId: string;
    fromWalletName: string;
    toWalletName: string;
    amount: number;
    profileId: string | null;
    timestamp?: number;
    expenseId?: string;
    incomeId?: string;
  }
): Promise<DataOp> {
  const timestamp = input.timestamp ?? now();
  const amount = Number(input.amount) || 0;
  const expense: Expense = {
    id: input.expenseId ?? generateUUID(),
    description: `Transf. saída para ${input.toWalletName}`,
    amount,
    category: 'Transferência',
    timestamp,
    profileId: sessionProfileId(uid),
    walletId: input.fromWalletId,
    isDeleted: false,
    updatedAt: timestamp,
    source: WEB_SOURCE,
    isTransfer: true,
  };
  const income: Income = {
    id: input.incomeId ?? generateUUID(),
    description: `Transf. entrada de ${input.fromWalletName}`,
    amount,
    category: 'Transferência',
    timestamp,
    profileId: sessionProfileId(uid),
    walletId: input.toWalletId,
    isDeleted: false,
    updatedAt: timestamp,
    source: WEB_SOURCE,
    isTransfer: true,
  };
  return appendOp(uid, 'transfer', { expense, income });
}

// ---------------------------------------------------------------------------
// Debts
// ---------------------------------------------------------------------------

export interface DebtInput {
  id?: string;
  title: string;
  totalAmount: number;
  paidAmount: number;
  dueDateMillis: number;
  isCompleted?: boolean;
  profileId: string | null;
  direction?: 'owe' | 'owed';
  kind?: DebtKind;
  walletId?: string | null;
}

export type DebtPatch = Partial<
  Pick<
    Debt,
    'title' | 'totalAmount' | 'paidAmount' | 'dueDateMillis' | 'isCompleted' | 'profileId' | 'direction' | 'walletId'
  >
>;

export async function createDebt(uid: string, input: DebtInput): Promise<DataOp> {
  const direction = input.direction === 'owed' ? 'owed' : 'owe';
  const kind: DebtKind = input.kind === 'product' ? 'product' : 'money';
  const paid = direction === 'owed' || kind === 'product' ? 0 : Number(input.paidAmount) || 0;
  const walletId = kind === 'money' ? input.walletId || null : null;
  const total = Number(input.totalAmount) || 0;
  const debt: Debt = {
    id: input.id ?? generateUUID(),
    title: input.title,
    totalAmount: total,
    paidAmount: paid,
    dueDateMillis: input.dueDateMillis,
    isCompleted: kind === 'money' && direction === 'owe' ? input.isCompleted ?? paid >= total : false,
    profileId: sessionProfileId(uid),
    direction,
    kind,
    walletId,
    isDeleted: false,
    updatedAt: now(),
    source: WEB_SOURCE,
  };
  return appendOp(uid, 'debt.create', { debt });
}

export async function updateDebt(uid: string, id: string, patch: DebtPatch): Promise<DataOp> {
  const changes = withoutProfileId(patch);
  // O RTDB omite campos nulos. A string vazia distingue remover de manter a carteira.
  if (changes.walletId === null) changes.walletId = '';
  return appendOp(uid, 'debt.update', { id, patch: changes });
}

export async function deleteDebt(uid: string, id: string): Promise<DataOp> {
  return appendOp(uid, 'debt.delete', { id });
}

export async function amortizeDebt(
  uid: string,
  input: {
    debtId: string;
    debtTitle: string;
    amount: number;
    walletId?: string | null;
    profileId: string | null;
    expenseId?: string;
    timestamp?: number;
  }
): Promise<DataOp> {
  const timestamp = input.timestamp ?? now();
  const amount = Number(input.amount) || 0;
  return appendOp(uid, 'debt.amortize', {
    debtId: input.debtId,
    title: input.debtTitle,
    amount,
    walletId: input.walletId || null,
    expenseId: input.expenseId ?? generateUUID(),
    profileId: sessionProfileId(uid),
    timestamp,
  });
}

// ---------------------------------------------------------------------------
// Goals
// ---------------------------------------------------------------------------

export interface GoalInput {
  id?: string;
  title: string;
  targetAmount: number;
  currentAmount: number;
  deadlineMillis: number;
  profileId: string | null;
}

export type GoalPatch = Partial<
  Pick<Goal, 'title' | 'targetAmount' | 'currentAmount' | 'deadlineMillis' | 'profileId'>
>;

export async function createGoal(uid: string, input: GoalInput): Promise<DataOp> {
  const goal: Goal = {
    id: input.id ?? generateUUID(),
    title: input.title,
    targetAmount: Number(input.targetAmount) || 0,
    currentAmount: Number(input.currentAmount) || 0,
    deadlineMillis: input.deadlineMillis,
    profileId: sessionProfileId(uid),
    isDeleted: false,
    updatedAt: now(),
    source: WEB_SOURCE,
  };
  return appendOp(uid, 'goal.create', { goal });
}

export async function updateGoal(uid: string, id: string, patch: GoalPatch): Promise<DataOp> {
  return appendOp(uid, 'goal.update', { id, patch: withoutProfileId(patch) });
}

export async function deleteGoal(uid: string, id: string): Promise<DataOp> {
  return appendOp(uid, 'goal.delete', { id });
}

export async function depositToGoal(
  uid: string,
  input: {
    goalId: string;
    goalTitle: string;
    amount: number;
    walletId?: string | null;
    profileId: string | null;
    expenseId?: string;
    timestamp?: number;
  }
): Promise<DataOp> {
  const timestamp = input.timestamp ?? now();
  const amount = Number(input.amount) || 0;
  return appendOp(uid, 'goal.deposit', {
    goalId: input.goalId,
    title: input.goalTitle,
    amount,
    walletId: input.walletId || null,
    expenseId: input.expenseId ?? generateUUID(),
    profileId: sessionProfileId(uid),
    timestamp,
  });
}

// ---------------------------------------------------------------------------
// Recurring transactions
// ---------------------------------------------------------------------------

export interface RecurringInput {
  id?: string;
  description: string;
  amount: number;
  category: string;
  isExpense: boolean;
  recurrenceType: string;
  profileId: string | null;
  walletId?: string | null;
  startDate?: string;
  autoLaunch?: boolean;
}

export type RecurringPatch = Partial<
  Pick<
    RecurringTransaction,
    | 'description'
    | 'amount'
    | 'category'
    | 'isExpense'
    | 'recurrenceType'
    | 'profileId'
    | 'walletId'
    | 'startDate'
    | 'autoLaunch'
    | 'skippedPeriods'
    | 'rescheduledDates'
  >
>;

export async function createRecurring(uid: string, input: RecurringInput): Promise<DataOp> {
  const recurring: RecurringTransaction = {
    id: input.id ?? generateUUID(),
    description: input.description,
    amount: Number(input.amount) || 0,
    category: input.category,
    isExpense: input.isExpense,
    recurrenceType: input.recurrenceType,
    profileId: sessionProfileId(uid),
    walletId: input.walletId || null,
    startDate: input.startDate ?? '',
    autoLaunch: input.autoLaunch === true,
    skippedPeriods: [],
    rescheduledDates: {},
    isDeleted: false,
    updatedAt: now(),
    source: WEB_SOURCE,
  };
  return appendOp(uid, 'recurring.create', { recurring });
}

export async function updateRecurring(
  uid: string,
  id: string,
  patch: RecurringPatch
): Promise<DataOp> {
  return appendOp(uid, 'recurring.update', { id, patch: withoutProfileId(patch) });
}

export async function deleteRecurring(uid: string, id: string): Promise<DataOp> {
  return appendOp(uid, 'recurring.delete', { id });
}

export async function confirmRecurringOccurrence(
  uid: string,
  recurring: RecurringTransaction,
  periodKey: string,
  amount: number,
  walletId: string,
  timestamp: number
): Promise<DataOp> {
  const session = getSyncSession(uid);
  if (!session) throw new Error('Sessão não iniciada. Inicie sessão novamente.');
  if (recurring.profileId && recurring.profileId !== session.profileId) {
    throw new Error('Só o perfil titular do recorrente pode confirmar esta ocorrência.');
  }
  if (!walletId) throw new Error('Escolha a carteira para o lançamento.');
  if (!(Number(amount) > 0)) throw new Error('Indique um valor válido.');
  const transactionId = recurringOccurrenceId(recurring.id, periodKey);
  const entity = {
    id: transactionId,
    description: recurring.description,
    amount: Number(amount),
    category: recurring.category,
    timestamp,
    profileId: session.profileId,
    walletId,
    isDeleted: false,
    updatedAt: timestamp,
    source: WEB_SOURCE,
    recurringId: recurring.id,
    periodKey,
  };
  return appendOp(
    uid,
    recurring.isExpense ? 'expense.create' : 'income.create',
    { entity },
    { opId: transactionId, clientTs: timestamp }
  );
}

export async function skipRecurringOccurrence(
  uid: string,
  recurring: RecurringTransaction,
  periodKey: string
): Promise<DataOp> {
  const skippedPeriods = Array.from(new Set([...(recurring.skippedPeriods ?? []), periodKey]));
  return appendOp(uid, 'recurring.update', {
    id: recurring.id,
    patch: { skippedPeriods },
  });
}

export async function rescheduleRecurringOccurrence(
  uid: string,
  recurring: RecurringTransaction,
  periodKey: string,
  newDate: string
): Promise<DataOp> {
  const rescheduledDates = {
    ...(recurring.rescheduledDates ?? {}),
    [periodKey]: newDate,
  };
  return appendOp(uid, 'recurring.update', {
    id: recurring.id,
    patch: { rescheduledDates },
  });
}

// ---------------------------------------------------------------------------
// Budgets
// ---------------------------------------------------------------------------

export interface BudgetInput {
  id?: string;
  category: string;
  limitAmount: number;
  profileId: string | null;
}

export type BudgetPatch = Partial<Pick<CategoryBudget, 'category' | 'limitAmount' | 'profileId'>>;

export async function createBudget(uid: string, input: BudgetInput): Promise<DataOp> {
  const profileId = sessionProfileId(uid);
  const state = await getProjectionState(uid);
  if (findDuplicateBudget(state.budgets, input.category, profileId)) {
    throw new Error('Já existe um orçamento para esta categoria e perfil.');
  }
  const budget: CategoryBudget = {
    id: input.id ?? generateUUID(),
    category: input.category.trim(),
    limitAmount: Number(input.limitAmount) || 0,
    profileId,
    isDeleted: false,
    updatedAt: now(),
    source: WEB_SOURCE,
  };
  return appendOp(uid, 'budget.create', { budget });
}

export async function updateBudget(uid: string, id: string, patch: BudgetPatch): Promise<DataOp> {
  const state = await getProjectionState(uid);
  const existing = state.budgets.find((budget) => budget.id === id);
  if (existing) {
    const nextCategory = patch.category ?? existing.category;
    const nextProfile = patch.profileId ?? existing.profileId;
    if (
      findDuplicateBudget(state.budgets, nextCategory, nextProfile, id) ||
      (normalizeBudgetCategory(nextCategory) !== normalizeBudgetCategory(existing.category) &&
        findDuplicateBudget(state.budgets, nextCategory, existing.profileId, id))
    ) {
      throw new Error('Já existe um orçamento para esta categoria e perfil.');
    }
  }
  return appendOp(uid, 'budget.update', { id, patch: withoutProfileId(patch) });
}

export async function deleteBudget(uid: string, id: string): Promise<DataOp> {
  return appendOp(uid, 'budget.delete', { id });
}

// ---------------------------------------------------------------------------
// Export / import / legacy migration helpers
// ---------------------------------------------------------------------------

export interface UserDataExport {
  version: 1 | 2;
  exportedAt: string;
  collections: Partial<Record<DataCollection, unknown[]>>;
}

export interface LegacyProfile {
  id: string;
  name?: string;
  nickname?: string;
  isDeleted?: boolean;
}

export async function getLegacyProfiles(uid: string): Promise<LegacyProfile[]> {
  const snapshot = await get(ref(db, `users/${uid}/profiles`));
  return normalizeFirebaseList<LegacyProfile>(snapshot.val()).filter(
    (profile) => Boolean(profile?.id) && profile.isDeleted !== true
  );
}

/**
 * Returns a copy of an export containing only records that belong to the
 * given legacy profile. Use `null` for records without a profileId ("Geral").
 */
export function filterUserDataByProfile(
  data: UserDataExport,
  profileId: string | null
): UserDataExport {
  const filtered = filterCollectionsByProfileId(
    data.collections as Record<string, unknown[] | undefined>,
    profileId
  );
  const collections: Partial<Record<DataCollection, unknown[]>> = {};
  for (const path of DATA_COLLECTIONS) {
    collections[path] = filtered[path] ?? [];
  }
  return { ...data, collections };
}

/**
 * Exports the active (non-deleted) finance collections of the signed-in
 * account, refreshing from the server when possible. Legacy `profiles` (PINs)
 * and `remote_commands` are deliberately excluded.
 */
export async function exportUserData(uid: string): Promise<UserDataExport> {
  const state = await getProjectionState(uid, { refreshFromRemote: true });
  const collections: Partial<Record<DataCollection, unknown[]>> = {};
  for (const path of DATA_COLLECTIONS) {
    const items = state[path] as unknown as Array<{ isDeleted?: boolean }>;
    collections[path] = items.filter((item) => !item.isDeleted);
  }
  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    collections,
  };
}

/**
 * Imports a backup file (version 1 or 2) as a single `snapshot.merge` op.
 * Records are merged by id; imported records win over existing ids.
 */
export async function importUserData(
  uid: string,
  raw: unknown,
  options: { rewriteProfileId?: string } = {}
): Promise<number> {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Ficheiro de importação inválido.');
  }

  const root = raw as Record<string, unknown>;
  const source = (
    root.collections && typeof root.collections === 'object' ? root.collections : root
  ) as Record<string, unknown>;

  const collections: Partial<Record<DataCollection, unknown[]>> = {};
  let imported = 0;

  for (const path of DATA_COLLECTIONS) {
    const items = normalizeFirebaseList<Record<string, unknown>>(source[path])
      .filter(
        (item) =>
          item && typeof item === 'object' && typeof (item as { id?: unknown }).id === 'string'
      )
      .map((item) =>
        options.rewriteProfileId ? { ...item, profileId: options.rewriteProfileId } : item
      );
    if (items.length === 0) continue;
    collections[path] = items;
    imported += items.length;
  }

  if (imported === 0) return 0;
  await appendOp(uid, 'snapshot.merge', { collections });
  return imported;
}

export async function resetDatabase(uid: string): Promise<void> {
  await resetRemoteAccount(uid);
}
