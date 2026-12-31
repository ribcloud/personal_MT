package mz.ribcloud.financasmt

import mz.ribcloud.financasmt.ui.screens.TxRow
import mz.ribcloud.financasmt.ui.screens.summarizeTransactions
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class TransactionFilterTest {
    private val source = listOf(
        TxRow("1", "A", 10.1, "Oficina", 1, null, false, "a"),
        TxRow("2", "B", 0.2, "Oficina", 2, null, false, "a"),
        TxRow("3", "C", 90.0, "Casa", 3, null, false, "a"),
        TxRow("4", "D", 15.0, "Oficina", 4, null, false, "b")
    )

    @Test fun filtersByProfileAndCategoryAndKeepsNewestFirst() {
        val result = summarizeTransactions(source, "a", "Oficina")
        assertEquals(listOf("2", "1"), result.rows.map { it.id })
        assertEquals(mapOf("Oficina" to 2, "Casa" to 1), result.counts)
        assertEquals(10.30, result.total, 0.0)
        assertEquals(25.30, summarizeTransactions(source, "all", "Oficina").total, 0.0)
    }

    @Test fun clearingCategoryKeepsProfileAndEmptyResultsHaveZeroTotal() {
        assertEquals(100.30, summarizeTransactions(source, "a", null).total, 0.0)
        val empty = summarizeTransactions(source, "b", "Casa")
        assertTrue(empty.rows.isEmpty())
        assertEquals(0.0, empty.total, 0.0)
    }
}
