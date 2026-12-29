package mz.ribcloud.financasmt.ui.screens

import android.graphics.Paint
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.SizeTransform
import androidx.compose.animation.core.LinearOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.KeyboardArrowLeft
import androidx.compose.material.icons.filled.KeyboardArrowRight
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.res.ResourcesCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavHostController
import mz.ribcloud.financasmt.R
import mz.ribcloud.financasmt.ui.AppViewModel
import mz.ribcloud.financasmt.ui.components.FinancasCard
import mz.ribcloud.financasmt.ui.components.PrimaryButton
import mz.ribcloud.financasmt.ui.components.ProfileFilter
import mz.ribcloud.financasmt.ui.components.SyncBadge
import mz.ribcloud.financasmt.ui.components.formatDate
import mz.ribcloud.financasmt.ui.components.money
import mz.ribcloud.financasmt.ui.theme.BorderSubtle
import mz.ribcloud.financasmt.ui.theme.BrandPrimary
import mz.ribcloud.financasmt.ui.theme.ExpensePink
import mz.ribcloud.financasmt.ui.theme.OnBrandPrimary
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
import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.log10
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.round
import kotlin.math.roundToInt

private data class ChartPoint(
    val label: String,
    val ganhos: Double,
    val gastos: Double
)

@Composable
fun DashboardScreen(viewModel: AppViewModel, navController: NavHostController) {
    val projection by viewModel.projection.collectAsStateWithLifecycle()
    val status by viewModel.syncStatus.collectAsStateWithLifecycle()
    val session by viewModel.session.collectAsStateWithLifecycle()
    var profileFilter by remember { mutableStateOf("all") }
    var chartSlide by remember { mutableStateOf(0) }
    var lineChartPeriod by remember { mutableStateOf("Mensal") }

    val expenses = if (profileFilter == "all") projection.expenses else projection.expenses.filter { it.profileId == profileFilter }
    val incomes = if (profileFilter == "all") projection.incomes else projection.incomes.filter { it.profileId == profileFilter }
    val goals = if (profileFilter == "all") projection.goals else projection.goals.filter { it.profileId == profileFilter }
    val budgets = if (profileFilter == "all") projection.budgets else projection.budgets.filter { it.profileId == profileFilter }
    val recurrents = if (profileFilter == "all") projection.recurrents else projection.recurrents.filter { it.profileId == profileFilter }

    val incomeSeries = remember(projection.incomes, profileFilter) {
        projection.incomes
            .filter {
                (profileFilter == "all" || it.profileId == profileFilter) &&
                    !it.isTransfer && it.category != "Transferência"
            }
            .map { it.timestamp to it.amount }
    }
    val expenseSeries = remember(projection.expenses, profileFilter) {
        projection.expenses
            .filter {
                (profileFilter == "all" || it.profileId == profileFilter) &&
                    !it.isTransfer && it.category != "Transferência"
            }
            .map { it.timestamp to it.amount }
    }

    val monthTotals = remember(incomeSeries, expenseSeries) {
        val monthStart = Calendar.getInstance().apply {
            set(Calendar.DAY_OF_MONTH, 1)
            set(Calendar.HOUR_OF_DAY, 0)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }
        val start = monthStart.timeInMillis
        val end = (monthStart.clone() as Calendar).apply { add(Calendar.MONTH, 1) }.timeInMillis
        val inc = incomeSeries.filter { it.first >= start && it.first < end }.sumOf { it.second }
        val exp = expenseSeries.filter { it.first >= start && it.first < end }.sumOf { it.second }
        inc to exp
    }
    val totalIncome = monthTotals.first
    val totalExpense = monthTotals.second
    val balance = totalIncome - totalExpense
    val relativeGainsPercentage = if (totalIncome > 0) {
        String.format(Locale.US, "%.1f", (balance / totalIncome) * 100.0)
    } else {
        "0.0"
    }

    val lineChartData = remember(incomeSeries, expenseSeries, lineChartPeriod) {
        buildPeriodSeries(incomeSeries, expenseSeries, lineChartPeriod)
    }
    val accumulatedPeriod = lineChartPeriod == "Semanal" || lineChartPeriod == "Mensal"
    val periodIncome = if (accumulatedPeriod) lineChartData.lastOrNull()?.ganhos ?: 0.0 else lineChartData.sumOf { it.ganhos }
    val periodExpense = if (accumulatedPeriod) lineChartData.lastOrNull()?.gastos ?: 0.0 else lineChartData.sumOf { it.gastos }

    val displayName = session.profile?.name
        ?: session.firebaseUser?.displayName?.trim()?.ifEmpty { null }
        ?: "Utilizador"

    val recent = remember(projection.expenses, projection.incomes, profileFilter) {
        val items = ArrayList<Triple<String, Double, Long>>()
        expenses.forEach { items.add(Triple("− ${it.description}", -it.amount, it.timestamp)) }
        incomes.forEach { items.add(Triple("+ ${it.description}", it.amount, it.timestamp)) }
        items.sortedByDescending { it.third }.take(5)
    }

    fun openTransactions() {
        navController.navigate("transactions") {
            popUpTo("dashboard") { saveState = true }
            launchSingleTop = true
            restoreState = true
        }
    }

    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Column(Modifier.weight(1f)) {
                    Text("Visão Geral", color = TextPrimaryColor, fontSize = 26.sp, fontWeight = FontWeight.Bold)
                    Text("Bem-vindo de volta, $displayName", color = TextMutedColor, fontSize = 13.sp)
                }
                SyncBadge(status)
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
            FinancasCard(Modifier.fillMaxWidth(), padding = 18) {
                AnimatedContent(
                    targetState = chartSlide,
                    transitionSpec = {
                        val direction = if (targetState > initialState) 1 else -1
                        val enter = fadeIn(tween(140, delayMillis = 50)) +
                            slideInHorizontally(tween(190, easing = LinearOutSlowInEasing)) { width ->
                                direction * width / 28
                            }
                        (enter togetherWith fadeOut(tween(85))).using(
                            SizeTransform { _, _ -> tween(190, easing = LinearOutSlowInEasing) }
                        )
                    },
                    label = "Gráfico do resumo"
                ) { slide ->
                    if (slide == 0) {
                        FlowPeriodContent(
                            totalIncome = totalIncome,
                            totalExpense = totalExpense,
                            balance = balance,
                            relativeGainsPercentage = relativeGainsPercentage,
                            onNext = { chartSlide = 1 }
                        )
                    } else {
                        PerformanceContent(
                            points = lineChartData,
                            period = lineChartPeriod,
                            onPeriodChange = { lineChartPeriod = it },
                            periodIncome = periodIncome,
                            periodExpense = periodExpense,
                            onBack = { chartSlide = 0 }
                        )
                    }
                }
            }
        }

        item {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                PrimaryButton(
                    text = "Registar Gasto",
                    onClick = { openTransactions() },
                    modifier = Modifier.weight(1f)
                )
                PrimaryButton(
                    text = "Registar Ganho",
                    onClick = { openTransactions() },
                    modifier = Modifier.weight(1f),
                    color = SuccessButton,
                    contentColor = OnSuccessButton
                )
            }
        }

        item {
            FinancasCard(Modifier.fillMaxWidth()) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Atividade recente", color = TextPrimaryColor, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                    if (recent.isEmpty()) {
                        Text("Sem transações registadas.", color = TextMutedColor, fontSize = 13.sp)
                    } else {
                        recent.forEach { (description, amount, timestamp) ->
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column(Modifier.weight(1f)) {
                                    Text(description, color = TextPrimaryColor, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                                    Text(formatDate(timestamp, true), color = TextMutedColor, fontSize = 11.sp)
                                }
                                Text(
                                    money(kotlin.math.abs(amount)),
                                    color = if (amount >= 0) SuccessGreen else ExpensePink,
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.Bold
                                )
                            }
                        }
                    }
                }
            }
        }

        item {
            FinancasCard(Modifier.fillMaxWidth()) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    MiniStat("Orçamentos", budgets.size.toString())
                    MiniStat("Recorrentes", recurrents.size.toString())
                    MiniStat("Metas", goals.size.toString())
                    MiniStat("Carteiras", projection.wallets.size.toString())
                }
            }
        }
    }
}

@Composable
private fun FlowPeriodContent(
    totalIncome: Double,
    totalExpense: Double,
    balance: Double,
    relativeGainsPercentage: String,
    onNext: () -> Unit
) {
    val positive = balance >= 0
    val balanceColor = if (positive) SuccessGreen else ExpensePink
    Column {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.Top
        ) {
            Column(Modifier.weight(1f)) {
                Text("Fluxo do Período", color = TextPrimaryColor, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                Text("Entradas vs Saídas", color = TextMutedColor, fontSize = 12.sp)
            }
            RoundIconButton(Icons.Default.KeyboardArrowRight, onNext)
        }
        Spacer(Modifier.height(12.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(Modifier.weight(1f)) {
                Text("ENTRADAS", color = SuccessGreen, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 0.5.sp)
                Spacer(Modifier.height(2.dp))
                Text(
                    money(totalIncome),
                    color = TextPrimaryColor,
                    fontSize = 18.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1
                )
            }
            Column(Modifier.weight(1f), horizontalAlignment = Alignment.End) {
                Text("SAÍDAS", color = ExpensePink, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 0.5.sp)
                Spacer(Modifier.height(2.dp))
                Text(
                    money(totalExpense),
                    color = TextPrimaryColor,
                    fontSize = 18.sp,
                    fontWeight = FontWeight.SemiBold,
                    textAlign = TextAlign.End,
                    maxLines = 1
                )
            }
        }
        Spacer(Modifier.height(10.dp))
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .border(1.dp, BorderSubtle, RoundedCornerShape(12.dp))
                .padding(vertical = 10.dp, horizontal = 12.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Text(
                "SALDO LÍQUIDO",
                color = TextMutedColor,
                fontSize = 9.sp,
                fontWeight = FontWeight.SemiBold,
                letterSpacing = 0.5.sp
            )
            Spacer(Modifier.height(2.dp))
            Text(
                (if (positive) "+" else "") + money(balance),
                color = balanceColor,
                fontSize = 22.sp,
                fontWeight = FontWeight.Bold,
                maxLines = 1
            )
            Spacer(Modifier.height(5.dp))
            Text(
                "$relativeGainsPercentage% ${if (positive) "positivo" else "negativo"}",
                color = balanceColor,
                fontSize = 10.sp,
                fontWeight = FontWeight.Bold,
                maxLines = 1,
                modifier = Modifier
                    .background(balanceColor.copy(alpha = 0.15f), RoundedCornerShape(50))
                    .padding(horizontal = 10.dp, vertical = 3.dp)
            )
        }
        Spacer(Modifier.height(14.dp))
        FlowBarChart(totalIncome, totalExpense, Modifier.fillMaxWidth().height(215.dp))
    }
}

@Composable
private fun PerformanceContent(
    points: List<ChartPoint>,
    period: String,
    onPeriodChange: (String) -> Unit,
    periodIncome: Double,
    periodExpense: Double,
    onBack: () -> Unit
) {
    val accumulated = period == "Semanal" || period == "Mensal"
    Column {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.Top
        ) {
            Column(Modifier.weight(1f)) {
                Text("Análise de Desempenho", color = TextPrimaryColor, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                Text("Gráfico Comparativo de Fluxo", color = TextMutedColor, fontSize = 12.sp)
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                RoundIconButton(Icons.Default.KeyboardArrowLeft, onBack)
                Box(
                    modifier = Modifier
                        .size(36.dp)
                        .clip(CircleShape)
                        .background(SurfaceVariantDark)
                        .border(1.dp, BorderSubtle, CircleShape),
                    contentAlignment = Alignment.Center
                ) {
                    TrendLineIcon()
                }
            }
        }
        Spacer(Modifier.height(12.dp))
        Row(
            modifier = Modifier
                .clip(RoundedCornerShape(50))
                .background(SurfaceVariantDark)
                .border(1.dp, BorderSubtle, RoundedCornerShape(50))
                .padding(4.dp),
            horizontalArrangement = Arrangement.spacedBy(2.dp)
        ) {
            listOf("Semanal", "Mensal", "Anual").forEach { option ->
                val selected = option == period
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(50))
                        .background(if (selected) BrandPrimary else Color.Transparent)
                        .clickable { onPeriodChange(option) }
                        .padding(horizontal = 12.dp, vertical = 6.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        option,
                        color = if (selected) OnBrandPrimary else TextMutedColor,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                }
            }
        }
        Spacer(Modifier.height(14.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column {
                Text(if (accumulated) "GANHOS ACUMULADOS" else "GANHOS DO PERÍODO", color = SuccessGreen, fontSize = 9.sp, fontWeight = FontWeight.Bold, letterSpacing = 0.5.sp)
                Spacer(Modifier.height(2.dp))
                Text(money(periodIncome), color = TextPrimaryColor, fontSize = 18.sp, fontWeight = FontWeight.SemiBold)
            }
            Column(horizontalAlignment = Alignment.End) {
                Text(if (accumulated) "GASTOS ACUMULADOS" else "GASTOS DO PERÍODO", color = ExpensePink, fontSize = 9.sp, fontWeight = FontWeight.Bold, letterSpacing = 0.5.sp)
                Spacer(Modifier.height(2.dp))
                Text(money(periodExpense), color = TextPrimaryColor, fontSize = 18.sp, fontWeight = FontWeight.SemiBold)
            }
        }
        Spacer(Modifier.height(10.dp))
        PerformanceAreaChart(points, Modifier.fillMaxWidth().height(205.dp))
        Spacer(Modifier.height(8.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.Center,
            verticalAlignment = Alignment.CenterVertically
        ) {
            LegendDot(if (accumulated) "Ganhos acumulados" else "Ganhos", SuccessGreen)
            Spacer(Modifier.width(18.dp))
            LegendDot(if (accumulated) "Gastos acumulados" else "Gastos", ExpensePink)
        }
    }
}

@Composable
private fun RoundIconButton(icon: ImageVector, onClick: () -> Unit) {
    val iconColor = TextMutedColor
    val borderColor = BorderSubtle
    val background = SurfaceDark
    Box(
        modifier = Modifier
            .size(36.dp)
            .clip(CircleShape)
            .background(background)
            .border(1.dp, borderColor, CircleShape)
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        Icon(icon, contentDescription = null, tint = iconColor, modifier = Modifier.size(20.dp))
    }
}

@Composable
private fun TrendLineIcon() {
    val color = PrimaryPurple
    Canvas(Modifier.size(16.dp)) {
        val strokeWidth = 1.8.dp.toPx()
        val stroke = Stroke(width = strokeWidth, cap = StrokeCap.Round, join = StrokeJoin.Round)
        val w = size.width
        val h = size.height
        val path = Path().apply {
            moveTo(w * 0.08f, h * 0.72f)
            lineTo(w * 0.38f, h * 0.44f)
            lineTo(w * 0.58f, h * 0.60f)
            lineTo(w * 0.90f, h * 0.22f)
        }
        drawPath(path, color, style = stroke)
        drawLine(color, Offset(w * 0.90f - 4.dp.toPx(), h * 0.22f), Offset(w * 0.90f, h * 0.22f), strokeWidth, StrokeCap.Round)
        drawLine(color, Offset(w * 0.90f, h * 0.22f), Offset(w * 0.90f, h * 0.22f + 4.dp.toPx()), strokeWidth, StrokeCap.Round)
    }
}

@Composable
private fun FlowBarChart(income: Double, expense: Double, modifier: Modifier = Modifier) {
    val successColor = SuccessGreen
    val expenseColor = ExpensePink
    val gridColor = BorderSubtle
    val labelColor = TextMutedColor
    val context = LocalContext.current
    val labelTypeface = remember(context) { ResourcesCompat.getFont(context, R.font.space_grotesk_regular) }
    Canvas(modifier) {
        val leftPad = 40.dp.toPx()
        val rightPad = 4.dp.toPx()
        val topPad = 6.dp.toPx()
        val bottomPad = 26.dp.toPx()
        val plotWidth = size.width - leftPad - rightPad
        val plotHeight = size.height - topPad - bottomPad
        if (plotWidth <= 0f || plotHeight <= 0f) return@Canvas
        val axisMax = niceAxisMax(max(income, expense))
        val dash = PathEffect.dashPathEffect(floatArrayOf(5.dp.toPx(), 5.dp.toPx()), 0f)
        val labelPaint = Paint().apply {
            isAntiAlias = true
            color = labelColor.toArgb()
            textSize = 10.sp.toPx()
            typeface = labelTypeface
        }
        for (i in 0..4) {
            val value = axisMax * (4 - i) / 4.0
            val y = topPad + plotHeight * i / 4f
            drawLine(
                color = gridColor,
                start = Offset(leftPad, y),
                end = Offset(leftPad + plotWidth, y),
                strokeWidth = 1.dp.toPx(),
                pathEffect = dash
            )
            labelPaint.textAlign = Paint.Align.RIGHT
            val baseline = y - (labelPaint.fontMetrics.ascent + labelPaint.fontMetrics.descent) / 2f
            drawContext.canvas.nativeCanvas.drawText(
                formatAxisValue(value),
                leftPad - 7.dp.toPx(),
                baseline,
                labelPaint
            )
        }
        val barWidth = min(66.dp.toPx(), plotWidth * 0.21f)
        val positions = listOf(leftPad + plotWidth * 0.28f, leftPad + plotWidth * 0.72f)
        val values = listOf(income, expense)
        val colors = listOf(successColor, expenseColor)
        val labels = listOf("Entradas", "Saídas")
        val bottom = topPad + plotHeight
        for (i in values.indices) {
            val value = values[i]
            val barHeight = ((value / axisMax) * plotHeight).toFloat().coerceAtLeast(if (value > 0) 2.dp.toPx() else 0f)
            if (barHeight > 0f) {
                val half = barWidth / 2f
                val left = positions[i] - half
                val right = positions[i] + half
                val top = bottom - barHeight
                val radius = min(8.dp.toPx(), min(barHeight, half))
                val barPath = Path().apply {
                    moveTo(left, bottom)
                    lineTo(left, top + radius)
                    quadraticBezierTo(left, top, left + radius, top)
                    lineTo(right - radius, top)
                    quadraticBezierTo(right, top, right, top + radius)
                    lineTo(right, bottom)
                    close()
                }
                drawPath(barPath, colors[i])
            }
            labelPaint.textAlign = Paint.Align.CENTER
            drawContext.canvas.nativeCanvas.drawText(labels[i], positions[i], size.height - 5.dp.toPx(), labelPaint)
        }
    }
}

@Composable
private fun PerformanceAreaChart(points: List<ChartPoint>, modifier: Modifier = Modifier) {
    val successColor = SuccessGreen
    val expenseColor = ExpensePink
    val surfaceColor = SurfaceDark
    val baselineColor = BorderSubtle
    val labelColor = TextMutedColor
    val context = LocalContext.current
    val labelTypeface = remember(context) { ResourcesCompat.getFont(context, R.font.space_grotesk_regular) }
    Canvas(modifier) {
        if (points.isEmpty()) return@Canvas
        val leftPad = 6.dp.toPx()
        val rightPad = 6.dp.toPx()
        val topPad = 8.dp.toPx()
        val bottomPad = 24.dp.toPx()
        val plotWidth = size.width - leftPad - rightPad
        val plotHeight = size.height - topPad - bottomPad
        if (plotWidth <= 0f || plotHeight <= 0f) return@Canvas
        val maxValue = max(1.0, points.maxOfOrNull { max(it.ganhos, it.gastos) } ?: 1.0) * 1.08
        val bottom = topPad + plotHeight
        val count = points.size
        fun xAt(index: Int): Float =
            if (count == 1) leftPad + plotWidth / 2f
            else leftPad + plotWidth * index / (count - 1).toFloat()

        drawLine(baselineColor, Offset(leftPad, bottom), Offset(leftPad + plotWidth, bottom), strokeWidth = 1.dp.toPx())

        val incomeCoords = points.mapIndexed { index, point ->
            Offset(xAt(index), bottom - ((point.ganhos / maxValue) * plotHeight).toFloat())
        }
        val expenseCoords = points.mapIndexed { index, point ->
            Offset(xAt(index), bottom - ((point.gastos / maxValue) * plotHeight).toFloat())
        }
        val successGradient = Brush.verticalGradient(
            colors = listOf(successColor.copy(alpha = 0.28f), successColor.copy(alpha = 0.02f)),
            startY = topPad,
            endY = bottom
        )
        val expenseGradient = Brush.verticalGradient(
            colors = listOf(expenseColor.copy(alpha = 0.28f), expenseColor.copy(alpha = 0.02f)),
            startY = topPad,
            endY = bottom
        )
        drawPath(smoothAreaPath(incomeCoords, bottom), brush = successGradient)
        drawPath(smoothAreaPath(expenseCoords, bottom), brush = expenseGradient)
        val stroke = Stroke(width = 2.5.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        drawPath(smoothLinePath(incomeCoords), color = successColor, style = stroke)
        drawPath(smoothLinePath(expenseCoords), color = expenseColor, style = stroke)
        if (count <= 12) {
            for (point in incomeCoords) drawChartDot(point, successColor, surfaceColor)
            for (point in expenseCoords) drawChartDot(point, expenseColor, surfaceColor)
        }

        val labelPaint = Paint().apply {
            isAntiAlias = true
            color = labelColor.toArgb()
            textSize = 9.sp.toPx()
            typeface = labelTypeface
        }
        val indices = if (count <= 12) {
            (0 until count).toList()
        } else {
            val step = max(1, count / 6)
            val list = ArrayList<Int>()
            var index = 0
            while (index < count) {
                list.add(index)
                index += step
            }
            if (list.last() != count - 1) list.add(count - 1)
            list
        }
        for (index in indices) {
            val x = xAt(index)
            labelPaint.textAlign = when {
                index == 0 && count > 1 -> Paint.Align.LEFT
                index == count - 1 && count > 1 -> Paint.Align.RIGHT
                else -> Paint.Align.CENTER
            }
            drawContext.canvas.nativeCanvas.drawText(points[index].label, x, size.height - 5.dp.toPx(), labelPaint)
        }
    }
}

private fun androidx.compose.ui.graphics.drawscope.DrawScope.drawChartDot(
    center: Offset,
    color: Color,
    surfaceColor: Color
) {
    drawCircle(color = surfaceColor, radius = 4.dp.toPx(), center = center)
    drawCircle(color = color, radius = 2.8.dp.toPx(), center = center)
}

private fun smoothLinePath(points: List<Offset>): Path {
    val path = Path()
    if (points.isEmpty()) return path
    path.moveTo(points.first().x, points.first().y)
    for (i in 0 until points.size - 1) {
        val current = points[i]
        val next = points[i + 1]
        val controlX = (current.x + next.x) / 2f
        path.cubicTo(controlX, current.y, controlX, next.y, next.x, next.y)
    }
    return path
}

private fun smoothAreaPath(points: List<Offset>, bottomY: Float): Path {
    val path = Path()
    if (points.isEmpty()) return path
    path.moveTo(points.first().x, bottomY)
    path.lineTo(points.first().x, points.first().y)
    for (i in 0 until points.size - 1) {
        val current = points[i]
        val next = points[i + 1]
        val controlX = (current.x + next.x) / 2f
        path.cubicTo(controlX, current.y, controlX, next.y, next.x, next.y)
    }
    path.lineTo(points.last().x, bottomY)
    path.close()
    return path
}

private fun niceAxisMax(value: Double): Double {
    if (value <= 0.0) return 1.0
    val raw = value * 1.05
    val exponent = floor(log10(raw))
    val magnitude = 10.0.pow(exponent)
    val fraction = raw / magnitude
    val steps = doubleArrayOf(1.0, 1.5, 2.0, 2.5, 3.0, 4.0, 5.0, 6.0, 8.0, 10.0)
    val nice = steps.firstOrNull { fraction <= it } ?: 10.0
    return nice * magnitude
}

private fun formatAxisValue(value: Double): String {
    if (value >= 1000.0) {
        val k = round((value / 1000.0) * 100.0) / 100.0
        val text = if (k == floor(k)) {
            k.toInt().toString()
        } else {
            String.format(Locale.US, "%.2f", k).trimEnd('0').trimEnd('.')
        }
        return "${text}k"
    }
    if (value >= 10.0) return value.roundToInt().toString()
    return if (abs(value) < 0.005) "0" else String.format(Locale.US, "%.2f", value).trimEnd('0').trimEnd('.')
}

private fun buildPeriodSeries(
    incomePoints: List<Pair<Long, Double>>,
    expensePoints: List<Pair<Long, Double>>,
    period: String
): List<ChartPoint> {
    val result = ArrayList<ChartPoint>()
    fun sumBetween(points: List<Pair<Long, Double>>, start: Long, end: Long): Double =
        points.filter { it.first >= start && it.first < end }.sumOf { it.second }
    fun sumUntil(points: List<Pair<Long, Double>>, end: Long): Double =
        points.filter { it.first < end }.sumOf { it.second }

    val now = Calendar.getInstance()
    if (period == "Semanal") {
        val dayNames = arrayOf("Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb")
        val base = (now.clone() as Calendar).apply {
            set(Calendar.HOUR_OF_DAY, 0)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }
        for (i in 6 downTo 0) {
            val day = (base.clone() as Calendar).apply { add(Calendar.DAY_OF_YEAR, -i) }
            val next = (day.clone() as Calendar).apply { add(Calendar.DAY_OF_YEAR, 1) }
            val end = next.timeInMillis
            result.add(
                ChartPoint(
                    dayNames[day.get(Calendar.DAY_OF_WEEK) - 1],
                    sumUntil(incomePoints, end),
                    sumUntil(expensePoints, end)
                )
            )
        }
    } else if (period == "Anual") {
        val monthNames = arrayOf("Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez")
        val base = (now.clone() as Calendar).apply {
            set(Calendar.DAY_OF_MONTH, 1)
            set(Calendar.HOUR_OF_DAY, 0)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }
        for (i in 11 downTo 0) {
            val month = (base.clone() as Calendar).apply { add(Calendar.MONTH, -i) }
            val next = (month.clone() as Calendar).apply { add(Calendar.MONTH, 1) }
            val start = month.timeInMillis
            val end = next.timeInMillis
            result.add(
                ChartPoint(
                    monthNames[month.get(Calendar.MONTH)],
                    sumBetween(incomePoints, start, end),
                    sumBetween(expensePoints, start, end)
                )
            )
        }
    } else {
        val dayFormat = SimpleDateFormat("dd/MM", Locale("pt", "PT"))
        val base = (now.clone() as Calendar).apply {
            set(Calendar.HOUR_OF_DAY, 0)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }
        for (i in 29 downTo 0) {
            val day = (base.clone() as Calendar).apply { add(Calendar.DAY_OF_YEAR, -i) }
            val next = (day.clone() as Calendar).apply { add(Calendar.DAY_OF_YEAR, 1) }
            val start = day.timeInMillis
            val end = next.timeInMillis
            result.add(
                ChartPoint(
                    dayFormat.format(Date(start)),
                    sumUntil(incomePoints, end),
                    sumUntil(expensePoints, end)
                )
            )
        }
    }
    return result
}

@Composable
private fun LegendDot(label: String, color: Color) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Box(
            Modifier
                .width(8.dp)
                .height(8.dp)
                .clip(RoundedCornerShape(8.dp))
                .background(color)
        )
        Spacer(Modifier.width(6.dp))
        Text(label, color = TextMutedColor, fontSize = 11.sp)
    }
}

@Composable
private fun MiniStat(label: String, value: String) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Text(value, color = TextPrimaryColor, fontSize = 18.sp, fontWeight = FontWeight.Bold)
        Text(label, color = TextMutedColor, fontSize = 11.sp)
    }
}
