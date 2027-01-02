package mz.ribcloud.financasmt.ui.screens

import android.widget.Toast
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import mz.ribcloud.financasmt.data.ops.isLoanMovement
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.launch
import mz.ribcloud.financasmt.data.family.ROLE_ADMIN
import mz.ribcloud.financasmt.data.family.checkTransactionMutable
import mz.ribcloud.financasmt.data.family.profileLabel
import mz.ribcloud.financasmt.data.model.Wallet
import mz.ribcloud.financasmt.data.repo.Commands
import mz.ribcloud.financasmt.data.sync.SyncManager
import mz.ribcloud.financasmt.ui.AppViewModel
import mz.ribcloud.financasmt.ui.components.CATEGORY_OPTIONS
import mz.ribcloud.financasmt.ui.components.CategoryField
import mz.ribcloud.financasmt.ui.components.buildCategoryOptions
import mz.ribcloud.financasmt.ui.components.ConfirmDialog
import mz.ribcloud.financasmt.ui.components.DateField
import mz.ribcloud.financasmt.ui.components.DropdownField
import mz.ribcloud.financasmt.ui.components.EmptyState
import mz.ribcloud.financasmt.ui.components.FinancasCard
import mz.ribcloud.financasmt.ui.components.recordMotion
import mz.ribcloud.financasmt.ui.components.FormDialog
import mz.ribcloud.financasmt.ui.components.LabeledField
import mz.ribcloud.financasmt.ui.components.PrimaryButton
import mz.ribcloud.financasmt.ui.components.ProfileFilter
import mz.ribcloud.financasmt.ui.components.SectionTitle
import mz.ribcloud.financasmt.ui.components.formatDate
import mz.ribcloud.financasmt.ui.components.money
import mz.ribcloud.financasmt.ui.theme.ExpensePink
import mz.ribcloud.financasmt.ui.theme.InfoBlue
import mz.ribcloud.financasmt.ui.theme.InfoButton
import mz.ribcloud.financasmt.ui.theme.OnSuccessButton
import mz.ribcloud.financasmt.ui.theme.PrimaryPurple
import mz.ribcloud.financasmt.ui.theme.SuccessButton
import mz.ribcloud.financasmt.ui.theme.SuccessGreen
import mz.ribcloud.financasmt.ui.theme.SurfaceDark
import mz.ribcloud.financasmt.ui.theme.SurfaceVariantDark
import mz.ribcloud.financasmt.ui.theme.TextMutedColor
import mz.ribcloud.financasmt.ui.theme.TextPrimaryColor
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

private fun formatTxDate(millis: Long): String =
    SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(millis))

private fun combineTxDateWithTime(dateText: String, referenceMillis: Long): Long? {
    val parts = dateText.trim().split("-")
    if (parts.size != 3) return null
    val year = parts[0].toIntOrNull() ?: return null
    val month = parts[1].toIntOrNull() ?: return null
    val day = parts[2].toIntOrNull() ?: return null
    val ref = Calendar.getInstance().apply { timeInMillis = referenceMillis }
    return try {
        Calendar.getInstance().apply {
            isLenient = false
            clear()
            set(
                year,
                month - 1,
                day,
                ref.get(Calendar.HOUR_OF_DAY),
                ref.get(Calendar.MINUTE),
                ref.get(Calendar.SECOND)
            )
            set(Calendar.MILLISECOND, ref.get(Calendar.MILLISECOND))
            timeInMillis
        }.timeInMillis
    } catch (_: Exception) {
        null
    }
}

@Composable
fun TransactionsScreen(viewModel: AppViewModel) {
    val projection by viewModel.projection.collectAsStateWithLifecycle()
    val session by viewModel.session.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val profileId = session.profile?.id
    val isAdmin = session.isAdmin || SyncManager.currentRole() == ROLE_ADMIN
    val profiles = session.profiles

    fun toast(message: String) {
        Toast.makeText(context, message, Toast.LENGTH_LONG).show()
    }

    fun runCommand(onSuccess: () -> Unit = {}, block: suspend () -> Unit) {
        scope.launch {
            try {
                block()
                onSuccess()
            } catch (e: Exception) {
                toast(e.message ?: "Não foi possível concluir a operação.")
            }
        }
    }

    var tab by remember { mutableStateOf("expenses") }
    var profileFilter by remember { mutableStateOf("all") }
    val wallets = projection.wallets
    val categoryOptions = remember(projection.expenses, projection.incomes, projection.budgets, projection.recurrents) {
        buildCategoryOptions(projection.expenses, projection.incomes, projection.budgets, projection.recurrents)
    }
    var categoryFilter by remember(tab) { mutableStateOf<String?>(null) }
    val source = remember(projection.expenses, projection.incomes, tab) {
        if (tab == "expenses") {
            projection.expenses.map {
                TxRow(it.id, it.description, it.amount, it.category, it.timestamp, it.walletId, it.isTransfer, it.profileId)
            }
        } else {
            projection.incomes.map {
                TxRow(it.id, it.description, it.amount, it.category, it.timestamp, it.walletId, it.isTransfer, it.profileId)
            }
        }
    }
    val (rows, counts, total) = remember(source, profileFilter, categoryFilter) {
        summarizeTransactions(source, profileFilter, categoryFilter)
    }
    val filterOptions = remember(counts, categoryFilter) {
        listOf<String?>(null) + (counts.keys + listOfNotNull(categoryFilter)).sortedWith(String.CASE_INSENSITIVE_ORDER)
    }

    var showTxDialog by remember { mutableStateOf(false) }
    var editingId by remember { mutableStateOf<String?>(null) }
    var editingTimestamp by remember { mutableStateOf(0L) }
    var txDate by remember { mutableStateOf("") }
    var txDesc by remember { mutableStateOf("") }
    var txAmount by remember { mutableStateOf("") }
    var txCategory by remember { mutableStateOf(CATEGORY_OPTIONS[0]) }
    var txWalletId by remember { mutableStateOf("") }

    var showWalletDialog by remember { mutableStateOf(false) }
    var walletName by remember { mutableStateOf("") }
    var walletBalance by remember { mutableStateOf("") }

    var depositWallet by remember { mutableStateOf<Wallet?>(null) }
    var depositAmount by remember { mutableStateOf("") }

    var showTransfer by remember { mutableStateOf(false) }
    var transferFrom by remember { mutableStateOf<Wallet?>(null) }
    var transferTo by remember { mutableStateOf<Wallet?>(null) }
    var transferAmount by remember { mutableStateOf("") }
    var transferError by remember { mutableStateOf<String?>(null) }

    var deleteTx by remember { mutableStateOf<TxRow?>(null) }
    var deleteWallet by remember { mutableStateOf<Wallet?>(null) }

    fun mutabilityOf(row: TxRow): Boolean {
        val kind = if (tab == "expenses") "expense" else "income"
        val origin = SyncManager.getTransactionOrigin(kind, row.id)
        val role = SyncManager.currentRole() ?: if (session.isAdmin) ROLE_ADMIN else "member"
        return checkTransactionMutable(profileId, origin, System.currentTimeMillis(), role).allowed
    }

    fun openNew() {
        editingId = null
        editingTimestamp = System.currentTimeMillis()
        txDate = formatTxDate(editingTimestamp)
        txDesc = ""
        txAmount = ""
        txCategory = CATEGORY_OPTIONS[0]
        txWalletId = ""
        showTxDialog = true
    }

    fun openEdit(row: TxRow) {
        val kind = if (tab == "expenses") "expense" else "income"
        val origin = SyncManager.getTransactionOrigin(kind, row.id)
        val role = SyncManager.currentRole() ?: if (session.isAdmin) ROLE_ADMIN else "member"
        val check = checkTransactionMutable(profileId, origin, System.currentTimeMillis(), role)
        if (!check.allowed) {
            toast(check.reason ?: "Não é possível editar esta transação.")
            return
        }
        editingId = row.id
        editingTimestamp = row.timestamp
        txDate = formatTxDate(row.timestamp)
        txDesc = row.description
        txAmount = row.amount.toString()
        txCategory = row.category
        txWalletId = row.walletId ?: ""
        showTxDialog = true
    }

    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(Modifier.weight(1f)) {
                    SectionTitle("Giro de Caixa")
                    Text("Entradas e saídas associadas a carteiras.", color = TextMutedColor, fontSize = 12.sp)
                }
                PrimaryButton(
                    text = if (tab == "expenses") "Novo Gasto" else "Novo Ganho",
                    onClick = { openNew() }
                )
            }
        }

        item {
            ProfileFilter(
                profiles = profiles,
                allowedActorProfileIds = session.allowedActorProfileIds,
                selected = profileFilter,
                onSelect = { profileFilter = it },
                modifier = Modifier.fillMaxWidth()
            )
        }

        item {
            Text(
                if (isAdmin) {
                    "Administrador: pode editar/apagar transferências. Nas restantes transações aplica-se a autoria e o prazo de 1 hora."
                } else {
                    "Só pode editar/apagar as suas transações durante 1 hora. Transferências só podem ser alteradas pelo administrador."
                },
                color = TextMutedColor,
                fontSize = 11.sp
            )
        }

        item {
            FinancasCard(Modifier.fillMaxWidth()) {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("Minhas Carteiras", color = TextPrimaryColor, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            PrimaryButton(
                                text = "Transferir",
                                onClick = {
                                    transferFrom = null; transferTo = null; transferAmount = ""; transferError = null
                                    showTransfer = true
                                },
                                color = InfoButton
                            )
                            if (isAdmin) {
                                PrimaryButton(text = "Adicionar", onClick = {
                                    walletName = ""; walletBalance = ""; showWalletDialog = true
                                })
                            }
                        }
                    }
                    if (wallets.isEmpty()) {
                        Text(
                            if (isAdmin) "Nenhuma carteira configurada. Crie uma carteira para rastrear os saldos da família."
                            else "O administrador ainda não criou carteiras.",
                            color = TextMutedColor,
                            fontSize = 12.sp
                        )
                    } else {
                        BoxWithConstraints(Modifier.fillMaxWidth()) {
                            val walletCardWidth = ((maxWidth - 10.dp) / 2).coerceAtLeast(140.dp)
                            Row(
                                modifier = Modifier.horizontalScroll(rememberScrollState()),
                                horizontalArrangement = Arrangement.spacedBy(10.dp)
                            ) {
                                wallets.forEach { wallet ->
                                    Column(
                                        modifier = Modifier
                                            .width(walletCardWidth)
                                            .background(SurfaceVariantDark, RoundedCornerShape(12.dp))
                                            .padding(12.dp)
                                    ) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                            verticalAlignment = Alignment.CenterVertically
                                        ) {
                                            Text(
                                                wallet.name,
                                                color = TextPrimaryColor,
                                                fontSize = 12.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                maxLines = 1
                                            )
                                            if (isAdmin) {
                                                IconButton(
                                                    onClick = { deleteWallet = wallet },
                                                    modifier = Modifier.size(48.dp)
                                                ) {
                                                    Icon(Icons.Default.Delete, contentDescription = "Apagar carteira", tint = TextMutedColor)
                                                }
                                            }
                                        }
                                        Text(money(wallet.currentBalance), color = InfoBlue, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                        Spacer(Modifier.height(8.dp))
                                        PrimaryButton(
                                            text = "Depositar",
                                            onClick = { depositWallet = wallet; depositAmount = "" },
                                            modifier = Modifier.fillMaxWidth(),
                                            color = SuccessButton,
                                            contentColor = OnSuccessButton
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        item {
            TabRow(
                selectedTabIndex = if (tab == "expenses") 0 else 1,
                containerColor = SurfaceDark,
                contentColor = PrimaryPurple
            ) {
                Tab(
                    selected = tab == "expenses",
                    onClick = { tab = "expenses" },
                    text = { Text("Saídas (Gastos)", color = if (tab == "expenses") ExpensePink else TextMutedColor, fontWeight = FontWeight.Bold) }
                )
                Tab(
                    selected = tab == "incomes",
                    onClick = { tab = "incomes" },
                    text = { Text("Entradas (Ganhos)", color = if (tab == "incomes") SuccessGreen else TextMutedColor, fontWeight = FontWeight.Bold) }
                )
            }
        }

        item {
            FinancasCard(Modifier.fillMaxWidth(), padding = 12) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    DropdownField<String?>(
                        label = "Filtrar por categoria",
                        options = filterOptions,
                        selected = categoryFilter,
                        placeholder = "Todas as categorias",
                        optionLabel = { category ->
                            if (category == null) "Todas as categorias"
                            else "$category (${counts[category] ?: 0})"
                        },
                        onSelect = { categoryFilter = it }
                    )
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            val direction = if (tab == "expenses") "saídas" else "entradas"
                            val count = if (rows.size == 1) "1 movimento" else "${rows.size} movimentos"
                            Text("Total de $direction · $count", color = TextMutedColor, fontSize = 12.sp)
                            Text(
                                money(total),
                                color = if (tab == "expenses") ExpensePink else SuccessGreen,
                                fontSize = 21.sp,
                                fontWeight = FontWeight.Bold
                            )
                        }
                        if (categoryFilter != null) {
                            TextButton(onClick = { categoryFilter = null }) {
                                Text("Limpar filtro", color = InfoBlue)
                            }
                        }
                    }
                }
            }
        }

        if (rows.isEmpty()) {
            item {
                if (categoryFilter != null || profileFilter != "all") {
                    EmptyState("Nenhum movimento encontrado com estes filtros.")
                } else {
                    val kindLabel = if (tab == "expenses") "gastos" else "ganhos"
                    val actionLabel = if (tab == "expenses") "Novo Gasto" else "Novo Ganho"
                    EmptyState("Ainda não há $kindLabel registados. Toque em «$actionLabel» para adicionar o primeiro.")
                }
            }
        }

        items(rows, key = { it.id }) { row ->
            val walletName = row.walletId?.let { id -> wallets.find { it.id == id }?.name } ?: "-"
            val canMutate = mutabilityOf(row)
            val owner = profileLabel(profiles, row.profileId) + if (row.profileId == profileId) " (eu)" else ""
            FinancasCard(recordMotion().fillMaxWidth(), padding = 12) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(row.description, color = TextPrimaryColor, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                        Text("${row.category} · $walletName", color = TextMutedColor, fontSize = 11.sp)
                        Text("$owner · ${formatDate(row.timestamp, true)}", color = TextMutedColor, fontSize = 11.sp)
                        if (row.isTransfer) {
                            Text("Transferência", color = InfoBlue, fontSize = 10.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                    Column(horizontalAlignment = Alignment.End) {
                        Text(
                            (if (tab == "expenses") "− " else "+ ") + money(row.amount),
                            color = if (tab == "expenses") ExpensePink else SuccessGreen,
                            fontWeight = FontWeight.Bold,
                            fontSize = 14.sp
                        )
                        if (isLoanMovement(row.id)) {
                            Text("Editar em Dívidas", color = TextMutedColor, fontSize = 11.sp)
                        } else Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            IconButton(
                                onClick = { openEdit(row) },
                                modifier = Modifier.size(48.dp)
                            ) {
                                Icon(
                                    Icons.Default.Edit,
                                    contentDescription = "Editar",
                                    tint = if (canMutate) TextMutedColor else TextMutedColor.copy(alpha = 0.3f)
                                )
                            }
                            IconButton(
                                onClick = {
                                    if (!canMutate) {
                                        val kind = if (tab == "expenses") "expense" else "income"
                                        val origin = SyncManager.getTransactionOrigin(kind, row.id)
                                        val role = SyncManager.currentRole() ?: if (session.isAdmin) ROLE_ADMIN else "member"
                                        val check = checkTransactionMutable(profileId, origin, System.currentTimeMillis(), role)
                                        toast(check.reason ?: "Não é possível apagar esta transação.")
                                    } else {
                                        deleteTx = row
                                    }
                                },
                                modifier = Modifier.size(48.dp)
                            ) {
                                Icon(
                                    Icons.Default.Delete,
                                    contentDescription = "Apagar",
                                    tint = if (canMutate) TextMutedColor else TextMutedColor.copy(alpha = 0.3f)
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    if (showTxDialog) {
        val originType = editingId?.let {
            SyncManager.getTransactionOrigin(if (tab == "expenses") "expense" else "income", it)?.type
        }
        FormDialog(
            title = if (editingId == null) {
                if (tab == "expenses") "Novo Gasto" else "Novo Ganho"
            } else if (originType == "transfer") {
                "Editar transferência"
            } else {
                if (tab == "expenses") "Editar Gasto" else "Editar Ganho"
            },
            onDismiss = { showTxDialog = false },
            confirmLabel = "Guardar",
            confirmEnabled = txDesc.isNotBlank() && txCategory.isNotBlank() &&
                (txAmount.replace(',', '.').toDoubleOrNull() ?: 0.0) > 0.0 &&
                combineTxDateWithTime(txDate, editingTimestamp) != null,
            onConfirm = {
                val amount = txAmount.replace(',', '.').toDoubleOrNull() ?: 0.0
                val timestamp = combineTxDateWithTime(txDate, editingTimestamp) ?: return@FormDialog
                runCommand(onSuccess = { showTxDialog = false }) {
                    if (editingId == null) {
                        if (tab == "expenses") {
                            Commands.recordExpense(txDesc.trim(), amount, txCategory, profileId, txWalletId.ifEmpty { null }, timestamp)
                        } else {
                            Commands.recordIncome(txDesc.trim(), amount, txCategory, profileId, txWalletId.ifEmpty { null }, timestamp)
                        }
                    } else {
                        if (tab == "expenses") {
                            Commands.updateExpense(editingId!!, txDesc.trim(), amount, txCategory, timestamp, profileId, txWalletId.ifEmpty { null })
                        } else {
                            Commands.updateIncome(editingId!!, txDesc.trim(), amount, txCategory, timestamp, profileId, txWalletId.ifEmpty { null })
                        }
                    }
                }
            }
        ) {
            val notice = when (originType) {
                "transfer" -> "A alteração do valor ou da data afeta as duas carteiras. Para trocar de carteira, anule a transferência e crie outra."
                "debt.amortize" -> "A alteração do valor também atualiza a dívida."
                "goal.deposit" -> "A alteração do valor também atualiza o objetivo."
                else -> null
            }
            if (notice != null) Text(notice, color = TextMutedColor, fontSize = 12.sp)
            LabeledField("Descrição", txDesc, { txDesc = it })
            LabeledField("Valor (MT)", txAmount, { txAmount = it }, keyboardType = KeyboardType.Decimal)
            DateField("Data", txDate, { txDate = it })
            if (originType != "transfer") {
                CategoryField(value = txCategory, onValueChange = { txCategory = it }, categories = categoryOptions)
                val walletOptions: List<Wallet?> = listOf<Wallet?>(null) + wallets
                val selectedWallet = wallets.find { it.id == txWalletId }
                DropdownField(
                    label = "Carteira",
                    options = walletOptions,
                    selected = selectedWallet,
                    optionLabel = { it?.name ?: "Nenhuma / Sem carteira" },
                    onSelect = { txWalletId = it?.id ?: "" },
                    placeholder = "Nenhuma / Sem carteira"
                )
            }
        }
    }

    if (showWalletDialog && isAdmin) {
        FormDialog(
            title = "Nova Carteira",
            onDismiss = { showWalletDialog = false },
            confirmEnabled = walletName.isNotBlank(),
            onConfirm = {
                val balance = walletBalance.replace(',', '.').toDoubleOrNull() ?: 0.0
                runCommand(onSuccess = { showWalletDialog = false }) {
                    Commands.createWallet(walletName.trim(), balance, profileId)
                }
            }
        ) {
            LabeledField("Nome da Carteira", walletName, { walletName = it })
            LabeledField("Saldo Inicial (MT)", walletBalance, { walletBalance = it }, keyboardType = KeyboardType.Decimal)
        }
    }

    depositWallet?.let { wallet ->
        FormDialog(
            title = "Carregar Carteira",
            onDismiss = { depositWallet = null },
            confirmEnabled = (depositAmount.replace(',', '.').toDoubleOrNull() ?: 0.0) > 0.0,
            onConfirm = {
                val amount = depositAmount.replace(',', '.').toDoubleOrNull() ?: 0.0
                runCommand(onSuccess = { depositWallet = null }) {
                    Commands.recordIncome(
                        description = "Depósito em ${wallet.name}",
                        amount = amount,
                        category = "Outros",
                        profileId = profileId,
                        walletId = wallet.id
                    )
                }
            }
        ) {
            Text("Carteira: ${wallet.name}", color = TextMutedColor, fontSize = 12.sp)
            LabeledField("Valor a Depositar (MT)", depositAmount, { depositAmount = it }, keyboardType = KeyboardType.Decimal)
        }
    }

    if (showTransfer) {
        FormDialog(
            title = "Transferência entre Carteiras",
            onDismiss = { showTransfer = false },
            confirmLabel = "Transferir",
            confirmEnabled = transferFrom != null && transferTo != null && (transferAmount.replace(',', '.').toDoubleOrNull() ?: 0.0) > 0.0,
            onConfirm = {
                val amount = transferAmount.replace(',', '.').toDoubleOrNull() ?: 0.0
                val from = transferFrom
                val to = transferTo
                when {
                    from == null || to == null -> transferError = "Selecione as carteiras."
                    from.id == to.id -> transferError = "Não é possível transferir para a mesma carteira."
                    amount <= 0.0 -> transferError = "O valor deve ser maior que zero."
                    from.currentBalance < amount -> transferError = "Saldo insuficiente na carteira de origem."
                    else -> {
                        transferError = null
                        runCommand(onSuccess = { showTransfer = false }) {
                            Commands.transferBetweenWallets(from.id, to.id, from.name, to.name, amount, profileId)
                        }
                    }
                }
            }
        ) {
            DropdownField(
                label = "Carteira de Origem",
                options = wallets,
                selected = transferFrom,
                optionLabel = { "${it.name} (${money(it.currentBalance)})" },
                onSelect = { transferFrom = it }
            )
            DropdownField(
                label = "Carteira de Destino",
                options = wallets,
                selected = transferTo,
                optionLabel = { "${it.name} (${money(it.currentBalance)})" },
                onSelect = { transferTo = it }
            )
            LabeledField("Valor a Transferir (MT)", transferAmount, { transferAmount = it }, keyboardType = KeyboardType.Decimal)
            transferError?.let { Text(it, color = mz.ribcloud.financasmt.ui.theme.ErrorRed, fontSize = 12.sp) }
        }
    }

    deleteTx?.let { row ->
        val origin = SyncManager.getTransactionOrigin(if (tab == "expenses") "expense" else "income", row.id)
        ConfirmDialog(
            title = "Confirmar Remoção",
            text = when (origin?.type) {
                "transfer" -> "Anular a transferência? A entrada e a saída serão removidas e os dois saldos serão repostos."
                "debt.amortize" -> "Anular este movimento? O saldo da carteira e o valor em aberto da dívida serão recalculados."
                "goal.deposit" -> "Anular este depósito? A carteira e o valor poupado serão atualizados."
                else -> "Remover \"${row.description}\"? O saldo associado da carteira será recalculado automaticamente."
            },
            confirmLabel = "Remover",
            onConfirm = {
                runCommand(onSuccess = { deleteTx = null }) {
                    if (tab == "expenses") Commands.deleteExpense(row.id) else Commands.deleteIncome(row.id)
                }
            },
            onDismiss = { deleteTx = null }
        )
    }

    deleteWallet?.let { wallet ->
        ConfirmDialog(
            title = "Apagar Carteira",
            text = "Apagar a carteira \"${wallet.name}\"? As transações existentes não serão apagadas.",
            confirmLabel = "Apagar",
            onConfirm = {
                runCommand(onSuccess = { deleteWallet = null }) {
                    Commands.deleteWallet(wallet.id)
                }
            },
            onDismiss = { deleteWallet = null }
        )
    }
}
