package mz.ribcloud.financasmt.data.budget

import mz.ribcloud.financasmt.data.model.CategoryBudget
import mz.ribcloud.financasmt.data.model.Expense
import java.util.Calendar
import java.util.Locale

fun normalizeBudgetCategory(category: String): String = category.trim().lowercase(Locale.ROOT)

fun currentMonthBudgetSpent(
    category: String,
    profileId: String?,
    expenses: List<Expense>,
    nowMillis: Long = System.currentTimeMillis()
): Double {
    val now = Calendar.getInstance().apply { timeInMillis = nowMillis }
    val year = now.get(Calendar.YEAR)
    val month = now.get(Calendar.MONTH)
    val normalized = normalizeBudgetCategory(category)
    return expenses.filter { expense ->
        if (expense.isDeleted || expense.isTransfer) return@filter false
        if (normalized.isNotEmpty() && normalizeBudgetCategory(expense.category) != normalized) return@filter false
        if (profileId != null && expense.profileId != profileId) return@filter false
        val date = Calendar.getInstance().apply { timeInMillis = expense.timestamp }
        date.get(Calendar.YEAR) == year && date.get(Calendar.MONTH) == month
    }.sumOf { it.amount }
}

fun findDuplicateBudget(
    budgets: List<CategoryBudget>,
    category: String,
    profileId: String?,
    excludeId: String? = null
): CategoryBudget? {
    val normalized = normalizeBudgetCategory(category)
    return budgets.firstOrNull { budget ->
        !budget.isDeleted &&
            budget.id != excludeId &&
            normalizeBudgetCategory(budget.category) == normalized &&
            budget.profileId == profileId
    }
}
