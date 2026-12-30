package mz.ribcloud.financasmt

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.animation.core.LinearOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.List
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import mz.ribcloud.financasmt.ui.AppViewModel
import mz.ribcloud.financasmt.ui.UpdateUiState
import mz.ribcloud.financasmt.ui.components.ProgressBar
import mz.ribcloud.financasmt.ui.screens.AccountScreen
import mz.ribcloud.financasmt.ui.screens.BudgetsScreen
import mz.ribcloud.financasmt.ui.screens.DashboardScreen
import mz.ribcloud.financasmt.ui.screens.DebtsScreen
import mz.ribcloud.financasmt.ui.screens.GoalsScreen
import mz.ribcloud.financasmt.ui.screens.LoginScreen
import mz.ribcloud.financasmt.ui.screens.MoreScreen
import mz.ribcloud.financasmt.ui.screens.RecurrentsScreen
import mz.ribcloud.financasmt.ui.screens.TransactionsScreen
import mz.ribcloud.financasmt.ui.theme.AppThemeState
import mz.ribcloud.financasmt.ui.theme.Background
import mz.ribcloud.financasmt.ui.theme.ErrorRed
import mz.ribcloud.financasmt.ui.theme.FinancasTheme
import mz.ribcloud.financasmt.ui.theme.PrimaryPurple
import mz.ribcloud.financasmt.ui.theme.SuccessGreen
import mz.ribcloud.financasmt.ui.theme.SurfaceDark
import mz.ribcloud.financasmt.ui.theme.TextMutedColor
import mz.ribcloud.financasmt.ui.theme.TextPrimaryColor

class MainActivity : ComponentActivity() {
    private val viewModel: AppViewModel by viewModels()
    private val notificationPermissionLauncher =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (intent.getBooleanExtra("open_updates", false)) viewModel.checkForUpdates(manual = true)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (getSharedPreferences("privacy", MODE_PRIVATE).getBoolean("blockScreenshots", false)) {
            window.addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)
        }
        AppThemeState.load(this)
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
        setContent {
            FinancasTheme {
                val session by viewModel.session.collectAsStateWithLifecycle()
                when {
                    !session.authResolved -> LoadingScreen("A carregar...")
                    session.sessionReady && session.profile != null && session.firebaseUser != null ->
                        MainApp(viewModel)
                    session.firebaseUser != null -> LoadingScreen("A carregar a sua conta...")
                    else -> LoginScreen(viewModel)
                }
                val updateState by viewModel.updateState.collectAsStateWithLifecycle()
                LaunchedEffect(Unit) { viewModel.checkForUpdatesOnStartIfNeeded() }
                UpdateDialog(updateState, viewModel)
            }
        }
    }
}

@Composable
private fun LoadingScreen(message: String) {
    Box(
        modifier = Modifier.fillMaxSize().background(Background),
        contentAlignment = androidx.compose.ui.Alignment.Center
    ) {
        Column(horizontalAlignment = androidx.compose.ui.Alignment.CenterHorizontally) {
            CircularProgressIndicator(color = PrimaryPurple)
            Spacer(Modifier.height(12.dp))
            Text(message, color = TextMutedColor, fontSize = 13.sp)
        }
    }
}

private data class BottomItem(val route: String, val label: String, val icon: ImageVector)

private val BOTTOM_ITEMS = listOf(
    BottomItem("dashboard", "Início", Icons.Default.Home),
    BottomItem("transactions", "Caixa", Icons.Default.List),
    BottomItem("debts", "Dívidas", Icons.Default.Info),
    BottomItem("goals", "Metas", Icons.Default.Star),
    BottomItem("more", "Mais", Icons.Default.Menu)
)

@Composable
private fun MainApp(viewModel: AppViewModel) {
    val navController = rememberNavController()
    LaunchedEffect(Unit) { viewModel.processDueRecurringAutomations() }
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { viewModel.processDueRecurringAutomations() }

    Scaffold(
        containerColor = Background,
        bottomBar = { BottomBar(navController) }
    ) { padding ->
        Box(modifier = Modifier.fillMaxSize().padding(padding)) {
            val offset = with(LocalDensity.current) { 6.dp.roundToPx() }
            NavHost(
                navController = navController,
                startDestination = "dashboard",
                enterTransition = {
                    fadeIn(tween(145, delayMillis = 35)) +
                        slideInVertically(tween(180, easing = LinearOutSlowInEasing)) { offset }
                },
                exitTransition = { fadeOut(tween(80)) },
                popEnterTransition = { fadeIn(tween(145, delayMillis = 35)) },
                popExitTransition = { fadeOut(tween(80)) }
            ) {
                composable("dashboard") { DashboardScreen(viewModel, navController) }
                composable("transactions") { TransactionsScreen(viewModel) }
                composable("debts") { DebtsScreen(viewModel) }
                composable("goals") { GoalsScreen(viewModel) }
                composable("more") { MoreScreen(viewModel, navController) }
                composable("budgets") { BudgetsScreen(viewModel) }
                composable("recurrents") { RecurrentsScreen(viewModel) }
                composable("account") { AccountScreen(viewModel) }
            }
        }
    }

}

@Composable
private fun BottomBar(navController: NavHostController) {
    val backStackEntry by navController.currentBackStackEntryAsState()
    val route = backStackEntry?.destination?.route ?: "dashboard"
    val selectedRoute = when (route) {
        "budgets", "recurrents", "account" -> "more"
        else -> route
    }
    NavigationBar(containerColor = SurfaceDark) {
        BOTTOM_ITEMS.forEach { item ->
            NavigationBarItem(
                selected = selectedRoute == item.route,
                onClick = {
                    navController.navigate(item.route) {
                        popUpTo("dashboard") { saveState = true }
                        launchSingleTop = true
                        restoreState = true
                    }
                },
                icon = { Icon(item.icon, contentDescription = item.label) },
                label = { Text(item.label, fontSize = 11.sp) },
                colors = NavigationBarItemDefaults.colors(
                    selectedIconColor = PrimaryPurple,
                    selectedTextColor = PrimaryPurple,
                    indicatorColor = PrimaryPurple.copy(alpha = 0.15f),
                    unselectedIconColor = TextMutedColor,
                    unselectedTextColor = TextMutedColor
                )
            )
        }
    }
}

@Composable
private fun UpdateDialog(state: UpdateUiState, viewModel: AppViewModel) {
    val info = state.info
    if (info != null && state.apkFile == null) {
        AlertDialog(
            onDismissRequest = { viewModel.dismissUpdateDialog() },
            containerColor = SurfaceDark,
            title = { Text("Nova versão disponível", color = TextPrimaryColor, fontWeight = FontWeight.Bold) },
            text = {
                Column {
                    Text(
                        "Versão ${info.versionName} (instalada: ${BuildConfig.VERSION_NAME})",
                        color = TextMutedColor,
                        fontSize = 12.sp
                    )
                    if (info.notes.isNotBlank()) {
                        Spacer(Modifier.height(8.dp))
                        Text(info.notes, color = TextPrimaryColor, fontSize = 13.sp)
                    }
                    if (state.downloading) {
                        Spacer(Modifier.height(12.dp))
                        ProgressBar((state.progress ?: 0) / 100f, SuccessGreen)
                        Spacer(Modifier.height(4.dp))
                        Text("A descarregar... ${state.progress ?: 0}%", color = TextMutedColor, fontSize = 12.sp)
                    }
                    state.error?.let {
                        Spacer(Modifier.height(8.dp))
                        Text(it, color = ErrorRed, fontSize = 12.sp)
                    }
                }
            },
            confirmButton = {
                TextButton(
                    onClick = { viewModel.downloadAndInstall() },
                    enabled = !state.downloading
                ) {
                    Text(if (state.downloading) "A descarregar..." else "Atualizar", color = PrimaryPurple, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                if (!info.mandatory) {
                    TextButton(
                        onClick = { viewModel.dismissUpdateDialog() },
                        enabled = !state.downloading
                    ) {
                        Text("Depois", color = TextMutedColor)
                    }
                }
            }
        )
    }
    if (state.apkFile != null) {
        AlertDialog(
            onDismissRequest = { viewModel.dismissUpdateDialog() },
            containerColor = SurfaceDark,
            title = { Text("Atualização pronta", color = TextPrimaryColor, fontWeight = FontWeight.Bold) },
            text = {
                Text(
                    state.message ?: "Toque em Instalar e confirme a atualização no Android.",
                    color = TextMutedColor,
                    fontSize = 13.sp
                )
            },
            confirmButton = {
                TextButton(onClick = { viewModel.installDownloaded() }) {
                    Text("Instalar", color = PrimaryPurple, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = { viewModel.dismissUpdateDialog() }) {
                    Text("Fechar", color = TextMutedColor)
                }
            }
        )
    }
}
