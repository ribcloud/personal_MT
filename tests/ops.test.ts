import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  OPS_SCHEMA_VERSION,
  buildSnapshotMergeOp,
  project,
  sortOps,
  type DataOp,
  type OpType,
} from '../src/lib/ops';

let counter = 0;

function op(
  deviceId: string,
  lamport: number,
  type: OpType,
  payload: Record<string, any>,
  opId?: string,
  actorProfileId: string | null = 'user-1',
  actorRole: 'admin' | 'member' = 'member'
): DataOp {
  counter += 1;
  return {
    opId: opId ?? `${deviceId}-op-${counter}`,
    deviceId,
    lamport,
    clientTs: 1_700_000_000_000 + counter,
    schemaVersion: OPS_SCHEMA_VERSION,
    type,
    payload,
    source: 'web',
    actorProfileId,
    actorRole,
  };
}

function baseline(
  collections: Record<string, unknown[]>,
  deviceId = 'seed',
  opId = 'baseline'
): DataOp {
  return buildSnapshotMergeOp({
    opId,
    deviceId,
    clientTs: 1_600_000_000_000,
    lamport: 0,
    collections,
  });
}

function wallet(id: string, name: string, currentBalance: number) {
  return {
    id,
    name,
    currentBalance,
    profileId: 'user-1',
    isDeleted: false,
    updatedAt: 1,
    source: 'web',
  };
}

function expense(id: string, amount: number, walletId: string | null, extra: Record<string, any> = {}) {
  return {
    id,
    description: extra.description ?? `Gasto ${id}`,
    amount,
    category: extra.category ?? 'Alimentação',
    timestamp: 1_700_000_000_000,
    profileId: 'user-1',
    walletId,
    isDeleted: false,
    updatedAt: 1,
    source: 'web',
    ...extra,
  };
}

function income(id: string, amount: number, walletId: string | null, extra: Record<string, any> = {}) {
  return {
    id,
    description: extra.description ?? `Ganho ${id}`,
    amount,
    category: extra.category ?? 'Salário',
    timestamp: 1_700_000_000_000,
    profileId: 'user-1',
    walletId,
    isDeleted: false,
    updatedAt: 1,
    source: 'web',
    ...extra,
  };
}

function shuffled<T>(items: T[], seed: number): T[] {
  const copy = [...items];
  let state = seed;
  for (let i = copy.length - 1; i > 0; i -= 1) {
    state = (state * 1103515245 + 12345) & 0x7fffffff;
    const j = state % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

test('projection is deterministic regardless of arrival order and dedupes retries', () => {
  const ops: DataOp[] = [
    baseline({ wallets: [wallet('w1', 'Carteira', 1000)] }),
    op('dev-a', 1, 'expense.create', { entity: expense('e1', 100, 'w1') }),
    op('dev-b', 1, 'income.create', { entity: income('i1', 250, 'w1') }),
    op('dev-a', 2, 'wallet.create', { wallet: wallet('w2', 'Poupança', 0) }),
    op('dev-b', 2, 'transfer', {
      expense: expense('t-out', 50, 'w1', { category: 'Transferência', isTransfer: true, description: 'Transf. saída para Poupança' }),
      income: income('t-in', 50, 'w2', { category: 'Transferência', isTransfer: true, description: 'Transf. entrada de Carteira' }),
    }),
  ];

  const reference = project(ops);
  const withDuplicates = project([...ops, ops[1], ops[3]]);

  assert.deepEqual(withDuplicates, reference);
  for (const seed of [1, 2, 3, 7, 42]) {
    assert.deepEqual(project(shuffled([...ops, ...ops], seed)), reference, `seed ${seed}`);
  }

  assert.equal(reference.wallets.find((w) => w.id === 'w1')?.currentBalance, 1100);
  assert.equal(reference.wallets.find((w) => w.id === 'w2')?.currentBalance, 50);
  assert.equal(reference.expenses.length, 2);
  assert.equal(reference.incomes.length, 2);
});

test('two offline devices writing on the same wallet never overwrite each other', () => {
  // Device A records an expense offline; device B records an income offline.
  // Both started from the same 1000 MT baseline.
  const ops: DataOp[] = [
    baseline({ wallets: [wallet('w1', 'Conta', 1000)] }),
    op('device-a', 1, 'expense.create', { entity: expense('a-exp', 100, 'w1') }),
    op('device-b', 1, 'income.create', { entity: income('b-inc', 200, 'w1') }),
  ];

  for (const order of [ops, [...ops].reverse(), shuffled(ops, 9)]) {
    const state = project(order);
    assert.equal(state.wallets[0].currentBalance, 1100);
    assert.ok(state.expenses.some((item) => item.id === 'a-exp'));
    assert.ok(state.incomes.some((item) => item.id === 'b-inc'));
  }
});

test('concurrent edits of the same expense converge to one winner and a matching balance', () => {
  const base = baseline({ wallets: [wallet('w1', 'Conta', 1000)] });
  const create = op('device-a', 1, 'expense.create', { entity: expense('e1', 100, 'w1') });
  const editA = op('device-a', 2, 'expense.update', { id: 'e1', patch: { amount: 150 } });
  const editB = op('device-b', 2, 'expense.update', { id: 'e1', patch: { amount: 200 } });

  const ops = [base, create, editA, editB];
  for (const order of [ops, [base, create, editB, editA], shuffled(ops, 5)]) {
    const state = project(order);
    // Equal lamport -> device-b wins the tie-break.
    assert.equal(state.expenses.find((item) => item.id === 'e1')?.amount, 200);
    assert.equal(state.wallets[0].currentBalance, 800);
  }
});

test('deleting a transaction reverts the wallet once and retries are idempotent', () => {
  const base = baseline({ wallets: [wallet('w1', 'Conta', 1000)] });
  const create = op('device-a', 1, 'expense.create', { entity: expense('e1', 150, 'w1'), });
  const remove = op('device-a', 2, 'expense.delete', { id: 'e1' }, 'delete-e1');

  const state = project([base, create, remove, remove]);
  assert.equal(state.wallets[0].currentBalance, 1000);
  assert.equal(state.expenses.find((item) => item.id === 'e1')?.isDeleted, true);

  // A late duplicate delete op with a different opId must not revert twice.
  const lateDelete = op('device-b', 3, 'expense.delete', { id: 'e1' });
  const state2 = project([base, create, remove, lateDelete]);
  assert.equal(state2.wallets[0].currentBalance, 1000);
});

test('deleting an income removes money from the wallet, editing moves the impact between wallets', () => {
  const base = baseline({
    wallets: [wallet('w1', 'A', 500), wallet('w2', 'B', 100)],
  });
  const inc = op('device-a', 1, 'income.create', { entity: income('i1', 80, 'w1') });
  const move = op('device-a', 2, 'income.update', { id: 'i1', patch: { walletId: 'w2', amount: 60 } });
  const state = project([base, inc, move]);
  assert.equal(state.wallets.find((w) => w.id === 'w1')?.currentBalance, 500);
  assert.equal(state.wallets.find((w) => w.id === 'w2')?.currentBalance, 160);

  const remove = op('device-a', 3, 'income.delete', { id: 'i1' });
  const afterDelete = project([base, inc, move, remove]);
  assert.equal(afterDelete.wallets.find((w) => w.id === 'w2')?.currentBalance, 100);
});

test('transfer moves funds and creates the two mirror transactions', () => {
  const base = baseline({
    wallets: [wallet('w1', 'Origem', 500), wallet('w2', 'Destino', 100)],
  });
  const transfer = op('device-a', 1, 'transfer', {
    expense: expense('t-out', 120, 'w1', {
      category: 'Transferência',
      isTransfer: true,
      description: 'Transf. saída para Destino',
    }),
    income: income('t-in', 120, 'w2', {
      category: 'Transferência',
      isTransfer: true,
      description: 'Transf. entrada de Origem',
    }),
  });

  const state = project([base, transfer]);
  assert.equal(state.wallets.find((w) => w.id === 'w1')?.currentBalance, 380);
  assert.equal(state.wallets.find((w) => w.id === 'w2')?.currentBalance, 220);
  const out = state.expenses.find((item) => item.id === 't-out');
  const inn = state.incomes.find((item) => item.id === 't-in');
  assert.equal(out?.isTransfer, true);
  assert.equal(inn?.isTransfer, true);
  assert.equal(out?.category, 'Transferência');
});

test('debt amortization updates the debt, wallet and injects the history expense', () => {
  const base = baseline({ wallets: [wallet('w1', 'Conta', 500)] });
  const debt = op('device-a', 1, 'debt.create', {
    debt: {
      id: 'd1',
      title: 'Empréstimo',
      totalAmount: 1000,
      paidAmount: 0,
      dueDateMillis: 1_800_000_000_000,
      isCompleted: false,
      profileId: 'user-1',
      isDeleted: false,
      updatedAt: 1,
    },
  });
  const amortize = op('device-a', 2, 'debt.amortize', {
    debtId: 'd1',
    title: 'Empréstimo',
    amount: 200,
    walletId: 'w1',
    expenseId: 'exp-1',
    profileId: 'user-1',
    timestamp: 1_700_000_000_100,
  });

  const state = project([base, debt, amortize]);
  const d = state.debts.find((item) => item.id === 'd1');
  assert.equal(d?.paidAmount, 200);
  assert.equal(d?.isCompleted, false);
  assert.equal(state.wallets[0].currentBalance, 300);
  const history = state.expenses.find((item) => item.id === 'exp-1');
  assert.equal(history?.description, 'Amortização de Dívida: Empréstimo');
  assert.equal(history?.amount, 200);
  assert.equal(history?.walletId, 'w1');
  assert.equal(history?.category, 'Outros');

  const finish = op('device-a', 3, 'debt.amortize', {
    debtId: 'd1',
    title: 'Empréstimo',
    amount: 900,
    walletId: null,
    expenseId: 'exp-2',
    profileId: 'user-1',
  });
  const state2 = project([base, debt, amortize, finish]);
  assert.equal(state2.debts[0].paidAmount, 1100);
  assert.equal(state2.debts[0].isCompleted, true);
  assert.equal(state2.wallets[0].currentBalance, 300);
});

test('money debts can be created, linked, unlinked and settled without a wallet', () => {
  for (const direction of ['owe', 'owed']) {
    const base = baseline({ wallets: [wallet('w1', 'Conta', 500)] });
    const create = op('device-a', 1, 'debt.create', {
      debt: { id: 'd1', title: 'Teste', kind: 'money', direction, totalAmount: 100, paidAmount: 0 },
    });
    const link = op('device-a', 2, 'debt.update', { id: 'd1', patch: { walletId: 'w1' } });
    const rename = op('device-a', 3, 'debt.update', { id: 'd1', patch: { title: 'Novo' } });
    const unlink = op('device-a', 4, 'debt.update', { id: 'd1', patch: { walletId: '' } });
    const settle = op('device-a', 5, 'debt.amortize', { debtId: 'd1', amount: 100, expenseId: 'tx' });

    const linked = project([base, create, link, rename]);
    assert.equal(linked.debts[0].walletId, 'w1');
    assert.equal(linked.wallets[0].currentBalance, direction === 'owe' ? 600 : 400);
    for (const ops of [[base, create], [base, create, link, rename, unlink]]) {
      const state = project([...ops, settle]);
      assert.equal(state.debts[0].walletId, null);
      assert.equal(state.debts[0].paidAmount, 100);
      assert.equal(state.debts[0].isCompleted, true);
      assert.equal(state.wallets[0].currentBalance, 500);
      assert.equal(state.incomes.length + state.expenses.length, 0);
    }
    const paid = project([base, create, link, settle]);
    assert.equal(paid.wallets[0].currentBalance, linked.wallets[0].currentBalance);
    assert.equal(paid.debts[0].isCompleted, true);
  }
});

test('payable debt credits the linked wallet and adjusts on update/pay/delete', () => {
  const base = baseline({ wallets: [wallet('w1', 'Conta', 500)] });
  const create = op('device-a', 1, 'debt.create', {
    debt: {
      id: 'd-pay',
      title: 'Empréstimo',
      totalAmount: 1000,
      paidAmount: 100,
      dueDateMillis: 1_800_000_000_000,
      isCompleted: false,
      profileId: 'user-1',
      direction: 'owe',
      walletId: 'w1',
      isDeleted: false,
      updatedAt: 1,
    },
  });
  let state = project([base, create]);
  assert.equal(state.wallets[0].currentBalance, 1400); // 500 + (1000 - 100)
  assert.equal(state.debts.find((d) => d.id === 'd-pay')?.direction, 'owe');
  assert.equal(state.debts.find((d) => d.id === 'd-pay')?.walletId, 'w1');
  assert.equal(state.incomes.length, 1);
  const opening = state.incomes[0];
  assert.equal(opening.amount, 900);
  assert.equal(opening.walletId, 'w1');
  assert.equal(opening.description, 'Empréstimo recebido: Empréstimo');
  assert.equal(opening.profileId, state.debts[0].profileId);

  const update = op('device-a', 2, 'debt.update', { id: 'd-pay', patch: { totalAmount: 1200 } });
  state = project([base, create, update]);
  assert.equal(state.wallets[0].currentBalance, 1600);

  const pay = op('device-a', 3, 'debt.amortize', {
    debtId: 'd-pay',
    title: 'Empréstimo',
    amount: 300,
    walletId: 'w1',
    expenseId: 'exp-pay',
    profileId: 'user-1',
  });
  state = project([base, create, update, pay]);
  assert.equal(state.wallets[0].currentBalance, 1300);
  assert.equal(state.debts.find((d) => d.id === 'd-pay')?.paidAmount, 400);
  assert.equal(state.incomes.length, 1);
  assert.equal(state.incomes[0].timestamp, opening.timestamp);
  assert.equal(state.incomes[0].amount, 1100);
  const restore = op('device-b', 4, 'snapshot.merge', { collections: state });
  const restored = project([restore, restore]);
  assert.equal(restored.incomes.length, 1);
  assert.equal(restored.incomes[0].amount, 1100);
  assert.equal(restored.wallets[0].currentBalance, 1300);
  assert.equal(state.expenses.find((e) => e.id === 'exp-pay')?.description, 'Amortização de Dívida: Empréstimo');
  assert.equal(state.expenses.find((e) => e.id === 'exp-pay')?.walletId, 'w1');

  const del = op('device-a', 4, 'debt.delete', { id: 'd-pay' });
  state = project([base, create, update, pay, del]);
  assert.equal(state.wallets[0].currentBalance, 500);
  assert.equal(state.debts.find((d) => d.id === 'd-pay')?.isDeleted, true);
  assert.equal(state.incomes.length, 0);
});

test('receivable money debt debits the wallet on create and credits on receive', () => {
  const base = baseline({ wallets: [wallet('w1', 'Conta', 500), wallet('w2', 'Poupança', 100)] });
  const create = op('device-a', 1, 'debt.create', {
    debt: {
      id: 'd-rec',
      title: 'Empréstimo João',
      totalAmount: 800,
      paidAmount: 0,
      dueDateMillis: 1_800_000_000_000,
      isCompleted: false,
      profileId: 'user-1',
      direction: 'owed',
      kind: 'money',
      walletId: 'w1',
      isDeleted: false,
      updatedAt: 1,
    },
  });
  let state = project([base, create]);
  assert.equal(state.wallets.find((w) => w.id === 'w1')?.currentBalance, -300);
  assert.equal(state.wallets.find((w) => w.id === 'w2')?.currentBalance, 100);
  assert.equal(state.debts.find((d) => d.id === 'd-rec')?.direction, 'owed');
  assert.equal(state.debts.find((d) => d.id === 'd-rec')?.kind, 'money');
  assert.equal(state.debts.find((d) => d.id === 'd-rec')?.walletId, 'w1');

  assert.equal(state.expenses.length, 1);
  assert.equal(state.expenses[0].id, 'loan-out:d-rec');
  assert.equal(state.expenses[0].walletId, 'w1');
  assert.equal(state.expenses[0].amount, 800);
  const issuedAt = state.expenses[0].timestamp;
  const receive = op('device-a', 2, 'debt.amortize', {
    debtId: 'd-rec',
    title: 'Empréstimo João',
    amount: 250,
    walletId: 'w2',
    expenseId: 'inc-rec',
    profileId: 'user-1',
    timestamp: 1_700_000_000_900,
  });
  state = project([base, create, receive]);
  assert.equal(state.wallets.find((w) => w.id === 'w2')?.currentBalance, 350);
  assert.equal(state.wallets.find((w) => w.id === 'w1')?.currentBalance, -300);
  assert.equal(state.debts.find((d) => d.id === 'd-rec')?.paidAmount, 250);
  assert.equal(state.expenses.length, 1);
  assert.equal(state.expenses[0].timestamp, issuedAt);
  assert.equal(state.incomes[0].amount - state.expenses[0].amount, -550);
  const received = state.incomes.find((i) => i.id === 'inc-rec');
  assert.equal(received?.description, 'Recebimento de Dívida: Empréstimo João');
  assert.equal(received?.amount, 250);
  assert.equal(received?.walletId, 'w2');

  const edit = op('device-a', 3, 'debt.update', { id: 'd-rec', patch: { totalAmount: 900 } });
  const edited = project([base, create, receive, edit]);
  assert.equal(edited.expenses.length, 1);
  assert.equal(edited.expenses[0].amount, 900);
  assert.equal(edited.expenses[0].timestamp, issuedAt);
  assert.equal(edited.wallets.find((w) => w.id === 'w1')?.currentBalance, -400);

  const del = op('device-a', 3, 'debt.delete', { id: 'd-rec' });
  state = project([base, create, receive, del]);
  assert.equal(state.expenses.length, 0);
  assert.equal(state.wallets.find((w) => w.id === 'w1')?.currentBalance, 250);
  assert.equal(state.wallets.find((w) => w.id === 'w2')?.currentBalance, 350);
});

test('legacy receivable debt without wallet keeps wallet untouched', () => {
  const base = baseline({ wallets: [wallet('w1', 'Conta', 500)] });
  const create = op('device-a', 1, 'debt.create', {
    debt: {
      id: 'd-legacy',
      title: 'Antigo',
      totalAmount: 400,
      paidAmount: 0,
      dueDateMillis: 1_800_000_000_000,
      isCompleted: false,
      profileId: 'user-1',
      direction: 'owed',
      isDeleted: false,
      updatedAt: 1,
    },
  });
  let state = project([base, create]);
  assert.equal(state.wallets[0].currentBalance, 500);
  assert.equal(state.debts.find((d) => d.id === 'd-legacy')?.walletId, null);

  const receive = op('device-a', 2, 'debt.amortize', {
    debtId: 'd-legacy',
    title: 'Antigo',
    amount: 100,
    walletId: 'w1',
    expenseId: 'inc-legacy',
    profileId: 'user-1',
  });
  state = project([base, create, receive]);
  assert.equal(state.wallets[0].currentBalance, 600);
  assert.equal(state.debts.find((d) => d.id === 'd-legacy')?.paidAmount, 100);
});

test('payable product debt does not touch wallet until paid', () => {
  const base = baseline({ wallets: [wallet('w1', 'Conta', 500), wallet('w2', 'Poupança', 100)] });
  const create = op('device-a', 1, 'debt.create', {
    debt: {
      id: 'd-prod',
      title: 'Sacos de arroz',
      totalAmount: 600,
      paidAmount: 0,
      dueDateMillis: 1_800_000_000_000,
      isCompleted: false,
      profileId: 'user-1',
      direction: 'owe',
      kind: 'product',
      walletId: 'w1',
      isDeleted: false,
      updatedAt: 1,
    },
  });
  let state = project([base, create]);
  assert.equal(state.wallets.find((w) => w.id === 'w1')?.currentBalance, 500);
  assert.equal(state.wallets.find((w) => w.id === 'w2')?.currentBalance, 100);
  assert.equal(state.debts.find((d) => d.id === 'd-prod')?.kind, 'product');
  assert.equal(state.debts.find((d) => d.id === 'd-prod')?.walletId, null);

  const update = op('device-a', 2, 'debt.update', { id: 'd-prod', patch: { totalAmount: 700 } });
  state = project([base, create, update]);
  assert.equal(state.wallets.find((w) => w.id === 'w1')?.currentBalance, 500);

  const pay = op('device-a', 3, 'debt.amortize', {
    debtId: 'd-prod',
    title: 'Sacos de arroz',
    amount: 200,
    walletId: 'w2',
    expenseId: 'exp-prod',
    profileId: 'user-1',
  });
  state = project([base, create, update, pay]);
  assert.equal(state.wallets.find((w) => w.id === 'w2')?.currentBalance, -100);
  assert.equal(state.wallets.find((w) => w.id === 'w1')?.currentBalance, 500);
  assert.equal(state.debts.find((d) => d.id === 'd-prod')?.paidAmount, 200);
  assert.equal(state.expenses.find((e) => e.id === 'exp-prod')?.description, 'Amortização de Dívida: Sacos de arroz');

  const finish = op('device-a', 4, 'debt.amortize', {
    debtId: 'd-prod',
    title: 'Sacos de arroz',
    amount: 500,
    walletId: 'w1',
    expenseId: 'exp-prod-2',
    profileId: 'user-1',
  });
  state = project([base, create, update, pay, finish]);
  assert.equal(state.wallets.find((w) => w.id === 'w1')?.currentBalance, 0);
  assert.equal(state.debts.find((d) => d.id === 'd-prod')?.isCompleted, true);

  const del = op('device-a', 5, 'debt.delete', { id: 'd-prod' });
  state = project([base, create, update, pay, finish, del]);
  assert.equal(state.wallets.find((w) => w.id === 'w1')?.currentBalance, 0);
  assert.equal(state.debts.find((d) => d.id === 'd-prod')?.isDeleted, true);
});

test('receivable product debt credits wallet when received', () => {
  const base = baseline({ wallets: [wallet('w1', 'Conta', 500)] });
  const create = op('device-a', 1, 'debt.create', {
    debt: {
      id: 'd-prod-rec',
      title: 'Produto vendido',
      totalAmount: 300,
      paidAmount: 0,
      dueDateMillis: 1_800_000_000_000,
      isCompleted: false,
      profileId: 'user-1',
      direction: 'owed',
      kind: 'product',
      isDeleted: false,
      updatedAt: 1,
    },
  });
  let state = project([base, create]);
  assert.equal(state.wallets[0].currentBalance, 500);
  assert.equal(state.debts.find((d) => d.id === 'd-prod-rec')?.kind, 'product');
  assert.equal(state.debts.find((d) => d.id === 'd-prod-rec')?.walletId, null);

  const receive = op('device-a', 2, 'debt.amortize', {
    debtId: 'd-prod-rec',
    title: 'Produto vendido',
    amount: 300,
    walletId: 'w1',
    expenseId: 'inc-prod',
    profileId: 'user-1',
  });
  state = project([base, create, receive]);
  assert.equal(state.wallets[0].currentBalance, 800);
  assert.equal(state.debts.find((d) => d.id === 'd-prod-rec')?.isCompleted, true);
  assert.equal(state.incomes.find((i) => i.id === 'inc-prod')?.description, 'Recebimento de Dívida: Produto vendido');

  const del = op('device-a', 3, 'debt.delete', { id: 'd-prod-rec' });
  state = project([base, create, receive, del]);
  assert.equal(state.wallets[0].currentBalance, 800);
});

test('goal deposit updates the goal, wallet and injects the history expense', () => {
  const base = baseline({ wallets: [wallet('w1', 'Conta', 400)] });
  const goal = op('device-a', 1, 'goal.create', {
    goal: {
      id: 'g1',
      title: 'Fundo',
      targetAmount: 1000,
      currentAmount: 100,
      deadlineMillis: 1_800_000_000_000,
      profileId: 'user-1',
      isDeleted: false,
      updatedAt: 1,
    },
  });
  const deposit = op('device-a', 2, 'goal.deposit', {
    goalId: 'g1',
    title: 'Fundo',
    amount: 150,
    walletId: 'w1',
    expenseId: 'exp-1',
    profileId: 'user-1',
    timestamp: 1_700_000_000_200,
  });

  const state = project([base, goal, deposit]);
  assert.equal(state.goals[0].currentAmount, 250);
  assert.equal(state.wallets[0].currentBalance, 250);
  const history = state.expenses.find((item) => item.id === 'exp-1');
  assert.equal(history?.description, 'Depósito para Objetivo: Fundo');
  assert.equal(history?.amount, 150);
});

test('a baseline snapshot keeps legacy balances and does not re-apply historical transactions', () => {
  const seed = baseline({
    wallets: [wallet('w1', 'Conta', 900)],
    expenses: [expense('old-exp', 100, 'w1')],
    incomes: [income('old-inc', 50, null)],
  });

  const state = project([seed]);
  assert.equal(state.wallets[0].currentBalance, 900);
  assert.equal(state.expenses.length, 1);

  const next = op('device-a', 1, 'expense.create', { entity: expense('new-exp', 25, 'w1') });
  const state2 = project([seed, next]);
  assert.equal(state2.wallets[0].currentBalance, 875);
});

test('soft delete keeps tombstones for wallets, debts, goals, recurrents and budgets', () => {
  const base = baseline({
    wallets: [wallet('w1', 'A', 10)],
    debts: [{ id: 'd1', title: 'D', totalAmount: 10, paidAmount: 0, dueDateMillis: 1, isCompleted: false, profileId: 'u', isDeleted: false }],
    goals: [{ id: 'g1', title: 'G', targetAmount: 10, currentAmount: 0, deadlineMillis: 1, profileId: 'u', isDeleted: false }],
    recurrents: [{ id: 'r1', description: 'R', amount: 5, category: 'Casa', isExpense: true, recurrenceType: 'Mensal', profileId: 'u', isDeleted: false }],
    budgets: [{ id: 'b1', category: 'Casa', limitAmount: 100, profileId: 'u', isDeleted: false }],
  });
  const ops = [
    base,
    op('device-a', 1, 'wallet.delete', { id: 'w1' }),
    op('device-a', 2, 'debt.delete', { id: 'd1' }),
    op('device-a', 3, 'goal.delete', { id: 'g1' }),
    op('device-a', 4, 'recurring.delete', { id: 'r1' }),
    op('device-a', 5, 'budget.delete', { id: 'b1' }),
  ];

  const state = project(ops);
  assert.equal(state.wallets[0].isDeleted, true);
  assert.equal(state.debts[0].isDeleted, true);
  assert.equal(state.goals[0].isDeleted, true);
  assert.equal(state.recurrents[0].isDeleted, true);
  assert.equal(state.budgets[0].isDeleted, true);
});

test('system.reset clears earlier ops and later ops still apply', () => {
  const ops: DataOp[] = [
    baseline({ wallets: [wallet('w1', 'Conta', 1000)], expenses: [expense('e1', 10, 'w1')] }),
    op('device-a', 1, 'expense.create', { entity: expense('e2', 20, 'w1') }),
    op('device-b', 2, 'system.reset', {}),
    op('device-b', 3, 'wallet.create', { wallet: wallet('w-new', 'Nova', 50) }),
    op('device-b', 4, 'expense.create', { entity: expense('e-new', 5, 'w-new') }),
  ];

  const state = project(ops);
  assert.equal(state.wallets.length, 1);
  assert.equal(state.wallets[0].id, 'w-new');
  assert.equal(state.wallets[0].currentBalance, 45);
  assert.equal(state.expenses.length, 1);
  assert.equal(state.expenses[0].id, 'e-new');
});

test('snapshot.merge accepts objects with numeric keys (Firebase sparse arrays)', () => {
  const seed = buildSnapshotMergeOp({
    opId: 'seed-sparse',
    deviceId: 'seed',
    clientTs: 1,
    collections: {
      wallets: { 0: wallet('w1', 'A', 100), 2: wallet('w2', 'B', 50) },
    },
  });
  const state = project([seed]);
  assert.equal(state.wallets.length, 2);
});

test('sortOps orders by lamport, deviceId and opId and ignores malformed entries', () => {
  const a = op('b-device', 1, 'wallet.delete', { id: 'x' }, 'z');
  const b = op('a-device', 1, 'wallet.delete', { id: 'x' }, 'y');
  const c = op('a-device', 0, 'wallet.delete', { id: 'x' }, 'w');
  const sorted = sortOps([a, b, c, null as unknown as DataOp, { ...a }]);
  assert.deepEqual(
    sorted.map((item) => item.opId),
    ['w', 'y', 'z']
  );
});

test('unknown op types are ignored without breaking the projection', () => {
  const future = op('device-a', 1, 'future.unknown' as OpType, { anything: true });
  const state = project([
    baseline({ wallets: [wallet('w1', 'A', 100)] }),
    future,
  ]);
  assert.equal(state.wallets[0].currentBalance, 100);
});

test('only the authoring profile can edit or delete a transaction with a projection origin', () => {
  const base = baseline({ wallets: [wallet('w1', 'Conta', 1000)] });
  const create = op('device-a', 1, 'expense.create', { entity: expense('e1', 100, 'w1') });
  const foreignEdit = op(
    'device-b',
    2,
    'expense.update',
    { id: 'e1', patch: { amount: 900 } },
    undefined,
    'user-2'
  );
  const foreignDelete = op(
    'device-b',
    3,
    'expense.delete',
    { id: 'e1' },
    undefined,
    'user-2'
  );
  const state = project([base, create, foreignEdit, foreignDelete]);
  assert.equal(state.expenses.find((item) => item.id === 'e1')?.amount, 100);
  assert.equal(state.expenses.find((item) => item.id === 'e1')?.isDeleted, false);
  assert.equal(state.wallets[0].currentBalance, 900);
});

test('transaction edits and deletes expire after the 1 hour window', () => {
  const base = baseline({ wallets: [wallet('w1', 'Conta', 1000)] });
  const create = op('device-a', 1, 'expense.create', { entity: expense('e1', 100, 'w1') });
  const inWindow = {
    ...op('device-a', 2, 'expense.update', { id: 'e1', patch: { amount: 120 } }),
    clientTs: create.clientTs + 60 * 60 * 1000,
  };
  const afterWindow = {
    ...op('device-a', 3, 'expense.update', { id: 'e1', patch: { amount: 500 } }),
    clientTs: create.clientTs + 60 * 60 * 1000 + 1,
  };
  const lateDelete = {
    ...op('device-a', 4, 'expense.delete', { id: 'e1' }),
    clientTs: create.clientTs + 2 * 60 * 60 * 1000,
  };
  const state = project([base, create, inWindow, afterWindow, lateDelete]);
  const item = state.expenses.find((entry) => entry.id === 'e1');
  assert.equal(item?.amount, 120);
  assert.equal(item?.isDeleted, false);
  assert.equal(state.wallets[0].currentBalance, 880);
});

test('transfers cannot be edited or deleted by members, even their author within the window', () => {
  const base = baseline({
    wallets: [wallet('w1', 'Origem', 500), wallet('w2', 'Destino', 100)],
  });
  const transfer = op('device-a', 1, 'transfer', {
    expense: expense('t-out', 120, 'w1', {
      category: 'Transferência',
      isTransfer: true,
    }),
    income: income('t-in', 120, 'w2', {
      category: 'Transferência',
      isTransfer: true,
    }),
  });
  const edit = op('device-a', 2, 'expense.update', { id: 't-out', patch: { amount: 10 } });
  const remove = op('device-a', 3, 'expense.delete', { id: 't-out' });
  const removeIncome = op('device-a', 4, 'income.delete', { id: 't-in' });
  const state = project([base, transfer, edit, remove, removeIncome]);
  assert.equal(state.expenses.find((item) => item.id === 't-out')?.amount, 120);
  assert.equal(state.expenses.find((item) => item.id === 't-out')?.isDeleted, false);
  assert.equal(state.incomes.find((item) => item.id === 't-in')?.isDeleted, false);
  assert.equal(state.wallets.find((w) => w.id === 'w1')?.currentBalance, 380);
  assert.equal(state.wallets.find((w) => w.id === 'w2')?.currentBalance, 220);
});

test('snapshot.merge records editable origins only when actorProfileId is present', () => {
  const seed = baseline({
    wallets: [wallet('w1', 'Conta', 1000)],
    expenses: [expense('legacy', 100, 'w1')],
  });
  const editLegacy = op('device-a', 1, 'expense.update', {
    id: 'legacy',
    patch: { amount: 400 },
  });
  const legacyState = project([seed, editLegacy]);
  assert.equal(legacyState.expenses.find((item) => item.id === 'legacy')?.amount, 100);

  const ownedSeed: DataOp = {
    ...baseline(
      { wallets: [wallet('w1', 'Conta', 1000)], expenses: [expense('imported', 100, 'w1')] },
      'admin-device',
      'owned-seed'
    ),
    clientTs: 1_700_000_000_000,
    actorProfileId: 'admin-profile',
  };
  const foreignEdit = op(
    'device-a',
    1,
    'expense.update',
    { id: 'imported', patch: { amount: 400 } },
    undefined,
    'user-2'
  );
  const adminEdit = op(
    'device-b',
    2,
    'expense.update',
    { id: 'imported', patch: { amount: 250 } },
    undefined,
    'admin-profile'
  );
  const ownedState = project([ownedSeed, foreignEdit, adminEdit]);
  assert.equal(ownedState.expenses.find((item) => item.id === 'imported')?.amount, 250);
});

test('only admin ops can edit or delete transfers, regardless of author or age', () => {
  const base = baseline({
    wallets: [wallet('w1', 'Origem', 500), wallet('w2', 'Destino', 100)],
  });
  const transfer = op('device-m', 1, 'transfer', {
    expense: expense('t-out', 120, 'w1', {
      category: 'Transferência',
      isTransfer: true,
    }),
    income: income('t-in', 120, 'w2', {
      category: 'Transferência',
      isTransfer: true,
    }),
  });
  const lateTs = transfer.clientTs + 5 * 60 * 60 * 1000;
  const adminEdit: DataOp = {
    ...op(
      'device-admin',
      2,
      'expense.update',
      { id: 't-out', patch: { amount: 200 } },
      undefined,
      'admin-profile',
      'admin'
    ),
    clientTs: lateTs,
  };
  const adminDelete: DataOp = {
    ...op(
      'device-admin',
      3,
      'income.delete',
      { id: 't-in' },
      undefined,
      'admin-profile',
      'admin'
    ),
    clientTs: lateTs + 1,
  };

  const memberState = project([base, transfer, adminEdit, adminDelete].map((item) =>
    item.opId === adminEdit.opId || item.opId === adminDelete.opId
      ? { ...item, actorRole: 'member' as const }
      : item
  ));
  assert.equal(memberState.expenses.find((e) => e.id === 't-out')?.amount, 120);
  assert.equal(memberState.incomes.find((i) => i.id === 't-in')?.isDeleted, false);

  const edited = project([base, transfer, adminEdit]);
  assert.equal(edited.expenses[0].amount, 200);
  assert.equal(edited.incomes[0].amount, 200);
  assert.deepEqual(edited.wallets.map(w => w.currentBalance), [300, 300]);
  const adminState = project([base, transfer, adminEdit, adminDelete]);
  assert.equal(adminState.expenses[0].isDeleted, true);
  assert.equal(adminState.incomes[0].isDeleted, true);
  assert.deepEqual(adminState.wallets.map(w => w.currentBalance), [500, 100]);

  const legacy = project([base, transfer, adminEdit, adminDelete].map(o => ({ ...o, schemaVersion: 2 })));
  assert.deepEqual(legacy.wallets.map(w => w.currentBalance), [300, 100]);
});

test('transfer edits through income preserve wallets, date and pair on retries', () => {
  const base = baseline({ wallets: [wallet('a', 'A', 1000), wallet('b', 'B', 500)] });
  const transfer = op('m', 1, 'transfer', {
    expense: expense('out', 200, 'a', { isTransfer: true }),
    income: income('in', 200, 'b', { isTransfer: true }),
  });
  transfer.schemaVersion = 2;
  const edit = op('a', 2, 'income.update', {
    id: 'in', patch: { amount: 250, walletId: 'a', timestamp: 123 },
  }, undefined, 'admin', 'admin');
  const remove = op('a', 3, 'expense.delete', { id: 'out' }, undefined, 'admin', 'admin');
  const state = project([edit, base, transfer, edit]);
  assert.deepEqual(state.wallets.map(w => w.currentBalance), [750, 750]);
  assert.equal(state.incomes[0].walletId, 'b');
  assert.equal(state.expenses[0].timestamp, 123);
  const retry = project([base, transfer, edit, remove, { ...edit, lamport: 4, opId: 'stale' }]);
  assert.deepEqual(retry.wallets.map(w => w.currentBalance), [1000, 500]);
  assert.ok(retry.incomes[0].isDeleted && retry.expenses[0].isDeleted);
});

test('correcting repayments and receipts reopens debt and preserves loan and unrelated instalments', () => {
  for (const direction of ['owed', 'owe']) {
    const base = baseline({ wallets: [wallet('a', 'A', 1000), wallet('b', 'B', 500)] });
    const create = op('m', 1, 'debt.create', {
      debt: { id: 'd', totalAmount: 200, paidAmount: 0, direction, walletId: 'a' },
    });
    const first = op('m', 2, 'debt.amortize', { debtId: 'd', amount: 120 });
    const final = op('m', 3, 'debt.amortize', { debtId: 'd', amount: 80, walletId: 'b', expenseId: 'p' });
    const history = [base, create, first, final].map(o => ({ ...o, schemaVersion: 2 }));
    assert.equal(project(history).debts[0].isCompleted, true);
    const received = direction === 'owed';
    const edit = op('m', 4, received ? 'income.update' : 'expense.update', { id: 'p', patch: { amount: 50 } });
    const remove = op('m', 5, received ? 'income.delete' : 'expense.delete', { id: 'p' });
    const edited = project([...history, edit]);
    assert.equal(edited.debts[0].paidAmount, 170);
    assert.equal(edited.debts[0].isCompleted, false);
    assert.deepEqual(edited.wallets.map(w => w.currentBalance), received ? [800, 550] : [1200, 450]);
    assert.equal((received ? edited.expenses : edited.incomes)[0].amount, 200);
    const reversed = project([...history, edit, remove, { ...remove, opId: 'again' }]);
    assert.equal(reversed.debts[0].paidAmount, 120);
    assert.equal(reversed.wallets[1].currentBalance, 500);
    const forbidden = project([...history, { ...remove, actorProfileId: 'other' }]);
    assert.equal(forbidden.debts[0].paidAmount, 200);
    const expired = project([...history, { ...remove, clientTs: final.clientTs + 3600001 }]);
    assert.equal(expired.debts[0].paidAmount, 200);
  }
});

test('a second deletion and late repayment cannot debit a deleted debt again', () => {
  const base = baseline({ wallets: [wallet('a', 'A', 1000)] });
  const state = project([base,
    op('m', 1, 'debt.create', { debt: { id: 'd', totalAmount: 200, walletId: 'a' } }),
    op('m', 2, 'debt.delete', { id: 'd' }),
    op('pc', 3, 'debt.delete', { id: 'd' }),
    op('pc', 4, 'debt.amortize', { debtId: 'd', walletId: 'a', amount: 50, expenseId: 'late' }),
  ]);
  assert.equal(state.expenses.length, 0);
  assert.equal(state.wallets[0].currentBalance, 1000);
});

test('goal deposit edits and reversals also update saved amount', () => {
  const history = [
    baseline({ wallets: [wallet('a', 'A', 1000)] }),
    op('m', 1, 'goal.create', { goal: { id: 'g', currentAmount: 20 } }),
    op('m', 2, 'goal.deposit', { goalId: 'g', walletId: 'a', amount: 100, expenseId: 'p' }),
    op('m', 3, 'expense.update', { id: 'p', patch: { amount: 25 } }),
  ];
  assert.equal(project(history).goals[0].currentAmount, 45);
  const removed = project([...history, op('m', 4, 'expense.delete', { id: 'p' })]);
  assert.equal(removed.goals[0].currentAmount, 20);
  assert.equal(removed.wallets[0].currentBalance, 1000);
});

test('an admin op does not bypass ownership or the 1h window for normal transactions', () => {
  const base = baseline({ wallets: [wallet('w1', 'Conta', 1000)] });
  const create = op('device-a', 1, 'expense.create', { entity: expense('e1', 100, 'w1') });
  const adminForeignEdit: DataOp = {
    ...op(
      'device-admin',
      2,
      'expense.update',
      { id: 'e1', patch: { amount: 900 } },
      undefined,
      'admin-profile',
      'admin'
    ),
    clientTs: create.clientTs + 10,
  };
  const adminOwnLateEdit: DataOp = {
    ...op(
      'device-admin',
      3,
      'expense.update',
      { id: 'e1', patch: { amount: 900 } },
      undefined,
      'admin-profile',
      'admin'
    ),
    clientTs: create.clientTs + 2 * 60 * 60 * 1000,
  };
  const state = project([base, create, adminForeignEdit, adminOwnLateEdit]);
  assert.equal(state.expenses.find((e) => e.id === 'e1')?.amount, 100);
});

test('attribution is forced to the op actor and edit patches cannot change owner or transfer flag', () => {
  const base = baseline({ wallets: [wallet('w1', 'Conta', 1000)] });
  const create = op(
    'device-b',
    1,
    'expense.create',
    { entity: expense('e1', 100, 'w1', { profileId: 'forged-profile' }) },
    undefined,
    'user-2'
  );
  const edit = op(
    'device-b',
    2,
    'expense.update',
    {
      id: 'e1',
      patch: {
        amount: 50,
        profileId: 'forged-profile-2',
        isTransfer: true,
        isDeleted: true,
      },
    },
    undefined,
    'user-2'
  );
  const state = project([base, create, edit]);
  const item = state.expenses.find((entry) => entry.id === 'e1');
  assert.equal(item?.profileId, 'user-2');
  assert.equal(item?.amount, 50);
  assert.equal(item?.isTransfer, undefined);
  assert.equal(item?.isDeleted, false);
  assert.equal(state.wallets[0].currentBalance, 950);
});
