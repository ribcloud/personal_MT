package mz.ribcloud.financasmt.ui.components

import androidx.compose.animation.core.LinearOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.lazy.LazyItemScope
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.DateRange
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.ui.res.painterResource
import mz.ribcloud.financasmt.R
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.DialogProperties
import androidx.compose.foundation.text.KeyboardOptions
import mz.ribcloud.financasmt.data.family.FamilyProfile
import mz.ribcloud.financasmt.data.model.CategoryBudget
import mz.ribcloud.financasmt.data.model.Expense
import mz.ribcloud.financasmt.data.model.Income
import mz.ribcloud.financasmt.data.model.RecurringTransaction
import mz.ribcloud.financasmt.data.sync.SyncStatus
import mz.ribcloud.financasmt.ui.theme.Background
import mz.ribcloud.financasmt.ui.theme.BorderSubtle
import mz.ribcloud.financasmt.ui.theme.BrandPrimary
import mz.ribcloud.financasmt.ui.theme.ErrorRed
import mz.ribcloud.financasmt.ui.theme.InfoBlue
import mz.ribcloud.financasmt.ui.theme.OnBrandPrimary
import mz.ribcloud.financasmt.ui.theme.PrimaryPurple
import mz.ribcloud.financasmt.ui.theme.SuccessGreen
import mz.ribcloud.financasmt.ui.theme.SurfaceDark
import mz.ribcloud.financasmt.ui.theme.SurfaceVariantDark
import mz.ribcloud.financasmt.ui.theme.TextMutedColor
import mz.ribcloud.financasmt.ui.theme.TextPrimaryColor
import mz.ribcloud.financasmt.ui.theme.WarningYellow
import java.text.NumberFormat
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone

val CATEGORY_OPTIONS = listOf(
    "Alimentação", "Casa", "Lazer", "Família", "Trabalho",
    "Salário", "Saúde", "Combustível", "Transporte", "Outros"
)

private const val ADD_CATEGORY_OPTION = "__add_category__"

fun buildCategoryOptions(
    expenses: List<Expense> = emptyList(),
    incomes: List<Income> = emptyList(),
    budgets: List<CategoryBudget> = emptyList(),
    recurrents: List<RecurringTransaction> = emptyList()
): List<String> {
    val set = LinkedHashSet(CATEGORY_OPTIONS)
    expenses.forEach { if (it.category.isNotBlank()) set.add(it.category) }
    incomes.forEach { if (it.category.isNotBlank()) set.add(it.category) }
    budgets.forEach { if (it.category.isNotBlank()) set.add(it.category) }
    recurrents.forEach { if (it.category.isNotBlank()) set.add(it.category) }
    return set.toList().sortedWith(String.CASE_INSENSITIVE_ORDER)
}

private val ptLocale = Locale("pt", "PT")

fun money(value: Double): String {
    val format = NumberFormat.getNumberInstance(ptLocale)
    format.minimumFractionDigits = 2
    format.maximumFractionDigits = 2
    return "MT " + format.format(value)
}

fun formatDate(millis: Long, withTime: Boolean = false): String {
    if (millis <= 0L) return "-"
    val pattern = if (withTime) "dd/MM/yyyy HH:mm" else "dd/MM/yyyy"
    return SimpleDateFormat(pattern, ptLocale).format(Date(millis))
}

fun LazyItemScope.recordMotion(): Modifier = Modifier.animateItem(
    fadeInSpec = tween(120),
    placementSpec = tween(190, easing = LinearOutSlowInEasing),
    fadeOutSpec = null
)

@Composable
fun FinancasCard(
    modifier: Modifier = Modifier,
    padding: Int = 16,
    content: @Composable () -> Unit
) {
    Box(
        modifier = modifier
            .background(SurfaceDark, RoundedCornerShape(16.dp))
            .border(1.dp, BorderSubtle, RoundedCornerShape(16.dp))
            .padding(padding.dp)
    ) {
        content()
    }
}

@Composable
fun SectionTitle(text: String, modifier: Modifier = Modifier) {
    Text(
        text = text,
        modifier = modifier,
        color = TextPrimaryColor,
        fontSize = 22.sp,
        fontWeight = FontWeight.Bold
    )
}

@Composable
fun LabeledField(
    label: String,
    value: String,
    onValueChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    keyboardType: KeyboardType = KeyboardType.Text,
    singleLine: Boolean = true
) {
    val isPassword = keyboardType == KeyboardType.Password
    var revealed by remember(label, isPassword) { mutableStateOf(false) }
    Column(modifier = modifier) {
        Text(label, color = TextMutedColor, fontSize = 12.sp, fontWeight = FontWeight.Medium)
        Spacer(Modifier.height(4.dp))
        OutlinedTextField(
            value = value,
            onValueChange = onValueChange,
            modifier = Modifier.fillMaxWidth(),
            singleLine = singleLine,
            keyboardOptions = KeyboardOptions(keyboardType = keyboardType),
            trailingIcon = if (isPassword) {
                {
                    IconButton(onClick = { revealed = !revealed }) {
                        Icon(
                            painterResource(if (revealed) R.drawable.ic_hide_password else R.drawable.ic_show_password),
                            contentDescription = if (revealed) "Ocultar palavra-passe" else "Mostrar palavra-passe",
                            tint = TextMutedColor
                        )
                    }
                }
            } else null,
            visualTransformation = if (isPassword && !revealed) {
                androidx.compose.ui.text.input.PasswordVisualTransformation()
            } else androidx.compose.ui.text.input.VisualTransformation.None,
            shape = RoundedCornerShape(12.dp),
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = PrimaryPurple,
                unfocusedBorderColor = BorderSubtle,
                focusedContainerColor = SurfaceVariantDark,
                unfocusedContainerColor = SurfaceVariantDark,
                cursorColor = PrimaryPurple,
                focusedTextColor = TextPrimaryColor,
                unfocusedTextColor = TextPrimaryColor
            )
        )
    }
}

private fun parseDateFieldToUtcMillis(value: String): Long? {
    val parts = value.trim().split("-")
    if (parts.size != 3) return null
    val year = parts[0].toIntOrNull() ?: return null
    val month = parts[1].toIntOrNull() ?: return null
    val day = parts[2].toIntOrNull() ?: return null
    return try {
        Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply {
            isLenient = false
            clear()
            set(year, month - 1, day, 0, 0, 0)
        }.timeInMillis
    } catch (_: Exception) {
        null
    }
}

private fun utcMillisToDateText(millis: Long): String {
    val cal = Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply { timeInMillis = millis }
    return String.format(
        Locale.US,
        "%04d-%02d-%02d",
        cal.get(Calendar.YEAR),
        cal.get(Calendar.MONTH) + 1,
        cal.get(Calendar.DAY_OF_MONTH)
    )
}

private fun dateTextForDisplay(value: String): String {
    val parts = value.trim().split("-")
    if (parts.size != 3) return value
    return "${parts[2]}/${parts[1]}/${parts[0]}"
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DateField(
    label: String,
    value: String,
    onValueChange: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    var showPicker by remember { mutableStateOf(false) }
    Column(modifier = modifier) {
        Text(label, color = TextMutedColor, fontSize = 12.sp, fontWeight = FontWeight.Medium)
        Spacer(Modifier.height(4.dp))
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(12.dp))
                .background(SurfaceVariantDark)
                .border(1.dp, BorderSubtle, RoundedCornerShape(12.dp))
                .clickable { showPicker = true }
                .padding(horizontal = 16.dp, vertical = 14.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    if (value.isBlank()) "Selecionar data" else dateTextForDisplay(value),
                    color = if (value.isBlank()) TextMutedColor else TextPrimaryColor,
                    fontSize = 15.sp
                )
                Icon(
                    Icons.Default.DateRange,
                    contentDescription = "Abrir calendário",
                    tint = TextMutedColor
                )
            }
        }
    }
    if (showPicker) {
        val initialMillis = parseDateFieldToUtcMillis(value) ?: System.currentTimeMillis()
        val state = rememberDatePickerState(initialSelectedDateMillis = initialMillis)
        DatePickerDialog(
            onDismissRequest = { showPicker = false },
            confirmButton = {
                TextButton(onClick = {
                    state.selectedDateMillis?.let { selected ->
                        onValueChange(utcMillisToDateText(selected))
                    }
                    showPicker = false
                }) {
                    Text("OK", color = PrimaryPurple, fontWeight = FontWeight.SemiBold)
                }
            },
            dismissButton = {
                TextButton(onClick = { showPicker = false }) {
                    Text("Cancelar", color = TextMutedColor)
                }
            }
        ) {
            DatePicker(state = state)
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun <T> DropdownField(
    label: String,
    options: List<T>,
    selected: T?,
    optionLabel: (T) -> String,
    onSelect: (T) -> Unit,
    modifier: Modifier = Modifier,
    placeholder: String = "Selecionar"
) {
    var expanded by remember { mutableStateOf(false) }
    Column(modifier = modifier) {
        Text(label, color = TextMutedColor, fontSize = 12.sp, fontWeight = FontWeight.Medium)
        Spacer(Modifier.height(4.dp))
        ExposedDropdownMenuBox(expanded = expanded, onExpandedChange = { expanded = !expanded }) {
            OutlinedTextField(
                value = selected?.let(optionLabel) ?: "",
                onValueChange = {},
                readOnly = true,
                placeholder = { Text(placeholder, color = TextMutedColor) },
                trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = expanded) },
                modifier = Modifier
                    .fillMaxWidth()
                    .menuAnchor(),
                shape = RoundedCornerShape(12.dp),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = PrimaryPurple,
                    unfocusedBorderColor = BorderSubtle,
                    focusedContainerColor = SurfaceVariantDark,
                    unfocusedContainerColor = SurfaceVariantDark,
                    focusedTextColor = TextPrimaryColor,
                    unfocusedTextColor = TextPrimaryColor
                )
            )
            ExposedDropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
                options.forEach { option ->
                    DropdownMenuItem(
                        text = { Text(optionLabel(option), color = TextPrimaryColor) },
                        onClick = {
                            onSelect(option)
                            expanded = false
                        }
                    )
                }
            }
        }
    }
}

@Composable
fun CategoryField(
    value: String,
    onValueChange: (String) -> Unit,
    categories: List<String>,
    modifier: Modifier = Modifier,
    label: String = "Categoria"
) {
    var isCustom by remember { mutableStateOf(false) }
    var customValue by remember { mutableStateOf("") }
    var previousValue by remember { mutableStateOf(value) }
    if (isCustom) {
        Column(modifier = modifier) {
            LabeledField(
                label = "Nova categoria",
                value = customValue,
                onValueChange = {
                    customValue = it
                    onValueChange(it.trim())
                }
            )
            Spacer(Modifier.height(2.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                TextButton(onClick = {
                    val trimmed = customValue.trim()
                    if (trimmed.isNotEmpty()) {
                        onValueChange(trimmed)
                    } else {
                        onValueChange(previousValue)
                    }
                    isCustom = false
                    customValue = ""
                }) {
                    Text("Usar categoria", color = PrimaryPurple, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                }
                TextButton(onClick = {
                    isCustom = false
                    customValue = ""
                    onValueChange(previousValue)
                }) {
                    Text("Cancelar", color = TextMutedColor, fontSize = 12.sp)
                }
            }
        }
    } else {
        val options = ArrayList<String>()
        options.addAll(categories)
        if (value.isNotBlank() && !options.contains(value)) options.add(value)
        options.add(ADD_CATEGORY_OPTION)
        DropdownField(
            label = label,
            options = options,
            selected = value,
            optionLabel = { if (it == ADD_CATEGORY_OPTION) "+ Adicionar nova categoria..." else it },
            onSelect = { selected ->
                if (selected == ADD_CATEGORY_OPTION) {
                    previousValue = value
                    customValue = ""
                    isCustom = true
                    onValueChange("")
                } else {
                    onValueChange(selected)
                }
            },
            modifier = modifier
        )
    }
}

@Composable
fun ProfileFilter(
    profiles: List<FamilyProfile>,
    allowedActorProfileIds: List<String>,
    selected: String,
    onSelect: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    val options = listOf("all") + profiles.filter { allowedActorProfileIds.contains(it.id) }.map { it.id }
    DropdownField(
        label = "Perfil",
        options = options,
        selected = selected,
        optionLabel = { id ->
            if (id == "all") "Todos os perfis visíveis" else {
                val p = profiles.find { it.id == id }
                val base = p?.name ?: "Perfil removido"
                val suffix = when {
                    p == null -> ""
                    p.deleted -> " (apagado)"
                    !p.active -> " (desativado)"
                    else -> ""
                }
                base + suffix
            }
        },
        onSelect = onSelect,
        modifier = modifier
    )
}

@Composable
fun PrimaryButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    color: Color = BrandPrimary,
    contentColor: Color = OnBrandPrimary
) {
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val scale by animateFloatAsState(
        targetValue = if (pressed) 0.985f else 1f,
        animationSpec = tween(if (pressed) 75 else 130),
        label = "Pressão no botão"
    )
    Button(
        onClick = onClick,
        interactionSource = interaction,
        modifier = modifier.graphicsLayer {
            scaleX = scale
            scaleY = scale
        },
        enabled = enabled,
        shape = RoundedCornerShape(12.dp),
        colors = ButtonDefaults.buttonColors(containerColor = color, contentColor = contentColor)
    ) {
        Text(text, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
fun GhostButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    color: Color = TextMutedColor
) {
    TextButton(onClick = onClick, modifier = modifier) {
        Text(text, color = color, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
fun ProgressBar(progress: Float, color: Color, modifier: Modifier = Modifier) {
    val clamped by animateFloatAsState(
        targetValue = progress.coerceIn(0f, 1f),
        animationSpec = tween(280, easing = LinearOutSlowInEasing),
        label = "Progresso"
    )
    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(8.dp)
            .background(SurfaceVariantDark, RoundedCornerShape(8.dp))
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth(clamped)
                .height(8.dp)
                .background(color, RoundedCornerShape(8.dp))
        )
    }
}

@Composable
fun ConfirmDialog(
    title: String,
    text: String,
    confirmLabel: String = "Confirmar",
    onConfirm: () -> Unit,
    onDismiss: () -> Unit
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = SurfaceDark,
        titleContentColor = TextPrimaryColor,
        textContentColor = TextMutedColor,
        title = { Text(title, fontWeight = FontWeight.Bold) },
        text = { Text(text) },
        confirmButton = {
            TextButton(onClick = onConfirm) {
                Text(confirmLabel, color = ErrorRed, fontWeight = FontWeight.Bold)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Cancelar", color = TextMutedColor)
            }
        }
    )
}

@Composable
fun FormDialog(
    title: String,
    onDismiss: () -> Unit,
    onConfirm: () -> Unit,
    confirmLabel: String = "Guardar",
    confirmEnabled: Boolean = true,
    content: @Composable () -> Unit
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        modifier = Modifier.imePadding(),
        properties = DialogProperties(decorFitsSystemWindows = false),
        containerColor = SurfaceDark,
        titleContentColor = TextPrimaryColor,
        textContentColor = TextPrimaryColor,
        title = { Text(title, fontWeight = FontWeight.Bold) },
        text = {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) { content() }
        },
        confirmButton = {
            TextButton(onClick = onConfirm, enabled = confirmEnabled) {
                Text(confirmLabel, color = if (confirmEnabled) PrimaryPurple else TextMutedColor, fontWeight = FontWeight.Bold)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Cancelar", color = TextMutedColor)
            }
        }
    )
}

@Composable
fun SyncBadge(status: SyncStatus, modifier: Modifier = Modifier) {
    val (text, color) = when {
        !status.online -> {
            val suffix = if (status.pending > 0) " · ${status.pending} por enviar" else ""
            "Offline$suffix" to WarningYellow
        }
        status.pending > 0 || status.syncing -> {
            val suffix = if (status.pending > 0) " · ${status.pending}" else "…"
            "A sincronizar$suffix" to InfoBlue
        }
        else -> "Sincronizado" to SuccessGreen
    }
    Row(
        modifier = modifier
            .background(color.copy(alpha = 0.12f), RoundedCornerShape(20.dp))
            .border(1.dp, color.copy(alpha = 0.35f), RoundedCornerShape(20.dp))
            .padding(horizontal = 10.dp, vertical = 5.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(
            modifier = Modifier
                .size(8.dp)
                .background(color, RoundedCornerShape(8.dp))
        )
        Spacer(Modifier.size(6.dp))
        Text(text, color = color, fontSize = 11.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
fun MenuRow(title: String, subtitle: String? = null, onClick: () -> Unit, trailing: String? = null) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(Modifier.weight(1f)) {
            Text(title, color = TextPrimaryColor, fontWeight = FontWeight.SemiBold, fontSize = 15.sp)
            if (subtitle != null) {
                Text(subtitle, color = TextMutedColor, fontSize = 12.sp)
            }
        }
        if (trailing != null) {
            Text(trailing, color = TextMutedColor, fontSize = 12.sp)
        }
    }
}

@Composable
fun EmptyState(text: String, modifier: Modifier = Modifier) {
    Box(
        modifier = modifier
            .fillMaxWidth()
            .border(1.dp, BorderSubtle, RoundedCornerShape(16.dp))
            .background(Background.copy(alpha = 0.4f), RoundedCornerShape(16.dp))
            .padding(24.dp),
        contentAlignment = Alignment.Center
    ) {
        Text(text, color = TextMutedColor, fontSize = 13.sp)
    }
}
