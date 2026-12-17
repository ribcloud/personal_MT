// Pure operation-log model (event sourcing) shared by the sync layer and tests.
// Ops are immutable, append-only facts. Every collection and balance is a
// deterministic projection of the full op set, so concurrent offline edits from
// different devices never overwrite each other's whole collections.

import type {
  CategoryBudget,
  Debt,
  Expense,
  Goal,
  Income,
  RecurringTransaction,
  Wallet,
} from '../types/index';

export const OPS_SCHEMA_VERSION = 2;

export const DATA_COLLECTIONS = [
  'expenses',
  'incomes',
  'wallets',
  'debts',
  'goals',
  'recurrents',
  'budgets',
] as const;

export type DataCollection = (typeof DATA_COLLECTIONS)[number];

export interface ProjectionState {
  expenses: Expense[];
  incomes: Income[];
  wallets: Wallet[];
  debts: Debt[];
  goals: Goal[];
  recurrents: RecurringTransaction[];
  budgets: CategoryBudget[];
}

export type OpType =
  | 'snapshot.merge'
  | 'system.reset'
  | 'wallet.create'
  | 'wallet.delete'
  | 'expense.create'
  | 'expense.update'
  | 'expense.delete'
  | 'income.create'
  | 'income.update'
  | 'income.delete'
  | 'transfer'
  | 'debt.create'
  | 'debt.update'
  | 'debt.delete'
  | 'debt.amortize'
  | 'goal.create'
  | 'goal.update'
  | 'goal.delete'
  | 'goal.deposit'
  | 'recurring.create'
  | 'recurring.update'
  | 'recurring.delete'
  | 'budget.create'
  | 'budget.update'
  | 'budget.delete';

export interface DataOp {
  opId: string;
  deviceId: string;
  lamport: number;
  clientTs: number;
  schemaVersion: number;
  type: OpType;
  payload: Record<string, any>;
  source?: string;
}

type Entity = {
  id: string;
  isDeleted?: boolean;
  updatedAt?: number;
  source?: string;
  [key: string]: any;
};

type Maps = Record<DataCollection, Map<string, Entity>>;
type TxKind = 'expense' | 'income';

function isRecord(value: unknown): value is Record<string, any> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function toList<T = unknown>(value: unknown): T[] {
  if (!value) return [];
  if (Array.isArray(value)) return value.filter(Boolean) as T[];
  if (isRecord(value)) return Object.values(value).filter(Boolean) as T[];
  return [];
}

function normalizeEntity(raw: unknown, op: DataOp): Entity | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || raw.id.length === 0) return null;
  return {
    ...raw,
    id: raw.id,
    profileId: raw.profileId ?? null,
    isDeleted: raw.isDeleted === true,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : op.clientTs,
    source: raw.source ?? op.source ?? 'web',
  };
}

export function compareOps(a: DataOp, b: DataOp): number {
  if (a.lamport !== b.lamport) return a.lamport - b.lamport;
  if (a.deviceId !== b.deviceId) return a.deviceId < b.deviceId ? -1 : 1;
  if (a.opId !== b.opId) return a.opId < b.opId ? -1 : 1;
  return 0;
}

/** Deduplicates retries by opId and returns a deterministic total order. */
export function sortOps(ops: DataOp[]): DataOp[] {
  const unique = new Map<string, DataOp>();
  for (const op of ops) {
    if (!op || typeof op.opId !== 'string' || !op.opId) continue;
    if (!unique.has(op.opId)) unique.set(op.opId, op);
  }
  return [...unique.values()].sort(compareOps);
}

function emptyMaps(): Maps {
  return {
    expenses: new Map(),
    incomes: new Map(),
    wallets: new Map(),
    debts: new Map(),
    goals: new Map(),
    recurrents: new Map(),
    budgets: new Map(),
  };
}

function adjustWallet(maps: Maps, walletId: unknown, delta: number): void {
  if (typeof walletId !== 'string' || !walletId) return;
  if (!Number.isFinite(delta) || delta === 0) return;
  const wallet = maps.wallets.get(walletId);
  if (!wallet || wallet.isDeleted) return;
  const current = Number(wallet.currentBalance) || 0;
  maps.wallets.set(walletId, { ...wallet, currentBalance: current + delta });
}

function txDelta(entity: Entity, kind: TxKind): number {
  if (!entity || entity.isDeleted) return 0;
  const amount = Number(entity.amount) || 0;
  return kind === 'expense' ? -amount : amount;
}

function createTx(maps: Maps, kind: TxKind, raw: unknown, op: DataOp): void {
  const collection: DataCollection = kind === 'expense' ? 'expenses' : 'incomes';
  const entity = normalizeEntity(raw, op);
  if (!entity) return;
  const previous = maps[collection].get(entity.id);
  if (previous) adjustWallet(maps, previous.walletId, -txDelta(previous, kind));
  maps[collection].set(entity.id, entity);
  adjustWallet(maps, entity.walletId, txDelta(entity, kind));
}

function updateTx(maps: Maps, kind: TxKind, payload: Record<string, any>, op: DataOp): void {
  const collection: DataCollection = kind === 'expense' ? 'expenses' : 'incomes';
  const id = payload.id;
  if (typeof id !== 'string') return;
  const old = maps[collection].get(id);
  if (!old) return;
  const patch = isRecord(payload.patch) ? payload.patch : {};
  const next = normalizeEntity(
    { ...old, ...patch, id: old.id, updatedAt: op.clientTs, source: op.source ?? 'web' },
    op
  );
  if (!next) return;
  // Delta is computed against the currently projected entity, not against stale
  // values captured by the editing device: concurrent edits still converge to a
  // balance that matches the winning entity.
  adjustWallet(maps, old.walletId, -txDelta(old, kind));
  maps[collection].set(id, next);
  adjustWallet(maps, next.walletId, txDelta(next, kind));
}

function createEntity(maps: Maps, collection: DataCollection, raw: unknown, op: DataOp): void {
  const entity = normalizeEntity(raw, op);
  if (entity) maps[collection].set(entity.id, entity);
}

function updateEntityGeneric(
  maps: Maps,
  collection: DataCollection,
  payload: Record<string, any>,
  op: DataOp
): void {
  const id = payload.id;
  if (typeof id !== 'string') return;
  const old = maps[collection].get(id);
  if (!old) return;
  const patch = isRecord(payload.patch) ? payload.patch : {};
  const next = normalizeEntity(
    { ...old, ...patch, id: old.id, updatedAt: op.clientTs, source: op.source ?? 'web' },
    op
  );
  if (next) maps[collection].set(id, next);
}

function softDelete(
  maps: Maps,
  collection: DataCollection,
  payload: Record<string, any>,
  op: DataOp,
  kind?: TxKind
): void {
  const id = payload.id;
  if (typeof id !== 'string') return;
  const old = maps[collection].get(id);
  if (!old) return;
  if (kind && !old.isDeleted) adjustWallet(maps, old.walletId, -txDelta(old, kind));
  maps[collection].set(id, {
    ...old,
    isDeleted: true,
    updatedAt: op.clientTs,
    source: op.source ?? 'web',
  });
}

function applyOp(maps: Maps, op: DataOp): void {
  const payload = isRecord(op.payload) ? op.payload : {};

  switch (op.type) {
    case 'snapshot.merge': {
      const collections = isRecord(payload.collections) ? payload.collections : {};
      for (const collection of DATA_COLLECTIONS) {
        for (const raw of toList(collections[collection])) {
          const entity = normalizeEntity(raw, op);
          if (entity) maps[collection].set(entity.id, entity);
        }
      }
      return;
    }
    case 'system.reset': {
      for (const collection of DATA_COLLECTIONS) maps[collection].clear();
      return;
    }
    case 'wallet.create':
      createEntity(maps, 'wallets', payload.wallet, op);
      return;
    case 'wallet.delete':
      softDelete(maps, 'wallets', payload, op);
      return;
    case 'expense.create':
      createTx(maps, 'expense', payload.entity, op);
      return;
    case 'income.create':
      createTx(maps, 'income', payload.entity, op);
      return;
    case 'expense.update':
      updateTx(maps, 'expense', payload, op);
      return;
    case 'income.update':
      updateTx(maps, 'income', payload, op);
      return;
    case 'expense.delete':
      softDelete(maps, 'expenses', payload, op, 'expense');
      return;
    case 'income.delete':
      softDelete(maps, 'incomes', payload, op, 'income');
      return;
    case 'transfer': {
      createTx(maps, 'expense', payload.expense, op);
      createTx(maps, 'income', payload.income, op);
      return;
    }
    case 'debt.create':
      createEntity(maps, 'debts', payload.debt, op);
      return;
    case 'debt.update':
      updateEntityGeneric(maps, 'debts', payload, op);
      return;
    case 'debt.delete':
      softDelete(maps, 'debts', payload, op);
      return;
    case 'debt.amortize': {
      const amount = Number(payload.amount) || 0;
      const debtId = typeof payload.debtId === 'string' ? payload.debtId : '';
      if (amount <= 0 || !debtId) return;
      const debt = maps.debts.get(debtId);
      if (debt && !debt.isDeleted) {
        const paid = (Number(debt.paidAmount) || 0) + amount;
        const total = Number(debt.totalAmount) || 0;
        maps.debts.set(debtId, {
          ...debt,
          paidAmount: paid,
          isCompleted: paid >= total,
          updatedAt: op.clientTs,
          source: op.source ?? 'web',
        });
      }
      if (payload.walletId && typeof payload.expenseId === 'string' && payload.expenseId) {
        const title = typeof payload.title === 'string' ? payload.title : (debt?.title ?? '');
        createTx(
          maps,
          'expense',
          {
            id: payload.expenseId,
            description:
              typeof payload.description === 'string'
                ? payload.description
                : `Amortização de Dívida: ${title}`,
            amount,
            category: 'Outros',
            timestamp: typeof payload.timestamp === 'number' ? payload.timestamp : op.clientTs,
            profileId: payload.profileId ?? null,
            walletId: payload.walletId,
            isDeleted: false,
            updatedAt: op.clientTs,
            source: op.source ?? 'web',
          },
          op
        );
      }
      return;
    }
    case 'goal.create':
      createEntity(maps, 'goals', payload.goal, op);
      return;
    case 'goal.update':
      updateEntityGeneric(maps, 'goals', payload, op);
      return;
    case 'goal.delete':
      softDelete(maps, 'goals', payload, op);
      return;
    case 'goal.deposit': {
      const amount = Number(payload.amount) || 0;
      const goalId = typeof payload.goalId === 'string' ? payload.goalId : '';
      if (amount <= 0 || !goalId) return;
      const goal = maps.goals.get(goalId);
      if (goal && !goal.isDeleted) {
        maps.goals.set(goalId, {
          ...goal,
          currentAmount: Math.max(0, (Number(goal.currentAmount) || 0) + amount),
          updatedAt: op.clientTs,
          source: op.source ?? 'web',
        });
      }
      if (payload.walletId && typeof payload.expenseId === 'string' && payload.expenseId) {
        const title = typeof payload.title === 'string' ? payload.title : (goal?.title ?? '');
        createTx(
          maps,
          'expense',
          {
            id: payload.expenseId,
            description:
              typeof payload.description === 'string'
                ? payload.description
                : `Depósito para Objetivo: ${title}`,
            amount,
            category: 'Outros',
            timestamp: typeof payload.timestamp === 'number' ? payload.timestamp : op.clientTs,
            profileId: payload.profileId ?? null,
            walletId: payload.walletId,
            isDeleted: false,
            updatedAt: op.clientTs,
            source: op.source ?? 'web',
          },
          op
        );
      }
      return;
    }
    case 'recurring.create':
      createEntity(maps, 'recurrents', payload.recurring, op);
      return;
    case 'recurring.update':
      updateEntityGeneric(maps, 'recurrents', payload, op);
      return;
    case 'recurring.delete':
      softDelete(maps, 'recurrents', payload, op);
      return;
    case 'budget.create':
      createEntity(maps, 'budgets', payload.budget, op);
      return;
    case 'budget.update':
      updateEntityGeneric(maps, 'budgets', payload, op);
      return;
    case 'budget.delete':
      softDelete(maps, 'budgets', payload, op);
      return;
    default:
      // Unknown future op types are ignored for forward compatibility.
      return;
  }
}

function sortedList(map: Map<string, Entity>): Entity[] {
  return [...map.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export function project(ops: DataOp[]): ProjectionState {
  const maps = emptyMaps();
  for (const op of sortOps(ops)) applyOp(maps, op);
  return {
    expenses: sortedList(maps.expenses) as unknown as Expense[],
    incomes: sortedList(maps.incomes) as unknown as Income[],
    wallets: sortedList(maps.wallets) as unknown as Wallet[],
    debts: sortedList(maps.debts) as unknown as Debt[],
    goals: sortedList(maps.goals) as unknown as Goal[],
    recurrents: sortedList(maps.recurrents) as unknown as RecurringTransaction[],
    budgets: sortedList(maps.budgets) as unknown as CategoryBudget[],
  };
}

export function emptyProjection(): ProjectionState {
  return project([]);
}

export function buildSnapshotMergeOp(input: {
  opId: string;
  deviceId: string;
  clientTs: number;
  lamport?: number;
  collections: Partial<Record<DataCollection, unknown>>;
  source?: string;
}): DataOp {
  const collections: Record<string, unknown[]> = {};
  for (const collection of DATA_COLLECTIONS) {
    collections[collection] = toList(input.collections[collection]);
  }
  return {
    opId: input.opId,
    deviceId: input.deviceId,
    lamport: input.lamport ?? 0,
    clientTs: input.clientTs,
    schemaVersion: OPS_SCHEMA_VERSION,
    type: 'snapshot.merge',
    source: input.source ?? 'web',
    payload: { collections },
  };
}
