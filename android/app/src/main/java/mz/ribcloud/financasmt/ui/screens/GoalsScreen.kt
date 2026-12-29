package mz.ribcloud.financasmt.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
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
import mz.ribcloud.financasmt.data.model.Goal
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
import mz.ribcloud.financasmt.ui.theme.InfoBlue
import mz.ribcloud.financasmt.ui.theme.SuccessGreen
import mz.ribcloud.financasmt.ui.theme.TextMutedColor
import mz.ribcloud.financasmt.ui.theme.TextPrimaryColor
import mz.ribcloud.financasmt.ui.theme.WarningYellow
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private fun parseGoalDate(text: String): Long? {
    return try {
        val format = SimpleDateFormat("yyyy-MM-dd", Locale.US)
        format.isLenient = false
        format.parse(text.trim())?.time
    } catch (_: Exception) {
        null
    }
}

private fun goalDateInput(millis: Long): String =
    SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(millis))

@Composable
fun GoalsScreen(viewModel: AppViewModel) {
    val projection by viewModel.projection.collectAsStateWithLifecycle()
    val session by viewModel.session.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val uid = session.profile?.id
    val wallets = projection.wallets
    var profileFilter by remember { mutableStateOf("all") }
    val goals = if (profileFilter == "all") projection.goals else projection.goals.filter { it.profileId == profileFilter }

    var showDialog by remember { mutableStateOf(false) }
    var editingId by remember { mutableStateOf<String?>(null) }
    var title by remember { mutableStateOf("") }
    var target by remember { mutableStateOf("") }
    var current by remember { mutableStateOf("") }
    var deadline by remember { mutableStateOf(goalDateInput(System.currentTimeMillis() + 90L * 86400000L)) }

    var fundGoal by remember { mutableStateOf<Goal?>(null) }
    var fundAmount by remember { mutableStateOf("") }
    var fundWallet by remember { mutableStateOf<Wallet?>(null) }
    var fundWarning by remember { mutableStateOf<String?>(null) }

    var deleteGoal by remember { mutableStateOf<Goal?>(null) }

    fun openNew() {
        editingId = null
        title = ""
        target = ""
        current = ""
        deadline = goalDateInput(System.currentTimeMillis() + 90L * 86400000L)
        showDialog = true
    }

    fun openEdit(goal: Goal) {
        editingId = goal.id
        title = goal.title
        target = goal.targetAmount.toString()
        current = goal.currentAmount.toString()
        deadline = goalDateInput(goal.deadlineMillis)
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
                    SectionTitle("Metas de Poupança")
                    Text("Objetivos financeiros e progresso.", color = TextMutedColor, fontSize = 12.sp)
                }
                PrimaryButton("Nova Meta", onClick = { openNew() })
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

        if (goals.isEmpty()) {
            item { EmptyState("Sem metas definidas.") }
        }

        items(goals, key = { it.id }) { goal ->
            val progress = if (goal.targetAmount > 0) (goal.currentAmount / goal.targetAmount).toFloat() else 0f
            val isCompleted = goal.currentAmount >= goal.targetAmount
            FinancasCard(recordMotion().fillMaxWidth()) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(goal.title, color = TextPrimaryColor, fontWeight = FontWeight.Bold, fontSize = 16.sp)
                            Text("Data alvo: ${formatDate(goal.deadlineMillis)} · ${profileLabel(session.profiles, goal.profileId)}", color = TextMutedColor, fontSize = 11.sp)
                        }
                        IconButton(onClick = { openEdit(goal) }) {
                            Icon(Icons.Default.Edit, contentDescription = "Editar", tint = TextMutedColor)
                        }
                        IconButton(onClick = { deleteGoal = goal }) {
                            Icon(Icons.Default.Delete, contentDescription = "Apagar", tint = TextMutedColor)
                        }
                    }
                    Text(
                        "${money(goal.currentAmount)} de ${money(goal.targetAmount)}",
                        color = InfoBlue,
                        fontWeight = FontWeight.Bold,
                        fontSize = 15.sp
                    )
                    ProgressBar(progress, if (isCompleted) SuccessGreen else InfoBlue)
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text("${(progress * 100).toInt()}% concluído", color = if (isCompleted) SuccessGreen else TextMutedColor, fontSize = 12.sp)
                        if (!isCompleted) {
                            PrimaryButton("Depositar Valor", onClick = {
                                fundGoal = goal
                                fundAmount = ""
                                fundWallet = null
                                fundWarning = null
                            })
                        }
                    }
                }
            }
        }
    }

    if (showDialog) {
        FormDialog(
            title = if (editingId == null) "Nova Meta" else "Editar Meta",
            onDismiss = { showDialog = false },
            confirmEnabled = title.isNotBlank() && (target.replace(',', '.').toDoubleOrNull() ?: 0.0) > 0.0 && parseGoalDate(deadline) != null,
            onConfirm = {
                val targetValue = target.replace(',', '.').toDoubleOrNull() ?: 0.0
                val currentValue = current.replace(',', '.').toDoubleOrNull() ?: 0.0
                val deadlineMillis = parseGoalDate(deadline) ?: return@FormDialog
                scope.launch {
                    if (editingId == null) {
                        Commands.createGoal(title.trim(), targetValue, currentValue, deadlineMillis, uid)
                    } else {
                        Commands.updateGoal(editingId!!, title.trim(), targetValue, currentValue, deadlineMillis, uid)
                    }
                    showDialog = false
                }
            }
        ) {
            LabeledField("Título do Objetivo", title, { title = it })
            LabeledField("Objetivo Final (MT)", target, { target = it }, keyboardType = KeyboardType.Decimal)
            LabeledField("Valor Atual (MT)", current, { current = it }, keyboardType = KeyboardType.Decimal)
            DateField("Data Alvo", deadline, { deadline = it })
        }
    }

    fundGoal?.let { goal ->
        FormDialog(
            title = "Depositar Valor no Objetivo",
            onDismiss = { fundGoal = null },
            confirmLabel = "Confirmar",
            confirmEnabled = (fundAmount.replace(',', '.').toDoubleOrNull() ?: 0.0) > 0.0,
            onConfirm = {
                val amount = fundAmount.replace(',', '.').toDoubleOrNull() ?: 0.0
                scope.launch {
                    Commands.depositToGoal(goal.id, goal.title, amount, fundWallet?.id, uid)
                    fundGoal = null
                }
            }
        ) {
            Text("Objetivo: ${goal.title}", color = TextMutedColor, fontSize = 12.sp)
            LabeledField("Valor a Depositar (MT)", fundAmount, { fundAmount = it }, keyboardType = KeyboardType.Decimal)
            val options: List<Wallet?> = listOf<Wallet?>(null) + wallets
            DropdownField(
                label = "Retirar da Carteira (Opcional)",
                options = options,
                selected = fundWallet,
                optionLabel = { it?.let { w -> "${w.name} (${money(w.currentBalance)})" } ?: "Nenhuma carteira" },
                onSelect = {
                    fundWallet = it
                    val amount = fundAmount.replace(',', '.').toDoubleOrNull() ?: 0.0
                    fundWarning = if (it != null && amount > it.currentBalance) "Aviso: saldo insuficiente. A carteira ficará negativa." else null
                }
            )
            fundWarning?.let { Text(it, color = WarningYellow, fontSize = 12.sp) }
        }
    }

    deleteGoal?.let { goal ->
        ConfirmDialog(
            title = "Apagar Meta",
            text = "Apagar \"${goal.title}\"?",
            confirmLabel = "Apagar",
            onConfirm = {
                scope.launch {
                    Commands.deleteGoal(goal.id)
                    deleteGoal = null
                }
            },
            onDismiss = { deleteGoal = null }
        )
    }
}
