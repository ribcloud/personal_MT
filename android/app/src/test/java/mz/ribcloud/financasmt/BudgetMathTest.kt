package mz.ribcloud.financasmt

import mz.ribcloud.financasmt.data.budget.currentMonthBudgetSpent
import mz.ribcloud.financasmt.data.budget.findDuplicateBudget
import mz.ribcloud.financasmt.data.model.CategoryBudget
import mz.ribcloud.financasmt.data.model.Expense
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.util.Calendar

class BudgetMathTest {
    private fun millis(year: Int, month: Int, day: Int): Long =
        Calendar.getInstance().apply { set(year, month, day, 12, 0, 0); set(Calendar.MILLISECOND, 0) }.timeInMillis

    @Test
    fun budgetSpentCountsOnlyCurrentMonthCategoryProfileAndNonTransfers() {
        val now = millis(2026, Calendar.DECEMBER, 15)
        val expenses = listOf(
            Expense(id = "e1", amount = 100.0, category = "Alimentação", timestamp = millis(2026, 11, 2), profileId = "admin"),
            Expense(id = "e2", amount = 50.0, category = " alimentação ", timestamp = millis(2026, 11, 20), profileId = "admin"),
            Expense(id = "e3", amount = 70.0, category = "Alimentação", timestamp = millis(2026, 10, 20), profileId = "admin"),
            Expense(id = "e4", amount = 80.0, category = "Alimentação", timestamp = millis(2026, 11, 5), profileId = "lu"),
            Expense(id = "e5", amount = 90.0, category = "Alimentação", timestamp = millis(2026, 11, 6), profileId = "admin", isTransfer = true),
            Expense(id = "e6", amount = 30.0, category = "Transporte", timestamp = millis(2026, 11, 7), profileId = "admin"),
            Expense(id = "e7", amount = 20.0, category = "Alimentação", timestamp = millis(2026, 11, 8), profileId = "admin", isDeleted = true)
        )
        assertEquals(150.0, currentMonthBudgetSpent("Alimentação", "admin", expenses, now), 0.001)
        assertEquals(80.0, currentMonthBudgetSpent("Alimentação", "lu", expenses, now), 0.001)
        assertEquals(230.0, currentMonthBudgetSpent("Alimentação", null, expenses, now), 0.001)
    }

    @Test
    fun duplicateBudgetsMatchNormalizedCategoryAndProfile() {
        val budgets = listOf(
            CategoryBudget(id = "b1", category = "Alimentação", limitAmount = 100.0, profileId = "admin"),
            CategoryBudget(id = "b2", category = "Casa", limitAmount = 100.0, profileId = "lu"),
            CategoryBudget(id = "b3", category = "Casa", limitAmount = 100.0, profileId = "admin", isDeleted = true)
        )
        assertEquals("b1", findDuplicateBudget(budgets, " alimentação ", "admin")?.id)
        assertNull(findDuplicateBudget(budgets, "Casa", "admin"))
        assertNull(findDuplicateBudget(budgets, "Casa", "lu", "b2"))
        assertNull(findDuplicateBudget(budgets, "Alimentação", "lu"))
    }
}
