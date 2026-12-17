package mz.ribcloud.financasmt.data.repo

import mz.ribcloud.financasmt.data.ops.DataOp
import mz.ribcloud.financasmt.data.ops.SOURCE_ANDROID
import mz.ribcloud.financasmt.data.ops.jsonObjectOf
import mz.ribcloud.financasmt.data.sync.SyncManager
import org.json.JSONObject
import java.util.UUID

/**
 * Comandos de domínio. Cada comando emite exatamente uma op imutável compatível
 * com a web (mesmos tipos/payloads de src/lib/api.ts).
 */
object Commands {
    private fun now() = System.currentTimeMillis()
    private fun newId() = UUID.randomUUID().toString()

    // --- Carteiras ---

    suspend fun createWallet(name: String, currentBalance: Double, profileId: String?) {
        val wallet = jsonObjectOf(
            "id" to newId(),
            "name" to name,
            "currentBalance" to currentBalance,
            "profileId" to profileId,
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
            "profileId" to profileId,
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
            "profileId" to profileId,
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
        profileId: String?,
        walletId: String?
    ): JSONObject = jsonObjectOf(
        "description" to description,
        "amount" to amount,
        "category" to category,
        "timestamp" to timestamp,
        "profileId" to profileId,
        "walletId" to walletId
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
        SyncManager.appendOp(
            "expense.update",
            jsonObjectOf("id" to id, "patch" to transactionPatch(description, amount, category, timestamp, profileId, walletId))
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
        SyncManager.appendOp(
            "income.update",
            jsonObjectOf("id" to id, "patch" to transactionPatch(description, amount, category, timestamp, profileId, walletId))
        )
    }

    suspend fun deleteExpense(id: String) {
        SyncManager.appendOp("expense.delete", jsonObjectOf("id" to id))
    }

    suspend fun deleteIncome(id: String) {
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
        val expense = jsonObjectOf(
            "id" to newId(),
            "description" to "Transf. saída para $toWalletName",
            "amount" to amount,
            "category" to "Transferência",
            "timestamp" to timestamp,
            "profileId" to profileId,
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
            "profileId" to profileId,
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
        profileId: String?
    ) {
        val debt = jsonObjectOf(
            "id" to newId(),
            "title" to title,
            "totalAmount" to totalAmount,
            "paidAmount" to paidAmount,
            "dueDateMillis" to dueDateMillis,
            "isCompleted" to (paidAmount >= totalAmount),
            "profileId" to profileId,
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
        profileId: String?
    ) {
        val patch = jsonObjectOf(
            "title" to title,
            "totalAmount" to totalAmount,
            "paidAmount" to paidAmount,
            "dueDateMillis" to dueDateMillis,
            "isCompleted" to isCompleted,
            "profileId" to profileId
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
                "profileId" to profileId,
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
            "profileId" to profileId,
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
            "deadlineMillis" to deadlineMillis,
            "profileId" to profileId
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
                "profileId" to profileId,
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
        profileId: String?
    ) {
        val recurring = jsonObjectOf(
            "id" to newId(),
            "description" to description,
            "amount" to amount,
            "category" to category,
            "isExpense" to isExpense,
            "recurrenceType" to recurrenceType,
            "profileId" to profileId,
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
        profileId: String?
    ) {
        val patch = jsonObjectOf(
            "description" to description,
            "amount" to amount,
            "category" to category,
            "isExpense" to isExpense,
            "recurrenceType" to recurrenceType,
            "profileId" to profileId
        )
        SyncManager.appendOp("recurring.update", jsonObjectOf("id" to id, "patch" to patch))
    }

    suspend fun deleteRecurring(id: String) {
        SyncManager.appendOp("recurring.delete", jsonObjectOf("id" to id))
    }

    // --- Orçamentos ---

    suspend fun createBudget(category: String, limitAmount: Double, profileId: String?) {
        val budget = jsonObjectOf(
            "id" to newId(),
            "category" to category,
            "limitAmount" to limitAmount,
            "profileId" to profileId,
            "isDeleted" to false,
            "updatedAt" to now(),
            "source" to SOURCE_ANDROID
        )
        SyncManager.appendOp("budget.create", jsonObjectOf("budget" to budget))
    }

    suspend fun updateBudget(id: String, category: String, limitAmount: Double, profileId: String?) {
        val patch = jsonObjectOf(
            "category" to category,
            "limitAmount" to limitAmount,
            "profileId" to profileId
        )
        SyncManager.appendOp("budget.update", jsonObjectOf("id" to id, "patch" to patch))
    }

    suspend fun deleteBudget(id: String) {
        SyncManager.appendOp("budget.delete", jsonObjectOf("id" to id))
    }
}
