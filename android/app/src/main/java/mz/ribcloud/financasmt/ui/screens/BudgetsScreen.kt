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
import mz.ribcloud.financasmt.data.budget.currentMonthBudgetSpent
import mz.ribcloud.financasmt.data.budget.findDuplicateBudget
import mz.ribcloud.financasmt.data.model.CategoryBudget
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
import mz.ribcloud.financasmt.ui.components.recordMotion
import mz.ribcloud.financasmt.ui.components.FormDialog
import mz.ribcloud.financasmt.ui.components.LabeledField
import mz.ribcloud.financasmt.ui.components.PrimaryButton
import mz.ribcloud.financasmt.ui.components.ProfileFilter
import mz.ribcloud.financasmt.ui.components.ProgressBar
import mz.ribcloud.financasmt.ui.components.SectionTitle
import mz.ribcloud.financasmt.ui.components.money
import mz.ribcloud.financasmt.ui.theme.ErrorRed
import mz.ribcloud.financasmt.ui.theme.PrimaryPurple
import mz.ribcloud.financasmt.ui.theme.TextMutedColor
import mz.ribcloud.financasmt.ui.theme.TextPrimaryColor
import mz.ribcloud.financasmt.ui.theme.WarningYellow

@Composable
fun BudgetsScreen(viewModel: AppViewModel) {
    val projection by viewModel.projection.collectAsStateWithLifecycle()
    val session by viewModel.session.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val uid = session.profile?.id
    val expenses = projection.expenses
    val categoryOptions = remember(projection.expenses, projection.incomes, projection.budgets, projection.recurrents) {
        buildCategoryOptions(projection.expenses, projection.incomes, projection.budgets, projection.recurrents)
    }
    var profileFilter by remember { mutableStateOf("all") }
    val budgets = if (profileFilter == "all") projection.budgets else projection.budgets.filter { it.profileId == profileFilter }

    var showDialog by remember { mutableStateOf(false) }
    var editingId by remember { mutableStateOf<String?>(null) }
    var category by remember { mutableStateOf(CATEGORY_OPTIONS[0]) }
    var limit by remember { mutableStateOf("") }
    var formError by remember { mutableStateOf<String?>(null) }
    var deleteBudget by remember { mutableStateOf<CategoryBudget?>(null) }

    fun openNew() {
        editingId = null
        category = CATEGORY_OPTIONS[0]
        limit = ""
        formError = null
        showDialog = true
    }

    fun openEdit(budget: CategoryBudget) {
        editingId = budget.id
        category = budget.category
        limit = budget.limitAmount.toString()
        formError = null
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
                    SectionTitle("Orçamentos")
                    Text("Limites mensais por categoria.", color = TextMutedColor, fontSize = 12.sp)
                }
                PrimaryButton("Novo", onClick = { openNew() })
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

        if (budgets.isEmpty()) {
            item { EmptyState("Sem orçamentos definidos.") }
        }

        items(budgets, key = { it.id }) { budget ->
            val spent = currentMonthBudgetSpent(budget.category, budget.profileId, expenses)
            val progress = if (budget.limitAmount > 0) (spent / budget.limitAmount).toFloat() else 0f
            val over = spent > budget.limitAmount
            FinancasCard(recordMotion().fillMaxWidth()) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(budget.category, color = TextPrimaryColor, fontWeight = FontWeight.Bold, fontSize = 16.sp)
                            Text(profileLabel(session.profiles, budget.profileId), color = TextMutedColor, fontSize = 11.sp)
                        }
                        IconButton(onClick = { openEdit(budget) }) {
                            Icon(Icons.Default.Edit, contentDescription = "Editar", tint = TextMutedColor)
                        }
                        IconButton(onClick = { deleteBudget = budget }) {
                            Icon(Icons.Default.Delete, contentDescription = "Apagar", tint = TextMutedColor)
                        }
                    }
                    Text(
                        "${money(spent)} / ${money(budget.limitAmount)}",
                        color = if (over) ErrorRed else TextPrimaryColor,
                        fontSize = 13.sp
                    )
                    ProgressBar(
                        progress,
                        when {
                            over -> ErrorRed
                            progress > 0.8f -> WarningYellow
                            else -> PrimaryPurple
                        }
                    )
                    Text("${(progress * 100).toInt()}% do limite", color = TextMutedColor, fontSize = 11.sp)
                }
            }
        }
    }

    if (showDialog) {
        FormDialog(
            title = if (editingId == null) "Novo Orçamento" else "Editar Orçamento",
            onDismiss = { showDialog = false },
            confirmEnabled = category.isNotBlank() && (limit.replace(',', '.').toDoubleOrNull() ?: 0.0) > 0.0,
            onConfirm = {
                val limitValue = limit.replace(',', '.').toDoubleOrNull() ?: 0.0
                val ownerProfile = editingId?.let { id -> projection.budgets.find { it.id == id }?.profileId } ?: uid
                if (findDuplicateBudget(projection.budgets, category, ownerProfile, editingId) != null) {
                    formError = "Já existe um orçamento para esta categoria e perfil."
                    return@FormDialog
                }
                scope.launch {
                    try {
                        if (editingId == null) {
                            Commands.createBudget(category, limitValue, uid)
                        } else {
                            Commands.updateBudget(editingId!!, category, limitValue, uid)
                        }
                        showDialog = false
                    } catch (e: Exception) {
                        formError = e.message ?: "Não foi possível guardar o orçamento."
                    }
                }
            }
        ) {
            CategoryField(value = category, onValueChange = { category = it; formError = null }, categories = categoryOptions)
            LabeledField("Limite Mensal (MT)", limit, { limit = it }, keyboardType = KeyboardType.Decimal)
            formError?.let { Text(it, color = ErrorRed, fontSize = 12.sp) }
        }
    }

    deleteBudget?.let { budget ->
        ConfirmDialog(
            title = "Apagar Orçamento",
            text = "Apagar o orçamento de \"${budget.category}\"?",
            confirmLabel = "Apagar",
            onConfirm = {
                scope.launch {
                    Commands.deleteBudget(budget.id)
                    deleteBudget = null
                }
            },
            onDismiss = { deleteBudget = null }
        )
    }
}
