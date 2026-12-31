package mz.ribcloud.financasmt.ui.screens

import kotlin.math.roundToLong

internal data class TxRow(
    val id: String,
    val description: String,
    val amount: Double,
    val category: String,
    val timestamp: Long,
    val walletId: String?,
    val isTransfer: Boolean,
    val profileId: String?
)

internal data class TransactionSummary(
    val rows: List<TxRow>,
    val counts: Map<String, Int>,
    val total: Double
)

internal fun summarizeTransactions(
    source: List<TxRow>,
    profile: String,
    category: String?
): TransactionSummary {
    val visible = source.filter { profile == "all" || it.profileId == profile }
    val counts = visible.groupingBy { it.category }.eachCount()
    val rows = if (category == null) visible else visible.filter { it.category == category }
    val cents = rows.sumOf { (it.amount * 100).roundToLong() }
    return TransactionSummary(rows.sortedByDescending { it.timestamp }, counts, cents / 100.0)
}
