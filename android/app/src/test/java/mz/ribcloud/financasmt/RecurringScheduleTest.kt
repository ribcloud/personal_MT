package mz.ribcloud.financasmt

import mz.ribcloud.financasmt.data.model.RecurringTransaction
import mz.ribcloud.financasmt.data.recurring.generateOccurrencesUntil
import mz.ribcloud.financasmt.data.recurring.isRecurringConfigured
import mz.ribcloud.financasmt.data.recurring.nextOccurrenceForDisplay
import mz.ribcloud.financasmt.data.recurring.pendingOccurrencesForRecurring
import mz.ribcloud.financasmt.data.recurring.postponedOccurrences
import mz.ribcloud.financasmt.data.recurring.recurringOccurrenceId
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class RecurringScheduleTest {
    @Test
    fun postponedReturnsOnNewDateAndKeepsPeriod() {
        val item = RecurringTransaction(id="r", startDate="2026-12-28", rescheduledDates=mapOf("2026-12" to "2027-02-03"))
        assertEquals("2027-01-28", nextOccurrenceForDisplay(item, emptySet(), "2026-12-29")?.effectiveDate)
        assertEquals(1, postponedOccurrences(item, emptySet(), "2027-02-02").size)
        assertTrue(postponedOccurrences(item, emptySet(), "2027-02-03").isEmpty())
        val settled = setOf("rec-r-2027-01")
        assertEquals("2026-12", pendingOccurrencesForRecurring(item, settled, "2027-02-03").single().periodKey)
        assertTrue(pendingOccurrencesForRecurring(item, settled + "rec-r-2026-12", "2027-02-04").isEmpty())
    }

    @Test
    fun monthlyRecurrenceClampsToLastDayAndKeepsAnchor() {
        val item = RecurringTransaction(
            id = "r1",
            description = "Renda",
            amount = 1000.0,
            category = "Casa",
            recurrenceType = "Mensal",
            startDate = "2026-01-31",
            walletId = "w1"
        )
        val occurrences = generateOccurrencesUntil(item, "2026-04-30")
        assertEquals(
            listOf(
                "2026-01" to "2026-01-31",
                "2026-02" to "2026-02-28",
                "2026-03" to "2026-03-31",
                "2026-04" to "2026-04-30"
            ),
            occurrences.map { it.periodKey to it.scheduledDate }
        )
    }

    @Test
    fun weeklyAndAnnualRecurrencesUseDeterministicKeys() {
        val weekly = RecurringTransaction(
            id = "w", recurrenceType = "Semanal", startDate = "2026-12-28", walletId = "w1", amount = 10.0
        )
        assertEquals(
            listOf("2026-12-28", "2027-01-04", "2027-01-11"),
            generateOccurrencesUntil(weekly, "2027-01-11").map { it.periodKey }
        )
        val annual = RecurringTransaction(
            id = "a", recurrenceType = "Anual", startDate = "2024-02-29", walletId = "w1", amount = 10.0
        )
        assertEquals(
            listOf(
                "2024" to "2024-02-29",
                "2025" to "2025-02-28",
                "2026" to "2026-02-28",
                "2027" to "2027-02-28",
                "2028" to "2028-02-29"
            ),
            generateOccurrencesUntil(annual, "2028-12-31").map { it.periodKey to it.scheduledDate }
        )
    }

    @Test
    fun pendingOccurrencesSkipsSettledSkippedAndFutureRescheduled() {
        val item = RecurringTransaction(
            id = "r1",
            recurrenceType = "Mensal",
            startDate = "2026-12-05",
            walletId = "w1",
            amount = 500.0,
            skippedPeriods = listOf("2026-12"),
            rescheduledDates = mapOf("2027-01" to "2027-02-10")
        )
        val settled = setOf(recurringOccurrenceId("r1", "2026-11"))
        assertTrue(pendingOccurrencesForRecurring(item, settled, "2027-01-15").isEmpty())
        val feb = pendingOccurrencesForRecurring(item, settled, "2027-02-10")
        assertEquals(listOf("2027-01" to "2027-02-10", "2027-02" to "2027-02-05"), feb.map { it.periodKey to it.effectiveDate })
    }

    @Test
    fun legacyRecurringIsNotConfiguredAndNextSkipsSettled() {
        assertFalse(isRecurringConfigured(RecurringTransaction(id = "old", startDate = "", walletId = null, amount = 50.0)))
        assertTrue(isRecurringConfigured(RecurringTransaction(id = "ok", startDate = "2026-12-05", walletId = "w1", amount = 50.0)))
        val item = RecurringTransaction(
            id = "r1", recurrenceType = "Mensal", startDate = "2026-12-05", walletId = "w1", amount = 500.0
        )
        val next = nextOccurrenceForDisplay(item, setOf(recurringOccurrenceId("r1", "2026-12")), "2026-12-20")
        assertNotNull(next)
        assertEquals("2027-01-05", next?.effectiveDate)
        assertNull(nextOccurrenceForDisplay(RecurringTransaction(id = "old"), emptySet(), "2026-12-20"))
    }
}
