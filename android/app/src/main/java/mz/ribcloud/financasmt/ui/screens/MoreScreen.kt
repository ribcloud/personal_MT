package mz.ribcloud.financasmt.ui.screens

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavHostController
import com.google.firebase.database.DataSnapshot
import com.google.firebase.database.DatabaseError
import com.google.firebase.database.FirebaseDatabase
import com.google.firebase.database.ValueEventListener
import mz.ribcloud.financasmt.data.family.FAMILY_ID
import mz.ribcloud.financasmt.data.family.FamilyProfile
import mz.ribcloud.financasmt.data.family.FamilyVisibility
import mz.ribcloud.financasmt.data.family.ROLE_ADMIN
import mz.ribcloud.financasmt.data.family.ROLE_MEMBER
import mz.ribcloud.financasmt.data.family.parseFamilyVisibility
import mz.ribcloud.financasmt.data.family.visibilitySummary
import mz.ribcloud.financasmt.ui.AppViewModel
import mz.ribcloud.financasmt.ui.components.ConfirmDialog
import mz.ribcloud.financasmt.ui.components.DropdownField
import mz.ribcloud.financasmt.ui.components.FinancasCard
import mz.ribcloud.financasmt.ui.components.FormDialog
import mz.ribcloud.financasmt.ui.components.LabeledField
import mz.ribcloud.financasmt.ui.components.MenuRow
import mz.ribcloud.financasmt.ui.components.PrimaryButton
import mz.ribcloud.financasmt.ui.components.ProgressBar
import mz.ribcloud.financasmt.ui.components.SectionTitle
import mz.ribcloud.financasmt.ui.components.SyncBadge
import mz.ribcloud.financasmt.ui.components.formatDate
import mz.ribcloud.financasmt.ui.theme.AppTheme
import mz.ribcloud.financasmt.ui.theme.AppThemeState
import mz.ribcloud.financasmt.ui.theme.BorderSubtle
import mz.ribcloud.financasmt.ui.theme.BrandPrimary
import mz.ribcloud.financasmt.ui.theme.ErrorButton
import mz.ribcloud.financasmt.ui.theme.ErrorRed
import mz.ribcloud.financasmt.ui.theme.OnBrandPrimary
import mz.ribcloud.financasmt.ui.theme.OnSuccessButton
import mz.ribcloud.financasmt.ui.theme.PrimaryPurple
import mz.ribcloud.financasmt.ui.theme.SuccessButton
import mz.ribcloud.financasmt.ui.theme.SuccessGreen
import mz.ribcloud.financasmt.ui.theme.SurfaceDark
import mz.ribcloud.financasmt.ui.theme.SurfaceVariantDark
import mz.ribcloud.financasmt.ui.theme.TextMutedColor
import mz.ribcloud.financasmt.ui.theme.TextPrimaryColor
import mz.ribcloud.financasmt.ui.theme.WarningYellow
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@Composable
fun MoreScreen(viewModel: AppViewModel, navController: NavHostController) {
    val status by viewModel.syncStatus.collectAsStateWithLifecycle()
    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item { SectionTitle("Mais") }
        item {
            FinancasCard(Modifier.fillMaxWidth()) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Tema", color = TextPrimaryColor, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    Text(
                        "Escolha o aspeto da app. A preferência fica guardada neste dispositivo.",
                        color = TextMutedColor,
                        fontSize = 12.sp
                    )
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        val context = LocalContext.current
                        AppTheme.entries.forEach { option ->
                            val selected = AppThemeState.current == option
                            Box(
                                modifier = Modifier
                                    .weight(1f)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(if (selected) BrandPrimary else SurfaceVariantDark)
                                    .border(
                                        1.dp,
                                        if (selected) BrandPrimary else BorderSubtle,
                                        RoundedCornerShape(10.dp)
                                    )
                                    .clickable { AppThemeState.select(context, option) }
                                    .padding(vertical = 10.dp),
                                contentAlignment = Alignment.Center
                            ) {
                                Text(
                                    option.label,
                                    color = if (selected) OnBrandPrimary else TextPrimaryColor,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold
                                )
                            }
                        }
                    }
                }
            }
        }
        item {
            FinancasCard(Modifier.fillMaxWidth(), padding = 0) {
                Column {
                    MenuRow("Orçamentos", "Limites mensais por categoria", { navController.navigate("budgets") })
                    HorizontalDivider(color = BorderSubtle)
                    MenuRow("Recorrentes", "Lançar despesas e receitas recorrentes", { navController.navigate("recurrents") })
                    HorizontalDivider(color = BorderSubtle)
                    MenuRow("Conta & Família", "Perfis, visibilidade, backup e atualizações", { navController.navigate("account") })
                }
            }
        }
        item {
            FinancasCard(Modifier.fillMaxWidth()) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Sincronização", color = TextPrimaryColor, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    SyncBadge(status)
                    Text(
                        "As operações ficam guardadas neste dispositivo (Room) e são enviadas para o Firebase quando houver internet. O mesmo log de operações por família/perfil é partilhado com a web.",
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
        "As regras publicadas protegem families/principal (ops append-only por perfil, configOps só admin, leitura por visibilidade) e userIndex. Confirmar sempre que o modelo mudar.",
        "Manter database.rules.json publicado e testar no Rules Playground (membro restrito não lê ops de perfis não autorizados)."
    ),
    SecurityFinding(
        "Atenção",
        "Credenciais criadas pelo administrador",
        "Os membros entram com utilizador/palavra-passe definidos pelo administrador; não há recuperação por e-mail. Se perder acesso, o admin reemite novas credenciais.",
        "Partilhar credenciais por canal seguro e reemitir em caso de dúvida."
    ),
    SecurityFinding(
        "Atenção",
        "Projeto Firebase de desenvolvimento",
        "A app usa o projeto personalfineceapp (partilhado com dados legados).",
        "Definir VITE_FIREBASE_* / projeto próprio se quiser separar produção e ativar App Check."
    ),
    SecurityFinding(
        "Atenção",
        "PINs legados em texto simples",
        "Contas antigas podem ter users/{uid}/profiles com PINs em texto simples. O modelo familiar ignora-os e as regras bloqueiam o nó legado, mas os dados podem continuar na base de dados.",
        "Apagar o nó legado users/ na consola do Firebase."
    ),
    SecurityFinding(
        "Baixo",
        "Dados offline sem cifra",
        "As operações ficam em Room sem cifra e o APK é instalado por sideload.",
        "Usar bloqueio do dispositivo; cifrar o armazenamento em produção."
    )
)

private fun profileInitials(name: String): String =
    name.split(" ").mapNotNull { it.firstOrNull()?.uppercaseChar() }.take(2).joinToString("").ifEmpty { "U" }

@Composable
fun AccountScreen(viewModel: AppViewModel) {
    val session by viewModel.session.collectAsStateWithLifecycle()
    val status by viewModel.syncStatus.collectAsStateWithLifecycle()
    val updateState by viewModel.updateState.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    val profile = session.profile
    val isAdmin = session.isAdmin
    val profiles = session.profiles

    var showLogout by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var dialogError by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }

    // Admin visibility map
    var allVisibility by remember { mutableStateOf<Map<String, FamilyVisibility>>(emptyMap()) }
    DisposableEffect(isAdmin, session.familyId) {
        if (!isAdmin || session.familyId == null) {
            onDispose { }
        } else {
            val ref = FirebaseDatabase.getInstance()
                .getReference("families").child(FAMILY_ID).child("visibility")
            val listener = object : ValueEventListener {
                override fun onDataChange(snapshot: DataSnapshot) {
                    val map = HashMap<String, FamilyVisibility>()
                    val raw = snapshot.value as? Map<*, *>
                    if (raw != null) {
                        for ((key, value) in raw) {
                            val id = key as? String ?: continue
                            map[id] = parseFamilyVisibility(value)
                        }
                    }
                    allVisibility = map
                }

                override fun onCancelled(error: DatabaseError) {}
            }
            ref.addValueEventListener(listener)
            onDispose { ref.removeEventListener(listener) }
        }
    }

    // Profile dialogs
    var showCreate by remember { mutableStateOf(false) }
    var newName by remember { mutableStateOf("") }
    var newUsername by remember { mutableStateOf("") }
    var newPassword by remember { mutableStateOf("") }
    var newConfirm by remember { mutableStateOf("") }

    var renameTarget by remember { mutableStateOf<FamilyProfile?>(null) }
    var renameValue by remember { mutableStateOf("") }

    var reissueTarget by remember { mutableStateOf<FamilyProfile?>(null) }
    var reissueName by remember { mutableStateOf("") }
    var reissueUsername by remember { mutableStateOf("") }
    var reissuePassword by remember { mutableStateOf("") }
    var reissueConfirm by remember { mutableStateOf("") }

    var adminCredsOpen by remember { mutableStateOf(false) }
    var adminFamilyName by remember { mutableStateOf("") }
    var adminName by remember { mutableStateOf("") }
    var adminUsername by remember { mutableStateOf("") }
    var adminCurrentPassword by remember { mutableStateOf("") }
    var adminNewPassword by remember { mutableStateOf("") }
    var adminConfirmPassword by remember { mutableStateOf("") }

    var toggleTarget by remember { mutableStateOf<Pair<FamilyProfile, Boolean>?>(null) }
    var deleteTarget by remember { mutableStateOf<FamilyProfile?>(null) }

    var visibilityTarget by remember { mutableStateOf<FamilyProfile?>(null) }
    var visMode by remember { mutableStateOf("restricted") }
    var visSelected by remember { mutableStateOf<Set<String>>(emptySet()) }

    var resetOpen by remember { mutableStateOf(false) }
    var resetText by remember { mutableStateOf("") }

    // Backup export/import
    var pendingExport by remember { mutableStateOf<String?>(null) }
    val createDocLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.CreateDocument("application/json")
    ) { uri ->
        val content = pendingExport
        pendingExport = null
        if (uri != null && content != null) {
            try {
                context.contentResolver.openOutputStream(uri)?.use { it.write(content.toByteArray(Charsets.UTF_8)) }
                error = null
                message = if (isAdmin) "Backup da família exportado." else "Backup dos registos visíveis exportado."
            } catch (e: Exception) {
                message = null
                error = "Não foi possível exportar o ficheiro."
            }
        }
    }
    val openDocLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.OpenDocument()
    ) { uri ->
        if (uri != null && isAdmin) {
            try {
                val text = context.contentResolver.openInputStream(uri)?.bufferedReader()?.use { it.readText() } ?: ""
                if (text.isBlank()) {
                    error = "O ficheiro está vazio."
                } else {
                    viewModel.importBackup(text) { count, err ->
                        if (err != null) {
                            message = null
                            error = err
                        } else {
                            error = null
                            message = if (count == 0) "O ficheiro não continha registos reconhecidos." else "$count registo(s) importado(s)."
                        }
                    }
                }
            } catch (e: Exception) {
                message = null
                error = "Não foi possível ler o ficheiro."
            }
        }
    }

    val ownVisibilityText = if (isAdmin) {
        "Toda a família (administrador)"
    } else {
        visibilitySummary(ROLE_MEMBER, profile?.id.orEmpty(), session.visibility, profiles)
    }
    val visibleProfiles = profiles.filter {
        (it.id == profile?.id || session.allowedActorProfileIds.contains(it.id)) && !it.deleted
    }

    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item { SectionTitle("Conta e Família") }

        item {
            FinancasCard(Modifier.fillMaxWidth()) {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(
                            modifier = Modifier
                                .size(52.dp)
                                .clip(CircleShape)
                                .background(BrandPrimary),
                            contentAlignment = Alignment.Center
                        ) {
                            Text(profileInitials(profile?.name ?: "U"), color = Color.White, fontWeight = FontWeight.Bold, fontSize = 20.sp)
                        }
                        Spacer(Modifier.width(12.dp))
                        Column(Modifier.weight(1f)) {
                            Text(profile?.name ?: "—", color = TextPrimaryColor, fontWeight = FontWeight.Bold, fontSize = 16.sp)
                            Text("@${profile?.username ?: ""} · ${session.familyName}", color = TextMutedColor, fontSize = 12.sp)
                            Text(
                                if (isAdmin) "Administrador" else "Membro",
                                color = if (isAdmin) PrimaryPurple else SuccessGreen,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold
                            )
                        }
                    }
                    Spacer(Modifier.height(4.dp))
                    Text("Visibilidade do seu perfil", color = TextMutedColor, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                    Text(ownVisibilityText, color = TextPrimaryColor, fontSize = 13.sp)
                    Spacer(Modifier.height(2.dp))
                    visibleProfiles.take(4).forEach { p ->
                        Text(
                            p.name + if (p.isAdmin) " (admin)" else "",
                            color = TextMutedColor,
                            fontSize = 10.sp,
                            modifier = Modifier
                                .background(SurfaceDark, RoundedCornerShape(8.dp))
                                .padding(horizontal = 6.dp, vertical = 3.dp)
                        )
                    }
                    if (isAdmin) {
                        Spacer(Modifier.height(4.dp))
                        SmallAction("Alterar credenciais") {
                            adminFamilyName = session.familyName
                            adminName = profile?.name ?: ""
                            adminUsername = profile?.username ?: ""
                            adminCurrentPassword = ""
                            adminNewPassword = ""
                            adminConfirmPassword = ""
                            dialogError = null
                            adminCredsOpen = true
                        }
                    }
                }
            }
        }

        message?.let {
            item {
                Text(it, color = SuccessGreen, fontSize = 12.sp, modifier = Modifier.padding(horizontal = 4.dp))
            }
        }
        error?.let {
            item {
                Text(it, color = ErrorRed, fontSize = 12.sp, modifier = Modifier.padding(horizontal = 4.dp))
            }
        }

        if (isAdmin) {
            item {
                FinancasCard(Modifier.fillMaxWidth()) {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(Modifier.weight(1f)) {
                                Text("Perfis da família", color = TextPrimaryColor, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                                Text("Crie credenciais, desative/apague perfis e controle a visibilidade.", color = TextMutedColor, fontSize = 11.sp)
                            }
                            PrimaryButton("Novo perfil", onClick = {
                                newName = ""; newUsername = ""; newPassword = ""; newConfirm = ""
                                dialogError = null
                                showCreate = true
                            })
                        }
                        profiles.forEach { item ->
                            val isOwn = item.id == profile?.id
                            val vis = allVisibility[item.id] ?: FamilyVisibility()
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .background(SurfaceDark, RoundedCornerShape(12.dp))
                                    .padding(12.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                Text(item.name, color = TextPrimaryColor, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                                Text(
                                    "@${item.username.ifBlank { "—" }} · ${if (item.isAdmin) "Admin" else "Membro"} · ${
                                        when {
                                            item.deleted -> "Apagado"
                                            item.active -> "Ativo"
                                            else -> "Desativado"
                                        }
                                    }${if (isOwn) " · Você" else ""}",
                                    color = TextMutedColor,
                                    fontSize = 11.sp
                                )
                                if (!item.deleted && !item.isAdmin) {
                                    Text(
                                        "Visibilidade: ${visibilitySummary(ROLE_MEMBER, item.id, vis, profiles)}",
                                        color = TextMutedColor,
                                        fontSize = 11.sp
                                    )
                                }
                                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        if (!item.deleted) {
                                            SmallAction("Renomear") {
                                                renameTarget = item; renameValue = item.name; dialogError = null
                                            }
                                        }
                                        if (isOwn && item.isAdmin && !item.deleted) {
                                            SmallAction("Alterar credenciais") {
                                                adminFamilyName = session.familyName
                                                adminName = profile?.name ?: ""
                                                adminUsername = profile?.username ?: ""
                                                adminCurrentPassword = ""
                                                adminNewPassword = ""
                                                adminConfirmPassword = ""
                                                dialogError = null
                                                adminCredsOpen = true
                                            }
                                        }
                                        if (!isOwn && !item.isAdmin && !item.deleted) {
                                            SmallAction("Credenciais") {
                                                reissueTarget = item; reissueName = item.name; reissueUsername = ""; reissuePassword = ""; reissueConfirm = ""
                                                dialogError = null
                                            }
                                            SmallAction("Visibilidade") {
                                                visibilityTarget = item
                                                visMode = vis.mode
                                                visSelected = vis.profileIds.filterValues { it }.keys
                                                dialogError = null
                                            }
                                        }
                                    }
                                    if (!isOwn && !item.isAdmin && !item.deleted) {
                                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                            SmallAction(if (item.active) "Desativar" else "Reativar") {
                                                if (item.active) {
                                                    toggleTarget = item to false
                                                } else {
                                                    busy = true
                                                    viewModel.setProfileActive(item.id, true) { err ->
                                                        busy = false
                                                        if (err != null) error = err else { error = null; message = "Perfil \"${item.name}\" reativado." }
                                                    }
                                                }
                                            }
                                            SmallAction("Apagar") { deleteTarget = item }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        } else {
            item {
                FinancasCard(Modifier.fillMaxWidth()) {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("Perfis visíveis", color = TextPrimaryColor, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        visibleProfiles.forEach { p ->
                            Text(
                                "${p.name}${if (p.isAdmin) " (admin)" else ""}${if (p.id == profile?.id) " (eu)" else ""}",
                                color = TextMutedColor,
                                fontSize = 12.sp
                            )
                        }
                        Text(
                            "O administrador cria os perfis e define quem cada membro pode ver. Só pode editar/apagar as suas transações durante 1 hora; transferências só o administrador.",
                            color = TextMutedColor,
                            fontSize = 11.sp
                        )
                    }
                }
            }
        }

        item {
            FinancasCard(Modifier.fillMaxWidth()) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Backup dos dados", color = TextPrimaryColor, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    Text(
                        if (isAdmin) "Exporte ou importe um backup JSON de toda a família; a importação atribui os registos ao seu perfil."
                        else "Exporte um backup JSON dos registos visíveis para o seu perfil.",
                        color = TextMutedColor,
                        fontSize = 12.sp
                    )
                    PrimaryButton(
                        text = "Exportar dados (JSON)",
                        onClick = {
                            error = null
                            message = null
                            viewModel.exportBackup { json, err ->
                                if (err != null) {
                                    error = err
                                } else if (json != null) {
                                    pendingExport = json
                                    val name = "financas-mt-" + SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date()) + ".json"
                                    try {
                                        createDocLauncher.launch(name)
                                    } catch (e: Exception) {
                                        pendingExport = null
                                        error = "Não foi possível abrir o seletor de ficheiros."
                                    }
                                }
                            }
                        },
                        modifier = Modifier.fillMaxWidth()
                    )
                    if (isAdmin) {
                        PrimaryButton(
                            text = "Importar dados (JSON)",
                            onClick = {
                                error = null
                                message = null
                                try {
                                    openDocLauncher.launch(arrayOf("application/json", "text/plain", "*/*"))
                                } catch (e: Exception) {
                                    error = "Não foi possível abrir o seletor de ficheiros."
                                }
                            },
                            modifier = Modifier.fillMaxWidth()
                        )
                    }
                }
            }
        }

        if (isAdmin) {
            item {
                FinancasCard(Modifier.fillMaxWidth()) {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("Zona de perigo", color = ErrorRed, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        Text(
                            "Apaga permanentemente transações, carteiras, dívidas, objetivos, orçamentos e recorrências da família. Os perfis e credenciais mantêm-se.",
                            color = TextMutedColor,
                            fontSize = 12.sp
                        )
                        PrimaryButton(
                            text = "Apagar todos os dados",
                            onClick = { resetText = ""; dialogError = null; resetOpen = true },
                            modifier = Modifier.fillMaxWidth(),
                            color = ErrorButton
                        )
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
                        Text(it, color = if (it.contains("Não foi possível")) ErrorRed else SuccessGreen, fontSize = 12.sp)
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
                                    color = SuccessButton,
                                    contentColor = OnSuccessButton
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
                    updateState.needsInstallPermission?.let { needs ->
                        if (needs) {
                            Text(
                                "Se o sistema pedir, autorize \"Instalar apps desconhecidas\" para a Finanças MT e volte a tocar em Instalar APK.",
                                color = WarningYellow,
                                fontSize = 12.sp
                            )
                        }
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
                color = ErrorButton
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

    if (showCreate) {
        FormDialog(
            title = "Novo perfil",
            onDismiss = { showCreate = false },
            confirmLabel = if (busy) "A criar..." else "Criar perfil",
            confirmEnabled = !busy && newName.isNotBlank() && newUsername.isNotBlank() && newPassword.length >= 6 && newPassword == newConfirm,
            onConfirm = {
                busy = true
                dialogError = null
                viewModel.createProfile(newName, newUsername, newPassword, newConfirm) { err ->
                    busy = false
                    if (err != null) {
                        dialogError = err
                    } else {
                        showCreate = false
                        error = null
                        message = "Perfil criado. Já pode entrar com o novo utilizador."
                    }
                }
            }
        ) {
            LabeledField("Nome do perfil", newName, { newName = it })
            LabeledField("Nome de utilizador", newUsername, { newUsername = it }, keyboardType = KeyboardType.Ascii)
            LabeledField("Palavra-passe inicial", newPassword, { newPassword = it }, keyboardType = KeyboardType.Password)
            LabeledField("Confirmar palavra-passe", newConfirm, { newConfirm = it }, keyboardType = KeyboardType.Password)
            dialogError?.let { Text(it, color = ErrorRed, fontSize = 12.sp) }
        }
    }

    renameTarget?.let { target ->
        FormDialog(
            title = "Renomear perfil",
            onDismiss = { renameTarget = null },
            confirmLabel = if (busy) "A guardar..." else "Guardar",
            confirmEnabled = !busy && renameValue.trim().length >= 2,
            onConfirm = {
                busy = true
                dialogError = null
                viewModel.renameProfile(target.id, renameValue) { err ->
                    busy = false
                    if (err != null) {
                        dialogError = err
                    } else {
                        renameTarget = null
                        error = null
                    }
                }
            }
        ) {
            LabeledField("Nome do perfil", renameValue, { renameValue = it })
            dialogError?.let { Text(it, color = ErrorRed, fontSize = 12.sp) }
        }
    }

    reissueTarget?.let { target ->
        FormDialog(
            title = "Reemitir credenciais",
            onDismiss = { reissueTarget = null },
            confirmLabel = if (busy) "A reemitir..." else "Reemitir credenciais",
            confirmEnabled = !busy && reissueName.trim().length >= 2 &&
                reissueUsername.isNotBlank() && reissuePassword.length >= 6 &&
                reissuePassword == reissueConfirm,
            onConfirm = {
                busy = true
                dialogError = null
                viewModel.reissueCredentials(target.id, reissueName, reissueUsername, reissuePassword, reissueConfirm) { err ->
                    busy = false
                    if (err != null) {
                        dialogError = err
                    } else {
                        message = "Credenciais reemitidas para \"$reissueName\". O utilizador antigo deixa de ter acesso."
                        error = null
                        reissueTarget = null
                    }
                }
            }
        ) {
            Text(
                "Novas credenciais para \"${target.name}\". O utilizador antigo (@${target.username}) deixa de ter acesso; escolha um nome de utilizador diferente.",
                color = TextMutedColor,
                fontSize = 11.sp
            )
            LabeledField("Nome do perfil", reissueName, { reissueName = it })
            LabeledField("Novo nome de utilizador", reissueUsername, { reissueUsername = it }, keyboardType = KeyboardType.Ascii)
            LabeledField("Nova palavra-passe", reissuePassword, { reissuePassword = it }, keyboardType = KeyboardType.Password)
            LabeledField("Confirmar palavra-passe", reissueConfirm, { reissueConfirm = it }, keyboardType = KeyboardType.Password)
            dialogError?.let { Text(it, color = ErrorRed, fontSize = 12.sp) }
        }
    }

    toggleTarget?.let { (target, active) ->
        ConfirmDialog(
            title = if (active) "Reativar perfil" else "Desativar perfil",
            text = if (active) "Reativar o acesso de \"${target.name}\"?" else "Desativar o perfil \"${target.name}\"? O acesso deste utilizador fica bloqueado.",
            confirmLabel = if (active) "Reativar" else "Desativar",
            onConfirm = {
                busy = true
                viewModel.setProfileActive(target.id, active) { err ->
                    busy = false
                    toggleTarget = null
                    if (err != null) error = err else {
                        error = null
                        message = if (active) "Perfil \"${target.name}\" reativado." else "Perfil \"${target.name}\" desativado."
                    }
                }
            },
            onDismiss = { toggleTarget = null }
        )
    }

    deleteTarget?.let { target ->
        ConfirmDialog(
            title = "Apagar perfil",
            text = "Apagar o perfil \"${target.name}\"? O acesso é bloqueado e o histórico mantém-se atribuído a este perfil.",
            confirmLabel = "Apagar",
            onConfirm = {
                busy = true
                viewModel.deleteProfile(target.id) { err ->
                    busy = false
                    deleteTarget = null
                    if (err != null) error = err else {
                        error = null
                        message = "Perfil \"${target.name}\" apagado."
                    }
                }
            },
            onDismiss = { deleteTarget = null }
        )
    }

    visibilityTarget?.let { target ->
        val candidates = profiles.filter { it.id != target.id && !it.deleted }
        FormDialog(
            title = "Visibilidade de ${target.name}",
            onDismiss = { visibilityTarget = null },
            confirmLabel = if (busy) "A guardar..." else "Guardar",
            confirmEnabled = !busy,
            onConfirm = {
                busy = true
                dialogError = null
                viewModel.setProfileVisibility(target.id, visMode, visSelected.toList()) { err ->
                    busy = false
                    if (err != null) {
                        dialogError = err
                    } else {
                        visibilityTarget = null
                        error = null
                        message = "Visibilidade de \"${target.name}\" atualizada."
                    }
                }
            }
        ) {
            DropdownField(
                label = "Quem este perfil pode ver",
                options = listOf("restricted", "all"),
                selected = visMode,
                optionLabel = { if (it == "all") "Toda a família" else "Apenas perfis selecionados" },
                onSelect = { visMode = it }
            )
            if (visMode == "restricted") {
                candidates.forEach { candidate ->
                    val checked = visSelected.contains(candidate.id)
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable {
                                visSelected = if (checked) visSelected - candidate.id else visSelected + candidate.id
                            }
                            .padding(vertical = 4.dp)
                    ) {
                        Text(if (checked) "☑" else "☐", color = PrimaryPurple, fontSize = 16.sp)
                        Spacer(Modifier.width(8.dp))
                        Text(
                            candidate.name + if (candidate.isAdmin) " (admin)" else "",
                            color = TextPrimaryColor,
                            fontSize = 13.sp
                        )
                    }
                }
            }
            Text(
                "Os registos do próprio perfil são sempre visíveis. O administrador vê toda a família.",
                color = TextMutedColor,
                fontSize = 11.sp
            )
            dialogError?.let { Text(it, color = ErrorRed, fontSize = 12.sp) }
        }
    }

    if (adminCredsOpen) {
        FormDialog(
            title = "Credenciais do administrador",
            onDismiss = { adminCredsOpen = false },
            confirmLabel = if (busy) "A guardar..." else "Guardar alterações",
            confirmEnabled = !busy && adminFamilyName.trim().length >= 2 &&
                adminName.trim().length >= 2 && adminUsername.isNotBlank() &&
                adminCurrentPassword.isNotBlank() &&
                (adminNewPassword.isBlank() || (adminNewPassword.length >= 6 && adminNewPassword == adminConfirmPassword)),
            onConfirm = {
                busy = true
                dialogError = null
                viewModel.updateAdminCredentials(
                    adminFamilyName,
                    adminName,
                    adminUsername,
                    adminCurrentPassword,
                    adminNewPassword,
                    adminConfirmPassword
                ) { err ->
                    busy = false
                    if (err != null) {
                        dialogError = err
                    } else {
                        adminCredsOpen = false
                        error = null
                        message = "Credenciais do administrador atualizadas. Use os novos dados no próximo início de sessão."
                    }
                }
            }
        ) {
            Text(
                "Atualize o nome da família, o nome do perfil, o utilizador ou a palavra-passe. Se alterar o nome de utilizador, o nome antigo fica reservado no Firebase Auth e não pode ser reutilizado.",
                color = TextMutedColor,
                fontSize = 11.sp
            )
            LabeledField("Nome da família", adminFamilyName, { adminFamilyName = it })
            LabeledField("Nome do administrador", adminName, { adminName = it })
            LabeledField("Nome de utilizador", adminUsername, { adminUsername = it }, keyboardType = KeyboardType.Ascii)
            LabeledField("Palavra-passe atual", adminCurrentPassword, { adminCurrentPassword = it }, keyboardType = KeyboardType.Password)
            LabeledField("Nova palavra-passe (opcional)", adminNewPassword, { adminNewPassword = it }, keyboardType = KeyboardType.Password)
            LabeledField("Confirmar nova palavra-passe", adminConfirmPassword, { adminConfirmPassword = it }, keyboardType = KeyboardType.Password)
            dialogError?.let { Text(it, color = ErrorRed, fontSize = 12.sp) }
        }
    }

    if (resetOpen) {
        FormDialog(
            title = "Confirmar eliminação",
            onDismiss = { resetOpen = false },
            confirmLabel = if (busy) "A apagar..." else "Confirmar e apagar",
            confirmEnabled = !busy && resetText == "APAGAR",
            onConfirm = {
                busy = true
                dialogError = null
                viewModel.resetAllData { err ->
                    busy = false
                    if (err != null) {
                        dialogError = err
                    } else {
                        resetOpen = false
                        error = null
                        message = "Todos os dados financeiros da família foram apagados."
                    }
                }
            }
        ) {
            Text(
                "Esta ação é irreversível. Escreva APAGAR para limpar todos os dados financeiros da família.",
                color = TextMutedColor,
                fontSize = 12.sp
            )
            LabeledField("Escreva APAGAR", resetText, { resetText = it })
            dialogError?.let { Text(it, color = ErrorRed, fontSize = 12.sp) }
        }
    }
}

@Composable
private fun SmallAction(label: String, onClick: () -> Unit) {
    Text(
        label,
        color = PrimaryPurple,
        fontSize = 11.sp,
        fontWeight = FontWeight.SemiBold,
        modifier = Modifier
            .background(PrimaryPurple.copy(alpha = 0.12f), RoundedCornerShape(8.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 8.dp, vertical = 5.dp)
    )
}
