package mz.ribcloud.financasmt

import mz.ribcloud.financasmt.data.model.Expense
import mz.ribcloud.financasmt.data.model.Income
import mz.ribcloud.financasmt.data.model.RecurringTransaction
import mz.ribcloud.financasmt.data.model.Wallet
import mz.ribcloud.financasmt.data.ops.DataOp
import mz.ribcloud.financasmt.data.ops.ProjectionState
import mz.ribcloud.financasmt.data.ops.jsonObjectOf
import mz.ribcloud.financasmt.data.ops.project
import mz.ribcloud.financasmt.data.recurring.*
import mz.ribcloud.financasmt.data.repo.Commands
import org.junit.Assert.*
import org.junit.Test

class BackupTest {
    private fun restore(raw: String): ProjectionState {
        val (collections, _) = Commands.parseBackup(raw, "admin")
        val snapshot = DataOp("import", "phone", 1, 1, type = "snapshot.merge",
            payload = jsonObjectOf("collections" to collections), actorProfileId = "admin", actorRole = "admin")
        return project(listOf(DataOp.fromFirebaseValue(snapshot.toFirebaseMap())!!))
    }

    @Test
    fun restorePreservesScheduleExceptionsAndSettledInstances() {
        val rule = RecurringTransaction(id = "net", description = "Internet", amount = 500.0,
            profileId = "ana", walletId = "A", startDate = "2026-01-25", autoLaunch = true,
            skippedPeriods = listOf("2026-02"), rescheduledDates = mapOf("2026-03" to "2026-04-01"))
        val state = ProjectionState(
            wallets = listOf(Wallet(id = "A", currentBalance = 700.0)),
            recurrents = listOf(rule),
            expenses = listOf(Expense(id = recurringOccurrenceId("net", "2026-01"),
                recurringId = "net", periodKey = "2026-01", amount = 500.0, walletId = "A")),
            incomes = listOf(Income(id = "rec-r-2026-02", recurringId = "r", periodKey = "2026-02"))
        )
        val restored = restore(Commands.buildExportJson(state))
        val rec = restored.recurrents.single()
        assertTrue(isRecurringConfigured(rec))
        assertEquals("admin", rec.profileId)
        assertEquals("A", rec.walletId)
        assertEquals(rule.startDate, rec.startDate)
        assertTrue(rec.autoLaunch)
        assertEquals(rule.skippedPeriods, rec.skippedPeriods)
        assertEquals(rule.rescheduledDates, rec.rescheduledDates)
        assertEquals("net", restored.expenses.single().recurringId)
        assertEquals("2026-01", restored.expenses.single().periodKey)
        assertEquals("r", restored.incomes.single().recurringId)
        assertEquals("2026-02", restored.incomes.single().periodKey)
        assertEquals(700.0, restored.wallets.single().currentBalance, 0.001)
        val settled = buildSettledTransactionIds(restored.expenses, restored.incomes)
        assertTrue(pendingOccurrencesForRecurring(rec, settled, "2026-03-31").isEmpty())
        assertEquals("2026-03", pendingOccurrencesForRecurring(rec, settled, "2026-04-01").single().periodKey)
    }

    @Test
    fun oldBackupWithoutScheduleDoesNotStartAutomaticPayments() {
        val rec = restore("""{"recurrents":[{"id":"net","amount":5}]}""").recurrents.single()
        assertFalse(isRecurringConfigured(rec))
        assertFalse(rec.autoLaunch)
    }
}
