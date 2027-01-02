package mz.ribcloud.financasmt.ui.screens

import android.widget.Toast
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.Lifecycle
import kotlinx.coroutines.delay
import mz.ribcloud.financasmt.data.recurring.postponedOccurrences
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.launch
import mz.ribcloud.financasmt.data.family.profileLabel
import mz.ribcloud.financasmt.data.model.RecurringTransaction
import mz.ribcloud.financasmt.data.model.Wallet
import mz.ribcloud.financasmt.data.recurring.RecurringOccurrence
import mz.ribcloud.financasmt.data.recurring.buildSettledTransactionIds
import mz.ribcloud.financasmt.data.recurring.isRecurringConfigured
import mz.ribcloud.financasmt.data.recurring.nextOccurrenceForDisplay
import mz.ribcloud.financasmt.data.recurring.pendingOccurrencesForRecurring
import mz.ribcloud.financasmt.data.recurring.todayDate
import mz.ribcloud.financasmt.data.repo.Commands
import mz.ribcloud.financasmt.ui.AppViewModel
import mz.ribcloud.financasmt.ui.components.CATEGORY_OPTIONS
import mz.ribcloud.financasmt.ui.components.CategoryField
import mz.ribcloud.financasmt.ui.components.ConfirmDialog
import mz.ribcloud.financasmt.ui.components.DateField
import mz.ribcloud.financasmt.ui.components.DropdownField
import mz.ribcloud.financasmt.ui.components.EmptyState
import mz.ribcloud.financasmt.ui.components.FinancasCard
import mz.ribcloud.financasmt.ui.components.recordMotion
import mz.ribcloud.financasmt.ui.components.FormDialog
import mz.ribcloud.financasmt.ui.components.GhostButton
import mz.ribcloud.financasmt.ui.components.LabeledField
import mz.ribcloud.financasmt.ui.components.PrimaryButton
import mz.ribcloud.financasmt.ui.components.ProfileFilter
import mz.ribcloud.financasmt.ui.components.SectionTitle
import mz.ribcloud.financasmt.ui.components.buildCategoryOptions
import mz.ribcloud.financasmt.ui.components.money
import mz.ribcloud.financasmt.ui.theme.BrandPrimary
import mz.ribcloud.financasmt.ui.theme.BorderSubtle
import mz.ribcloud.financasmt.ui.theme.ErrorRed
import mz.ribcloud.financasmt.ui.theme.ExpensePink
import mz.ribcloud.financasmt.ui.theme.InfoBlue
import mz.ribcloud.financasmt.ui.theme.InfoButton
import mz.ribcloud.financasmt.ui.theme.OnSuccessButton
import mz.ribcloud.financasmt.ui.theme.PrimaryPurple
import mz.ribcloud.financasmt.ui.theme.SuccessButton
import mz.ribcloud.financasmt.ui.theme.SuccessGreen
import mz.ribcloud.financasmt.ui.theme.SurfaceVariantDark
import mz.ribcloud.financasmt.ui.theme.TextMutedColor
import mz.ribcloud.financasmt.ui.theme.TextPrimaryColor
import mz.ribcloud.financasmt.ui.theme.WarningYellow
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

private val RECURRENCE_TYPES = listOf("Semanal", "Mensal", "Anual")

private data class PendingRecurringUi(
    val recurring: RecurringTransaction,
    val occurrence: RecurringOccurrence
)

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

private fun dueLabel(date: String, today: String, rescheduled: Boolean): String {
    val kind = if (date < today) "Em atraso desde $date" else if (date == today) "Vence hoje ($date)" else "Adiada para $date"
    return if (rescheduled) "$kind · data alterada" else kind
}

private fun localNoonMillis(date: String): Long? {
    val parts = date.trim().split("-")
    if (parts.size != 3) return null
    val year = parts[0].toIntOrNull() ?: return null
    val month = parts[1].toIntOrNull() ?: return null
    val day = parts[2].toIntOrNull() ?: return null
    return try {
        Calendar.getInstance().apply {
            isLenient = false
            clear()
            set(year, month - 1, day, 12, 0, 0)
            set(Calendar.MILLISECOND, 0)
            timeInMillis
        }.timeInMillis
    } catch (_: Exception) {
        null
    }
}

@Composable
fun RecurrentsScreen(viewModel: AppViewModel) {
    val projection by viewModel.projection.collectAsStateWithLifecycle()
    val session by viewModel.session.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val uid = session.profile?.id
    val wallets = projection.wallets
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
    var walletId by remember { mutableStateOf("") }
    var startDate by remember { mutableStateOf(dateInput(System.currentTimeMillis())) }
    var autoLaunch by remember { mutableStateOf(false) }
    var formError by remember { mutableStateOf<String?>(null) }

    var confirming by remember { mutableStateOf<PendingRecurringUi?>(null) }
    var confirmAmount by remember { mutableStateOf("") }
    var confirmDate by remember { mutableStateOf(dateInput(System.currentTimeMillis())) }
    var confirmWallet by remember { mutableStateOf<Wallet?>(null) }
    var confirmError by remember { mutableStateOf<String?>(null) }

    var rescheduling by remember { mutableStateOf<PendingRecurringUi?>(null) }
    var rescheduleDate by remember { mutableStateOf("") }
    var rescheduleError by remember { mutableStateOf<String?>(null) }

    var ignoring by remember { mutableStateOf<PendingRecurringUi?>(null) }
    var extraRecurring by remember { mutableStateOf<RecurringTransaction?>(null) }
    var deleteRecurring by remember { mutableStateOf<RecurringTransaction?>(null) }

    var today by remember { mutableStateOf(todayDate()) }
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { today = todayDate() }
    LaunchedEffect(today) {
        val midnight = java.time.LocalDate.now().plusDays(1).atStartOfDay(java.time.ZoneId.systemDefault())
        delay((midnight.toInstant().toEpochMilli() - System.currentTimeMillis()).coerceAtLeast(1000L))
        today = todayDate()
    }
    val settledIds = remember(projection.expenses, projection.incomes) {
        buildSettledTransactionIds(projection.expenses, projection.incomes)
    }
    val ownConfigured = recurrents.filter {
        !it.isDeleted && it.profileId == uid && isRecurringConfigured(it)
    }
    val pendingItems = ownConfigured
        .flatMap { recurring ->
            pendingOccurrencesForRecurring(recurring, settledIds, today).map { occurrence ->
                PendingRecurringUi(recurring, occurrence)
            }
        }
        .sortedWith(compareBy<PendingRecurringUi>({ it.occurrence.effectiveDate }, { it.recurring.description }))

    val postponed = ownConfigured.flatMap { recurring ->
        postponedOccurrences(recurring, settledIds, today).map { PendingRecurringUi(recurring, it) }
    }.sortedBy { it.occurrence.effectiveDate }

    fun openNew() {
        editingId = null
        description = ""
        amount = ""
        category = CATEGORY_OPTIONS[0]
        isExpense = true
        recurrenceType = "Mensal"
        walletId = wallets.firstOrNull()?.id ?: ""
        startDate = dateInput(System.currentTimeMillis())
        autoLaunch = false
        formError = null
        showDialog = true
    }

    fun openEdit(item: RecurringTransaction) {
        editingId = item.id
        description = item.description
        amount = item.amount.toString()
        category = item.category
        isExpense = item.isExpense
        recurrenceType = item.recurrenceType
        walletId = item.walletId ?: ""
        startDate = item.startDate.ifBlank { dateInput(System.currentTimeMillis()) }
        autoLaunch = item.autoLaunch
        formError = null
        showDialog = true
    }

    fun openConfirm(pending: PendingRecurringUi) {
        confirming = pending
        confirmAmount = pending.recurring.amount.toString()
        confirmDate = dateInput(System.currentTimeMillis())
        confirmWallet = pending.recurring.walletId?.let { id -> wallets.find { it.id == id } }
            ?: wallets.firstOrNull()
        confirmError = null
    }

    fun openReschedule(pending: PendingRecurringUi) {
        rescheduling = pending
        rescheduleDate = if (pending.occurrence.effectiveDate > today) pending.occurrence.effectiveDate
            else java.time.LocalDate.now().plusDays(1).toString()
        rescheduleError = null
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
                    SectionTitle("Recorrentes")
                    Text(
                        "Despesas e receitas programadas, com confirmação ou lançamento automático.",
                        color = TextMutedColor,
                        fontSize = 12.sp
                    )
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

        if (pendingItems.isNotEmpty()) {
            item {
                FinancasCard(Modifier.fillMaxWidth()) {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(Modifier.weight(1f)) {
                                Text("Pendentes de confirmação", color = TextPrimaryColor, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                                Text(
                                    "Ocorrências vencidas que ainda não foram pagas ou recebidas. Nada entra no saldo nem no orçamento até confirmares.",
                                    color = TextMutedColor,
                                    fontSize = 11.sp
                                )
                            }
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(50))
                                    .background(WarningYellow.copy(alpha = 0.15f))
                                    .padding(horizontal = 10.dp, vertical = 4.dp)
                            ) {
                                Text(pendingItems.size.toString(), color = WarningYellow, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                            }
                        }
                        pendingItems.forEach { pending ->
                            val recurring = pending.recurring
                            val occurrence = pending.occurrence
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .background(SurfaceVariantDark, RoundedCornerShape(12.dp))
                                    .padding(12.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text(
                                        recurring.description,
                                        modifier = Modifier.weight(1f),
                                        color = TextPrimaryColor,
                                        fontWeight = FontWeight.SemiBold,
                                        fontSize = 14.sp,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Text(
                                        (if (recurring.isExpense) "-" else "+") + money(recurring.amount),
                                        color = if (recurring.isExpense) ExpensePink else SuccessGreen,
                                        fontWeight = FontWeight.Bold,
                                        fontSize = 14.sp
                                    )
                                }
                                Text(
                                    "${if (recurring.isExpense) "Despesa" else "Receita"} · ${recurring.category} · ${dueLabel(occurrence.effectiveDate, today, occurrence.rescheduled)}",
                                    color = TextMutedColor,
                                    fontSize = 11.sp
                                )
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.spacedBy(4.dp, Alignment.End),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    PrimaryButton(
                                        text = "Confirmar",
                                        onClick = { openConfirm(pending) },
                                        color = SuccessButton,
                                        contentColor = OnSuccessButton
                                    )
                                    GhostButton("Adiar", onClick = { openReschedule(pending) })
                                    GhostButton("Ignorar", onClick = { ignoring = pending }, color = ErrorRed)
                                }
                            }
                        }
                    }
                }
            }
        }

        if (postponed.isNotEmpty()) {
            item { Text("Adiadas", color = TextPrimaryColor, fontWeight = FontWeight.Bold, fontSize = 16.sp) }
            items(postponed, key = { "postponed:${it.recurring.id}:${it.occurrence.scheduledDate}" }) { entry ->
                FinancasCard(recordMotion().fillMaxWidth()) {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(entry.recurring.description + " · " + money(entry.recurring.amount), color = TextPrimaryColor)
                        Text("Novo vencimento: " + entry.occurrence.effectiveDate +
                            " · Original: " + entry.occurrence.scheduledDate, color = TextMutedColor, fontSize = 12.sp)
                        GhostButton("Alterar data", onClick = { openReschedule(entry) })
                    }
                }
            }
        }
        if (recurrents.isEmpty()) {
            item { EmptyState("Nenhum registo recorrente encontrado.") }
        }

        items(recurrents, key = { it.id }) { item ->
            val configured = isRecurringConfigured(item)
            val linkedWallet = item.walletId?.let { id -> wallets.find { it.id == id } }
            val next = if (configured) nextOccurrenceForDisplay(item, settledIds, today) else null
            FinancasCard(recordMotion().fillMaxWidth(), padding = 12) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(item.description, color = TextPrimaryColor, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                        Text(
                            "${if (item.isExpense) "Despesa" else "Receita"} · ${item.category} · ${item.recurrenceType} · ${profileLabel(session.profiles, item.profileId)}",
                            color = TextMutedColor,
                            fontSize = 11.sp
                        )
                        Text(
                            if (linkedWallet != null) "Carteira: ${linkedWallet.name}" else "Sem carteira",
                            color = if (linkedWallet != null) TextMutedColor else WarningYellow,
                            fontSize = 11.sp
                        )
                        Text(
                            if (!configured) {
                                "Sem agenda — edite para ativar o lançamento"
                            } else {
                                val due = pendingItems.firstOrNull { it.recurring.id == item.id }
                                val nextText = when {
                                    due != null -> "Pendente · " + due.occurrence.effectiveDate
                                    next == null -> "Sem próxima ocorrência"
                                    next.rescheduled -> "Adiado para " + next.effectiveDate
                                    else -> "Próximo: " + next.effectiveDate
                                }
                                "$nextText · ${if (item.autoLaunch) "Automático" else "Confirmar antes de lançar"}"
                            },
                            color = if (configured) TextMutedColor else WarningYellow,
                            fontSize = 11.sp
                        )
                        Text(
                            (if (item.isExpense) "-" else "+") + money(item.amount),
                            color = if (item.isExpense) ExpensePink else SuccessGreen,
                            fontWeight = FontWeight.Bold,
                            fontSize = 13.sp
                        )
                    }
                    IconButton(onClick = { extraRecurring = item }) {
                        Icon(Icons.Default.PlayArrow, contentDescription = "Lançar extra", tint = PrimaryPurple)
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
        val selectedWallet = wallets.find { it.id == walletId }
        val amountValue = amount.replace(',', '.').toDoubleOrNull() ?: 0.0
        FormDialog(
            title = if (editingId == null) "Nova Recorrente" else "Editar Recorrente",
            onDismiss = { showDialog = false },
            confirmEnabled = description.isNotBlank() && category.isNotBlank() && amountValue > 0.0 &&
                parseDate(startDate) != null && selectedWallet != null,
            onConfirm = {
                if (selectedWallet == null) {
                    formError = "Escolha a carteira usada nos lançamentos."
                    return@FormDialog
                }
                if (parseDate(startDate) == null) {
                    formError = "Indique o primeiro vencimento."
                    return@FormDialog
                }
                scope.launch {
                    try {
                        if (editingId == null) {
                            Commands.createRecurring(
                                description.trim(), amountValue, category.trim(), isExpense, recurrenceType,
                                selectedWallet.id, startDate, autoLaunch, uid
                            )
                        } else {
                            Commands.updateRecurring(
                                editingId!!, description.trim(), amountValue, category.trim(), isExpense, recurrenceType,
                                selectedWallet.id, startDate, autoLaunch, uid
                            )
                        }
                        showDialog = false
                    } catch (e: Exception) {
                        formError = e.message ?: "Não foi possível guardar o recorrente."
                    }
                }
            }
        ) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf(true to "Despesa", false to "Receita").forEach { (value, label) ->
                    val selected = isExpense == value
                    val activeColor = if (value) BrandPrimary else SuccessButton
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .heightIn(min = 48.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .background(if (selected) activeColor else SurfaceVariantDark)
                            .border(1.dp, if (selected) activeColor else BorderSubtle, RoundedCornerShape(10.dp))
                            .selectable(selected = selected, role = Role.RadioButton, onClick = { isExpense = value })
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
            LabeledField("Descrição", description, { description = it; formError = null })
            LabeledField("Valor (MT)", amount, { amount = it; formError = null }, keyboardType = KeyboardType.Decimal)
            CategoryField(value = category, onValueChange = { category = it; formError = null }, categories = categoryOptions)
            DropdownField(
                label = "Periodicidade",
                options = RECURRENCE_TYPES,
                selected = recurrenceType,
                optionLabel = { it },
                onSelect = { recurrenceType = it; formError = null }
            )
            DropdownField(
                label = "Carteira",
                options = wallets,
                selected = selectedWallet,
                optionLabel = { "${it.name} (${money(it.currentBalance)})" },
                onSelect = { walletId = it.id; formError = null }
            )
            DateField("Primeiro vencimento", startDate, { startDate = it; formError = null })
            Text("Escolha a primeira data de pagamento ou recebimento. Para mudar apenas uma ocorrência, use Adiar.", color = TextMutedColor, fontSize = 12.sp)
            if (wallets.isEmpty()) {
                Text("Crie primeiro uma carteira em Caixa.", color = WarningYellow, fontSize = 11.sp)
            }
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 48.dp)
                    .toggleable(value = autoLaunch, role = Role.Checkbox, onValueChange = { autoLaunch = it })
            ) {
                Text(if (autoLaunch) "☑" else "☐", color = PrimaryPurple, fontSize = 18.sp)
                Spacer(Modifier.width(8.dp))
                Column {
                    Text("Lançar automaticamente no vencimento", color = TextPrimaryColor, fontSize = 13.sp)
                    Text(
                        "Se desligado, a ocorrência fica pendente para confirmares quando for realmente paga ou recebida.",
                        color = TextMutedColor,
                        fontSize = 11.sp
                    )
                }
            }
            formError?.let { Text(it, color = ErrorRed, fontSize = 12.sp) }
        }
    }

    confirming?.let { pending ->
        val recurring = pending.recurring
        val occurrence = pending.occurrence
        val amountValue = confirmAmount.replace(',', '.').toDoubleOrNull() ?: 0.0
        val dateMillis = parseDate(confirmDate)
        FormDialog(
            title = if (recurring.isExpense) "Confirmar Pagamento" else "Confirmar Recebimento",
            onDismiss = { confirming = null },
            confirmLabel = "Confirmar",
            confirmEnabled = amountValue > 0.0 && confirmWallet != null && dateMillis != null,
            onConfirm = {
                val wallet = confirmWallet ?: return@FormDialog
                val timestamp = localNoonMillis(confirmDate) ?: return@FormDialog
                scope.launch {
                    try {
                        Commands.confirmRecurringOccurrence(
                            recurring,
                            occurrence.periodKey,
                            amountValue,
                            wallet.id,
                            timestamp
                        )
                        confirming = null
                    } catch (e: Exception) {
                        confirmError = e.message ?: "Não foi possível confirmar."
                    }
                }
            }
        ) {
            Text(
                "${recurring.description} · ${recurring.category} · vencimento ${occurrence.effectiveDate}",
                color = TextMutedColor,
                fontSize = 12.sp
            )
            LabeledField(
                if (recurring.isExpense) "Valor pago (MT)" else "Valor recebido (MT)",
                confirmAmount,
                { confirmAmount = it; confirmError = null },
                keyboardType = KeyboardType.Decimal
            )
            DateField("Data real", confirmDate, { confirmDate = it; confirmError = null })
            DropdownField(
                label = "Carteira",
                options = wallets,
                selected = confirmWallet,
                optionLabel = { "${it.name} (${money(it.currentBalance)})" },
                onSelect = { confirmWallet = it; confirmError = null }
            )
            Text(
                if (recurring.isExpense) {
                    "O valor será debitado desta carteira e contará no orçamento do mês da data real."
                } else {
                    "O valor será creditado nesta carteira e contará como ganho na data real."
                },
                color = TextMutedColor,
                fontSize = 11.sp
            )
            confirmError?.let { Text(it, color = ErrorRed, fontSize = 12.sp) }
        }
    }

    rescheduling?.let { pending ->
        val recurring = pending.recurring
        val occurrence = pending.occurrence
        val validDate = parseDate(rescheduleDate) != null && rescheduleDate >= today && rescheduleDate != occurrence.effectiveDate
        FormDialog(
            title = "Alterar vencimento",
            onDismiss = { rescheduling = null },
            confirmLabel = "Guardar nova data",
            confirmEnabled = validDate,
            onConfirm = {
                if (!validDate) return@FormDialog
                scope.launch {
                    try {
                        Commands.rescheduleRecurringOccurrence(recurring, occurrence.periodKey, rescheduleDate)
                        rescheduling = null
                    } catch (e: Exception) {
                        rescheduleError = e.message ?: "Não foi possível adiar."
                    }
                }
            }
        ) {
            Text(
                "${recurring.description} · vencimento atual ${occurrence.effectiveDate}",
                color = TextMutedColor,
                fontSize = 12.sp
            )
            DateField("Novo vencimento", rescheduleDate, { rescheduleDate = it; rescheduleError = null })
            if (occurrence.effectiveDate > today) {
                GhostButton("Trazer para hoje", onClick = { rescheduleDate = today })
            }
            Text(when {
                rescheduleDate < today -> "Escolha hoje ou uma data futura."
                rescheduleDate == occurrence.effectiveDate -> "Escolha uma data diferente."
                recurring.autoLaunch -> "O lançamento automático mantém-se ativo."
                rescheduleDate == today -> "Ao guardar, volta aos pendentes de hoje."
                else -> "Voltará aos pendentes no novo vencimento. As outras datas mantêm-se."
            }, color = TextMutedColor, fontSize = 12.sp)
            rescheduleError?.let { Text(it, color = ErrorRed, fontSize = 12.sp) }
        }
    }

    ignoring?.let { pending ->
        ConfirmDialog(
            title = "Ignorar Ocorrência",
            text = "Ignorar a ocorrência de \"${pending.recurring.description}\" com vencimento em ${pending.occurrence.effectiveDate}? O recorrente continua ativo para os próximos períodos.",
            confirmLabel = "Ignorar",
            onConfirm = {
                scope.launch {
                    try {
                        Commands.skipRecurringOccurrence(pending.recurring, pending.occurrence.periodKey)
                    } catch (e: Exception) {
                        Toast.makeText(context, e.message ?: "Não foi possível ignorar.", Toast.LENGTH_LONG).show()
                    }
                    ignoring = null
                }
            },
            onDismiss = { ignoring = null }
        )
    }

    extraRecurring?.let { item ->
        ConfirmDialog(
            title = "Lançar extra",
            text = "Registar um movimento extra para ${item.description}? Os vencimentos da agenda continuam inalterados.",
            confirmLabel = "Lançar extra",
            onConfirm = {
                extraRecurring = null
                scope.launch {
                    try {
                        if (item.isExpense) {
                            Commands.recordExpense(item.description, item.amount, item.category, uid, item.walletId)
                        } else {
                            Commands.recordIncome(item.description, item.amount, item.category, uid, item.walletId)
                        }
                        Toast.makeText(context, "Transação extra lançada: ${item.description}", Toast.LENGTH_SHORT).show()
                    } catch (e: Exception) {
                        Toast.makeText(context, e.message ?: "Não foi possível lançar.", Toast.LENGTH_LONG).show()
                    }
                }
            },
            onDismiss = { extraRecurring = null }
        )
    }

    deleteRecurring?.let { item ->
        ConfirmDialog(
            title = "Apagar Recorrente",
            text = "Apagar \"${item.description}\"? As transações já lançadas mantêm-se.",
            confirmLabel = "Apagar",
            onConfirm = {
                scope.launch {
                    try {
                        Commands.deleteRecurring(item.id)
                    } catch (e: Exception) {
                        Toast.makeText(context, e.message ?: "Não foi possível apagar.", Toast.LENGTH_LONG).show()
                    }
                    deleteRecurring = null
                }
            },
            onDismiss = { deleteRecurring = null }
        )
    }
}
