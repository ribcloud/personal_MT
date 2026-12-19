package mz.ribcloud.financasmt.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavHostController
import mz.ribcloud.financasmt.ui.AppViewModel
import mz.ribcloud.financasmt.ui.components.FinancasCard
import mz.ribcloud.financasmt.ui.components.PrimaryButton
import mz.ribcloud.financasmt.ui.components.ProfileFilter
import mz.ribcloud.financasmt.ui.components.SyncBadge
import mz.ribcloud.financasmt.ui.components.formatDate
import mz.ribcloud.financasmt.ui.components.money
import mz.ribcloud.financasmt.ui.theme.BorderSubtle
import mz.ribcloud.financasmt.ui.theme.ExpensePink
import mz.ribcloud.financasmt.ui.theme.InfoBlue
import mz.ribcloud.financasmt.ui.theme.OnSuccessButton
import mz.ribcloud.financasmt.ui.theme.SuccessButton
import mz.ribcloud.financasmt.ui.theme.SuccessGreen
import mz.ribcloud.financasmt.ui.theme.TextMutedColor
import mz.ribcloud.financasmt.ui.theme.TextPrimaryColor
import mz.ribcloud.financasmt.ui.theme.WarningYellow
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

@Composable
fun DashboardScreen(viewModel: AppViewModel, navController: NavHostController) {
    val projection by viewModel.projection.collectAsStateWithLifecycle()
    val status by viewModel.syncStatus.collectAsStateWithLifecycle()
    val session by viewModel.session.collectAsStateWithLifecycle()
    var profileFilter by remember { mutableStateOf("all") }

    val expenses = if (profileFilter == "all") projection.expenses else projection.expenses.filter { it.profileId == profileFilter }
    val incomes = if (profileFilter == "all") projection.incomes else projection.incomes.filter { it.profileId == profileFilter }
    val debts = if (profileFilter == "all") projection.debts else projection.debts.filter { it.profileId == profileFilter }
    val goals = if (profileFilter == "all") projection.goals else projection.goals.filter { it.profileId == profileFilter }
    val budgets = if (profileFilter == "all") projection.budgets else projection.budgets.filter { it.profileId == profileFilter }
    val recurrents = if (profileFilter == "all") projection.recurrents else projection.recurrents.filter { it.profileId == profileFilter }

    val totalIncome = incomes
        .filter { !it.isTransfer && it.category != "Transferência" }
        .sumOf { it.amount }
    val totalExpense = expenses
        .filter { !it.isTransfer && it.category != "Transferência" }
        .sumOf { it.amount }
    val balance = totalIncome - totalExpense
    val totalDebt = debts.filter { !it.isCompleted }.sumOf { it.totalAmount - it.paidAmount }

    val displayName = session.profile?.name
        ?: session.firebaseUser?.displayName?.trim()?.ifEmpty { null }
        ?: "Utilizador"

    val monthly = remember(projection.incomes, projection.expenses, profileFilter) {
        val months = ArrayList<Pair<String, Pair<Double, Double>>>()
        val labelFormat = SimpleDateFormat("MMM", Locale("pt", "PT"))
        val cal = Calendar.getInstance()
        cal.add(Calendar.MONTH, -5)
        for (i in 0 until 6) {
            val start = (cal.clone() as Calendar).apply {
                set(Calendar.DAY_OF_MONTH, 1)
                set(Calendar.HOUR_OF_DAY, 0)
                set(Calendar.MINUTE, 0)
                set(Calendar.SECOND, 0)
                set(Calendar.MILLISECOND, 0)
            }
            val end = (start.clone() as Calendar).apply { add(Calendar.MONTH, 1) }
            val inc = incomes.filter {
                !it.isTransfer && it.category != "Transferência" &&
                    it.timestamp >= start.timeInMillis && it.timestamp < end.timeInMillis
            }.sumOf { it.amount }
            val exp = expenses.filter {
                !it.isTransfer && it.category != "Transferência" &&
                    it.timestamp >= start.timeInMillis && it.timestamp < end.timeInMillis
            }.sumOf { it.amount }
            months.add(labelFormat.format(start.time).replace(".", "") to (inc to exp))
            cal.add(Calendar.MONTH, 1)
        }
        months
    }
    val maxMonthly = remember(monthly) {
        maxOf(1.0, monthly.maxOfOrNull { maxOf(it.second.first, it.second.second) } ?: 1.0)
    }

    val recent = remember(projection.expenses, projection.incomes, profileFilter) {
        val items = ArrayList<Triple<String, Double, Long>>()
        expenses.forEach { items.add(Triple("− ${it.description}", -it.amount, it.timestamp)) }
        incomes.forEach { items.add(Triple("+ ${it.description}", it.amount, it.timestamp)) }
        items.sortedByDescending { it.third }.take(5)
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
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                SummaryCard("Entradas", money(totalIncome), SuccessGreen, Modifier.weight(1f))
                SummaryCard("Saídas", money(totalExpense), ExpensePink, Modifier.weight(1f))
            }
        }
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                SummaryCard("Saldo líquido", money(balance), if (balance >= 0) InfoBlue else ExpensePink, Modifier.weight(1f))
                SummaryCard("Dívida ativa", money(totalDebt), WarningYellow, Modifier.weight(1f))
            }
        }

        item {
            FinancasCard(Modifier.fillMaxWidth()) {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text("Fluxo dos últimos 6 meses", color = TextPrimaryColor, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(150.dp),
                        horizontalArrangement = Arrangement.SpaceEvenly,
                        verticalAlignment = Alignment.Bottom
                    ) {
                        monthly.forEach { (label, values) ->
                            val incH = ((values.first / maxMonthly) * 100).toInt().coerceAtLeast(2)
                            val expH = ((values.second / maxMonthly) * 100).toInt().coerceAtLeast(2)
                            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Bottom) {
                                Row(
                                    verticalAlignment = Alignment.Bottom,
                                    horizontalArrangement = Arrangement.spacedBy(3.dp)
                                ) {
                                    Box(
                                        Modifier
                                            .width(9.dp)
                                            .height(incH.dp)
                                            .clip(RoundedCornerShape(3.dp))
                                            .background(SuccessGreen)
                                    )
                                    Box(
                                        Modifier
                                            .width(9.dp)
                                            .height(expH.dp)
                                            .clip(RoundedCornerShape(3.dp))
                                            .background(ExpensePink)
                                    )
                                }
                                Spacer(Modifier.height(6.dp))
                                Text(label, color = TextMutedColor, fontSize = 10.sp)
                            }
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                        LegendDot("Entradas", SuccessGreen)
                        LegendDot("Saídas", ExpensePink)
                    }
                }
            }
        }

        item {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                PrimaryButton(
                    text = "Registar Gasto",
                    onClick = { navController.navigate("transactions") },
                    modifier = Modifier.weight(1f)
                )
                PrimaryButton(
                    text = "Registar Ganho",
                    onClick = { navController.navigate("transactions") },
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
private fun SummaryCard(label: String, value: String, color: Color, modifier: Modifier = Modifier) {
    FinancasCard(modifier = modifier, padding = 14) {
        Column {
            Text(label, color = TextMutedColor, fontSize = 12.sp)
            Spacer(Modifier.height(4.dp))
            Text(value, color = color, fontSize = 16.sp, fontWeight = FontWeight.Bold)
        }
    }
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
