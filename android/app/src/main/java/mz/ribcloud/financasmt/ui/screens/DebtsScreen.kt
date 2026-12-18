package mz.ribcloud.financasmt.ui.screens

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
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
import mz.ribcloud.financasmt.ui.components.DropdownField
import mz.ribcloud.financasmt.ui.components.EmptyState
import mz.ribcloud.financasmt.ui.components.FinancasCard
import mz.ribcloud.financasmt.ui.components.FormDialog
import mz.ribcloud.financasmt.ui.components.LabeledField
import mz.ribcloud.financasmt.ui.components.PrimaryButton
import mz.ribcloud.financasmt.ui.components.ProfileFilter
import mz.ribcloud.financasmt.ui.components.ProgressBar
import mz.ribcloud.financasmt.ui.components.SectionTitle
import mz.ribcloud.financasmt.ui.components.formatDate
import mz.ribcloud.financasmt.ui.components.money
import mz.ribcloud.financasmt.ui.theme.ErrorRed
import mz.ribcloud.financasmt.ui.theme.PrimaryPurple
import mz.ribcloud.financasmt.ui.theme.SuccessGreen
import mz.ribcloud.financasmt.ui.theme.TextMutedColor
import mz.ribcloud.financasmt.ui.theme.TextPrimaryColor
import mz.ribcloud.financasmt.ui.theme.WarningYellow
import java.text.SimpleDateFormat
import java.util.Calendar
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

@Composable
fun DebtsScreen(viewModel: AppViewModel) {
    val projection by viewModel.projection.collectAsStateWithLifecycle()
    val session by viewModel.session.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val uid = session.profile?.id
    val wallets = projection.wallets
    var profileFilter by remember { mutableStateOf("all") }
    val debts = if (profileFilter == "all") projection.debts else projection.debts.filter { it.profileId == profileFilter }

    var showDialog by remember { mutableStateOf(false) }
    var editingId by remember { mutableStateOf<String?>(null) }
    var title by remember { mutableStateOf("") }
    var total by remember { mutableStateOf("") }
    var paid by remember { mutableStateOf("") }
    var due by remember { mutableStateOf(dateInput(System.currentTimeMillis() + 30L * 86400000L)) }
    var completed by remember { mutableStateOf(false) }

    var amortizeDebt by remember { mutableStateOf<Debt?>(null) }
    var amortizeAmount by remember { mutableStateOf("") }
    var amortizeWallet by remember { mutableStateOf<Wallet?>(null) }
    var amortizeWarning by remember { mutableStateOf<String?>(null) }

    var deleteDebt by remember { mutableStateOf<Debt?>(null) }

    fun openNew() {
        editingId = null
        title = ""
        total = ""
        paid = ""
        due = dateInput(System.currentTimeMillis() + 30L * 86400000L)
        completed = false
        showDialog = true
    }

    fun openEdit(debt: Debt) {
        editingId = debt.id
        title = debt.title
        total = debt.totalAmount.toString()
        paid = debt.paidAmount.toString()
        due = dateInput(debt.dueDateMillis)
        completed = debt.isCompleted
        showDialog = true
    }

    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column {
                    SectionTitle("Gestão de Dívidas")
                    Text("Acompanhe o que falta pagar.", color = TextMutedColor, fontSize = 12.sp)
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

        if (debts.isEmpty()) {
            item { EmptyState("Não existem dívidas registadas.") }
        }

        items(debts, key = { it.id }) { debt ->
            val progress = if (debt.totalAmount > 0) (debt.paidAmount / debt.totalAmount).toFloat() else 0f
            FinancasCard(Modifier.fillMaxWidth()) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(
                                debt.title,
                                color = if (debt.isCompleted) TextMutedColor else TextPrimaryColor,
                                fontWeight = FontWeight.Bold,
                                fontSize = 16.sp
                            )
                            Text("Vencimento: ${formatDate(debt.dueDateMillis)} · ${profileLabel(session.profiles, debt.profileId)}", color = TextMutedColor, fontSize = 11.sp)
                        }
                        IconButton(onClick = {
                            scope.launch { Commands.setDebtCompleted(debt.id, !debt.isCompleted) }
                        }) {
                            Icon(
                                Icons.Default.CheckCircle,
                                contentDescription = "Concluir",
                                tint = if (debt.isCompleted) SuccessGreen else TextMutedColor
                            )
                        }
                    }
                    Text(
                        "${money(debt.paidAmount)} / ${money(debt.totalAmount)}",
                        color = TextPrimaryColor,
                        fontSize = 12.sp
                    )
                    ProgressBar(progress, if (debt.isCompleted) SuccessGreen else PrimaryPurple)
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            if (debt.isCompleted) "Concluída" else "Faltam ${money(debt.totalAmount - debt.paidAmount)}",
                            color = if (debt.isCompleted) SuccessGreen else WarningYellow,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                        Row {
                            if (!debt.isCompleted) {
                                PrimaryButton(
                                    "Amortizar",
                                    onClick = {
                                        amortizeDebt = debt
                                        amortizeAmount = ""
                                        amortizeWallet = null
                                        amortizeWarning = null
                                    }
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
        FormDialog(
            title = if (editingId == null) "Nova Dívida" else "Editar Dívida",
            onDismiss = { showDialog = false },
            confirmEnabled = title.isNotBlank() && (total.replace(',', '.').toDoubleOrNull() ?: 0.0) > 0.0 && parseDate(due) != null,
            onConfirm = {
                val totalValue = total.replace(',', '.').toDoubleOrNull() ?: 0.0
                val paidValue = paid.replace(',', '.').toDoubleOrNull() ?: 0.0
                val dueMillis = parseDate(due) ?: return@FormDialog
                scope.launch {
                    if (editingId == null) {
                        Commands.createDebt(title.trim(), totalValue, paidValue, dueMillis, uid)
                    } else {
                        Commands.updateDebt(editingId!!, title.trim(), totalValue, paidValue, dueMillis, completed || paidValue >= totalValue, uid)
                    }
                    showDialog = false
                }
            }
        ) {
            LabeledField("Título", title, { title = it })
            LabeledField("Valor Total (MT)", total, { total = it }, keyboardType = KeyboardType.Decimal)
            LabeledField("Já Pago (MT)", paid, { paid = it }, keyboardType = KeyboardType.Decimal)
            LabeledField("Data Limite (AAAA-MM-DD)", due, { due = it })
            if (editingId != null) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.clickable { completed = !completed }
                ) {
                    Text(if (completed) "☑" else "☐", color = PrimaryPurple, fontSize = 18.sp)
                    Spacer(Modifier.padding(4.dp))
                    Text("Marcar como concluída", color = TextPrimaryColor, fontSize = 13.sp)
                }
            }
        }
    }

    amortizeDebt?.let { debt ->
        FormDialog(
            title = "Amortizar Dívida",
            onDismiss = { amortizeDebt = null },
            confirmLabel = "Confirmar",
            confirmEnabled = (amortizeAmount.replace(',', '.').toDoubleOrNull() ?: 0.0) > 0.0,
            onConfirm = {
                val amount = amortizeAmount.replace(',', '.').toDoubleOrNull() ?: 0.0
                scope.launch {
                    Commands.amortizeDebt(debt.id, debt.title, amount, amortizeWallet?.id, uid)
                    amortizeDebt = null
                }
            }
        ) {
            Text("Dívida: ${debt.title}", color = TextMutedColor, fontSize = 12.sp)
            LabeledField("Valor a Amortizar (MT)", amortizeAmount, { amortizeAmount = it }, keyboardType = KeyboardType.Decimal)
            val options: List<Wallet?> = listOf<Wallet?>(null) + wallets
            DropdownField(
                label = "Retirar da Carteira (Opcional)",
                options = options,
                selected = amortizeWallet,
                optionLabel = { it?.let { w -> "${w.name} (${money(w.currentBalance)})" } ?: "Nenhuma carteira" },
                onSelect = {
                    amortizeWallet = it
                    val amount = amortizeAmount.replace(',', '.').toDoubleOrNull() ?: 0.0
                    amortizeWarning = if (it != null && amount > it.currentBalance) "Aviso: saldo insuficiente. A carteira ficará negativa." else null
                }
            )
            amortizeWarning?.let { Text(it, color = WarningYellow, fontSize = 12.sp) }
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
