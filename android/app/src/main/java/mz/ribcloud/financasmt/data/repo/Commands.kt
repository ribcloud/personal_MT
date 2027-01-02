package mz.ribcloud.financasmt.data.repo

import mz.ribcloud.financasmt.data.budget.findDuplicateBudget
import mz.ribcloud.financasmt.data.family.ROLE_MEMBER
import mz.ribcloud.financasmt.data.family.checkTransactionMutable
import mz.ribcloud.financasmt.data.model.RecurringTransaction
import mz.ribcloud.financasmt.data.ops.DATA_COLLECTIONS
import mz.ribcloud.financasmt.data.ops.DataOp
import mz.ribcloud.financasmt.data.ops.ProjectionState
import mz.ribcloud.financasmt.data.ops.SOURCE_ANDROID
import mz.ribcloud.financasmt.data.ops.copyJson
import mz.ribcloud.financasmt.data.ops.jsonObjectOf
import mz.ribcloud.financasmt.data.ops.nstr
import mz.ribcloud.financasmt.data.ops.toJsonObject
import mz.ribcloud.financasmt.data.ops.toList
import mz.ribcloud.financasmt.data.recurring.buildSettledTransactionIds
import mz.ribcloud.financasmt.data.recurring.dateOnlyToMillis
import mz.ribcloud.financasmt.data.recurring.generateOccurrencesUntil
import mz.ribcloud.financasmt.data.recurring.isRecurringConfigured
import mz.ribcloud.financasmt.data.recurring.recurringOccurrenceId
import mz.ribcloud.financasmt.data.recurring.todayDate
import mz.ribcloud.financasmt.data.sync.SyncManager
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.UUID

/**
 * Comandos de domínio. Cada comando emite exatamente uma op imutável compatível
 * com a web (mesmos tipos/payloads de src/lib/api.ts).
 */
object Commands {
    private fun now() = System.currentTimeMillis()
    private fun newId() = UUID.randomUUID().toString()

    private fun sessionProfileId(): String =
        SyncManager.currentProfileId() ?: throw Exception("Sessão não iniciada. Inicie sessão novamente.")

    private suspend fun assertCanMutateTransaction(kind: String, id: String) {
        val profileId = SyncManager.currentProfileId()
            ?: throw Exception("Sessão não iniciada. Inicie sessão novamente.")
        val role = SyncManager.currentRole() ?: ROLE_MEMBER
        val origin = SyncManager.getTransactionOrigin(kind, id)
        val check = checkTransactionMutable(profileId, origin, System.currentTimeMillis(), role)
        if (!check.allowed) {
            throw Exception(check.reason ?: "Não é possível alterar esta transação.")
        }
        if (origin?.type == "transfer") {
            val state = SyncManager.projection.value
            val from = state.expenses.find { it.id == (if (kind == "expense") id else origin.mirrorId) }
            val to = state.incomes.find { it.id == (if (kind == "income") id else origin.mirrorId) }
            if (state.wallets.none { it.id == from?.walletId } || state.wallets.none { it.id == to?.walletId }) {
                throw Exception("Transferência incompleta. Verifique os dois movimentos e as carteiras.")
            }
        }
    }

    // --- Carteiras ---

    suspend fun createWallet(name: String, currentBalance: Double, profileId: String?) {
        val wallet = jsonObjectOf(
            "id" to newId(),
            "name" to name,
            "currentBalance" to currentBalance,
            "profileId" to sessionProfileId(),
            "isDeleted" to false,
            "updatedAt" to now(),
            "source" to SOURCE_ANDROID
        )
        SyncManager.appendOp("wallet.create", jsonObjectOf("wallet" to wallet))
    }

    suspend fun deleteWallet(id: String) {
        SyncManager.appendOp("wallet.delete", jsonObjectOf("id" to id))
    }

    // --- Despesas / Receitas ---

    suspend fun recordExpense(
        description: String,
        amount: Double,
        category: String,
        profileId: String?,
        walletId: String?,
        timestamp: Long = now()
    ) {
        val entity = jsonObjectOf(
            "id" to newId(),
            "description" to description,
            "amount" to amount,
            "category" to category,
            "timestamp" to timestamp,
            "profileId" to sessionProfileId(),
            "walletId" to walletId,
            "isDeleted" to false,
            "updatedAt" to timestamp,
            "source" to SOURCE_ANDROID
        )
        SyncManager.appendOp("expense.create", jsonObjectOf("entity" to entity))
    }

    suspend fun recordIncome(
        description: String,
        amount: Double,
        category: String,
        profileId: String?,
        walletId: String?,
        timestamp: Long = now()
    ) {
        val entity = jsonObjectOf(
            "id" to newId(),
            "description" to description,
            "amount" to amount,
            "category" to category,
            "timestamp" to timestamp,
            "profileId" to sessionProfileId(),
            "walletId" to walletId,
            "isDeleted" to false,
            "updatedAt" to timestamp,
            "source" to SOURCE_ANDROID
        )
        SyncManager.appendOp("income.create", jsonObjectOf("entity" to entity))
    }

    private fun transactionPatch(
        description: String,
        amount: Double,
        category: String,
        timestamp: Long,
        walletId: String?
    ): JSONObject = jsonObjectOf(
        "description" to description,
        "amount" to amount,
        "category" to category,
        "timestamp" to timestamp,
        "walletId" to walletId.orEmpty()
    )

    suspend fun updateExpense(
        id: String,
        description: String,
        amount: Double,
        category: String,
        timestamp: Long,
        profileId: String?,
        walletId: String?
    ) {
        assertCanMutateTransaction("expense", id)
        SyncManager.appendOp(
            "expense.update",
            jsonObjectOf(
                "id" to id,
                "patch" to transactionPatch(description, amount, category, timestamp, walletId)
            )
        )
    }

    suspend fun updateIncome(
        id: String,
        description: String,
        amount: Double,
        category: String,
        timestamp: Long,
        profileId: String?,
        walletId: String?
    ) {
        assertCanMutateTransaction("income", id)
        SyncManager.appendOp(
            "income.update",
            jsonObjectOf(
                "id" to id,
                "patch" to transactionPatch(description, amount, category, timestamp, walletId)
            )
        )
    }

    suspend fun deleteExpense(id: String) {
        assertCanMutateTransaction("expense", id)
        SyncManager.appendOp("expense.delete", jsonObjectOf("id" to id))
    }

    suspend fun deleteIncome(id: String) {
        assertCanMutateTransaction("income", id)
        SyncManager.appendOp("income.delete", jsonObjectOf("id" to id))
    }

    suspend fun transferBetweenWallets(
        fromWalletId: String,
        toWalletId: String,
        fromWalletName: String,
        toWalletName: String,
        amount: Double,
        profileId: String?,
        timestamp: Long = now()
    ): DataOp {
        val owner = sessionProfileId()
        val expense = jsonObjectOf(
            "id" to newId(),
            "description" to "Transf. saída para $toWalletName",
            "amount" to amount,
            "category" to "Transferência",
            "timestamp" to timestamp,
            "profileId" to owner,
            "walletId" to fromWalletId,
            "isDeleted" to false,
            "updatedAt" to timestamp,
            "source" to SOURCE_ANDROID,
            "isTransfer" to true
        )
        val income = jsonObjectOf(
            "id" to newId(),
            "description" to "Transf. entrada de $fromWalletName",
            "amount" to amount,
            "category" to "Transferência",
            "timestamp" to timestamp,
            "profileId" to owner,
            "walletId" to toWalletId,
            "isDeleted" to false,
            "updatedAt" to timestamp,
            "source" to SOURCE_ANDROID,
            "isTransfer" to true
        )
        return SyncManager.appendOp("transfer", jsonObjectOf("expense" to expense, "income" to income))
    }

    // --- Dívidas ---

    suspend fun createDebt(
        title: String,
        totalAmount: Double,
        paidAmount: Double,
        dueDateMillis: Long,
        profileId: String?,
        direction: String = "owe",
        walletId: String? = null,
        kind: String = "money"
    ) {
        val normalizedDirection = if (direction == "owed") "owed" else "owe"
        val normalizedKind = if (kind == "product") "product" else "money"
        val normalizedPaid = if (normalizedDirection == "owed" || normalizedKind == "product") 0.0 else paidAmount
        val normalizedWallet = if (normalizedKind == "money") walletId else null
        val debt = jsonObjectOf(
            "id" to newId(),
            "title" to title,
            "totalAmount" to totalAmount,
            "paidAmount" to normalizedPaid,
            "dueDateMillis" to dueDateMillis,
            "isCompleted" to (
                normalizedKind == "money" &&
                    normalizedDirection == "owe" &&
                    normalizedPaid >= totalAmount
                ),
            "profileId" to sessionProfileId(),
            "direction" to normalizedDirection,
            "kind" to normalizedKind,
            "walletId" to normalizedWallet,
            "isDeleted" to false,
            "updatedAt" to now(),
            "source" to SOURCE_ANDROID
        )
        SyncManager.appendOp("debt.create", jsonObjectOf("debt" to debt))
    }

    suspend fun updateDebt(
        id: String,
        title: String,
        totalAmount: Double,
        paidAmount: Double,
        dueDateMillis: Long,
        isCompleted: Boolean,
        profileId: String?,
        walletId: String? = null
    ) {
        val patch = jsonObjectOf(
            "title" to title,
            "totalAmount" to totalAmount,
            "paidAmount" to paidAmount,
            "dueDateMillis" to dueDateMillis,
            "isCompleted" to isCompleted,
            // O RTDB omite campos nulos. A string vazia remove a carteira na projeção.
            "walletId" to walletId.orEmpty()
        )
        SyncManager.appendOp("debt.update", jsonObjectOf("id" to id, "patch" to patch))
    }

    suspend fun setDebtCompleted(id: String, isCompleted: Boolean) {
        SyncManager.appendOp("debt.update", jsonObjectOf("id" to id, "patch" to jsonObjectOf("isCompleted" to isCompleted)))
    }

    suspend fun deleteDebt(id: String) {
        SyncManager.appendOp("debt.delete", jsonObjectOf("id" to id))
    }

    suspend fun amortizeDebt(
        debtId: String,
        debtTitle: String,
        amount: Double,
        walletId: String?,
        profileId: String?,
        timestamp: Long = now()
    ) {
        SyncManager.appendOp(
            "debt.amortize",
            jsonObjectOf(
                "debtId" to debtId,
                "title" to debtTitle,
                "amount" to amount,
                "walletId" to walletId,
                "expenseId" to newId(),
                "profileId" to sessionProfileId(),
                "timestamp" to timestamp
            )
        )
    }

    // --- Objetivos ---

    suspend fun createGoal(
        title: String,
        targetAmount: Double,
        currentAmount: Double,
        deadlineMillis: Long,
        profileId: String?
    ) {
        val goal = jsonObjectOf(
            "id" to newId(),
            "title" to title,
            "targetAmount" to targetAmount,
            "currentAmount" to currentAmount,
            "deadlineMillis" to deadlineMillis,
            "profileId" to sessionProfileId(),
            "isDeleted" to false,
            "updatedAt" to now(),
            "source" to SOURCE_ANDROID
        )
        SyncManager.appendOp("goal.create", jsonObjectOf("goal" to goal))
    }

    suspend fun updateGoal(
        id: String,
        title: String,
        targetAmount: Double,
        currentAmount: Double,
        deadlineMillis: Long,
        profileId: String?
    ) {
        val patch = jsonObjectOf(
            "title" to title,
            "targetAmount" to targetAmount,
            "currentAmount" to currentAmount,
            "deadlineMillis" to deadlineMillis
        )
        SyncManager.appendOp("goal.update", jsonObjectOf("id" to id, "patch" to patch))
    }

    suspend fun deleteGoal(id: String) {
        SyncManager.appendOp("goal.delete", jsonObjectOf("id" to id))
    }

    suspend fun depositToGoal(
        goalId: String,
        goalTitle: String,
        amount: Double,
        walletId: String?,
        profileId: String?,
        timestamp: Long = now()
    ) {
        SyncManager.appendOp(
            "goal.deposit",
            jsonObjectOf(
                "goalId" to goalId,
                "title" to goalTitle,
                "amount" to amount,
                "walletId" to walletId,
                "expenseId" to newId(),
                "profileId" to sessionProfileId(),
                "timestamp" to timestamp
            )
        )
    }

    // --- Recorrentes ---

    suspend fun createRecurring(
        description: String,
        amount: Double,
        category: String,
        isExpense: Boolean,
        recurrenceType: String,
        walletId: String?,
        startDate: String,
        autoLaunch: Boolean,
        profileId: String?
    ) {
        val recurring = jsonObjectOf(
            "id" to newId(),
            "description" to description,
            "amount" to amount,
            "category" to category,
            "isExpense" to isExpense,
            "recurrenceType" to recurrenceType,
            "profileId" to sessionProfileId(),
            "walletId" to walletId?.takeIf { it.isNotBlank() },
            "startDate" to startDate,
            "autoLaunch" to autoLaunch,
            "skippedPeriods" to JSONArray(),
            "rescheduledDates" to JSONObject(),
            "isDeleted" to false,
            "updatedAt" to now(),
            "source" to SOURCE_ANDROID
        )
        SyncManager.appendOp("recurring.create", jsonObjectOf("recurring" to recurring))
    }

    suspend fun updateRecurring(
        id: String,
        description: String,
        amount: Double,
        category: String,
        isExpense: Boolean,
        recurrenceType: String,
        walletId: String?,
        startDate: String,
        autoLaunch: Boolean,
        profileId: String?
    ) {
        val patch = jsonObjectOf(
            "description" to description,
            "amount" to amount,
            "category" to category,
            "isExpense" to isExpense,
            "recurrenceType" to recurrenceType,
            "walletId" to walletId?.takeIf { it.isNotBlank() },
            "startDate" to startDate,
            "autoLaunch" to autoLaunch
        )
        SyncManager.appendOp("recurring.update", jsonObjectOf("id" to id, "patch" to patch))
    }

    suspend fun deleteRecurring(id: String) {
        SyncManager.appendOp("recurring.delete", jsonObjectOf("id" to id))
    }

    suspend fun confirmRecurringOccurrence(
        recurring: RecurringTransaction,
        periodKey: String,
        amount: Double,
        walletId: String,
        timestamp: Long
    ) {
        val profileId = sessionProfileId()
        if (!recurring.profileId.isNullOrBlank() && recurring.profileId != profileId) {
            throw Exception("Só o perfil titular do recorrente pode confirmar esta ocorrência.")
        }
        if (amount <= 0.0) throw Exception("Indique um valor válido.")
        if (walletId.isBlank()) throw Exception("Escolha a carteira para o lançamento.")
        val transactionId = recurringOccurrenceId(recurring.id, periodKey)
        val entity = jsonObjectOf(
            "id" to transactionId,
            "description" to recurring.description,
            "amount" to amount,
            "category" to recurring.category,
            "timestamp" to timestamp,
            "profileId" to profileId,
            "walletId" to walletId,
            "recurringId" to recurring.id,
            "periodKey" to periodKey,
            "isDeleted" to false,
            "updatedAt" to timestamp,
            "source" to SOURCE_ANDROID
        )
        SyncManager.appendOp(
            if (recurring.isExpense) "expense.create" else "income.create",
            jsonObjectOf("entity" to entity),
            opIdOverride = transactionId
        )
    }

    suspend fun skipRecurringOccurrence(recurring: RecurringTransaction, periodKey: String) {
        val skipped = JSONArray()
        (recurring.skippedPeriods + periodKey).distinct().forEach { skipped.put(it) }
        SyncManager.appendOp(
            "recurring.update",
            jsonObjectOf(
                "id" to recurring.id,
                "patch" to jsonObjectOf("skippedPeriods" to skipped)
            )
        )
    }

    suspend fun rescheduleRecurringOccurrence(recurring: RecurringTransaction, periodKey: String, newDate: String) {
        val dates = JSONObject()
        recurring.rescheduledDates.forEach { (key, value) -> dates.put(key, value) }
        dates.put(periodKey, newDate)
        SyncManager.appendOp(
            "recurring.update",
            jsonObjectOf(
                "id" to recurring.id,
                "patch" to jsonObjectOf("rescheduledDates" to dates)
            )
        )
    }

    suspend fun runDueRecurringAutoLaunch(nowMillis: Long = System.currentTimeMillis()): Int {
        val profileId = SyncManager.currentProfileId() ?: return 0
        val state = SyncManager.projection.value
        val today = todayDate(nowMillis)
        val settled = buildSettledTransactionIds(state.expenses, state.incomes).toMutableSet()
        var launched = 0
        val ownAuto = state.recurrents.filter {
            !it.isDeleted && it.profileId == profileId && it.autoLaunch && isRecurringConfigured(it)
        }
        for (recurring in ownAuto) {
            for (occurrence in generateOccurrencesUntil(recurring, today)) {
                if (occurrence.skipped || occurrence.effectiveDate > today) continue
                val transactionId = recurringOccurrenceId(recurring.id, occurrence.periodKey)
                if (settled.contains(transactionId)) continue
                val timestamp = dateOnlyToMillis(occurrence.effectiveDate) ?: continue
                val entity = jsonObjectOf(
                    "id" to transactionId,
                    "description" to recurring.description,
                    "amount" to recurring.amount,
                    "category" to recurring.category,
                    "timestamp" to timestamp,
                    "profileId" to profileId,
                    "walletId" to recurring.walletId,
                    "recurringId" to recurring.id,
                    "periodKey" to occurrence.periodKey,
                    "isDeleted" to false,
                    "updatedAt" to timestamp,
                    "source" to SOURCE_ANDROID
                )
                SyncManager.appendOp(
                    if (recurring.isExpense) "expense.create" else "income.create",
                    jsonObjectOf("entity" to entity),
                    opIdOverride = transactionId
                )
                settled.add(transactionId)
                launched += 1
            }
        }
        return launched
    }

    // --- Orçamentos ---

    suspend fun createBudget(category: String, limitAmount: Double, profileId: String?) {
        val ownerProfile = sessionProfileId()
        if (findDuplicateBudget(SyncManager.projection.value.budgets, category, ownerProfile) != null) {
            throw Exception("Já existe um orçamento para esta categoria e perfil.")
        }
        val budget = jsonObjectOf(
            "id" to newId(),
            "category" to category.trim(),
            "limitAmount" to limitAmount,
            "profileId" to ownerProfile,
            "isDeleted" to false,
            "updatedAt" to now(),
            "source" to SOURCE_ANDROID
        )
        SyncManager.appendOp("budget.create", jsonObjectOf("budget" to budget))
    }

    suspend fun updateBudget(id: String, category: String, limitAmount: Double, profileId: String?) {
        val existing = SyncManager.projection.value.budgets.find { it.id == id }
        if (existing != null && findDuplicateBudget(SyncManager.projection.value.budgets, category, existing.profileId, id) != null) {
            throw Exception("Já existe um orçamento para esta categoria e perfil.")
        }
        val patch = jsonObjectOf(
            "category" to category.trim(),
            "limitAmount" to limitAmount
        )
        SyncManager.appendOp("budget.update", jsonObjectOf("id" to id, "patch" to patch))
    }

    suspend fun deleteBudget(id: String) {
        SyncManager.appendOp("budget.delete", jsonObjectOf("id" to id))
    }

    // --- Backup / reset (admin) ---

    fun buildExportJson(state: ProjectionState = SyncManager.projection.value): String {
        val collections = JSONObject()
        fun putList(key: String, items: List<JSONObject>) {
            val array = JSONArray()
            items.forEach { array.put(it) }
            collections.put(key, array)
        }
        putList("expenses", state.expenses.map {
            jsonObjectOf(
                "id" to it.id, "description" to it.description, "amount" to it.amount,
                "category" to it.category, "timestamp" to it.timestamp, "profileId" to it.profileId,
                "walletId" to it.walletId, "isDeleted" to it.isDeleted,
                "updatedAt" to it.updatedAt, "source" to it.source, "isTransfer" to it.isTransfer,
                "recurringId" to it.recurringId, "periodKey" to it.periodKey
            )
        })
        putList("incomes", state.incomes.map {
            jsonObjectOf(
                "id" to it.id, "description" to it.description, "amount" to it.amount,
                "category" to it.category, "timestamp" to it.timestamp, "profileId" to it.profileId,
                "walletId" to it.walletId, "isDeleted" to it.isDeleted,
                "updatedAt" to it.updatedAt, "source" to it.source, "isTransfer" to it.isTransfer,
                "recurringId" to it.recurringId, "periodKey" to it.periodKey
            )
        })
        putList("wallets", state.wallets.map {
            jsonObjectOf(
                "id" to it.id, "name" to it.name, "currentBalance" to it.currentBalance,
                "profileId" to it.profileId, "isDeleted" to it.isDeleted,
                "updatedAt" to it.updatedAt, "source" to it.source
            )
        })
        putList("debts", state.debts.map {
            jsonObjectOf(
                "id" to it.id, "title" to it.title, "totalAmount" to it.totalAmount,
                "paidAmount" to it.paidAmount, "dueDateMillis" to it.dueDateMillis,
                "direction" to it.direction, "kind" to it.kind, "walletId" to it.walletId,
                "isCompleted" to it.isCompleted, "profileId" to it.profileId,
                "isDeleted" to it.isDeleted, "updatedAt" to it.updatedAt, "source" to it.source
            )
        })
        putList("goals", state.goals.map {
            jsonObjectOf(
                "id" to it.id, "title" to it.title, "targetAmount" to it.targetAmount,
                "currentAmount" to it.currentAmount, "deadlineMillis" to it.deadlineMillis,
                "profileId" to it.profileId, "isDeleted" to it.isDeleted,
                "updatedAt" to it.updatedAt, "source" to it.source
            )
        })
        putList("recurrents", state.recurrents.map {
            jsonObjectOf(
                "id" to it.id, "description" to it.description, "amount" to it.amount,
                "category" to it.category, "isExpense" to it.isExpense,
                "recurrenceType" to it.recurrenceType, "profileId" to it.profileId,
                "walletId" to it.walletId, "startDate" to it.startDate, "autoLaunch" to it.autoLaunch,
                "skippedPeriods" to it.skippedPeriods, "rescheduledDates" to it.rescheduledDates,
                "isDeleted" to it.isDeleted, "updatedAt" to it.updatedAt, "source" to it.source
            )
        })
        putList("budgets", state.budgets.map {
            jsonObjectOf(
                "id" to it.id, "category" to it.category, "limitAmount" to it.limitAmount,
                "profileId" to it.profileId, "isDeleted" to it.isDeleted,
                "updatedAt" to it.updatedAt, "source" to it.source
            )
        })
        val format = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
        format.timeZone = TimeZone.getTimeZone("UTC")
        return JSONObject()
            .put("version", 2)
            .put("exportedAt", format.format(Date()))
            .put("collections", collections)
            .toString(2)
    }

    internal fun parseBackup(raw: String, owner: String): Pair<JSONObject, Int> {
        val root = try {
            JSONObject(raw)
        } catch (_: Exception) {
            throw Exception("Ficheiro de importação inválido.")
        }
        val source = root.optJSONObject("collections") ?: root
        val collections = JSONObject()
        var imported = 0
        for (collection in DATA_COLLECTIONS) {
            val items = toList(source.opt(collection))
            if (items.isEmpty()) continue
            val mapped = JSONArray()
            for (item in items) {
                val obj = toJsonObject(item) ?: continue
                val id = obj.nstr("id")
                if (id.isNullOrBlank()) continue
                val copy = obj.copyJson()
                copy.put("profileId", owner)
                mapped.put(copy)
                imported += 1
            }
            if (mapped.length() > 0) collections.put(collection, mapped)
        }
        return collections to imported
    }

    suspend fun importBackup(raw: String): Int {
        val (collections, imported) = parseBackup(raw, sessionProfileId())
        if (imported == 0) return 0
        SyncManager.appendOp("snapshot.merge", jsonObjectOf("collections" to collections))
        return imported
    }

    suspend fun resetAllData() {
        SyncManager.resetAccount()
    }
}
