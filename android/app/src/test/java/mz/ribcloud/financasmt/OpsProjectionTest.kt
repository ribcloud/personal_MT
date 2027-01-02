package mz.ribcloud.financasmt

import mz.ribcloud.financasmt.data.ops.DataOp
import mz.ribcloud.financasmt.data.ops.OPS_SCHEMA_VERSION
import mz.ribcloud.financasmt.data.ops.buildSnapshotMergeOp
import mz.ribcloud.financasmt.data.ops.jsonObjectOf
import mz.ribcloud.financasmt.data.ops.project
import mz.ribcloud.financasmt.data.ops.sortOps
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class OpsProjectionTest {
    private var counter = 0

    private fun op(
        deviceId: String,
        lamport: Long,
        type: String,
        payload: JSONObject,
        opId: String? = null,
        actorProfileId: String? = "user-1",
        actorRole: String? = "member"
    ): DataOp {
        counter += 1
        return DataOp(
            opId = opId ?: "$deviceId-op-$counter",
            deviceId = deviceId,
            lamport = lamport,
            clientTs = 1_700_000_000_000L + counter,
            schemaVersion = OPS_SCHEMA_VERSION,
            type = type,
            payload = payload,
            source = "web",
            actorProfileId = actorProfileId,
            actorRole = actorRole
        )
    }

    private fun wallet(id: String, name: String, balance: Double) = jsonObjectOf(
        "id" to id, "name" to name, "currentBalance" to balance, "profileId" to "user-1",
        "isDeleted" to false, "updatedAt" to 1L, "source" to "web"
    )

    private fun withExtra(obj: JSONObject, extra: JSONObject): JSONObject {
        val keys = extra.keys()
        while (keys.hasNext()) {
            val key = keys.next()
            obj.put(key, extra.opt(key))
        }
        return obj
    }

    private fun expense(id: String, amount: Double, walletId: String?, extra: JSONObject = JSONObject()): JSONObject = withExtra(
        jsonObjectOf(
            "id" to id, "description" to "Gasto $id", "amount" to amount,
            "category" to "Alimentação", "timestamp" to 1_700_000_000_000L,
            "profileId" to "user-1", "walletId" to walletId, "isDeleted" to false, "updatedAt" to 1L, "source" to "web"
        ),
        extra
    )

    private fun income(id: String, amount: Double, walletId: String?, extra: JSONObject = JSONObject()): JSONObject = withExtra(
        jsonObjectOf(
            "id" to id, "description" to "Ganho $id", "amount" to amount,
            "category" to "Salário", "timestamp" to 1_700_000_000_000L,
            "profileId" to "user-1", "walletId" to walletId, "isDeleted" to false, "updatedAt" to 1L, "source" to "web"
        ),
        extra
    )

    private fun baseline(collections: Map<String, Any?>, deviceId: String = "seed", opId: String = "baseline") =
        buildSnapshotMergeOp(opId, deviceId, 1_600_000_000_000L, collections, 0L, "web")

    @Test
    fun twoOfflineDevicesOnSameWalletNeverOverwriteEachOther() {
        val ops = listOf(
            baseline(mapOf("wallets" to listOf(wallet("w1", "Conta", 1000.0)))),
            op("device-a", 1, "expense.create", jsonObjectOf("entity" to expense("a-exp", 100.0, "w1"))),
            op("device-b", 1, "income.create", jsonObjectOf("entity" to income("b-inc", 200.0, "w1")))
        )
        for (order in listOf(ops, ops.reversed(), ops.shuffled())) {
            val state = project(order)
            assertEquals(1100.0, state.wallets.first().currentBalance, 0.001)
            assertTrue(state.expenses.any { it.id == "a-exp" })
            assertTrue(state.incomes.any { it.id == "b-inc" })
        }
    }

    @Test
    fun projectionIsOrderIndependentAndDedupesRetries() {
        val ops = listOf(
            baseline(mapOf("wallets" to listOf(wallet("w1", "Carteira", 1000.0), wallet("w2", "Poupança", 0.0)))),
            op("dev-a", 1, "expense.create", jsonObjectOf("entity" to expense("e1", 100.0, "w1"))),
            op("dev-b", 1, "income.create", jsonObjectOf("entity" to income("i1", 250.0, "w1"))),
            op(
                "dev-b", 2, "transfer", jsonObjectOf(
                    "expense" to expense("t-out", 50.0, "w1", jsonObjectOf("category" to "Transferência", "isTransfer" to true)),
                    "income" to income("t-in", 50.0, "w2", jsonObjectOf("category" to "Transferência", "isTransfer" to true))
                )
            )
        )
        val reference = project(ops)
        assertEquals(reference, project(ops + ops[1] + ops[3]))
        assertEquals(reference, project(ops.shuffled()))
        assertEquals(1100.0, reference.wallets.first { it.id == "w1" }.currentBalance, 0.001)
        assertEquals(50.0, reference.wallets.first { it.id == "w2" }.currentBalance, 0.001)
    }

    @Test
    fun concurrentEditsConvergeToTheSameWinnerAndBalance() {
        val base = baseline(mapOf("wallets" to listOf(wallet("w1", "Conta", 1000.0))))
        val create = op("device-a", 1, "expense.create", jsonObjectOf("entity" to expense("e1", 100.0, "w1")))
        val editA = op("device-a", 2, "expense.update", jsonObjectOf("id" to "e1", "patch" to jsonObjectOf("amount" to 150.0)))
        val editB = op("device-b", 2, "expense.update", jsonObjectOf("id" to "e1", "patch" to jsonObjectOf("amount" to 200.0)))
        val ops = listOf(base, create, editA, editB)
        for (order in listOf(ops, listOf(base, create, editB, editA), ops.shuffled())) {
            val state = project(order)
            // Empate de lamport -> device-b ganha.
            assertEquals(200.0, state.expenses.first { it.id == "e1" }.amount, 0.001)
            assertEquals(800.0, state.wallets.first().currentBalance, 0.001)
        }
    }

    @Test
    fun deletesRevertWalletOnceAndRetriesAreIdempotent() {
        val base = baseline(mapOf("wallets" to listOf(wallet("w1", "Conta", 1000.0))))
        val create = op("device-a", 1, "expense.create", jsonObjectOf("entity" to expense("e1", 150.0, "w1")))
        val remove = op("device-a", 2, "expense.delete", jsonObjectOf("id" to "e1"), "delete-e1")
        val lateDelete = op("device-b", 3, "expense.delete", jsonObjectOf("id" to "e1"))

        val state = project(listOf(base, create, remove, remove))
        assertEquals(1000.0, state.wallets.first().currentBalance, 0.001)
        assertTrue(state.expenses.none { it.id == "e1" })

        val state2 = project(listOf(base, create, remove, lateDelete))
        assertEquals(1000.0, state2.wallets.first().currentBalance, 0.001)
    }

    @Test
    fun transferCreatesMirrorsAndAdjustsWallets() {
        val base = baseline(mapOf("wallets" to listOf(wallet("w1", "Origem", 500.0), wallet("w2", "Destino", 100.0))))
        val transfer = op(
            "device-a", 1, "transfer", jsonObjectOf(
                "expense" to expense("t-out", 120.0, "w1", jsonObjectOf("category" to "Transferência", "isTransfer" to true)),
                "income" to income("t-in", 120.0, "w2", jsonObjectOf("category" to "Transferência", "isTransfer" to true))
            )
        )
        val state = project(listOf(base, transfer))
        assertEquals(380.0, state.wallets.first { it.id == "w1" }.currentBalance, 0.001)
        assertEquals(220.0, state.wallets.first { it.id == "w2" }.currentBalance, 0.001)
        assertTrue(state.expenses.first { it.id == "t-out" }.isTransfer)
        assertTrue(state.incomes.first { it.id == "t-in" }.isTransfer)
    }

    @Test
    fun debtAmortizationAndGoalDepositUpdateEverything() {
        val base = baseline(mapOf("wallets" to listOf(wallet("w1", "Conta", 500.0))))
        val debt = op(
            "device-a", 1, "debt.create", jsonObjectOf(
                "debt" to jsonObjectOf(
                    "id" to "d1", "title" to "Empréstimo", "totalAmount" to 1000.0, "paidAmount" to 0.0,
                    "dueDateMillis" to 1_800_000_000_000L, "isCompleted" to false, "profileId" to "user-1",
                    "isDeleted" to false, "updatedAt" to 1L
                )
            )
        )
        val amortize = op(
            "device-a", 2, "debt.amortize", jsonObjectOf(
                "debtId" to "d1", "title" to "Empréstimo", "amount" to 200.0, "walletId" to "w1",
                "expenseId" to "exp-1", "profileId" to "user-1", "timestamp" to 1_700_000_000_100L
            )
        )
        val goal = op(
            "device-a", 3, "goal.create", jsonObjectOf(
                "goal" to jsonObjectOf(
                    "id" to "g1", "title" to "Fundo", "targetAmount" to 1000.0, "currentAmount" to 100.0,
                    "deadlineMillis" to 1_800_000_000_000L, "profileId" to "user-1", "isDeleted" to false, "updatedAt" to 1L
                )
            )
        )
        val deposit = op(
            "device-a", 4, "goal.deposit", jsonObjectOf(
                "goalId" to "g1", "title" to "Fundo", "amount" to 150.0, "walletId" to "w1",
                "expenseId" to "exp-2", "profileId" to "user-1", "timestamp" to 1_700_000_000_200L
            )
        )
        val state = project(listOf(base, debt, amortize, goal, deposit))
        assertEquals(200.0, state.debts.first().paidAmount, 0.001)
        assertFalse(state.debts.first().isCompleted)
        assertEquals(250.0, state.goals.first().currentAmount, 0.001)
        assertEquals(150.0, state.wallets.first().currentBalance, 0.001)
        assertEquals("Amortização de Dívida: Empréstimo", state.expenses.first { it.id == "exp-1" }.description)
        assertEquals("Depósito para Objetivo: Fundo", state.expenses.first { it.id == "exp-2" }.description)
    }

    @Test
    fun moneyDebtsCanBeCreatedLinkedUnlinkedAndSettledWithoutAWallet() {
        for (direction in listOf("owe", "owed")) {
            val base = baseline(mapOf("wallets" to listOf(wallet("w1", "Conta", 500.0))))
            val create = op("device-a", 1, "debt.create", jsonObjectOf(
                "debt" to jsonObjectOf(
                    "id" to "d1", "title" to "Teste", "kind" to "money", "direction" to direction,
                    "totalAmount" to 100.0, "paidAmount" to 0.0
                )
            ))
            fun update(ts: Long, patch: JSONObject) = op("device-a", ts, "debt.update",
                jsonObjectOf("id" to "d1", "patch" to patch))
            val link = update(2, jsonObjectOf("walletId" to "w1"))
            val rename = update(3, jsonObjectOf("title" to "Novo"))
            val unlink = update(4, jsonObjectOf("walletId" to ""))
            val settle = op("device-a", 5, "debt.amortize", jsonObjectOf(
                "debtId" to "d1", "amount" to 100.0, "expenseId" to "tx"
            ))

            val linked = project(listOf(base, create, link, rename))
            assertEquals("w1", linked.debts.single().walletId)
            assertEquals(if (direction == "owe") 600.0 else 400.0, linked.wallets.single().currentBalance, 0.001)
            for (ops in listOf(listOf(base, create), listOf(base, create, link, rename, unlink))) {
                val state = project(ops + settle)
                assertEquals(null, state.debts.single().walletId)
                assertEquals(100.0, state.debts.single().paidAmount, 0.001)
                assertTrue(state.debts.single().isCompleted)
                assertEquals(500.0, state.wallets.single().currentBalance, 0.001)
                assertTrue(state.incomes.isEmpty() && state.expenses.isEmpty())
            }
            val paid = project(listOf(base, create, link, settle))
            assertEquals(linked.wallets.single().currentBalance, paid.wallets.single().currentBalance, 0.001)
            assertTrue(paid.debts.single().isCompleted)
        }
    }

    @Test
    fun payableDebtCreditsWalletAndAdjustsOnUpdatePayDelete() {
        val base = baseline(mapOf("wallets" to listOf(wallet("w1", "Conta", 500.0))))
        val create = op(
            "device-a", 1, "debt.create", jsonObjectOf(
                "debt" to jsonObjectOf(
                    "id" to "d-pay", "title" to "Empréstimo", "totalAmount" to 1000.0, "paidAmount" to 100.0,
                    "dueDateMillis" to 1_800_000_000_000L, "isCompleted" to false, "profileId" to "user-1",
                    "direction" to "owe", "walletId" to "w1", "isDeleted" to false, "updatedAt" to 1L
                )
            )
        )
        var state = project(listOf(base, create))
        assertEquals(1400.0, state.wallets.first().currentBalance, 0.001)
        assertEquals("owe", state.debts.first().direction)
        assertEquals("w1", state.debts.first().walletId)
        val opening = state.incomes.single()
        assertEquals(900.0, opening.amount, 0.001)
        assertEquals("Empréstimo recebido: Empréstimo", opening.description)
        assertEquals("w1", opening.walletId)

        val update = op("device-a", 2, "debt.update", jsonObjectOf("id" to "d-pay", "patch" to jsonObjectOf("totalAmount" to 1200.0)))
        state = project(listOf(base, create, update))
        assertEquals(1600.0, state.wallets.first().currentBalance, 0.001)

        val pay = op(
            "device-a", 3, "debt.amortize", jsonObjectOf(
                "debtId" to "d-pay", "title" to "Empréstimo", "amount" to 300.0, "walletId" to "w1",
                "expenseId" to "exp-pay", "profileId" to "user-1"
            )
        )
        state = project(listOf(base, create, update, pay))
        assertEquals(1300.0, state.wallets.first().currentBalance, 0.001)
        assertEquals(400.0, state.debts.first().paidAmount, 0.001)
        assertEquals(1100.0, state.incomes.single().amount, 0.001)
        assertEquals(opening.timestamp, state.incomes.single().timestamp)
        assertEquals("Amortização de Dívida: Empréstimo", state.expenses.first { it.id == "exp-pay" }.description)

        val del = op("device-a", 4, "debt.delete", jsonObjectOf("id" to "d-pay"))
        state = project(listOf(base, create, update, pay, del))
        assertEquals(500.0, state.wallets.first().currentBalance, 0.001)
        assertTrue(state.debts.none { it.id == "d-pay" })
        assertTrue(state.incomes.isEmpty())
    }

    @Test
    fun receivableMoneyDebtDebitsWalletOnCreateAndCreditsOnReceive() {
        val base = baseline(mapOf("wallets" to listOf(wallet("w1", "Conta", 500.0), wallet("w2", "Poupança", 100.0))))
        val create = op(
            "device-a", 1, "debt.create", jsonObjectOf(
                "debt" to jsonObjectOf(
                    "id" to "d-rec", "title" to "Empréstimo João", "totalAmount" to 800.0, "paidAmount" to 0.0,
                    "dueDateMillis" to 1_800_000_000_000L, "isCompleted" to false, "profileId" to "user-1",
                    "direction" to "owed", "kind" to "money", "walletId" to "w1", "isDeleted" to false, "updatedAt" to 1L
                )
            )
        )
        var state = project(listOf(base, create))
        assertEquals(-300.0, state.wallets.first { it.id == "w1" }.currentBalance, 0.001)
        assertEquals(100.0, state.wallets.first { it.id == "w2" }.currentBalance, 0.001)
        assertEquals("owed", state.debts.first().direction)
        assertEquals("money", state.debts.first().kind)
        assertEquals("w1", state.debts.first().walletId)

        val receive = op(
            "device-a", 2, "debt.amortize", jsonObjectOf(
                "debtId" to "d-rec", "title" to "Empréstimo João", "amount" to 250.0, "walletId" to "w2",
                "expenseId" to "inc-rec", "profileId" to "user-1", "timestamp" to 1_700_000_000_900L
            )
        )
        state = project(listOf(base, create, receive))
        assertEquals(350.0, state.wallets.first { it.id == "w2" }.currentBalance, 0.001)
        assertEquals(-300.0, state.wallets.first { it.id == "w1" }.currentBalance, 0.001)
        assertEquals(250.0, state.debts.first().paidAmount, 0.001)
        assertEquals("loan-out:d-rec", state.expenses.single().id)
        assertEquals("w1", state.expenses.single().walletId)
        assertEquals(800.0, state.expenses.single().amount, 0.001)
        val received = state.incomes.first { it.id == "inc-rec" }
        assertEquals("Recebimento de Dívida: Empréstimo João", received.description)
        assertEquals(250.0, received.amount, 0.001)
        assertEquals("w2", received.walletId)

        val del = op("device-a", 3, "debt.delete", jsonObjectOf("id" to "d-rec"))
        state = project(listOf(base, create, receive, del))
        assertTrue(state.expenses.isEmpty())
        assertEquals(250.0, state.wallets.first { it.id == "w1" }.currentBalance, 0.001)
        assertEquals(350.0, state.wallets.first { it.id == "w2" }.currentBalance, 0.001)
    }

    @Test
    fun legacyReceivableDebtWithoutWalletKeepsWalletUntouched() {
        val base = baseline(mapOf("wallets" to listOf(wallet("w1", "Conta", 500.0))))
        val create = op(
            "device-a", 1, "debt.create", jsonObjectOf(
                "debt" to jsonObjectOf(
                    "id" to "d-legacy", "title" to "Antigo", "totalAmount" to 400.0, "paidAmount" to 0.0,
                    "dueDateMillis" to 1_800_000_000_000L, "isCompleted" to false, "profileId" to "user-1",
                    "direction" to "owed", "isDeleted" to false, "updatedAt" to 1L
                )
            )
        )
        var state = project(listOf(base, create))
        assertEquals(500.0, state.wallets.first().currentBalance, 0.001)
        assertEquals(null, state.debts.first().walletId)

        val receive = op(
            "device-a", 2, "debt.amortize", jsonObjectOf(
                "debtId" to "d-legacy", "title" to "Antigo", "amount" to 100.0, "walletId" to "w1",
                "expenseId" to "inc-legacy", "profileId" to "user-1"
            )
        )
        state = project(listOf(base, create, receive))
        assertEquals(600.0, state.wallets.first().currentBalance, 0.001)
        assertEquals(100.0, state.debts.first().paidAmount, 0.001)
    }

    @Test
    fun payableProductDebtDoesNotTouchWalletUntilPaid() {
        val base = baseline(mapOf("wallets" to listOf(wallet("w1", "Conta", 500.0), wallet("w2", "Poupança", 100.0))))
        val create = op(
            "device-a", 1, "debt.create", jsonObjectOf(
                "debt" to jsonObjectOf(
                    "id" to "d-prod", "title" to "Sacos de arroz", "totalAmount" to 600.0, "paidAmount" to 0.0,
                    "dueDateMillis" to 1_800_000_000_000L, "isCompleted" to false, "profileId" to "user-1",
                    "direction" to "owe", "kind" to "product", "walletId" to "w1", "isDeleted" to false, "updatedAt" to 1L
                )
            )
        )
        var state = project(listOf(base, create))
        assertEquals(500.0, state.wallets.first { it.id == "w1" }.currentBalance, 0.001)
        assertEquals(100.0, state.wallets.first { it.id == "w2" }.currentBalance, 0.001)
        assertEquals("product", state.debts.first().kind)
        assertEquals(null, state.debts.first().walletId)

        val update = op("device-a", 2, "debt.update", jsonObjectOf("id" to "d-prod", "patch" to jsonObjectOf("totalAmount" to 700.0)))
        state = project(listOf(base, create, update))
        assertEquals(500.0, state.wallets.first { it.id == "w1" }.currentBalance, 0.001)

        val pay = op(
            "device-a", 3, "debt.amortize", jsonObjectOf(
                "debtId" to "d-prod", "title" to "Sacos de arroz", "amount" to 200.0, "walletId" to "w2",
                "expenseId" to "exp-prod", "profileId" to "user-1"
            )
        )
        state = project(listOf(base, create, update, pay))
        assertEquals(-100.0, state.wallets.first { it.id == "w2" }.currentBalance, 0.001)
        assertEquals(500.0, state.wallets.first { it.id == "w1" }.currentBalance, 0.001)
        assertEquals(200.0, state.debts.first().paidAmount, 0.001)
        assertEquals("Amortização de Dívida: Sacos de arroz", state.expenses.first { it.id == "exp-prod" }.description)

        val finish = op(
            "device-a", 4, "debt.amortize", jsonObjectOf(
                "debtId" to "d-prod", "title" to "Sacos de arroz", "amount" to 500.0, "walletId" to "w1",
                "expenseId" to "exp-prod-2", "profileId" to "user-1"
            )
        )
        state = project(listOf(base, create, update, pay, finish))
        assertEquals(0.0, state.wallets.first { it.id == "w1" }.currentBalance, 0.001)
        assertEquals(true, state.debts.first().isCompleted)

        val del = op("device-a", 5, "debt.delete", jsonObjectOf("id" to "d-prod"))
        state = project(listOf(base, create, update, pay, finish, del))
        assertEquals(0.0, state.wallets.first { it.id == "w1" }.currentBalance, 0.001)
        assertEquals(true, state.debts.none { it.id == "d-prod" })
    }

    @Test
    fun receivableProductDebtCreditsWalletWhenReceived() {
        val base = baseline(mapOf("wallets" to listOf(wallet("w1", "Conta", 500.0))))
        val create = op(
            "device-a", 1, "debt.create", jsonObjectOf(
                "debt" to jsonObjectOf(
                    "id" to "d-prod-rec", "title" to "Produto vendido", "totalAmount" to 300.0, "paidAmount" to 0.0,
                    "dueDateMillis" to 1_800_000_000_000L, "isCompleted" to false, "profileId" to "user-1",
                    "direction" to "owed", "kind" to "product", "isDeleted" to false, "updatedAt" to 1L
                )
            )
        )
        var state = project(listOf(base, create))
        assertEquals(500.0, state.wallets.first().currentBalance, 0.001)
        assertEquals("product", state.debts.first().kind)
        assertEquals(null, state.debts.first().walletId)

        val receive = op(
            "device-a", 2, "debt.amortize", jsonObjectOf(
                "debtId" to "d-prod-rec", "title" to "Produto vendido", "amount" to 300.0, "walletId" to "w1",
                "expenseId" to "inc-prod", "profileId" to "user-1"
            )
        )
        state = project(listOf(base, create, receive))
        assertEquals(800.0, state.wallets.first().currentBalance, 0.001)
        assertEquals(true, state.debts.first().isCompleted)
        assertEquals("Recebimento de Dívida: Produto vendido", state.incomes.first { it.id == "inc-prod" }.description)

        val del = op("device-a", 3, "debt.delete", jsonObjectOf("id" to "d-prod-rec"))
        state = project(listOf(base, create, receive, del))
        assertEquals(800.0, state.wallets.first().currentBalance, 0.001)
    }

    @Test
    fun baselineKeepsLegacyBalancesAndResetClearsState() {
        val seed = baseline(
            mapOf(
                "wallets" to listOf(wallet("w1", "Conta", 900.0)),
                "expenses" to listOf(expense("old-exp", 100.0, "w1"))
            )
        )
        val state = project(listOf(seed))
        assertEquals(900.0, state.wallets.first().currentBalance, 0.001)
        assertEquals(1, state.expenses.size)

        val next = op("device-a", 1, "expense.create", jsonObjectOf("entity" to expense("new-exp", 25.0, "w1")))
        assertEquals(875.0, project(listOf(seed, next)).wallets.first().currentBalance, 0.001)

        val reset = op("device-b", 2, "system.reset", JSONObject())
        val after = op("device-b", 3, "wallet.create", jsonObjectOf("wallet" to wallet("w-new", "Nova", 50.0)))
        val afterExpense = op("device-b", 4, "expense.create", jsonObjectOf("entity" to expense("e-new", 5.0, "w-new")))
        val resetState = project(listOf(seed, next, reset, after, afterExpense))
        assertEquals(1, resetState.wallets.size)
        assertEquals("w-new", resetState.wallets.first().id)
        assertEquals(45.0, resetState.wallets.first().currentBalance, 0.001)
        assertEquals(1, resetState.expenses.size)
        assertEquals("e-new", resetState.expenses.first().id)
    }

    @Test
    fun opSerializationRoundTripsThroughRoomAndFirebaseShapes() {
        val op = op(
            "device-a", 5, "expense.update",
            jsonObjectOf("id" to "e1", "patch" to jsonObjectOf("amount" to 42.5, "walletId" to null))
        )
        val fromRoom = DataOp.fromJsonString(op.toJsonString())
        assertEquals(op.opId, fromRoom?.opId)
        assertEquals("expense.update", fromRoom?.type)
        assertEquals(5L, fromRoom?.lamport)
        assertEquals(42.5, fromRoom!!.payload.getJSONObject("patch").getDouble("amount"), 0.001)

        val fromFirebase = DataOp.fromFirebaseValue(op.toFirebaseMap())
        assertEquals(op.opId, fromFirebase?.opId)
        assertEquals(op.type, fromFirebase?.type)
        assertEquals(5L, fromFirebase?.lamport)
        assertEquals(42.5, fromFirebase!!.payload.getJSONObject("patch").getDouble("amount"), 0.001)
        assertEquals(op.deviceId, fromFirebase.deviceId)
    }

    @Test
    fun sortOpsOrdersByLamportDeviceAndOpId() {
        val a = op("b-device", 1, "wallet.delete", jsonObjectOf("id" to "x"), "z")
        val b = op("a-device", 1, "wallet.delete", jsonObjectOf("id" to "x"), "y")
        val c = op("a-device", 0, "wallet.delete", jsonObjectOf("id" to "x"), "w")
        assertEquals(listOf("w", "y", "z"), sortOps(listOf(a, b, c, a)).map { it.opId })
    }

    @Test
    fun onlyAuthorCanEditOrDeleteNormalTransactions() {
        val base = baseline(mapOf("wallets" to listOf(wallet("w1", "Conta", 1000.0))))
        val create = op("device-a", 1, "expense.create", jsonObjectOf("entity" to expense("e1", 100.0, "w1")))
        val foreignEdit = op("device-b", 2, "expense.update", jsonObjectOf("id" to "e1", "patch" to jsonObjectOf("amount" to 900.0)), null, "user-2")
        val foreignDelete = op("device-b", 3, "expense.delete", jsonObjectOf("id" to "e1"), null, "user-2")
        val state = project(listOf(base, create, foreignEdit, foreignDelete))
        assertEquals(100.0, state.expenses.first { it.id == "e1" }.amount, 0.001)
        assertEquals(900.0, state.wallets.first().currentBalance, 0.001)
    }

    @Test
    fun editsAndDeletesExpireAfterOneHour() {
        val base = baseline(mapOf("wallets" to listOf(wallet("w1", "Conta", 1000.0))))
        val create = op("device-a", 1, "expense.create", jsonObjectOf("entity" to expense("e1", 100.0, "w1")))
        val inWindow = op("device-a", 2, "expense.update", jsonObjectOf("id" to "e1", "patch" to jsonObjectOf("amount" to 120.0))).copy(
            clientTs = create.clientTs + 60L * 60L * 1000L
        )
        val afterWindow = op("device-a", 3, "expense.update", jsonObjectOf("id" to "e1", "patch" to jsonObjectOf("amount" to 500.0))).copy(
            clientTs = create.clientTs + 60L * 60L * 1000L + 1
        )
        val lateDelete = op("device-a", 4, "expense.delete", jsonObjectOf("id" to "e1")).copy(
            clientTs = create.clientTs + 2L * 60L * 60L * 1000L
        )
        val state = project(listOf(base, create, inWindow, afterWindow, lateDelete))
        val item = state.expenses.first { it.id == "e1" }
        assertEquals(120.0, item.amount, 0.001)
        assertFalse(item.isDeleted)
        assertEquals(880.0, state.wallets.first().currentBalance, 0.001)
    }

    @Test
    fun membersCannotEditTransfersButAdminCan() {
        val base = baseline(mapOf("wallets" to listOf(wallet("w1", "Origem", 500.0), wallet("w2", "Destino", 100.0))))
        val transfer = op(
            "device-m", 1, "transfer", jsonObjectOf(
                "expense" to expense("t-out", 120.0, "w1", jsonObjectOf("category" to "Transferência", "isTransfer" to true)),
                "income" to income("t-in", 120.0, "w2", jsonObjectOf("category" to "Transferência", "isTransfer" to true))
            )
        )
        val lateTs = transfer.clientTs + 5L * 60L * 60L * 1000L
        val memberEdit = op("device-m", 2, "expense.update", jsonObjectOf("id" to "t-out", "patch" to jsonObjectOf("amount" to 10.0)))
        val memberState = project(listOf(base, transfer, memberEdit))
        assertEquals(120.0, memberState.expenses.first { it.id == "t-out" }.amount, 0.001)

        val adminEdit = op("device-admin", 3, "expense.update", jsonObjectOf("id" to "t-out", "patch" to jsonObjectOf("amount" to 200.0)), null, "admin-profile", "admin").copy(clientTs = lateTs)
        val adminDelete = op("device-admin", 4, "income.delete", jsonObjectOf("id" to "t-in"), null, "admin-profile", "admin").copy(clientTs = lateTs + 1)
        val edited = project(listOf(base, transfer, adminEdit))
        assertEquals(listOf(300.0, 300.0), edited.wallets.map { it.currentBalance })
        assertEquals(200.0, edited.incomes.single().amount, 0.001)
        val history = listOf(base, transfer, adminEdit, adminDelete)
        val adminState = project(history)
        assertTrue(adminState.incomes.isEmpty() && adminState.expenses.isEmpty())
        assertEquals(listOf(500.0, 100.0), adminState.wallets.map { it.currentBalance })
        val legacy = project(history.map { it.copy(schemaVersion = 2) })
        assertEquals(listOf(300.0, 100.0), legacy.wallets.map { it.currentBalance })
    }

    @Test
    fun editsFromIncomingSideKeepBothWalletsAndDateInSync() {
        val base = baseline(mapOf("wallets" to listOf(wallet("a", "A", 1000.0), wallet("b", "B", 500.0))))
        val transfer = op("m", 1, "transfer", jsonObjectOf(
            "expense" to expense("out", 200.0, "a", jsonObjectOf("isTransfer" to true)),
            "income" to income("in", 200.0, "b", jsonObjectOf("isTransfer" to true))
        )).copy(schemaVersion = 2)
        val edit = op("admin", 2, "income.update", jsonObjectOf(
            "id" to "in", "patch" to jsonObjectOf("amount" to 250.0, "walletId" to "a", "timestamp" to 123L)
        ), actorRole = "admin")
        val edited = project(listOf(edit, base, transfer, edit))
        assertEquals(listOf(750.0, 750.0), edited.wallets.map { it.currentBalance })
        assertEquals("b", edited.incomes.single().walletId)
        assertEquals(123L, edited.expenses.single().timestamp)
        val remove = op("admin", 3, "expense.delete", jsonObjectOf("id" to "out"), actorRole = "admin")
        val reverted = project(listOf(base, transfer, edit, remove, edit.copy(lamport = 4, opId = "stale")))
        assertEquals(listOf(1000.0, 500.0), reverted.wallets.map { it.currentBalance })
        assertTrue(reverted.expenses.isEmpty() && reverted.incomes.isEmpty())
    }

    @Test
    fun correctingPaymentOrReceiptReopensDebtWithoutChangingInitialLoan() {
        for (direction in listOf("owe", "owed")) {
            val payment = op("m", 3, "debt.amortize", jsonObjectOf(
                "debtId" to "d", "amount" to 80.0, "walletId" to "b", "expenseId" to "p"
            ))
            val history = listOf(
                baseline(mapOf("wallets" to listOf(wallet("a", "A", 1000.0), wallet("b", "B", 500.0)))),
                op("m", 1, "debt.create", jsonObjectOf("debt" to jsonObjectOf(
                    "id" to "d", "totalAmount" to 200.0, "direction" to direction, "walletId" to "a"
                ))),
                op("m", 2, "debt.amortize", jsonObjectOf("debtId" to "d", "amount" to 120.0)),
                payment
            ).map { it.copy(schemaVersion = 2) }
            assertTrue(project(history).debts.single().isCompleted)
            val received = direction == "owed"
            val kind = if (received) "income" else "expense"
            val edit = op("m", 4, "$kind.update", jsonObjectOf("id" to "p", "patch" to jsonObjectOf("amount" to 50.0)))
            val remove = op("m", 5, "$kind.delete", jsonObjectOf("id" to "p"))
            val edited = project(history + edit)
            assertEquals(170.0, edited.debts.single().paidAmount, 0.001)
            assertFalse(edited.debts.single().isCompleted)
            assertEquals(if (received) listOf(800.0, 550.0) else listOf(1200.0, 450.0), edited.wallets.map { it.currentBalance })
            assertEquals(200.0, if (received) edited.expenses.single().amount else edited.incomes.single().amount, 0.001)
            val reverted = project(history + edit + remove + remove.copy(opId = "again"))
            assertEquals(120.0, reverted.debts.single().paidAmount, 0.001)
            assertEquals(500.0, reverted.wallets.last().currentBalance, 0.001)
            assertTrue(project(history + remove.copy(actorProfileId = "other")).debts.single().isCompleted)
            assertTrue(project(history + remove.copy(clientTs = payment.clientTs + 3600001)).debts.single().isCompleted)
        }
    }

    @Test
    fun latePaymentAndRepeatedDeletionDoNotDebitDeletedDebt() {
        val state = project(listOf(
            baseline(mapOf("wallets" to listOf(wallet("a", "A", 1000.0)))),
            op("m", 1, "debt.create", jsonObjectOf("debt" to jsonObjectOf(
                "id" to "d", "totalAmount" to 200.0, "walletId" to "a"
            ))),
            op("m", 2, "debt.delete", jsonObjectOf("id" to "d")),
            op("pc", 3, "debt.delete", jsonObjectOf("id" to "d")),
            op("pc", 4, "debt.amortize", jsonObjectOf(
                "debtId" to "d", "walletId" to "a", "amount" to 50.0, "expenseId" to "p"
            ))
        ))
        assertTrue(state.expenses.isEmpty())
        assertEquals(1000.0, state.wallets.single().currentBalance, 0.001)
    }

    @Test
    fun goalDepositCorrectionsPreserveEarlierSavings() {
        val history = listOf(
            baseline(mapOf("wallets" to listOf(wallet("a", "A", 1000.0)))),
            op("m", 1, "goal.create", jsonObjectOf("goal" to jsonObjectOf("id" to "g", "currentAmount" to 20.0))),
            op("m", 2, "goal.deposit", jsonObjectOf(
                "goalId" to "g", "amount" to 100.0, "walletId" to "a", "expenseId" to "p"
            )),
            op("m", 3, "expense.update", jsonObjectOf("id" to "p", "patch" to jsonObjectOf("amount" to 25.0)))
        )
        assertEquals(45.0, project(history).goals.single().currentAmount, 0.001)
        val reverted = project(history + op("m", 4, "expense.delete", jsonObjectOf("id" to "p")))
        assertEquals(20.0, reverted.goals.single().currentAmount, 0.001)
        assertEquals(1000.0, reverted.wallets.single().currentBalance, 0.001)
    }

    @Test
    fun attributionIsForcedAndEditsCannotChangeOwnerOrTransferFlag() {
        val base = baseline(mapOf("wallets" to listOf(wallet("w1", "Conta", 1000.0))))
        val create = op(
            "device-b", 1, "expense.create",
            jsonObjectOf("entity" to expense("e1", 100.0, "w1", jsonObjectOf("profileId" to "forged-profile"))),
            null, "user-2"
        )
        val edit = op(
            "device-b", 2, "expense.update",
            jsonObjectOf(
                "id" to "e1",
                "patch" to jsonObjectOf(
                    "amount" to 50.0,
                    "profileId" to "forged-profile-2",
                    "isTransfer" to true,
                    "isDeleted" to true
                )
            ),
            null, "user-2"
        )
        val state = project(listOf(base, create, edit))
        val item = state.expenses.first { it.id == "e1" }
        assertEquals("user-2", item.profileId)
        assertEquals(50.0, item.amount, 0.001)
        assertFalse(item.isTransfer)
        assertFalse(item.isDeleted)
        assertEquals(950.0, state.wallets.first().currentBalance, 0.001)
    }
}
