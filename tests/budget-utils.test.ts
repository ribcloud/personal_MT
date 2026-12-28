import { test } from 'node:test';
import assert from 'node:assert/strict';
import { currentMonthBudgetSpent, findDuplicateBudget } from '../src/lib/budget-utils';
import type { CategoryBudget, Expense } from '../src/types/index';

function expense(partial: Partial<Expense> & { id: string; amount: number; timestamp: number; category: string }): Expense {
  return {
    description: partial.id,
    profileId: 'admin',
    isDeleted: false,
    updatedAt: 1,
    source: 'web',
    ...partial,
  };
}

const now = new Date(2026, 11, 15, 12); // Dec 2026

test('budget spending counts only current month, category and profile, excluding transfers', () => {
  const expenses: Expense[] = [
    expense({ id: 'e1', amount: 100, category: 'Alimentação', timestamp: new Date(2026, 11, 2).getTime(), profileId: 'admin' }),
    expense({ id: 'e2', amount: 50, category: ' alimentação ', timestamp: new Date(2026, 11, 20).getTime(), profileId: 'admin' }),
    expense({ id: 'e3', amount: 70, category: 'Alimentação', timestamp: new Date(2026, 10, 20).getTime(), profileId: 'admin' }),
    expense({ id: 'e4', amount: 80, category: 'Alimentação', timestamp: new Date(2026, 11, 5).getTime(), profileId: 'lu' }),
    expense({ id: 'e5', amount: 90, category: 'Alimentação', timestamp: new Date(2026, 11, 6).getTime(), profileId: 'admin', isTransfer: true }),
    expense({ id: 'e6', amount: 30, category: 'Transporte', timestamp: new Date(2026, 11, 7).getTime(), profileId: 'admin' }),
    expense({ id: 'e7', amount: 20, category: 'Alimentação', timestamp: new Date(2026, 11, 8).getTime(), profileId: 'admin', isDeleted: true }),
  ];
  assert.equal(currentMonthBudgetSpent({ category: 'Alimentação', profileId: 'admin' }, expenses, now), 150);
  assert.equal(currentMonthBudgetSpent({ category: 'Alimentação', profileId: 'lu' }, expenses, now), 80);
  assert.equal(currentMonthBudgetSpent({ category: 'Alimentação', profileId: null }, expenses, now), 230);
});

test('duplicate budgets match normalized category and profile', () => {
  const budgets: CategoryBudget[] = [
    { id: 'b1', category: 'Alimentação', limitAmount: 100, profileId: 'admin', isDeleted: false, updatedAt: 1 },
    { id: 'b2', category: 'Casa', limitAmount: 100, profileId: 'lu', isDeleted: false, updatedAt: 1 },
    { id: 'b3', category: 'Casa', limitAmount: 100, profileId: 'admin', isDeleted: true, updatedAt: 1 },
  ];
  assert.equal(findDuplicateBudget(budgets, ' alimentação ', 'admin')?.id, 'b1');
  assert.equal(findDuplicateBudget(budgets, 'Casa', 'admin'), undefined);
  assert.equal(findDuplicateBudget(budgets, 'Casa', 'lu', 'b2'), undefined);
  assert.equal(findDuplicateBudget(budgets, 'Alimentação', 'lu'), undefined);
});
