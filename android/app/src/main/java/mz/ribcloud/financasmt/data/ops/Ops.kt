package mz.ribcloud.financasmt.data.ops

import mz.ribcloud.financasmt.data.family.ROLE_ADMIN
import mz.ribcloud.financasmt.data.family.TRANSACTION_EDIT_WINDOW_MS
import mz.ribcloud.financasmt.data.family.TransactionOriginInfo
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
import kotlin.math.abs
import org.json.JSONArray
import org.json.JSONObject

// Port fiel de src/lib/ops.ts (web). O contrato está em docs/SYNC.md.
const val OPS_SCHEMA_VERSION = 3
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
    val source: String = SOURCE_ANDROID,
    val actorProfileId: String? = null,
    val actorRole: String? = null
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
        if (!actorProfileId.isNullOrBlank()) obj.put("actorProfileId", actorProfileId)
        if (!actorRole.isNullOrBlank()) obj.put("actorRole", actorRole)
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
        if (!actorProfileId.isNullOrBlank()) map["actorProfileId"] = actorProfileId
        if (!actorRole.isNullOrBlank()) map["actorRole"] = actorRole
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
                val schemaVersion = (value["schemaVersion"] as? Number)?.toInt() ?: 2
                val source = value["source"] as? String ?: SOURCE_ANDROID
                val actorProfileId = value["actorProfileId"] as? String
                val actorRole = value["actorRole"] as? String
                val payload = plainToJson(value["payload"]) as? JSONObject ?: JSONObject()
                DataOp(
                    opId, deviceId, lamport, clientTs, schemaVersion, type, payload, source,
                    actorProfileId, actorRole
                )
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
            val schemaVersion = obj.lng("schemaVersion", 2L).toInt()
            val source = obj.nstr("source") ?: SOURCE_ANDROID
            val payload = obj.optJSONObject("payload") ?: JSONObject()
            return DataOp(
                opId, deviceId, lamport, clientTs, schemaVersion, type, payload, source,
                obj.nstr("actorProfileId"), obj.nstr("actorRole")
            )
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

private data class TxOrigin(
    val op: DataOp,
    val isTransfer: Boolean
)

private class TxOrigins {
    val expenses = HashMap<String, TxOrigin>()
    val incomes = HashMap<String, TxOrigin>()

    fun map(kind: String): HashMap<String, TxOrigin> =
        if (kind == "expense") expenses else incomes

    fun clearAll() {
        expenses.clear(); incomes.clear()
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

private fun withActorProfile(raw: Any?, op: DataOp): Any? {
    val obj = toJsonObject(raw) ?: return raw
    val actor = op.actorProfileId
    if (actor.isNullOrBlank()) return obj
    val copy = obj.copyJson()
    copy.put("profileId", actor)
    return copy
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

private fun debtDirectionOf(debt: JSONObject): String =
    if (debt.str("direction") == "owed") "owed" else "owe"

private fun debtKindOf(debt: JSONObject): String =
    if (debt.str("kind") == "product") "product" else "money"

private fun normalizeDebtFields(entity: JSONObject) {
    val kind = debtKindOf(entity)
    entity.put("direction", debtDirectionOf(entity))
    entity.put("kind", kind)
    if (kind == "product") {
        entity.put("walletId", JSONObject.NULL)
    } else {
        val walletId = entity.nstr("walletId")
        if (walletId.isNullOrBlank()) entity.put("walletId", JSONObject.NULL)
    }
}

private fun debtWalletEffect(debt: JSONObject): Pair<String?, Double> {
    val walletId = debt.nstr("walletId")
    if (walletId.isNullOrBlank() || debtKindOf(debt) == "product") return null to 0.0
    val remaining = maxOf(0.0, debt.dbl("totalAmount") - debt.dbl("paidAmount"))
    val delta = if (debtDirectionOf(debt) == "owed") -remaining else remaining
    return walletId to delta
}

private const val LOAN_INCOME_PREFIX = "loan-in:"
private const val LOAN_EXPENSE_PREFIX = "loan-out:"
fun isLoanMovement(id: String) = id.startsWith(LOAN_INCOME_PREFIX) || id.startsWith(LOAN_EXPENSE_PREFIX)

// O saldo já é ajustado pela dívida. Este movimento só representa o fluxo no histórico.
private fun syncLoanMovement(maps: EntityMaps, debt: JSONObject, previous: JSONObject? = null, restoring: Boolean = false) {
    val outgoing = debtDirectionOf(debt) == "owed"
    val id = (if (outgoing) LOAN_EXPENSE_PREFIX else LOAN_INCOME_PREFIX) + debt.str("id")
    val history = if (outgoing) maps.expenses else maps.incomes
    if (outgoing) maps.incomes.remove(LOAN_INCOME_PREFIX + debt.str("id"))
    else maps.expenses.remove(LOAN_EXPENSE_PREFIX + debt.str("id"))
    val (wallet, delta) = debtWalletEffect(debt)
    val entry = history[id]
    val amount = when {
        restoring && entry != null -> entry.dbl("amount")
        previous != null && entry != null -> {
            // As amortizações têm movimentos próprios. Preserve o valor original.
            entry.dbl("amount") + (abs(delta) - abs(debtWalletEffect(previous).second))
        }
        else -> abs(delta)
    }
    if (wallet == null || debt.bool("isDeleted") || amount <= 0.0) {
        history.remove(id)
        return
    }
    history[id] = jsonObjectOf(
        "id" to id, "description" to "Empréstimo ${if (outgoing) "concedido" else "recebido"}: ${debt.str("title")}",
        "amount" to amount, "category" to "Outros", "walletId" to wallet,
        "timestamp" to (entry?.lng("timestamp") ?: debt.lng("updatedAt")),
        "profileId" to debt.nstr("profileId"), "isDeleted" to false,
        "updatedAt" to debt.lng("updatedAt"), "source" to debt.nstr("source")
    )
}

private fun applyDebtCreate(maps: EntityMaps, raw: Any?, op: DataOp) {
    val entity = normalizeEntity(raw, op) ?: return
    normalizeDebtFields(entity)
    maps.debts[entity.str("id")] = entity
    syncLoanMovement(maps, entity)
    val (walletId, delta) = debtWalletEffect(entity)
    adjustWallet(maps, walletId, delta)
}

private fun applyDebtUpdate(maps: EntityMaps, payload: JSONObject, op: DataOp) {
    val id = payload.nstr("id") ?: return
    val old = maps.debts[id] ?: return
    val patch = payload.optJSONObject("patch") ?: JSONObject()
    val merged = old.copyJson()
    val keys = patch.keys()
    while (keys.hasNext()) {
        val key = keys.next()
        if (key == "id" || key == "profileId" || key == "isDeleted" || key == "isTransfer") continue
        merged.put(key, patch.opt(key))
    }
    merged.put("id", id)
    merged.put("profileId", old.opt("profileId") ?: JSONObject.NULL)
    merged.put("isDeleted", old.bool("isDeleted"))
    merged.put("updatedAt", op.clientTs)
    merged.put("source", op.source)
    val next = normalizeEntity(merged, op) ?: return
    normalizeDebtFields(next)
    val oldEffect = debtWalletEffect(old)
    val newEffect = debtWalletEffect(next)
    if (oldEffect.first != null && oldEffect.first == newEffect.first) {
        adjustWallet(maps, oldEffect.first, newEffect.second - oldEffect.second)
    } else {
        if (oldEffect.first != null) adjustWallet(maps, oldEffect.first, -oldEffect.second)
        if (newEffect.first != null) adjustWallet(maps, newEffect.first, newEffect.second)
    }
    maps.debts[id] = next
    syncLoanMovement(maps, next, previous = old)
}

private fun applyDebtDelete(maps: EntityMaps, origins: TxOrigins, payload: JSONObject, op: DataOp) {
    val old = payload.nstr("id")?.let { maps.debts[it] }
    if (op.schemaVersion >= 3 && old?.bool("isDeleted") == true) return
    if (old != null) {
        val (walletId, delta) = debtWalletEffect(old)
        adjustWallet(maps, walletId, -delta)
        maps.incomes.remove(LOAN_INCOME_PREFIX + old.str("id"))
        maps.expenses.remove(LOAN_EXPENSE_PREFIX + old.str("id"))
    }
    softDelete(maps, origins, "debts", payload, op)
}

private fun txDelta(entity: JSONObject, kind: String): Double {
    if (entity.bool("isDeleted")) return 0.0
    val amount = entity.dbl("amount")
    return if (kind == "expense") -amount else amount
}

private fun recordOrigin(
    origins: TxOrigins,
    kind: String,
    id: String,
    op: DataOp,
    isTransfer: Boolean
) {
    if (id.isEmpty()) return
    origins.map(kind)[id] = TxOrigin(op, isTransfer || op.type == "transfer")
}

private fun canMutateTx(origins: TxOrigins, kind: String, id: String, op: DataOp): Boolean {
    if (isLoanMovement(id)) return false
    val origin = origins.map(kind)[id] ?: return false
    if (origin.isTransfer) return op.actorRole == ROLE_ADMIN
    if (op.actorProfileId.isNullOrBlank() || origin.op.actorProfileId != op.actorProfileId) return false
    return op.clientTs - origin.op.clientTs <= TRANSACTION_EDIT_WINDOW_MS
}

private fun createTx(
    maps: EntityMaps,
    origins: TxOrigins,
    kind: String,
    raw: Any?,
    op: DataOp
) {
    val collection = if (kind == "expense") "expenses" else "incomes"
    val entity = normalizeEntity(raw, op) ?: return
    val id = entity.str("id")
    val previous = maps[collection][id]
    if (previous != null) adjustWallet(maps, previous.nstr("walletId"), -txDelta(previous, kind))
    maps[collection][id] = entity
    recordOrigin(origins, kind, id, op, entity.bool("isTransfer"))
    adjustWallet(maps, entity.nstr("walletId"), txDelta(entity, kind))
}

// Apenas as novas correções alteram também o movimento associado. A origem
// identifica o par ou o pagamento, mesmo que se edite a descrição.
private fun applyLinkedChange(
    maps: EntityMaps, origins: TxOrigins, kind: String, old: JSONObject, next: JSONObject, op: DataOp
): Boolean {
    val id = old.str("id")
    if (!canMutateTx(origins, kind, id, op)) return false
    if (op.schemaVersion < 3) return true
    if (old.bool("isDeleted") || (!next.bool("isDeleted") && next.dbl("amount") <= 0.0)) return false
    val origin = origins.map(kind)[id] ?: return false
    val source = origin.op
    if (origin.isTransfer) {
        if (source.type != "transfer") return false
        val otherKind = if (kind == "expense") "income" else "expense"
        val history = if (otherKind == "income") maps.incomes else maps.expenses
        val otherId = source.payload.optJSONObject(otherKind)?.nstr("id") ?: return false
        val other = history[otherId] ?: return false
        if (other.bool("isDeleted") || origins.map(otherKind)[otherId]?.op !== source) return false
        fun active(row: JSONObject) = maps.wallets[row.str("walletId")]?.bool("isDeleted") == false
        if (!active(old) || !active(other)) return false
        next.put("walletId", old.opt("walletId"))
        next.put("category", old.opt("category"))
        val mirror = other.copyJson()
        mirror.put("amount", next.dbl("amount"))
        mirror.put("timestamp", next.opt("timestamp"))
        mirror.put("isDeleted", next.bool("isDeleted"))
        mirror.put("updatedAt", op.clientTs)
        mirror.put("source", op.source)
        adjustWallet(maps, other.nstr("walletId"), txDelta(mirror, otherKind) - txDelta(other, otherKind))
        history[otherId] = mirror
    } else if (source.type == "debt.amortize" || source.type == "goal.deposit") {
        val delta = (if (next.bool("isDeleted")) 0.0 else next.dbl("amount")) - old.dbl("amount")
        if (delta == 0.0) return true
        val isDebt = source.type == "debt.amortize"
        val parents = if (isDebt) maps.debts else maps.goals
        val parentId = source.payload.str(if (isDebt) "debtId" else "goalId")
        val parent = parents[parentId]
        if (parent != null && !parent.bool("isDeleted")) {
            // A carteira é ajustada pelo pagamento, sem repetir o empréstimo inicial.
            val field = if (isDebt) "paidAmount" else "currentAmount"
            val amount = maxOf(0.0, parent.dbl(field) + delta)
            val updated = parent.copyJson()
            updated.put(field, amount)
            if (isDebt) updated.put("isCompleted", amount >= parent.dbl("totalAmount"))
            updated.put("updatedAt", op.clientTs)
            updated.put("source", op.source)
            parents[parentId] = updated
        }
    }
    return true
}

private fun updateTx(
    maps: EntityMaps,
    origins: TxOrigins,
    kind: String,
    payload: JSONObject,
    op: DataOp
) {
    val collection = if (kind == "expense") "expenses" else "incomes"
    val id = payload.nstr("id") ?: return
    val old = maps[collection][id] ?: return
    val patch = payload.optJSONObject("patch") ?: JSONObject()
    val allowedKeys = listOf("description", "amount", "category", "timestamp", "walletId")
    val merged = old.copyJson()
    for (key in allowedKeys) {
        if (patch.has(key)) merged.put(key, patch.opt(key))
    }
    merged.put("id", id)
    merged.put("profileId", old.opt("profileId") ?: JSONObject.NULL)
    merged.put("isDeleted", old.bool("isDeleted"))
    merged.put("updatedAt", op.clientTs)
    merged.put("source", op.source)
    val next = normalizeEntity(merged, op) ?: return
    if (!applyLinkedChange(maps, origins, kind, old, next, op)) return
    if (next.nstr("walletId") == "") next.put("walletId", JSONObject.NULL)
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
        if (key == "id" || key == "profileId" || key == "isDeleted" || key == "isTransfer") continue
        merged.put(key, patch.opt(key))
    }
    merged.put("id", id)
    merged.put("profileId", old.opt("profileId") ?: JSONObject.NULL)
    merged.put("isDeleted", old.bool("isDeleted"))
    merged.put("updatedAt", op.clientTs)
    merged.put("source", op.source)
    val next = normalizeEntity(merged, op) ?: return
    maps[collection][id] = next
}

private fun softDelete(
    maps: EntityMaps,
    origins: TxOrigins,
    collection: String,
    payload: JSONObject,
    op: DataOp,
    kind: String? = null
) {
    val id = payload.nstr("id") ?: return
    val old = maps[collection][id] ?: return
    val updated = old.copyJson()
    updated.put("isDeleted", true)
    updated.put("updatedAt", op.clientTs)
    updated.put("source", op.source)
    if (kind != null) {
        if (!applyLinkedChange(maps, origins, kind, old, updated, op)) return
        if (!old.bool("isDeleted")) {
            adjustWallet(maps, old.nstr("walletId"), -txDelta(old, kind))
        }
    }
    maps[collection][id] = updated
}

fun matchTransactionOriginOp(op: DataOp, kind: String, entityId: String): Boolean {
    val payload = op.payload
    return if (kind == "expense") {
        when (op.type) {
            "expense.create" -> payload.optJSONObject("entity")?.nstr("id") == entityId
            "transfer" -> payload.optJSONObject("expense")?.nstr("id") == entityId
            "debt.amortize", "goal.deposit" -> payload.nstr("expenseId") == entityId
            else -> false
        }
    } else {
        when (op.type) {
            "income.create" -> payload.optJSONObject("entity")?.nstr("id") == entityId
            "transfer" -> payload.optJSONObject("income")?.nstr("id") == entityId
            "debt.amortize" -> payload.nstr("expenseId") == entityId
            else -> false
        }
    }
}

fun transactionOriginFromOps(
    ops: List<DataOp>,
    kind: String,
    entityId: String
): TransactionOriginInfo? {
    val matches = ops.filter { matchTransactionOriginOp(it, kind, entityId) }
    if (matches.isEmpty()) return null
    val first = sortOps(matches).first()
    return TransactionOriginInfo(
        type = first.type,
        actorProfileId = first.actorProfileId,
        clientTs = first.clientTs,
        mirrorId = if (first.type == "transfer") {
            first.payload.optJSONObject(if (kind == "expense") "income" else "expense")?.nstr("id")
        } else null
    )
}

private fun applyOp(maps: EntityMaps, origins: TxOrigins, op: DataOp) {
    val payload = op.payload
    when (op.type) {
        "snapshot.merge" -> {
            val collections = payload.optJSONObject("collections") ?: JSONObject()
            for (collection in DATA_COLLECTIONS) {
                for (raw in toList(collections.opt(collection))) {
                    val entity = normalizeEntity(raw, op) ?: continue
                    maps[collection][entity.str("id")] = entity
                    if (collection == "debts") syncLoanMovement(maps, entity, restoring = true)
                    if (collection == "expenses" || collection == "incomes") {
                        val kind = if (collection == "expenses") "expense" else "income"
                        val id = entity.str("id")
                        origins.map(kind).remove(id)
                        if (!op.actorProfileId.isNullOrBlank()) {
                            recordOrigin(origins, kind, id, op, entity.bool("isTransfer"))
                        }
                    }
                }
            }
        }
        "system.reset" -> {
            maps.clearAll()
            origins.clearAll()
        }
        "wallet.create" -> createEntity(maps, "wallets", payload.opt("wallet"), op)
        "wallet.delete" -> softDelete(maps, origins, "wallets", payload, op)
        "expense.create" -> createTx(maps, origins, "expense", withActorProfile(payload.opt("entity"), op), op)
        "income.create" -> createTx(maps, origins, "income", withActorProfile(payload.opt("entity"), op), op)
        "expense.update" -> updateTx(maps, origins, "expense", payload, op)
        "income.update" -> updateTx(maps, origins, "income", payload, op)
        "expense.delete" -> softDelete(maps, origins, "expenses", payload, op, "expense")
        "income.delete" -> softDelete(maps, origins, "incomes", payload, op, "income")
        "transfer" -> {
            createTx(maps, origins, "expense", withActorProfile(payload.opt("expense"), op), op)
            createTx(maps, origins, "income", withActorProfile(payload.opt("income"), op), op)
        }
        "debt.create" -> applyDebtCreate(maps, withActorProfile(payload.opt("debt"), op), op)
        "debt.update" -> applyDebtUpdate(maps, payload, op)
        "debt.delete" -> applyDebtDelete(maps, origins, payload, op)
        "debt.amortize" -> applyAmortize(maps, origins, payload, op)
        "goal.create" -> createEntity(maps, "goals", withActorProfile(payload.opt("goal"), op), op)
        "goal.update" -> updateEntity(maps, "goals", payload, op)
        "goal.delete" -> softDelete(maps, origins, "goals", payload, op)
        "goal.deposit" -> applyGoalDeposit(maps, origins, payload, op)
        "recurring.create" -> createEntity(maps, "recurrents", withActorProfile(payload.opt("recurring"), op), op)
        "recurring.update" -> updateEntity(maps, "recurrents", payload, op)
        "recurring.delete" -> softDelete(maps, origins, "recurrents", payload, op)
        "budget.create" -> createEntity(maps, "budgets", withActorProfile(payload.opt("budget"), op), op)
        "budget.update" -> updateEntity(maps, "budgets", payload, op)
        "budget.delete" -> softDelete(maps, origins, "budgets", payload, op)
        else -> Unit
    }
}

private fun applyAmortize(maps: EntityMaps, origins: TxOrigins, payload: JSONObject, op: DataOp) {
    val amount = payload.dbl("amount")
    val debtId = payload.nstr("debtId") ?: ""
    if (amount <= 0.0 || debtId.isEmpty()) return
    val debt = maps.debts[debtId]
    if (op.schemaVersion >= 3 && debt?.bool("isDeleted") == true) return
    val isReceivable = if (debt != null) debtDirectionOf(debt) == "owed" else payload.str("direction") == "owed"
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
        val timestamp = if (payload.has("timestamp") && !payload.isNull("timestamp")) payload.lng("timestamp") else op.clientTs
        val profileId = op.actorProfileId ?: payload.nstr("profileId")
        if (isReceivable) {
            val description = payload.nstr("description") ?: "Recebimento de Dívida: $title"
            val income = jsonObjectOf(
                "id" to expenseId,
                "description" to description,
                "amount" to amount,
                "category" to "Outros",
                "timestamp" to timestamp,
                "profileId" to profileId,
                "walletId" to walletId,
                "isDeleted" to false,
                "updatedAt" to op.clientTs,
                "source" to op.source
            )
            createTx(maps, origins, "income", income, op)
        } else {
            val description = payload.nstr("description") ?: "Amortização de Dívida: $title"
            val expense = jsonObjectOf(
                "id" to expenseId,
                "description" to description,
                "amount" to amount,
                "category" to "Outros",
                "timestamp" to timestamp,
                "profileId" to profileId,
                "walletId" to walletId,
                "isDeleted" to false,
                "updatedAt" to op.clientTs,
                "source" to op.source
            )
            createTx(maps, origins, "expense", expense, op)
        }
    }
}

private fun applyGoalDeposit(maps: EntityMaps, origins: TxOrigins, payload: JSONObject, op: DataOp) {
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
            "profileId" to (op.actorProfileId ?: payload.nstr("profileId")),
            "walletId" to walletId,
            "isDeleted" to false,
            "updatedAt" to op.clientTs,
            "source" to op.source
        )
        createTx(maps, origins, "expense", expense, op)
    }
}

fun project(ops: List<DataOp>): ProjectionState {
    val maps = EntityMaps()
    val origins = TxOrigins()
    for (op in sortOps(ops)) applyOp(maps, origins, op)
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
