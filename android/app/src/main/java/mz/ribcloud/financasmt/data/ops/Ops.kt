package mz.ribcloud.financasmt.data.ops

import mz.ribcloud.financasmt.data.model.CategoryBudget
import mz.ribcloud.financasmt.data.model.Debt
import mz.ribcloud.financasmt.data.model.Expense
import mz.ribcloud.financasmt.data.model.Goal
import mz.ribcloud.financasmt.data.model.Income
import mz.ribcloud.financasmt.data.model.RecurringTransaction
import mz.ribcloud.financasmt.data.model.Wallet
import mz.ribcloud.financasmt.data.model.toBudget
import mz.ribcloud.financasmt.data.model.toDebt
import mz.ribcloud.financasmt.data.model.toExpense
import mz.ribcloud.financasmt.data.model.toGoal
import mz.ribcloud.financasmt.data.model.toIncome
import mz.ribcloud.financasmt.data.model.toRecurring
import mz.ribcloud.financasmt.data.model.toWallet
import org.json.JSONArray
import org.json.JSONObject

// Port fiel de src/lib/ops.ts (web). O contrato está em docs/SYNC.md.
const val OPS_SCHEMA_VERSION = 2
const val SOURCE_ANDROID = "android"

val DATA_COLLECTIONS: List<String> = listOf(
    "expenses", "incomes", "wallets", "debts", "goals", "recurrents", "budgets"
)

data class ProjectionState(
    val expenses: List<Expense> = emptyList(),
    val incomes: List<Income> = emptyList(),
    val wallets: List<Wallet> = emptyList(),
    val debts: List<Debt> = emptyList(),
    val goals: List<Goal> = emptyList(),
    val recurrents: List<RecurringTransaction> = emptyList(),
    val budgets: List<CategoryBudget> = emptyList()
)

data class DataOp(
    val opId: String,
    val deviceId: String,
    val lamport: Long,
    val clientTs: Long,
    val schemaVersion: Int = OPS_SCHEMA_VERSION,
    val type: String,
    val payload: JSONObject = JSONObject(),
    val source: String = SOURCE_ANDROID
) {
    fun toJsonString(): String {
        val obj = JSONObject()
        obj.put("opId", opId)
        obj.put("deviceId", deviceId)
        obj.put("lamport", lamport)
        obj.put("clientTs", clientTs)
        obj.put("schemaVersion", schemaVersion)
        obj.put("type", type)
        obj.put("payload", payload)
        obj.put("source", source)
        return obj.toString()
    }

    fun toFirebaseMap(): Map<String, Any?> {
        val map = LinkedHashMap<String, Any?>()
        map["opId"] = opId
        map["deviceId"] = deviceId
        map["lamport"] = lamport
        map["clientTs"] = clientTs
        map["schemaVersion"] = schemaVersion
        map["type"] = type
        map["source"] = source
        val plain = jsonToPlain(payload)
        if (plain is Map<*, *> && plain.isNotEmpty()) map["payload"] = plain
        return map
    }

    companion object {
        fun fromJsonString(raw: String): DataOp? {
            return try {
                fromJsonObject(JSONObject(raw))
            } catch (_: Exception) {
                null
            }
        }

        fun fromFirebaseValue(value: Any?): DataOp? {
            return try {
                if (value !is Map<*, *>) return null
                val opId = value["opId"] as? String ?: return null
                val type = value["type"] as? String ?: return null
                val deviceId = value["deviceId"] as? String ?: return null
                val lamport = (value["lamport"] as? Number)?.toLong() ?: return null
                val clientTs = (value["clientTs"] as? Number)?.toLong() ?: 0L
                val schemaVersion = (value["schemaVersion"] as? Number)?.toInt() ?: OPS_SCHEMA_VERSION
                val source = value["source"] as? String ?: SOURCE_ANDROID
                val payload = plainToJson(value["payload"]) as? JSONObject ?: JSONObject()
                DataOp(opId, deviceId, lamport, clientTs, schemaVersion, type, payload, source)
            } catch (_: Exception) {
                null
            }
        }

        private fun fromJsonObject(obj: JSONObject): DataOp? {
            val opId = obj.nstr("opId") ?: return null
            val type = obj.nstr("type") ?: return null
            val deviceId = obj.nstr("deviceId") ?: return null
            val lamport = obj.lng("lamport", 0L)
            val clientTs = obj.lng("clientTs", 0L)
            val schemaVersion = obj.lng("schemaVersion", OPS_SCHEMA_VERSION.toLong()).toInt()
            val source = obj.nstr("source") ?: SOURCE_ANDROID
            val payload = obj.optJSONObject("payload") ?: JSONObject()
            return DataOp(opId, deviceId, lamport, clientTs, schemaVersion, type, payload, source)
        }
    }
}

fun compareOps(a: DataOp, b: DataOp): Int {
    if (a.lamport != b.lamport) return a.lamport.compareTo(b.lamport)
    val device = a.deviceId.compareTo(b.deviceId)
    if (device != 0) return device
    return a.opId.compareTo(b.opId)
}

fun sortOps(ops: List<DataOp>): List<DataOp> {
    val unique = LinkedHashMap<String, DataOp>()
    for (op in ops) {
        if (op.opId.isEmpty()) continue
        if (!unique.containsKey(op.opId)) unique[op.opId] = op
    }
    return unique.values.sortedWith(::compareOps)
}

private class EntityMaps {
    val expenses = LinkedHashMap<String, JSONObject>()
    val incomes = LinkedHashMap<String, JSONObject>()
    val wallets = LinkedHashMap<String, JSONObject>()
    val debts = LinkedHashMap<String, JSONObject>()
    val goals = LinkedHashMap<String, JSONObject>()
    val recurrents = LinkedHashMap<String, JSONObject>()
    val budgets = LinkedHashMap<String, JSONObject>()

    operator fun get(collection: String): LinkedHashMap<String, JSONObject> = when (collection) {
        "expenses" -> expenses
        "incomes" -> incomes
        "wallets" -> wallets
        "debts" -> debts
        "goals" -> goals
        "recurrents" -> recurrents
        "budgets" -> budgets
        else -> LinkedHashMap()
    }

    fun clearAll() {
        expenses.clear(); incomes.clear(); wallets.clear(); debts.clear()
        goals.clear(); recurrents.clear(); budgets.clear()
    }
}

private fun normalizeEntity(raw: Any?, op: DataOp): JSONObject? {
    val source = toJsonObject(raw) ?: return null
    val id = source.nstr("id")
    if (id.isNullOrEmpty()) return null
    val entity = source.copyJson()
    entity.put("id", id)
    if (!entity.has("profileId") || entity.isNull("profileId")) entity.put("profileId", JSONObject.NULL)
    entity.put("isDeleted", entity.bool("isDeleted", false))
    val updatedAt = if (entity.has("updatedAt") && !entity.isNull("updatedAt")) entity.lng("updatedAt", op.clientTs) else op.clientTs
    entity.put("updatedAt", updatedAt)
    if (!entity.has("source") || entity.isNull("source")) entity.put("source", op.source)
    return entity
}

private fun adjustWallet(maps: EntityMaps, walletId: Any?, delta: Double) {
    val id = walletId as? String ?: return
    if (id.isEmpty() || !delta.isFinite() || delta == 0.0) return
    val wallet = maps.wallets[id] ?: return
    if (wallet.bool("isDeleted")) return
    val current = wallet.dbl("currentBalance")
    val updated = wallet.copyJson()
    updated.put("currentBalance", current + delta)
    maps.wallets[id] = updated
}

private fun txDelta(entity: JSONObject, kind: String): Double {
    if (entity.bool("isDeleted")) return 0.0
    val amount = entity.dbl("amount")
    return if (kind == "expense") -amount else amount
}

private fun createTx(maps: EntityMaps, kind: String, raw: Any?, op: DataOp) {
    val collection = if (kind == "expense") "expenses" else "incomes"
    val entity = normalizeEntity(raw, op) ?: return
    val id = entity.str("id")
    val previous = maps[collection][id]
    if (previous != null) adjustWallet(maps, previous.nstr("walletId"), -txDelta(previous, kind))
    maps[collection][id] = entity
    adjustWallet(maps, entity.nstr("walletId"), txDelta(entity, kind))
}

private fun updateTx(maps: EntityMaps, kind: String, payload: JSONObject, op: DataOp) {
    val collection = if (kind == "expense") "expenses" else "incomes"
    val id = payload.nstr("id") ?: return
    val old = maps[collection][id] ?: return
    val patch = payload.optJSONObject("patch") ?: JSONObject()
    val merged = old.copyJson()
    val keys = patch.keys()
    while (keys.hasNext()) {
        val key = keys.next()
        merged.put(key, patch.opt(key))
    }
    merged.put("id", id)
    merged.put("updatedAt", op.clientTs)
    merged.put("source", op.source)
    val next = normalizeEntity(merged, op) ?: return
    adjustWallet(maps, old.nstr("walletId"), -txDelta(old, kind))
    maps[collection][id] = next
    adjustWallet(maps, next.nstr("walletId"), txDelta(next, kind))
}

private fun createEntity(maps: EntityMaps, collection: String, raw: Any?, op: DataOp) {
    val entity = normalizeEntity(raw, op) ?: return
    maps[collection][entity.str("id")] = entity
}

private fun updateEntity(maps: EntityMaps, collection: String, payload: JSONObject, op: DataOp) {
    val id = payload.nstr("id") ?: return
    val old = maps[collection][id] ?: return
    val patch = payload.optJSONObject("patch") ?: JSONObject()
    val merged = old.copyJson()
    val keys = patch.keys()
    while (keys.hasNext()) {
        val key = keys.next()
        merged.put(key, patch.opt(key))
    }
    merged.put("id", id)
    merged.put("updatedAt", op.clientTs)
    merged.put("source", op.source)
    val next = normalizeEntity(merged, op) ?: return
    maps[collection][id] = next
}

private fun softDelete(maps: EntityMaps, collection: String, payload: JSONObject, op: DataOp, kind: String? = null) {
    val id = payload.nstr("id") ?: return
    val old = maps[collection][id] ?: return
    if (kind != null && !old.bool("isDeleted")) {
        adjustWallet(maps, old.nstr("walletId"), -txDelta(old, kind))
    }
    val updated = old.copyJson()
    updated.put("isDeleted", true)
    updated.put("updatedAt", op.clientTs)
    updated.put("source", op.source)
    maps[collection][id] = updated
}

private fun applyOp(maps: EntityMaps, op: DataOp) {
    val payload = op.payload
    when (op.type) {
        "snapshot.merge" -> {
            val collections = payload.optJSONObject("collections") ?: JSONObject()
            for (collection in DATA_COLLECTIONS) {
                for (raw in toList(collections.opt(collection))) {
                    val entity = normalizeEntity(raw, op) ?: continue
                    maps[collection][entity.str("id")] = entity
                }
            }
        }
        "system.reset" -> maps.clearAll()
        "wallet.create" -> createEntity(maps, "wallets", payload.opt("wallet"), op)
        "wallet.delete" -> softDelete(maps, "wallets", payload, op)
        "expense.create" -> createTx(maps, "expense", payload.opt("entity"), op)
        "income.create" -> createTx(maps, "income", payload.opt("entity"), op)
        "expense.update" -> updateTx(maps, "expense", payload, op)
        "income.update" -> updateTx(maps, "income", payload, op)
        "expense.delete" -> softDelete(maps, "expenses", payload, op, "expense")
        "income.delete" -> softDelete(maps, "incomes", payload, op, "income")
        "transfer" -> {
            createTx(maps, "expense", payload.opt("expense"), op)
            createTx(maps, "income", payload.opt("income"), op)
        }
        "debt.create" -> createEntity(maps, "debts", payload.opt("debt"), op)
        "debt.update" -> updateEntity(maps, "debts", payload, op)
        "debt.delete" -> softDelete(maps, "debts", payload, op)
        "debt.amortize" -> applyAmortize(maps, payload, op)
        "goal.create" -> createEntity(maps, "goals", payload.opt("goal"), op)
        "goal.update" -> updateEntity(maps, "goals", payload, op)
        "goal.delete" -> softDelete(maps, "goals", payload, op)
        "goal.deposit" -> applyGoalDeposit(maps, payload, op)
        "recurring.create" -> createEntity(maps, "recurrents", payload.opt("recurring"), op)
        "recurring.update" -> updateEntity(maps, "recurrents", payload, op)
        "recurring.delete" -> softDelete(maps, "recurrents", payload, op)
        "budget.create" -> createEntity(maps, "budgets", payload.opt("budget"), op)
        "budget.update" -> updateEntity(maps, "budgets", payload, op)
        "budget.delete" -> softDelete(maps, "budgets", payload, op)
        else -> Unit
    }
}

private fun applyAmortize(maps: EntityMaps, payload: JSONObject, op: DataOp) {
    val amount = payload.dbl("amount")
    val debtId = payload.nstr("debtId") ?: ""
    if (amount <= 0.0 || debtId.isEmpty()) return
    val debt = maps.debts[debtId]
    if (debt != null && !debt.bool("isDeleted")) {
        val paid = debt.dbl("paidAmount") + amount
        val total = debt.dbl("totalAmount")
        val updated = debt.copyJson()
        updated.put("paidAmount", paid)
        updated.put("isCompleted", paid >= total)
        updated.put("updatedAt", op.clientTs)
        updated.put("source", op.source)
        maps.debts[debtId] = updated
    }
    val walletId = payload.nstr("walletId")
    val expenseId = payload.nstr("expenseId")
    if (!walletId.isNullOrEmpty() && !expenseId.isNullOrEmpty()) {
        val title = payload.nstr("title") ?: debt?.str("title") ?: ""
        val description = payload.nstr("description") ?: "Amortização de Dívida: $title"
        val timestamp = if (payload.has("timestamp") && !payload.isNull("timestamp")) payload.lng("timestamp") else op.clientTs
        val expense = jsonObjectOf(
            "id" to expenseId,
            "description" to description,
            "amount" to amount,
            "category" to "Outros",
            "timestamp" to timestamp,
            "profileId" to payload.nstr("profileId"),
            "walletId" to walletId,
            "isDeleted" to false,
            "updatedAt" to op.clientTs,
            "source" to op.source
        )
        createTx(maps, "expense", expense, op)
    }
}

private fun applyGoalDeposit(maps: EntityMaps, payload: JSONObject, op: DataOp) {
    val amount = payload.dbl("amount")
    val goalId = payload.nstr("goalId") ?: ""
    if (amount <= 0.0 || goalId.isEmpty()) return
    val goal = maps.goals[goalId]
    if (goal != null && !goal.bool("isDeleted")) {
        val updated = goal.copyJson()
        updated.put("currentAmount", maxOf(0.0, goal.dbl("currentAmount") + amount))
        updated.put("updatedAt", op.clientTs)
        updated.put("source", op.source)
        maps.goals[goalId] = updated
    }
    val walletId = payload.nstr("walletId")
    val expenseId = payload.nstr("expenseId")
    if (!walletId.isNullOrEmpty() && !expenseId.isNullOrEmpty()) {
        val title = payload.nstr("title") ?: goal?.str("title") ?: ""
        val description = payload.nstr("description") ?: "Depósito para Objetivo: $title"
        val timestamp = if (payload.has("timestamp") && !payload.isNull("timestamp")) payload.lng("timestamp") else op.clientTs
        val expense = jsonObjectOf(
            "id" to expenseId,
            "description" to description,
            "amount" to amount,
            "category" to "Outros",
            "timestamp" to timestamp,
            "profileId" to payload.nstr("profileId"),
            "walletId" to walletId,
            "isDeleted" to false,
            "updatedAt" to op.clientTs,
            "source" to op.source
        )
        createTx(maps, "expense", expense, op)
    }
}

fun project(ops: List<DataOp>): ProjectionState {
    val maps = EntityMaps()
    for (op in sortOps(ops)) applyOp(maps, op)
    return ProjectionState(
        expenses = maps.expenses.values.filter { !it.bool("isDeleted") }.sortedBy { it.str("id") }.map { it.toExpense() },
        incomes = maps.incomes.values.filter { !it.bool("isDeleted") }.sortedBy { it.str("id") }.map { it.toIncome() },
        wallets = maps.wallets.values.filter { !it.bool("isDeleted") }.sortedBy { it.str("id") }.map { it.toWallet() },
        debts = maps.debts.values.filter { !it.bool("isDeleted") }.sortedBy { it.str("id") }.map { it.toDebt() },
        goals = maps.goals.values.filter { !it.bool("isDeleted") }.sortedBy { it.str("id") }.map { it.toGoal() },
        recurrents = maps.recurrents.values.filter { !it.bool("isDeleted") }.sortedBy { it.str("id") }.map { it.toRecurring() },
        budgets = maps.budgets.values.filter { !it.bool("isDeleted") }.sortedBy { it.str("id") }.map { it.toBudget() }
    )
}

fun buildSnapshotMergeOp(
    opId: String,
    deviceId: String,
    clientTs: Long,
    collections: Map<String, Any?>,
    lamport: Long = 0L,
    source: String = SOURCE_ANDROID
): DataOp {
    val normalized = JSONObject()
    for (collection in DATA_COLLECTIONS) {
        val array = JSONArray()
        for (item in toList(collections[collection])) array.put(item)
        normalized.put(collection, array)
    }
    return DataOp(
        opId = opId,
        deviceId = deviceId,
        lamport = lamport,
        clientTs = clientTs,
        schemaVersion = OPS_SCHEMA_VERSION,
        type = "snapshot.merge",
        payload = jsonObjectOf("collections" to normalized),
        source = source
    )
}
