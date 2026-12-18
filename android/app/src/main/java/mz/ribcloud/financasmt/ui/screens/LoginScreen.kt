package mz.ribcloud.financasmt.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import mz.ribcloud.financasmt.ui.AppViewModel
import mz.ribcloud.financasmt.ui.components.FinancasCard
import mz.ribcloud.financasmt.ui.components.LabeledField
import mz.ribcloud.financasmt.ui.components.PrimaryButton
import mz.ribcloud.financasmt.ui.theme.Background
import mz.ribcloud.financasmt.ui.theme.ErrorRed
import mz.ribcloud.financasmt.ui.theme.PrimaryPurple
import mz.ribcloud.financasmt.ui.theme.SuccessGreen
import mz.ribcloud.financasmt.ui.theme.TextMutedColor

@Composable
fun LoginScreen(viewModel: AppViewModel) {
    val accessError by viewModel.accessError.collectAsStateWithLifecycle()
    var mode by remember { mutableStateOf("checking") }
    var checkError by remember { mutableStateOf<String?>(null) }
    var familyName by remember { mutableStateOf("") }
    var name by remember { mutableStateOf("") }
    var username by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var confirm by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    var message by remember { mutableStateOf<String?>(null) }
    var loading by remember { mutableStateOf(false) }

    fun checkFamily() {
        mode = "checking"
        checkError = null
        viewModel.checkFamilyExists { exists, err ->
            if (err != null) {
                checkError = err
                mode = "error"
            } else {
                mode = if (exists == true) "login" else "setup"
            }
        }
    }

    LaunchedEffect(Unit) { checkFamily() }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Background)
            .imePadding()
            .verticalScroll(rememberScrollState())
            .padding(20.dp),
        contentAlignment = Alignment.Center
    ) {
        FinancasCard(modifier = Modifier.fillMaxWidth(), padding = 24) {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(
                    text = if (mode == "setup") "Configurar família" else "Finanças MT",
                    color = PrimaryPurple,
                    fontSize = 28.sp,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.fillMaxWidth(),
                    textAlign = TextAlign.Center
                )
                Text(
                    text = when (mode) {
                        "setup" -> "Ainda não existe nenhuma família. Crie a conta de administrador que vai gerir perfis, carteiras e visibilidade."
                        else -> "Entre com o nome de utilizador e a palavra-passe atribuídos pelo administrador da família."
                    },
                    color = TextMutedColor,
                    fontSize = 13.sp,
                    modifier = Modifier.fillMaxWidth(),
                    textAlign = TextAlign.Center
                )
                Spacer(Modifier.height(4.dp))

                if (mode == "checking") {
                    Text("A verificar a família...", color = TextMutedColor, fontSize = 13.sp)
                }

                if (mode == "error") {
                    Text(checkError ?: "Falha ao contactar o servidor.", color = ErrorRed, fontSize = 13.sp)
                    PrimaryButton(
                        text = "Tentar novamente",
                        onClick = { checkFamily() },
                        modifier = Modifier.fillMaxWidth()
                    )
                }

                if (mode == "login" || mode == "setup") {
                    (error ?: accessError)?.let {
                        Text(it, color = ErrorRed, fontSize = 13.sp)
                    }
                    message?.let { Text(it, color = SuccessGreen, fontSize = 13.sp) }

                    if (mode == "setup") {
                        LabeledField("Nome da família", familyName, { familyName = it })
                        LabeledField("O seu nome (administrador)", name, { name = it })
                    }
                    LabeledField(
                        "Nome de utilizador",
                        username,
                        { username = it },
                        keyboardType = KeyboardType.Ascii
                    )
                    if (mode == "setup") {
                        Text(
                            "Letras, números, ponto, hífen ou underscore (3 a 24 caracteres).",
                            color = TextMutedColor,
                            fontSize = 11.sp
                        )
                    }
                    LabeledField(
                        "Palavra-passe",
                        password,
                        { password = it },
                        keyboardType = KeyboardType.Password
                    )
                    if (mode == "setup") {
                        LabeledField(
                            "Confirmar palavra-passe",
                            confirm,
                            { confirm = it },
                            keyboardType = KeyboardType.Password
                        )
                    }

                    PrimaryButton(
                        text = when {
                            loading -> "A processar..."
                            mode == "setup" -> "Criar família e entrar"
                            else -> "Entrar"
                        },
                        onClick = {
                            if (loading) return@PrimaryButton
                            error = null
                            message = null
                            viewModel.clearAccessError()
                            if (mode == "setup") {
                                if (password.length < 6) {
                                    error = "A palavra-passe deve ter pelo menos 6 caracteres."
                                    return@PrimaryButton
                                }
                                if (password != confirm) {
                                    error = "As palavras-passe não coincidem."
                                    return@PrimaryButton
                                }
                                loading = true
                                viewModel.bootstrapFamily(familyName, name, username, password, confirm) { err ->
                                    loading = false
                                    if (err != null) {
                                        error = err
                                        viewModel.checkFamilyExists { exists, _ ->
                                            if (exists == true) mode = "login"
                                        }
                                    }
                                }
                            } else {
                                loading = true
                                viewModel.signIn(username, password) { err ->
                                    loading = false
                                    error = err
                                }
                            }
                        },
                        enabled = !loading && username.isNotBlank() && password.isNotBlank() &&
                            (mode != "setup" || (name.isNotBlank() && familyName.isNotBlank() && confirm.isNotBlank())),
                        modifier = Modifier.fillMaxWidth()
                    )

                    Text(
                        "O administrador cria os perfis e atribui utilizador e palavra-passe. Não há registo público nem recuperação por e-mail; se perder o acesso, o administrador reemite novas credenciais.",
                        color = TextMutedColor,
                        fontSize = 11.sp,
                        modifier = Modifier.fillMaxWidth(),
                        textAlign = TextAlign.Center
                    )
                }
            }
        }
    }
}
