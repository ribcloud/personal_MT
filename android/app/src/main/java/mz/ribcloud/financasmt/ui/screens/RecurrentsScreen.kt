package mz.ribcloud.financasmt.ui.screens

import android.widget.Toast
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.PlayArrow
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.launch
import mz.ribcloud.financasmt.data.model.RecurringTransaction
import mz.ribcloud.financasmt.data.family.profileLabel
import mz.ribcloud.financasmt.data.repo.Commands
import mz.ribcloud.financasmt.ui.AppViewModel
import mz.ribcloud.financasmt.ui.components.CATEGORY_OPTIONS
import mz.ribcloud.financasmt.ui.components.CategoryField
import mz.ribcloud.financasmt.ui.components.buildCategoryOptions
import mz.ribcloud.financasmt.ui.components.ConfirmDialog
import mz.ribcloud.financasmt.ui.components.DropdownField
import mz.ribcloud.financasmt.ui.components.EmptyState
import mz.ribcloud.financasmt.ui.components.FinancasCard
import mz.ribcloud.financasmt.ui.components.FormDialog
import mz.ribcloud.financasmt.ui.components.LabeledField
import mz.ribcloud.financasmt.ui.components.PrimaryButton
import mz.ribcloud.financasmt.ui.components.ProfileFilter
import mz.ribcloud.financasmt.ui.components.SectionTitle
import mz.ribcloud.financasmt.ui.components.money
import mz.ribcloud.financasmt.ui.theme.ExpensePink
import mz.ribcloud.financasmt.ui.theme.PrimaryPurple
import mz.ribcloud.financasmt.ui.theme.SuccessGreen
import mz.ribcloud.financasmt.ui.theme.TextMutedColor
import mz.ribcloud.financasmt.ui.theme.TextPrimaryColor

private val RECURRENCE_TYPES = listOf("Semanal", "Mensal", "Anual")

@Composable
fun RecurrentsScreen(viewModel: AppViewModel) {
    val projection by viewModel.projection.collectAsStateWithLifecycle()
    val session by viewModel.session.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val uid = session.profile?.id
    var profileFilter by remember { mutableStateOf("all") }
    val recurrents = if (profileFilter == "all") projection.recurrents else projection.recurrents.filter { it.profileId == profileFilter }
    val categoryOptions = remember(projection.expenses, projection.incomes, projection.budgets, projection.recurrents) {
        buildCategoryOptions(projection.expenses, projection.incomes, projection.budgets, projection.recurrents)
    }

    var showDialog by remember { mutableStateOf(false) }
    var editingId by remember { mutableStateOf<String?>(null) }
    var description by remember { mutableStateOf("") }
    var amount by remember { mutableStateOf("") }
    var category by remember { mutableStateOf(CATEGORY_OPTIONS[0]) }
    var isExpense by remember { mutableStateOf(true) }
    var recurrenceType by remember { mutableStateOf("Mensal") }
    var deleteRecurring by remember { mutableStateOf<RecurringTransaction?>(null) }

    fun openNew() {
        editingId = null
        description = ""
        amount = ""
        category = CATEGORY_OPTIONS[0]
        isExpense = true
        recurrenceType = "Mensal"
        showDialog = true
    }

    fun openEdit(item: RecurringTransaction) {
        editingId = item.id
        description = item.description
        amount = item.amount.toString()
        category = item.category
        isExpense = item.isExpense
        recurrenceType = item.recurrenceType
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
                    SectionTitle("Recorrentes")
                    Text("Modelos para lançar transações rapidamente.", color = TextMutedColor, fontSize = 12.sp)
                }
                PrimaryButton("Adicionar", onClick = { openNew() })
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

        if (recurrents.isEmpty()) {
            item { EmptyState("Nenhum registo recorrente encontrado.") }
        }

        items(recurrents, key = { it.id }) { item ->
            FinancasCard(Modifier.fillMaxWidth(), padding = 12) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(item.description, color = TextPrimaryColor, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                        Text(
                            "${if (item.isExpense) "Despesa" else "Receita"} · ${item.category} · ${item.recurrenceType} · ${profileLabel(session.profiles, item.profileId)}",
                            color = TextMutedColor,
                            fontSize = 11.sp
                        )
                        Text(
                            (if (item.isExpense) "-" else "+") + money(item.amount),
                            color = if (item.isExpense) ExpensePink else SuccessGreen,
                            fontWeight = FontWeight.Bold,
                            fontSize = 13.sp
                        )
                    }
                    IconButton(onClick = {
                        scope.launch {
                            if (item.isExpense) {
                                Commands.recordExpense(item.description, item.amount, item.category, uid, null)
                            } else {
                                Commands.recordIncome(item.description, item.amount, item.category, uid, null)
                            }
                            Toast.makeText(context, "Transação lançada: ${item.description}", Toast.LENGTH_SHORT).show()
                        }
                    }) {
                        Icon(Icons.Default.PlayArrow, contentDescription = "Lançar", tint = PrimaryPurple)
                    }
                    IconButton(onClick = { openEdit(item) }) {
                        Icon(Icons.Default.Edit, contentDescription = "Editar", tint = TextMutedColor)
                    }
                    IconButton(onClick = { deleteRecurring = item }) {
                        Icon(Icons.Default.Delete, contentDescription = "Apagar", tint = TextMutedColor)
                    }
                }
            }
        }
    }

    if (showDialog) {
        FormDialog(
            title = if (editingId == null) "Nova Recorrente" else "Editar Recorrente",
            onDismiss = { showDialog = false },
            confirmEnabled = description.isNotBlank() && category.isNotBlank() && (amount.replace(',', '.').toDoubleOrNull() ?: 0.0) > 0.0,
            onConfirm = {
                val amountValue = amount.replace(',', '.').toDoubleOrNull() ?: 0.0
                scope.launch {
                    if (editingId == null) {
                        Commands.createRecurring(description.trim(), amountValue, category, isExpense, recurrenceType, uid)
                    } else {
                        Commands.updateRecurring(editingId!!, description.trim(), amountValue, category, isExpense, recurrenceType, uid)
                    }
                    showDialog = false
                }
            }
        ) {
            Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.clickable { isExpense = true }
                ) {
                    Text(if (isExpense) "◉" else "○", color = PrimaryPurple)
                    Spacer(Modifier.padding(3.dp))
                    Text("Despesa", color = TextPrimaryColor, fontSize = 13.sp)
                }
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.clickable { isExpense = false }
                ) {
                    Text(if (!isExpense) "◉" else "○", color = PrimaryPurple)
                    Spacer(Modifier.padding(3.dp))
                    Text("Receita", color = TextPrimaryColor, fontSize = 13.sp)
                }
            }
            LabeledField("Descrição", description, { description = it })
            LabeledField("Valor (MT)", amount, { amount = it }, keyboardType = KeyboardType.Decimal)
            CategoryField(value = category, onValueChange = { category = it }, categories = categoryOptions)
            DropdownField("Periodicidade", RECURRENCE_TYPES, recurrenceType, { it }, { recurrenceType = it })
        }
    }

    deleteRecurring?.let { item ->
        ConfirmDialog(
            title = "Apagar Recorrente",
            text = "Apagar \"${item.description}\"?",
            confirmLabel = "Apagar",
            onConfirm = {
                scope.launch {
                    Commands.deleteRecurring(item.id)
                    deleteRecurring = null
                }
            },
            onDismiss = { deleteRecurring = null }
        )
    }
}
