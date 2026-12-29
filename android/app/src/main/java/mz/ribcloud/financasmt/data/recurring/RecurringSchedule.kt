package mz.ribcloud.financasmt.data.recurring

import mz.ribcloud.financasmt.data.model.Expense
import mz.ribcloud.financasmt.data.model.Income
import mz.ribcloud.financasmt.data.model.RecurringTransaction
import java.util.Calendar

data class RecurringOccurrence(
    val periodKey: String,
    val scheduledDate: String,
    val effectiveDate: String,
    val skipped: Boolean,
    val rescheduled: Boolean
)

private val DATE_PATTERN = Regex("""^\d{4}-\d{2}-\d{2}$""")

private fun pad2(value: Int): String = if (value < 10) "0$value" else value.toString()

fun parseDateOnly(value: String?): Calendar? {
    val text = value?.trim().orEmpty()
    if (!DATE_PATTERN.matches(text)) return null
    val parts = text.split("-")
    val year = parts[0].toIntOrNull() ?: return null
    val month = parts[1].toIntOrNull() ?: return null
    val day = parts[2].toIntOrNull() ?: return null
    if (month !in 1..12 || day !in 1..31) return null
    return try {
        Calendar.getInstance().apply {
            isLenient = false
            clear()
            set(year, month - 1, day, 12, 0, 0)
            set(Calendar.MILLISECOND, 0)
            timeInMillis
        }.also { cal ->
            if (cal.get(Calendar.YEAR) != year || cal.get(Calendar.MONTH) != month - 1 || cal.get(Calendar.DAY_OF_MONTH) != day) {
                return null
            }
        }
    } catch (_: Exception) {
        null
    }
}

fun isValidDateOnly(value: String?): Boolean = parseDateOnly(value) != null

fun dateOnlyToMillis(value: String?): Long? = parseDateOnly(value)?.timeInMillis

fun formatDateOnly(millis: Long): String {
    val cal = Calendar.getInstance().apply { timeInMillis = millis }
    return "${cal.get(Calendar.YEAR)}-${pad2(cal.get(Calendar.MONTH) + 1)}-${pad2(cal.get(Calendar.DAY_OF_MONTH))}"
}

fun todayDate(nowMillis: Long = System.currentTimeMillis()): String = formatDateOnly(nowMillis)

private fun daysInMonth(year: Int, monthIndex: Int): Int {
    val cal = Calendar.getInstance().apply {
        clear()
        set(year, monthIndex + 1, 0, 12, 0, 0)
    }
    return cal.get(Calendar.DAY_OF_MONTH)
}

private fun clampedDate(year: Int, monthIndex: Int, anchorDay: Int): String {
    val day = minOf(anchorDay, daysInMonth(year, monthIndex))
    return "$year-${pad2(monthIndex + 1)}-${pad2(day)}"
}

fun recurringOccurrenceId(recurringId: String, periodKey: String): String = "rec-$recurringId-$periodKey"

fun isRecurringConfigured(recurring: RecurringTransaction): Boolean =
    isValidDateOnly(recurring.startDate) &&
        !recurring.walletId.isNullOrBlank() &&
        recurring.amount > 0.0

private fun withOverrides(recurring: RecurringTransaction, periodKey: String, scheduledDate: String): RecurringOccurrence {
    val rescheduledRaw = recurring.rescheduledDates[periodKey]?.trim()
    val rescheduled = if (isValidDateOnly(rescheduledRaw)) rescheduledRaw else null
    return RecurringOccurrence(
        periodKey = periodKey,
        scheduledDate = scheduledDate,
        effectiveDate = rescheduled ?: scheduledDate,
        skipped = recurring.skippedPeriods.contains(periodKey),
        rescheduled = rescheduled != null
    )
}

fun generateOccurrencesUntil(recurring: RecurringTransaction, endDate: String): List<RecurringOccurrence> {
    val start = parseDateOnly(recurring.startDate) ?: return emptyList()
    if (!isValidDateOnly(endDate)) return emptyList()
    val result = ArrayList<RecurringOccurrence>()
    val type = when (recurring.recurrenceType) {
        "Semanal" -> "Semanal"
        "Anual" -> "Anual"
        else -> "Mensal"
    }

    if (type == "Semanal") {
        val cursor = (start.clone() as Calendar)
        for (index in 0 until 2000) {
            val dateText = formatDateOnly(cursor.timeInMillis)
            if (dateText > endDate) break
            result.add(withOverrides(recurring, dateText, dateText))
            cursor.add(Calendar.DAY_OF_YEAR, 7)
        }
        return result
    }

    if (type == "Anual") {
        val anchorMonth = start.get(Calendar.MONTH)
        val anchorDay = start.get(Calendar.DAY_OF_MONTH)
        val startYear = start.get(Calendar.YEAR)
        for (index in 0 until 200) {
            val year = startYear + index
            val dateText = clampedDate(year, anchorMonth, anchorDay)
            if (dateText > endDate) break
            result.add(withOverrides(recurring, year.toString(), dateText))
        }
        return result
    }

    val anchorDay = start.get(Calendar.DAY_OF_MONTH)
    var year = start.get(Calendar.YEAR)
    var month = start.get(Calendar.MONTH)
    for (index in 0 until 2000) {
        val dateText = clampedDate(year, month, anchorDay)
        if (dateText > endDate) break
        val periodKey = "$year-${pad2(month + 1)}"
        result.add(withOverrides(recurring, periodKey, dateText))
        month += 1
        if (month > 11) {
            month = 0
            year += 1
        }
    }
    return result
}

fun pendingOccurrencesForRecurring(
    recurring: RecurringTransaction,
    settledIds: Set<String>,
    today: String
): List<RecurringOccurrence> {
    if (!isValidDateOnly(recurring.startDate)) return emptyList()
    return generateOccurrencesUntil(recurring, today).filter { occurrence ->
        if (occurrence.skipped) return@filter false
        if (occurrence.effectiveDate > today) return@filter false
        !settledIds.contains(recurringOccurrenceId(recurring.id, occurrence.periodKey))
    }
}

fun postponedOccurrences(
    recurring: RecurringTransaction, settledIds: Set<String>, today: String
): List<RecurringOccurrence> {
    if (recurring.rescheduledDates.isEmpty()) return emptyList()
    return generateOccurrencesUntil(recurring, today).filter {
        it.rescheduled && !it.skipped && it.effectiveDate > today &&
            recurringOccurrenceId(recurring.id, it.periodKey) !in settledIds
    }
}

fun nextOccurrenceForDisplay(
    recurring: RecurringTransaction,
    settledIds: Set<String>,
    today: String,
    lookaheadDays: Int = 400
): RecurringOccurrence? {
    val todayCal = parseDateOnly(today) ?: return null
    if (!isValidDateOnly(recurring.startDate)) return null
    val endCal = (todayCal.clone() as Calendar).apply { add(Calendar.DAY_OF_YEAR, lookaheadDays) }
    val endDate = formatDateOnly(endCal.timeInMillis)
    return generateOccurrencesUntil(recurring, endDate).sortedBy { it.effectiveDate }.firstOrNull { occurrence ->
        !occurrence.skipped &&
            occurrence.effectiveDate >= today &&
            !settledIds.contains(recurringOccurrenceId(recurring.id, occurrence.periodKey))
    }
}

fun buildSettledTransactionIds(expenses: List<Expense>, incomes: List<Income>): Set<String> {
    val ids = HashSet<String>()
    expenses.forEach { ids.add(it.id) }
    incomes.forEach { ids.add(it.id) }
    return ids
}
