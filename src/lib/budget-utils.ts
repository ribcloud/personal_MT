import type { CategoryBudget, Expense } from '../types/index';

export function normalizeBudgetCategory(category: string): string {
  return (category || '').trim().toLowerCase();
}

export function currentMonthBudgetSpent(
  budget: Pick<CategoryBudget, 'category' | 'profileId'>,
  expenses: Expense[],
  now: Date = new Date()
): number {
  const year = now.getFullYear();
  const month = now.getMonth();
  const category = normalizeBudgetCategory(budget.category);
  return expenses
    .filter((expense) => {
      if (expense.isDeleted || expense.isTransfer) return false;
      if (category && normalizeBudgetCategory(expense.category) !== category) return false;
      if (budget.profileId !== null && budget.profileId !== undefined && expense.profileId !== budget.profileId) {
        return false;
      }
      const date = new Date(expense.timestamp);
      return date.getFullYear() === year && date.getMonth() === month;
    })
    .reduce((sum, expense) => sum + (Number(expense.amount) || 0), 0);
}

export function findDuplicateBudget(
  budgets: CategoryBudget[],
  category: string,
  profileId: string | null | undefined,
  excludeId?: string | null
): CategoryBudget | undefined {
  const normalized = normalizeBudgetCategory(category);
  const profile = profileId ?? null;
  return budgets.find(
    (budget) =>
      !budget.isDeleted &&
      budget.id !== excludeId &&
      normalizeBudgetCategory(budget.category) === normalized &&
      (budget.profileId ?? null) === profile
  );
}
