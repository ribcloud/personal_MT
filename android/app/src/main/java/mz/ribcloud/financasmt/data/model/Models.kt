package mz.ribcloud.financasmt.data.model

import mz.ribcloud.financasmt.data.ops.bool
import mz.ribcloud.financasmt.data.ops.dbl
import mz.ribcloud.financasmt.data.ops.lng
import mz.ribcloud.financasmt.data.ops.nstr
import mz.ribcloud.financasmt.data.ops.str
import org.json.JSONObject

data class Wallet(
    val id: String = "",
    val name: String = "",
    val currentBalance: Double = 0.0,
    val profileId: String? = null,
    val isDeleted: Boolean = false,
    val updatedAt: Long = 0L,
    val source: String? = null
)

data class Expense(
    val id: String = "",
    val description: String = "",
    val amount: Double = 0.0,
    val category: String = "",
    val timestamp: Long = 0L,
    val profileId: String? = null,
    val walletId: String? = null,
    val isDeleted: Boolean = false,
    val updatedAt: Long = 0L,
    val source: String? = null,
    val isTransfer: Boolean = false
)

data class Income(
    val id: String = "",
    val description: String = "",
    val amount: Double = 0.0,
    val category: String = "",
    val timestamp: Long = 0L,
    val profileId: String? = null,
    val walletId: String? = null,
    val isDeleted: Boolean = false,
    val updatedAt: Long = 0L,
    val source: String? = null,
    val isTransfer: Boolean = false
)

data class Debt(
    val id: String = "",
    val title: String = "",
    val totalAmount: Double = 0.0,
    val paidAmount: Double = 0.0,
    val dueDateMillis: Long = 0L,
    val isCompleted: Boolean = false,
    val profileId: String? = null,
    val direction: String = "owe",
    val kind: String = "money",
    val walletId: String? = null,
    val isDeleted: Boolean = false,
    val updatedAt: Long = 0L,
    val source: String? = null
)

data class Goal(
    val id: String = "",
    val title: String = "",
    val targetAmount: Double = 0.0,
    val currentAmount: Double = 0.0,
    val deadlineMillis: Long = 0L,
    val profileId: String? = null,
    val isDeleted: Boolean = false,
    val updatedAt: Long = 0L,
    val source: String? = null
)

data class RecurringTransaction(
    val id: String = "",
    val description: String = "",
    val amount: Double = 0.0,
    val category: String = "",
    val isExpense: Boolean = true,
    val recurrenceType: String = "Mensal",
    val profileId: String? = null,
    val isDeleted: Boolean = false,
    val updatedAt: Long = 0L,
    val source: String? = null
)

data class CategoryBudget(
    val id: String = "",
    val category: String = "",
    val limitAmount: Double = 0.0,
    val profileId: String? = null,
    val isDeleted: Boolean = false,
    val updatedAt: Long = 0L,
    val source: String? = null
)

fun JSONObject.toWallet(): Wallet = Wallet(
    id = str("id"),
    name = str("name"),
    currentBalance = dbl("currentBalance"),
    profileId = nstr("profileId"),
    isDeleted = bool("isDeleted"),
    updatedAt = lng("updatedAt"),
    source = nstr("source")
)

fun JSONObject.toExpense(): Expense = Expense(
    id = str("id"),
    description = str("description"),
    amount = dbl("amount"),
    category = str("category"),
    timestamp = lng("timestamp"),
    profileId = nstr("profileId"),
    walletId = nstr("walletId"),
    isDeleted = bool("isDeleted"),
    updatedAt = lng("updatedAt"),
    source = nstr("source"),
    isTransfer = bool("isTransfer")
)

fun JSONObject.toIncome(): Income = Income(
    id = str("id"),
    description = str("description"),
    amount = dbl("amount"),
    category = str("category"),
    timestamp = lng("timestamp"),
    profileId = nstr("profileId"),
    walletId = nstr("walletId"),
    isDeleted = bool("isDeleted"),
    updatedAt = lng("updatedAt"),
    source = nstr("source"),
    isTransfer = bool("isTransfer")
)

fun JSONObject.toDebt(): Debt = Debt(
    id = str("id"),
    title = str("title"),
    totalAmount = dbl("totalAmount"),
    paidAmount = dbl("paidAmount"),
    dueDateMillis = lng("dueDateMillis"),
    isCompleted = bool("isCompleted"),
    profileId = nstr("profileId"),
    direction = nstr("direction") ?: "owe",
    kind = if (nstr("kind") == "product") "product" else "money",
    walletId = nstr("walletId"),
    isDeleted = bool("isDeleted"),
    updatedAt = lng("updatedAt"),
    source = nstr("source")
)

fun JSONObject.toGoal(): Goal = Goal(
    id = str("id"),
    title = str("title"),
    targetAmount = dbl("targetAmount"),
    currentAmount = dbl("currentAmount"),
    deadlineMillis = lng("deadlineMillis"),
    profileId = nstr("profileId"),
    isDeleted = bool("isDeleted"),
    updatedAt = lng("updatedAt"),
    source = nstr("source")
)

fun JSONObject.toRecurring(): RecurringTransaction = RecurringTransaction(
    id = str("id"),
    description = str("description"),
    amount = dbl("amount"),
    category = str("category"),
    isExpense = bool("isExpense", true),
    recurrenceType = str("recurrenceType", "Mensal"),
    profileId = nstr("profileId"),
    isDeleted = bool("isDeleted"),
    updatedAt = lng("updatedAt"),
    source = nstr("source")
)

fun JSONObject.toBudget(): CategoryBudget = CategoryBudget(
    id = str("id"),
    category = str("category"),
    limitAmount = dbl("limitAmount"),
    profileId = nstr("profileId"),
    isDeleted = bool("isDeleted"),
    updatedAt = lng("updatedAt"),
    source = nstr("source")
)
