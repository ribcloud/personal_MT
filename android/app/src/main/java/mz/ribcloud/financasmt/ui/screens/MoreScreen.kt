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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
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
import mz.ribcloud.financasmt.ui.components.ConfirmDialog
import mz.ribcloud.financasmt.ui.components.FinancasCard
import mz.ribcloud.financasmt.ui.components.MenuRow
import mz.ribcloud.financasmt.ui.components.PrimaryButton
import mz.ribcloud.financasmt.ui.components.ProgressBar
import mz.ribcloud.financasmt.ui.components.SectionTitle
import mz.ribcloud.financasmt.ui.components.SyncBadge
import mz.ribcloud.financasmt.ui.components.formatDate
import mz.ribcloud.financasmt.ui.theme.BorderSubtle
import mz.ribcloud.financasmt.ui.theme.ErrorRed
import mz.ribcloud.financasmt.ui.theme.PrimaryPurple
import mz.ribcloud.financasmt.ui.theme.SuccessGreen
import mz.ribcloud.financasmt.ui.theme.SurfaceDark
import mz.ribcloud.financasmt.ui.theme.TextMutedColor
import mz.ribcloud.financasmt.ui.theme.TextPrimaryColor
import mz.ribcloud.financasmt.ui.theme.WarningYellow
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue

@Composable
fun MoreScreen(viewModel: AppViewModel, navController: NavHostController) {
    val status by viewModel.syncStatus.collectAsStateWithLifecycle()
    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item { SectionTitle("Mais") }
        item {
            FinancasCard(Modifier.fillMaxWidth(), padding = 0) {
                Column {
                    MenuRow("Orçamentos", "Limites mensais por categoria", { navController.navigate("budgets") })
                    HorizontalDivider(color = BorderSubtle)
                    MenuRow("Recorrentes", "Lançar despesas e receitas recorrentes", { navController.navigate("recurrents") })
                    HorizontalDivider(color = BorderSubtle)
                    MenuRow("Conta & Atualizações", "Sessão, versão e avisos de segurança", { navController.navigate("account") })
                }
            }
        }
        item {
            FinancasCard(Modifier.fillMaxWidth()) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Sincronização", color = TextPrimaryColor, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    SyncBadge(status)
                    Text(
                        "As operações ficam guardadas neste dispositivo (Room) e são enviadas para o Firebase quando houver internet. O mesmo log de operações é partilhado com a web.",
                        color = TextMutedColor,
                        fontSize = 12.sp
                    )
                }
            }
        }
    }
}

private data class SecurityFinding(
    val severity: String,
    val title: String,
    val detail: String,
    val action: String
)

private val SECURITY_FINDINGS = listOf(
    SecurityFinding(
        "Crítico",
        "Credencial SMTP antiga exposta",
        "A versão original (ribcloud/personal_MT) tinha uma palavra-passe de aplicação Gmail em texto simples no server.ts. O código atual já não usa SMTP, mas a credencial continua no histórico público.",
        "Revogar a palavra-passe de aplicação em myaccount.google.com/apppasswords."
    ),
    SecurityFinding(
        "Crítico",
        "Regras do Realtime Database",
        "As regras publicadas (ops write-once por auth.uid) protegem os dados; revisar sempre que o modelo mudar e testar no Rules Playground.",
        "Confirmar que database.rules.json continua publicado no Firebase Console."
    ),
    SecurityFinding(
        "Atenção",
        "Projeto Firebase de desenvolvimento",
        "A app usa o projeto personalfineceapp (partilhado com dados legados).",
        "Criar um projeto Firebase próprio para produção e trocar as chaves."
    ),
    SecurityFinding(
        "Atenção",
        "App Check não ativado",
        "Sem atestação de app, a API key pública pode ser usada fora da app.",
        "Ativar App Check (Play Integrity no Android / reCAPTCHA na web)."
    ),
    SecurityFinding(
        "Atenção",
        "PINs legados em texto simples",
        "Contas antigas podem ter users/{uid}/profiles com PINs em texto simples.",
        "Apagar o nó profiles após a migração."
    ),
    SecurityFinding(
        "Baixo",
        "Dados offline sem cifra",
        "As operações ficam em Room sem cifra e o APK é instalado por sideload.",
        "Usar bloqueio do dispositivo; cifrar o armazenamento em produção."
    )
)

@Composable
fun AccountScreen(viewModel: AppViewModel) {
    val user by viewModel.user.collectAsStateWithLifecycle()
    val status by viewModel.syncStatus.collectAsStateWithLifecycle()
    val updateState by viewModel.updateState.collectAsStateWithLifecycle()
    var showLogout by remember { mutableStateOf(false) }

    val displayName = user?.displayName?.trim()?.ifEmpty { null }
        ?: user?.email?.substringBefore('@')
        ?: "Utilizador"
    val email = user?.email ?: ""
    val initials = displayName.split(" ").mapNotNull { it.firstOrNull()?.uppercaseChar() }.take(2).joinToString("").ifEmpty { "U" }
    val verified = user?.isEmailVerified == true

    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item { SectionTitle("Minha Conta") }

        item {
            FinancasCard(Modifier.fillMaxWidth()) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(
                        modifier = Modifier
                            .size(52.dp)
                            .clip(CircleShape)
                            .background(PrimaryPurple),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(initials, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 20.sp)
                    }
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f)) {
                        Text(displayName, color = TextPrimaryColor, fontWeight = FontWeight.Bold, fontSize = 16.sp)
                        Text(email, color = TextMutedColor, fontSize = 12.sp)
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(
                                if (verified) Icons.Default.CheckCircle else Icons.Default.Warning,
                                contentDescription = null,
                                tint = if (verified) SuccessGreen else WarningYellow,
                                modifier = Modifier.size(14.dp)
                            )
                            Spacer(Modifier.width(4.dp))
                            Text(
                                if (verified) "E-mail verificado" else "E-mail por verificar",
                                color = if (verified) SuccessGreen else WarningYellow,
                                fontSize = 11.sp
                            )
                        }
                    }
                }
            }
        }

        item {
            FinancasCard(Modifier.fillMaxWidth()) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Sincronização", color = TextPrimaryColor, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        SyncBadge(status)
                        if (status.pending > 0) {
                            Text("${status.pending} op. pendentes", color = WarningYellow, fontSize = 12.sp)
                        }
                    }
                    status.lastSyncAt?.let {
                        Text("Última sincronização: ${formatDate(it, true)}", color = TextMutedColor, fontSize = 12.sp)
                    }
                    Text("Dispositivo: ${status.deviceId ?: "-"}", color = TextMutedColor, fontSize = 11.sp)
                }
            }
        }

        item {
            FinancasCard(Modifier.fillMaxWidth()) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Atualizações", color = TextPrimaryColor, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    Text("Versão instalada: ${updateState.currentVersion}", color = TextMutedColor, fontSize = 12.sp)
                    PrimaryButton(
                        text = if (updateState.checking) "A verificar..." else "Procurar atualização",
                        onClick = { viewModel.checkForUpdates(manual = true) },
                        enabled = !updateState.checking && !updateState.downloading,
                        modifier = Modifier.fillMaxWidth()
                    )
                    updateState.message?.let {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(it, color = if (it.contains("Não foi possível")) ErrorRed else SuccessGreen, fontSize = 12.sp, modifier = Modifier.weight(1f))
                        }
                    }
                    updateState.error?.let { Text(it, color = ErrorRed, fontSize = 12.sp) }

                    updateState.info?.let { info ->
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .background(SurfaceDark, RoundedCornerShape(12.dp))
                                .padding(10.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            Text("Nova versão ${info.versionName} disponível", color = PrimaryPurple, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                            if (info.notes.isNotBlank()) Text(info.notes, color = TextMutedColor, fontSize = 12.sp)
                            if (updateState.downloading) {
                                ProgressBar((updateState.progress ?: 0) / 100f, SuccessGreen)
                                Text("A descarregar... ${updateState.progress ?: 0}%", color = TextMutedColor, fontSize = 12.sp)
                            }
                            if (updateState.apkFile != null) {
                                PrimaryButton(
                                    text = "Instalar APK",
                                    onClick = { viewModel.installDownloaded() },
                                    modifier = Modifier.fillMaxWidth(),
                                    color = SuccessGreen
                                )
                            } else {
                                PrimaryButton(
                                    text = if (updateState.downloading) "A descarregar..." else "Descarregar e instalar",
                                    onClick = { viewModel.downloadAndInstall() },
                                    enabled = !updateState.downloading,
                                    modifier = Modifier.fillMaxWidth()
                                )
                            }
                        }
                    }
                    if (updateState.needsInstallPermission) {
                        Text(
                            "Se o sistema pedir, autorize \"Instalar apps desconhecidas\" para a Finanças MT e volte a tocar em Instalar APK.",
                            color = WarningYellow,
                            fontSize = 12.sp
                        )
                    }
                }
            }
        }

        item {
            FinancasCard(Modifier.fillMaxWidth()) {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Segurança — modo desenvolvimento", color = TextPrimaryColor, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    Text(
                        "Checklist para quando este projeto passar a produção. O aviso fica visível de propósito.",
                        color = TextMutedColor,
                        fontSize = 12.sp
                    )
                    SECURITY_FINDINGS.forEach { finding ->
                        val color = when (finding.severity) {
                            "Crítico" -> ErrorRed
                            "Atenção" -> WarningYellow
                            else -> TextMutedColor
                        }
                        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                Text(
                                    finding.severity.uppercase(),
                                    color = color,
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.Bold,
                                    modifier = Modifier
                                        .background(color.copy(alpha = 0.12f), RoundedCornerShape(6.dp))
                                        .padding(horizontal = 6.dp, vertical = 2.dp)
                                )
                                Text(finding.title, color = TextPrimaryColor, fontWeight = FontWeight.SemiBold, fontSize = 12.sp)
                            }
                            Text(finding.detail, color = TextMutedColor, fontSize = 11.sp)
                            Text("Para produção: ${finding.action}", color = TextPrimaryColor, fontSize = 11.sp)
                        }
                    }
                }
            }
        }

        item {
            PrimaryButton(
                text = "Terminar sessão",
                onClick = { showLogout = true },
                modifier = Modifier.fillMaxWidth(),
                color = ErrorRed
            )
        }
    }

    if (showLogout) {
        ConfirmDialog(
            title = "Terminar sessão",
            text = "Os dados locais ficam neste dispositivo e continuam a sincronizar quando voltares a entrar.",
            confirmLabel = "Sair",
            onConfirm = {
                showLogout = false
                viewModel.signOut()
            },
            onDismiss = { showLogout = false }
        )
    }
}
