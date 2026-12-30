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
import { TRANSACTION_EDIT_WINDOW_MS, type FamilyRole } from './family-utils';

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
  /** Family profile that authored the op (path actor in RTDB). */
  actorProfileId?: string | null;
  /** Role of the author at write time; required for admin-only transfer edits. */
  actorRole?: FamilyRole;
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

interface TxOrigin {
  actorProfileId: string | null;
  createdTs: number;
  isTransfer: boolean;
}
type TxOrigins = Map<string, TxOrigin>;

const TX_COLLECTIONS: DataCollection[] = ['expenses', 'incomes'];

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

function recordOrigin(origins: TxOrigins, id: string, op: DataOp, isTransfer: boolean): void {
  if (!id) return;
  origins.set(id, {
    actorProfileId: op.actorProfileId ?? null,
    createdTs: op.clientTs,
    isTransfer,
  });
}

function canMutateTx(origins: TxOrigins, id: string, op: DataOp): boolean {
  const origin = origins.get(id);
  if (!origin) return false;
  // Transfers are locked for members forever; only an admin op may edit/delete them.
  if (origin.isTransfer) return op.actorRole === 'admin';
  if (!op.actorProfileId || origin.actorProfileId !== op.actorProfileId) return false;
  if (!Number.isFinite(op.clientTs) || !Number.isFinite(origin.createdTs)) return false;
  return op.clientTs - origin.createdTs <= TRANSACTION_EDIT_WINDOW_MS;
}

function withActorProfile(raw: unknown, op: DataOp): unknown {
  if (!isRecord(raw) || !op.actorProfileId) return raw;
  return { ...raw, profileId: op.actorProfileId };
}

function debtDirectionOf(debt: Entity): 'owe' | 'owed' {
  return debt.direction === 'owed' ? 'owed' : 'owe';
}

function debtKindOf(debt: Entity): 'money' | 'product' {
  return debt.kind === 'product' ? 'product' : 'money';
}

/** Efeito líquido na carteira ligada: dinheiro credita em 'owe' e debita em 'owed'. */
function debtWalletEffect(debt: Entity): { walletId: string | null; delta: number } {
  const walletId = typeof debt.walletId === 'string' && debt.walletId ? debt.walletId : null;
  if (!walletId || debtKindOf(debt) === 'product') return { walletId: null, delta: 0 };
  const total = Number(debt.totalAmount) || 0;
  const paid = Number(debt.paidAmount) || 0;
  const remaining = Math.max(0, total - paid);
  return { walletId, delta: debtDirectionOf(debt) === 'owed' ? -remaining : remaining };
}

const LOAN_INCOME_PREFIX = 'loan-in:';
const LOAN_EXPENSE_PREFIX = 'loan-out:';
export const isLoanMovement = (id: string) => id.startsWith(LOAN_INCOME_PREFIX) || id.startsWith(LOAN_EXPENSE_PREFIX);

// A dívida já ajustou a carteira. Este movimento só representa o fluxo no histórico.
function syncLoanMovement(maps: Maps, debt: Entity, previous?: Entity, restoring = false): void {
  const outgoing = debtDirectionOf(debt) === 'owed';
  const id = (outgoing ? LOAN_EXPENSE_PREFIX : LOAN_INCOME_PREFIX) + debt.id;
  const history = outgoing ? maps.expenses : maps.incomes;
  if (outgoing) maps.incomes.delete(LOAN_INCOME_PREFIX + debt.id);
  else maps.expenses.delete(LOAN_EXPENSE_PREFIX + debt.id);
  const { walletId, delta } = debtWalletEffect(debt);
  const entry = history.get(id);
  let amount = Math.abs(delta);
  if (restoring && entry) {
    amount = Number(entry.amount);
  } else if (previous && entry) {
    // As amortizações têm movimentos próprios. Preserve o valor original.
    amount = Number(entry.amount) + (Math.abs(delta) - Math.abs(debtWalletEffect(previous).delta));
  }
  if (!walletId || debt.isDeleted || !(amount > 0)) {
    history.delete(id);
    return;
  }
  history.set(id, {
    id, description: `Empréstimo ${outgoing ? 'concedido' : 'recebido'}: ${debt.title ?? ''}`,
    amount, category: 'Outros', walletId, timestamp: entry?.timestamp ?? debt.updatedAt,
    profileId: debt.profileId, isDeleted: false, updatedAt: debt.updatedAt, source: debt.source,
  });
}

function updateDebtEntity(maps: Maps, payload: Record<string, any>, op: DataOp): void {
  const id = payload.id;
  if (typeof id !== 'string') return;
  const old = maps.debts.get(id);
  if (!old) return;
  const rawPatch = isRecord(payload.patch) ? payload.patch : {};
  const patch: Record<string, any> = {};
  for (const [key, value] of Object.entries(rawPatch)) {
    if (key === 'id' || key === 'profileId' || key === 'isDeleted' || key === 'isTransfer') continue;
    patch[key] = value;
  }
  const next = normalizeEntity(
    {
      ...old,
      ...patch,
      id: old.id,
      profileId: old.profileId ?? null,
      isDeleted: old.isDeleted === true,
      updatedAt: op.clientTs,
      source: op.source ?? 'web',
    },
    op
  );
  if (!next) return;
  next.direction = debtDirectionOf(next);
  next.kind = debtKindOf(next);
  if (next.kind === 'product') next.walletId = null;
  else if (typeof next.walletId !== 'string' || !next.walletId) next.walletId = null;
  const oldEffect = debtWalletEffect(old);
  const newEffect = debtWalletEffect(next);
  if (oldEffect.walletId && oldEffect.walletId === newEffect.walletId) {
    adjustWallet(maps, oldEffect.walletId, newEffect.delta - oldEffect.delta);
  } else {
    if (oldEffect.walletId) adjustWallet(maps, oldEffect.walletId, -oldEffect.delta);
    if (newEffect.walletId) adjustWallet(maps, newEffect.walletId, newEffect.delta);
  }
  maps.debts.set(id, next);
  syncLoanMovement(maps, next, old);
}

function createTx(
  maps: Maps,
  origins: TxOrigins,
  kind: TxKind,
  raw: unknown,
  op: DataOp
): void {
  const collection: DataCollection = kind === 'expense' ? 'expenses' : 'incomes';
  const entity = normalizeEntity(raw, op);
  if (!entity) return;
  const previous = maps[collection].get(entity.id);
  if (previous) adjustWallet(maps, previous.walletId, -txDelta(previous, kind));
  maps[collection].set(entity.id, entity);
  recordOrigin(origins, entity.id, op, entity.isTransfer === true);
  adjustWallet(maps, entity.walletId, txDelta(entity, kind));
}

function updateTx(
  maps: Maps,
  origins: TxOrigins,
  kind: TxKind,
  payload: Record<string, any>,
  op: DataOp
): void {
  const collection: DataCollection = kind === 'expense' ? 'expenses' : 'incomes';
  const id = payload.id;
  if (typeof id !== 'string') return;
  const old = maps[collection].get(id);
  if (!old) return;
  if (isLoanMovement(id)) return;
  if (!canMutateTx(origins, id, op)) return;
  const rawPatch = isRecord(payload.patch) ? payload.patch : {};
  const patch: Record<string, any> = {};
  for (const key of ['description', 'amount', 'category', 'timestamp', 'walletId']) {
    if (Object.prototype.hasOwnProperty.call(rawPatch, key)) patch[key] = rawPatch[key];
  }
  const next = normalizeEntity(
    {
      ...old,
      ...patch,
      id: old.id,
      profileId: old.profileId ?? null,
      isDeleted: old.isDeleted === true,
      updatedAt: op.clientTs,
      source: op.source ?? 'web',
    },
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
  const rawPatch = isRecord(payload.patch) ? payload.patch : {};
  const patch: Record<string, any> = {};
  for (const [key, value] of Object.entries(rawPatch)) {
    if (key === 'id' || key === 'profileId' || key === 'isDeleted' || key === 'isTransfer') continue;
    patch[key] = value;
  }
  const next = normalizeEntity(
    {
      ...old,
      ...patch,
      id: old.id,
      profileId: old.profileId ?? null,
      isDeleted: old.isDeleted === true,
      updatedAt: op.clientTs,
      source: op.source ?? 'web',
    },
    op
  );
  if (next) maps[collection].set(id, next);
}

function softDelete(
  maps: Maps,
  origins: TxOrigins,
  collection: DataCollection,
  payload: Record<string, any>,
  op: DataOp,
  kind?: TxKind
): void {
  const id = payload.id;
  if (typeof id !== 'string') return;
  const old = maps[collection].get(id);
  if (!old) return;
  if (isLoanMovement(id)) return;
  if (kind && !canMutateTx(origins, id, op)) return;
  if (kind && !old.isDeleted) adjustWallet(maps, old.walletId, -txDelta(old, kind));
  maps[collection].set(id, {
    ...old,
    isDeleted: true,
    updatedAt: op.clientTs,
    source: op.source ?? 'web',
  });
}

function applyOp(maps: Maps, origins: TxOrigins, op: DataOp): void {
  const payload = isRecord(op.payload) ? op.payload : {};

  switch (op.type) {
    case 'snapshot.merge': {
      const collections = isRecord(payload.collections) ? payload.collections : {};
      for (const collection of DATA_COLLECTIONS) {
        for (const raw of toList(collections[collection])) {
          const entity = normalizeEntity(raw, op);
          if (!entity) continue;
          maps[collection].set(entity.id, entity);
          if (collection === 'debts') syncLoanMovement(maps, entity, undefined, true);
          if (TX_COLLECTIONS.includes(collection)) {
            origins.delete(entity.id);
            if (op.actorProfileId) {
              recordOrigin(origins, entity.id, op, entity.isTransfer === true);
            }
          }
        }
      }
      return;
    }
    case 'system.reset': {
      for (const collection of DATA_COLLECTIONS) maps[collection].clear();
      origins.clear();
      return;
    }
    case 'wallet.create':
      createEntity(maps, 'wallets', payload.wallet, op);
      return;
    case 'wallet.delete':
      softDelete(maps, origins, 'wallets', payload, op);
      return;
    case 'expense.create':
      createTx(maps, origins, 'expense', withActorProfile(payload.entity, op), op);
      return;
    case 'income.create':
      createTx(maps, origins, 'income', withActorProfile(payload.entity, op), op);
      return;
    case 'expense.update':
      updateTx(maps, origins, 'expense', payload, op);
      return;
    case 'income.update':
      updateTx(maps, origins, 'income', payload, op);
      return;
    case 'expense.delete':
      softDelete(maps, origins, 'expenses', payload, op, 'expense');
      return;
    case 'income.delete':
      softDelete(maps, origins, 'incomes', payload, op, 'income');
      return;
    case 'transfer': {
      createTx(maps, origins, 'expense', withActorProfile(payload.expense, op), op);
      createTx(maps, origins, 'income', withActorProfile(payload.income, op), op);
      return;
    }
    case 'debt.create': {
      const entity = normalizeEntity(withActorProfile(payload.debt, op), op);
      if (!entity) return;
      entity.direction = debtDirectionOf(entity);
      entity.kind = debtKindOf(entity);
      if (entity.kind === 'product') entity.walletId = null;
      else if (typeof entity.walletId !== 'string' || !entity.walletId) entity.walletId = null;
      maps.debts.set(entity.id, entity);
      syncLoanMovement(maps, entity);
      const effect = debtWalletEffect(entity);
      if (effect.walletId) adjustWallet(maps, effect.walletId, effect.delta);
      return;
    }
    case 'debt.update':
      updateDebtEntity(maps, payload, op);
      return;
    case 'debt.delete': {
      const old = typeof payload.id === 'string' ? maps.debts.get(payload.id) : undefined;
      if (!old) return;
      const effect = debtWalletEffect(old);
      if (effect.walletId) adjustWallet(maps, effect.walletId, -effect.delta);
      maps.incomes.delete(LOAN_INCOME_PREFIX + old.id);
      maps.expenses.delete(LOAN_EXPENSE_PREFIX + old.id);
      softDelete(maps, origins, 'debts', payload, op);
      return;
    }
    case 'debt.amortize': {
      const amount = Number(payload.amount) || 0;
      const debtId = typeof payload.debtId === 'string' ? payload.debtId : '';
      if (amount <= 0 || !debtId) return;
      const debt = maps.debts.get(debtId);
      const isReceivable = debt ? debtDirectionOf(debt) === 'owed' : payload.direction === 'owed';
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
        const timestamp = typeof payload.timestamp === 'number' ? payload.timestamp : op.clientTs;
        if (isReceivable) {
          createTx(
            maps,
            origins,
            'income',
            {
              id: payload.expenseId,
              description:
                typeof payload.description === 'string'
                  ? payload.description
                  : `Recebimento de Dívida: ${title}`,
              amount,
              category: 'Outros',
              timestamp,
              profileId: op.actorProfileId ?? payload.profileId ?? null,
              walletId: payload.walletId,
              isDeleted: false,
              updatedAt: op.clientTs,
              source: op.source ?? 'web',
            },
            op
          );
        } else {
          createTx(
            maps,
            origins,
            'expense',
            {
              id: payload.expenseId,
              description:
                typeof payload.description === 'string'
                  ? payload.description
                  : `Amortização de Dívida: ${title}`,
              amount,
              category: 'Outros',
              timestamp,
              profileId: op.actorProfileId ?? payload.profileId ?? null,
              walletId: payload.walletId,
              isDeleted: false,
              updatedAt: op.clientTs,
              source: op.source ?? 'web',
            },
            op
          );
        }
      }
      return;
    }
    case 'goal.create':
      createEntity(maps, 'goals', withActorProfile(payload.goal, op), op);
      return;
    case 'goal.update':
      updateEntityGeneric(maps, 'goals', payload, op);
      return;
    case 'goal.delete':
      softDelete(maps, origins, 'goals', payload, op);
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
          origins,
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
            profileId: op.actorProfileId ?? payload.profileId ?? null,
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
      createEntity(maps, 'recurrents', withActorProfile(payload.recurring, op), op);
      return;
    case 'recurring.update':
      updateEntityGeneric(maps, 'recurrents', payload, op);
      return;
    case 'recurring.delete':
      softDelete(maps, origins, 'recurrents', payload, op);
      return;
    case 'budget.create':
      createEntity(maps, 'budgets', withActorProfile(payload.budget, op), op);
      return;
    case 'budget.update':
      updateEntityGeneric(maps, 'budgets', payload, op);
      return;
    case 'budget.delete':
      softDelete(maps, origins, 'budgets', payload, op);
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
  const origins: TxOrigins = new Map();
  for (const op of sortOps(ops)) applyOp(maps, origins, op);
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
