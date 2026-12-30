package mz.ribcloud.financasmt.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.launch
import mz.ribcloud.financasmt.data.model.Debt
import mz.ribcloud.financasmt.data.model.Wallet
import mz.ribcloud.financasmt.data.family.profileLabel
import mz.ribcloud.financasmt.data.repo.Commands
import mz.ribcloud.financasmt.ui.AppViewModel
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
import mz.ribcloud.financasmt.ui.components.ProgressBar
import mz.ribcloud.financasmt.ui.components.SectionTitle
import mz.ribcloud.financasmt.ui.components.formatDate
import mz.ribcloud.financasmt.ui.components.money
import mz.ribcloud.financasmt.ui.theme.BorderSubtle
import mz.ribcloud.financasmt.ui.theme.BrandPrimary
import mz.ribcloud.financasmt.ui.theme.ErrorRed
import mz.ribcloud.financasmt.ui.theme.ExpensePink
import mz.ribcloud.financasmt.ui.theme.InfoBlue
import mz.ribcloud.financasmt.ui.theme.InfoButton
import mz.ribcloud.financasmt.ui.theme.PrimaryPurple
import mz.ribcloud.financasmt.ui.theme.SuccessGreen
import mz.ribcloud.financasmt.ui.theme.SurfaceVariantDark
import mz.ribcloud.financasmt.ui.theme.TextMutedColor
import mz.ribcloud.financasmt.ui.theme.TextPrimaryColor
import mz.ribcloud.financasmt.ui.theme.WarningYellow
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private fun parseDate(text: String): Long? {
    return try {
        val format = SimpleDateFormat("yyyy-MM-dd", Locale.US)
        format.isLenient = false
        format.parse(text.trim())?.time
    } catch (_: Exception) {
        null
    }
}

private fun dateInput(millis: Long): String =
    SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(millis))

private fun debtDirection(debt: Debt): String = if (debt.direction == "owed") "owed" else "owe"

private fun debtKind(debt: Debt): String = if (debt.kind == "product") "product" else "money"

@Composable
fun DebtsScreen(viewModel: AppViewModel) {
    val projection by viewModel.projection.collectAsStateWithLifecycle()
    val session by viewModel.session.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val uid = session.profile?.id
    val wallets = projection.wallets
    var profileFilter by remember { mutableStateOf("all") }
    var directionFilter by remember { mutableStateOf("all") }
    val debts = projection.debts.filter { debt ->
        (profileFilter == "all" || debt.profileId == profileFilter) &&
            (directionFilter == "all" || debtDirection(debt) == directionFilter)
    }

    var showDialog by remember { mutableStateOf(false) }
    var editingId by remember { mutableStateOf<String?>(null) }
    var title by remember { mutableStateOf("") }
    var total by remember { mutableStateOf("") }
    var paid by remember { mutableStateOf("") }
    var due by remember { mutableStateOf(dateInput(System.currentTimeMillis() + 30L * 86400000L)) }
    var completed by remember { mutableStateOf(false) }
    var direction by remember { mutableStateOf("owe") }
    var kind by remember { mutableStateOf("money") }
    var walletId by remember { mutableStateOf("") }
    var formError by remember { mutableStateOf<String?>(null) }

    var amortizeDebt by remember { mutableStateOf<Debt?>(null) }
    var amortizeAmount by remember { mutableStateOf("") }
    var amortizeWallet by remember { mutableStateOf<Wallet?>(null) }
    var amortizeError by remember { mutableStateOf<String?>(null) }

    var deleteDebt by remember { mutableStateOf<Debt?>(null) }

    val editingDebt = editingId?.let { id -> projection.debts.find { it.id == id } }

    fun openNew() {
        editingId = null
        title = ""
        total = ""
        paid = ""
        due = dateInput(System.currentTimeMillis() + 30L * 86400000L)
        completed = false
        direction = "owe"
        kind = "money"
        walletId = wallets.firstOrNull()?.id ?: ""
        formError = null
        showDialog = true
    }

    fun openEdit(debt: Debt) {
        editingId = debt.id
        title = debt.title
        total = debt.totalAmount.toString()
        paid = debt.paidAmount.toString()
        due = dateInput(debt.dueDateMillis)
        completed = debt.isCompleted
        direction = debtDirection(debt)
        kind = debtKind(debt)
        walletId = debt.walletId ?: ""
        formError = null
        showDialog = true
    }

    fun openAmortize(debt: Debt) {
        amortizeDebt = debt
        amortizeAmount = ""
        amortizeWallet = if (debtKind(debt) == "money") {
            wallets.find { it.id == debt.walletId }
        } else {
            null
        }
        amortizeError = null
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
                    SectionTitle("Gestão de Dívidas")
                    Text("Acompanhe o que deves e o que te devem.", color = TextMutedColor, fontSize = 12.sp)
                }
                PrimaryButton("Nova Dívida", onClick = { openNew() })
            }
        }

        item {
            ProfileFilter(
                profiles = session.profiles,
                allowedActorProfileIds = session.allowedActorProfileIds,
                selected = profileFilter,
                onSelect = { profileFilter = it },
                modifier = Modifier.fillMaxWidth()
            )
        }

        item {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf(
                    Triple("all", "Todas", BrandPrimary),
                    Triple("owe", "Eu devo", BrandPrimary),
                    Triple("owed", "Devem-me", InfoButton)
                ).forEach { (value, label, activeColor) ->
                    val selected = directionFilter == value
                    Box(
                        modifier = Modifier
                            .heightIn(min = 48.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .background(if (selected) activeColor else SurfaceVariantDark)
                            .border(
                                1.dp,
                                if (selected) activeColor else BorderSubtle,
                                RoundedCornerShape(10.dp)
                            )
                            .selectable(
                                selected = selected,
                                role = Role.RadioButton,
                                onClick = { directionFilter = value }
                            )
                            .padding(horizontal = 14.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            label,
                            color = if (selected) Color.White else TextMutedColor,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                }
            }
        }

        if (debts.isEmpty()) {
            val filtered = profileFilter != "all" || directionFilter != "all"
            item {
                EmptyState(
                    if (filtered) {
                        "Nenhuma dívida corresponde aos filtros selecionados."
                    } else {
                        "Ainda não há dívidas registadas. Toque em \"Nova Dívida\" para adicionar a primeira."
                    }
                )
            }
        }

        items(debts, key = { it.id }) { debt ->
            val receivable = debtDirection(debt) == "owed"
            val product = debtKind(debt) == "product"
            val progress = if (debt.totalAmount > 0) (debt.paidAmount / debt.totalAmount).toFloat() else 0f
            val linkedWallet = debt.walletId?.let { id -> wallets.find { it.id == id } }
            FinancasCard(recordMotion().fillMaxWidth()) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                Text(
                                    debt.title,
                                    modifier = Modifier.weight(1f, fill = false),
                                    color = if (debt.isCompleted) TextMutedColor else TextPrimaryColor,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 16.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                                Box(
                                    modifier = Modifier
                                        .background(
                                            (if (receivable) InfoBlue else ExpensePink).copy(alpha = 0.15f),
                                            RoundedCornerShape(50)
                                        )
                                        .padding(horizontal = 8.dp, vertical = 3.dp)
                                ) {
                                    Text(
                                        if (receivable) "Devem-me" else "Eu devo",
                                        color = if (receivable) InfoBlue else ExpensePink,
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.Bold
                                    )
                                }
                                if (product) {
                                    Box(
                                        modifier = Modifier
                                            .background(PrimaryPurple.copy(alpha = 0.15f), RoundedCornerShape(50))
                                            .padding(horizontal = 8.dp, vertical = 3.dp)
                                    ) {
                                        Text(
                                            "Bem/Produto",
                                            color = PrimaryPurple,
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.Bold
                                        )
                                    }
                                }
                            }
                            Text(
                                "Vencimento: ${formatDate(debt.dueDateMillis)} · ${profileLabel(session.profiles, debt.profileId)}",
                                color = TextMutedColor,
                                fontSize = 11.sp
                            )
                            if (linkedWallet != null) {
                                Text("Carteira: ${linkedWallet.name}", color = TextMutedColor, fontSize = 11.sp)
                            }
                        }
                        if (!receivable && !product) {
                            IconButton(onClick = {
                                scope.launch { Commands.setDebtCompleted(debt.id, !debt.isCompleted) }
                            }) {
                                Icon(
                                    Icons.Default.CheckCircle,
                                    contentDescription = if (debt.isCompleted) "Reabrir dívida" else "Concluir dívida",
                                    tint = if (debt.isCompleted) SuccessGreen else TextMutedColor
                                )
                            }
                        }
                    }
                    Text(
                        "${if (receivable) "Recebido" else "Pago"}: ${money(debt.paidAmount)} / ${money(debt.totalAmount)}",
                        color = TextPrimaryColor,
                        fontSize = 12.sp
                    )
                    ProgressBar(
                        progress,
                        if (debt.isCompleted) SuccessGreen else if (receivable) InfoBlue else PrimaryPurple
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            if (debt.isCompleted) {
                                if (receivable) "Recebida" else "Concluída"
                            } else {
                                "${if (receivable) "Falta receber" else "Faltam pagar"} ${money(debt.totalAmount - debt.paidAmount)}"
                            },
                            modifier = Modifier.weight(1f),
                            color = if (debt.isCompleted) SuccessGreen else WarningYellow,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            if (!debt.isCompleted) {
                                PrimaryButton(
                                    if (receivable) "Receber" else "Pagar",
                                    onClick = { openAmortize(debt) },
                                    color = if (receivable) InfoButton else BrandPrimary
                                )
                            }
                            IconButton(onClick = { openEdit(debt) }) {
                                Icon(Icons.Default.Edit, contentDescription = "Editar", tint = TextMutedColor)
                            }
                            IconButton(onClick = { deleteDebt = debt }) {
                                Icon(Icons.Default.Delete, contentDescription = "Apagar", tint = TextMutedColor)
                            }
                        }
                    }
                }
            }
        }
    }

    if (showDialog) {
        val totalValue = total.replace(',', '.').toDoubleOrNull() ?: 0.0
        val selectedWallet = wallets.find { it.id == walletId }
        val legacyWithoutWallet = editingId != null && editingDebt?.walletId == null
        val walletRequiredOk = kind == "product" ||
            (if (walletId.isBlank()) legacyWithoutWallet else selectedWallet != null)
        FormDialog(
            title = if (editingId == null) "Nova Dívida" else "Editar Dívida",
            onDismiss = { showDialog = false },
            confirmEnabled = title.isNotBlank() && totalValue > 0.0 && parseDate(due) != null && walletRequiredOk,
            onConfirm = {
                val paidValue = paid.replace(',', '.').toDoubleOrNull() ?: 0.0
                val dueMillis = parseDate(due) ?: return@FormDialog
                if (editingId == null) {
                    if (kind == "money" && !walletRequiredOk) {
                        formError = if (direction == "owe") {
                            "Escolha a carteira que recebe o valor da dívida."
                        } else {
                            "Escolha a carteira de onde sai o valor da dívida."
                        }
                        return@FormDialog
                    }
                    val finalPaid = if (direction == "owed" || kind == "product") 0.0 else paidValue
                    val finalWallet = if (kind == "money") walletId.ifBlank { null } else null
                    scope.launch {
                        try {
                            Commands.createDebt(
                                title.trim(),
                                totalValue,
                                finalPaid,
                                dueMillis,
                                uid,
                                direction,
                                finalWallet,
                                kind
                            )
                            showDialog = false
                        } catch (e: Exception) {
                            formError = e.message ?: "Não foi possível guardar a dívida."
                        }
                    }
                } else {
                    val existing = editingDebt
                    val finalPaid = if (direction == "owed" || kind == "product") existing?.paidAmount ?: 0.0 else paidValue
                    val finalCompleted = when {
                        kind == "product" -> finalPaid >= totalValue
                        direction == "owed" -> existing?.isCompleted == true || finalPaid >= totalValue
                        else -> completed || finalPaid >= totalValue
                    }
                    val finalWallet = if (kind == "money") walletId.ifBlank { null } else null
                    scope.launch {
                        try {
                            Commands.updateDebt(
                                editingId!!,
                                title.trim(),
                                totalValue,
                                finalPaid,
                                dueMillis,
                                finalCompleted,
                                uid,
                                finalWallet
                            )
                            showDialog = false
                        } catch (e: Exception) {
                            formError = e.message ?: "Não foi possível guardar a dívida."
                        }
                    }
                }
            }
        ) {
            Text("Tipo de dívida", color = TextMutedColor, fontSize = 12.sp, fontWeight = FontWeight.Medium)
            if (editingId == null) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf("owe" to "Eu devo", "owed" to "Devem-me").forEach { (value, label) ->
                        val selected = direction == value
                        val activeColor = if (value == "owed") InfoButton else BrandPrimary
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .heightIn(min = 48.dp)
                                .clip(RoundedCornerShape(10.dp))
                                .background(if (selected) activeColor else SurfaceVariantDark)
                                .border(
                                    1.dp,
                                    if (selected) activeColor else BorderSubtle,
                                    RoundedCornerShape(10.dp)
                                )
                                .selectable(
                                    selected = selected,
                                    role = Role.RadioButton,
                                    onClick = {
                                        direction = value
                                        formError = null
                                        if (value == "owed") paid = ""
                                    }
                                )
                                .padding(horizontal = 8.dp),
                            contentAlignment = Alignment.Center
                        ) {
                            Text(
                                label,
                                color = if (selected) Color.White else TextPrimaryColor,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold
                            )
                        }
                    }
                }
            } else {
                Text(
                    "${if (direction == "owed") "Devem-me" else "Eu devo"} · ${if (kind == "product") "Bem/Produto" else "Dinheiro"} (não editável)",
                    color = if (direction == "owed") InfoBlue else ExpensePink,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold
                )
            }
            if (editingId == null) {
                Text("Natureza", color = TextMutedColor, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf("money" to "Dinheiro", "product" to "Bem/Produto").forEach { (value, label) ->
                        val selected = kind == value
                        val activeColor = if (value == "product") InfoButton else BrandPrimary
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .heightIn(min = 48.dp)
                                .clip(RoundedCornerShape(10.dp))
                                .background(if (selected) activeColor else SurfaceVariantDark)
                                .border(
                                    1.dp,
                                    if (selected) activeColor else BorderSubtle,
                                    RoundedCornerShape(10.dp)
                                )
                                .selectable(
                                    selected = selected,
                                    role = Role.RadioButton,
                                    onClick = {
                                        kind = value
                                        formError = null
                                        if (value == "product") paid = ""
                                    }
                                )
                                .padding(horizontal = 8.dp),
                            contentAlignment = Alignment.Center
                        ) {
                            Text(
                                label,
                                color = if (selected) Color.White else TextPrimaryColor,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold
                            )
                        }
                    }
                }
            }
            LabeledField("Título", title, { title = it })
            LabeledField("Valor Total (MT)", total, { total = it }, keyboardType = KeyboardType.Decimal)
            when {
                direction == "owe" && kind == "money" -> {
                    LabeledField("Já Pago (MT)", paid, { paid = it }, keyboardType = KeyboardType.Decimal)
                    DropdownField(
                        label = "Carteira que recebe o valor",
                        options = wallets,
                        selected = selectedWallet,
                        optionLabel = { "${it.name} (${money(it.currentBalance)})" },
                        onSelect = { walletId = it.id; formError = null }
                    )
                    Text(
                        "O valor em dívida entra nesta carteira e aparece em Entradas como empréstimo recebido. Cada pagamento aparece em Saídas.",
                        color = TextMutedColor,
                        fontSize = 11.sp
                    )
                    if (wallets.isEmpty()) {
                        Text("Crie primeiro uma carteira em Caixa.", color = WarningYellow, fontSize = 11.sp)
                    }
                }
                direction == "owed" && kind == "money" -> {
                    if (editingDebt != null) {
                        Text(
                            "Já recebido: ${money(editingDebt.paidAmount)}",
                            color = TextMutedColor,
                            fontSize = 12.sp
                        )
                    }
                    DropdownField(
                        label = "Carteira de onde sai o valor",
                        options = wallets,
                        selected = selectedWallet,
                        optionLabel = { "${it.name} (${money(it.currentBalance)})" },
                        onSelect = { walletId = it.id; formError = null }
                    )
                    Text(
                        "O valor acordado sai desta carteira ao registar a dívida e volta a entrar quando a devolução for recebida.",
                        color = TextMutedColor,
                        fontSize = 11.sp
                    )
                    if (wallets.isEmpty()) {
                        Text("Crie primeiro uma carteira em Caixa.", color = WarningYellow, fontSize = 11.sp)
                    }
                }
                direction == "owe" && kind == "product" -> {
                    if (editingDebt != null) {
                        Text(
                            "Pago: ${money(editingDebt.paidAmount)}",
                            color = TextMutedColor,
                            fontSize = 12.sp
                        )
                    }
                    Text(
                        "O valor acordado não é adicionado ao saldo. Ao pagar ou amortizar, o valor sai da carteira escolhida.",
                        color = TextMutedColor,
                        fontSize = 11.sp
                    )
                }
                else -> {
                    if (editingDebt != null) {
                        Text(
                            "Já recebido: ${money(editingDebt.paidAmount)}",
                            color = TextMutedColor,
                            fontSize = 12.sp
                        )
                    }
                    Text(
                        "O valor acordado não é adicionado ao saldo ao registar. Na devolução, escolhe a carteira onde o valor cai.",
                        color = TextMutedColor,
                        fontSize = 11.sp
                    )
                }
            }
            DateField("Data Limite", due, { due = it })
            if (editingId != null && direction == "owe" && kind == "money") {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp)
                        .toggleable(
                            value = completed,
                            role = Role.Checkbox,
                            onValueChange = { completed = it }
                        )
                ) {
                    Text(if (completed) "☑" else "☐", color = PrimaryPurple, fontSize = 18.sp)
                    Spacer(Modifier.width(8.dp))
                    Text("Marcar como concluída", color = TextPrimaryColor, fontSize = 13.sp)
                }
            }
            formError?.let { Text(it, color = ErrorRed, fontSize = 12.sp) }
        }
    }

    amortizeDebt?.let { debt ->
        val receivable = debtDirection(debt) == "owed"
        val amountValue = amortizeAmount.replace(',', '.').toDoubleOrNull() ?: 0.0
        FormDialog(
            title = if (receivable) "Receber Pagamento" else "Pagar Dívida",
            onDismiss = { amortizeDebt = null },
            confirmLabel = if (receivable) "Confirmar Recebimento" else "Confirmar Pagamento",
            confirmEnabled = amountValue > 0.0 && amortizeWallet != null,
            onConfirm = {
                val amount = amortizeAmount.replace(',', '.').toDoubleOrNull() ?: 0.0
                val wallet = amortizeWallet ?: return@FormDialog
                scope.launch {
                    try {
                        Commands.amortizeDebt(debt.id, debt.title, amount, wallet.id, uid)
                        amortizeDebt = null
                    } catch (e: Exception) {
                        amortizeError = e.message ?: "Não foi possível concluir."
                    }
                }
            }
        ) {
            Text("Dívida: ${debt.title}", color = TextMutedColor, fontSize = 12.sp)
            LabeledField(
                if (receivable) "Valor a Receber (MT)" else "Valor a Pagar (MT)",
                amortizeAmount,
                { amortizeAmount = it; amortizeError = null },
                keyboardType = KeyboardType.Decimal
            )
            DropdownField(
                label = if (receivable) "Depositar na Carteira" else "Retirar da Carteira",
                options = wallets,
                selected = amortizeWallet,
                optionLabel = { "${it.name} (${money(it.currentBalance)})" },
                onSelect = { amortizeWallet = it; amortizeError = null }
            )
            if (wallets.isEmpty()) {
                Text("Crie primeiro uma carteira em Caixa.", color = WarningYellow, fontSize = 11.sp)
            }
            if (!receivable && amortizeWallet != null && amountValue > amortizeWallet!!.currentBalance) {
                Text("Aviso: saldo insuficiente. A carteira ficará negativa.", color = WarningYellow, fontSize = 12.sp)
            }
            Text(
                if (receivable) "O valor recebido é automaticamente adicionado a esta carteira." else "O valor pago é automaticamente deduzido desta carteira.",
                color = TextMutedColor,
                fontSize = 11.sp
            )
            amortizeError?.let { Text(it, color = ErrorRed, fontSize = 12.sp) }
        }
    }

    deleteDebt?.let { debt ->
        ConfirmDialog(
            title = "Apagar Dívida",
            text = "Apagar \"${debt.title}\"?",
            confirmLabel = "Apagar",
            onConfirm = {
                scope.launch {
                    Commands.deleteDebt(debt.id)
                    deleteDebt = null
                }
            },
            onDismiss = { deleteDebt = null }
        )
    }
}
