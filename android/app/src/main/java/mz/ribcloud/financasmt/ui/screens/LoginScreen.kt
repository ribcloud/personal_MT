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
    var mode by remember { mutableStateOf("login") }
    var familyName by remember { mutableStateOf("") }
    var name by remember { mutableStateOf("") }
    var username by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var confirm by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    var message by remember { mutableStateOf<String?>(null) }
    var loading by remember { mutableStateOf(false) }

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
                    text = if (mode == "setup") "Criar família" else "Finanças MT",
                    color = PrimaryPurple,
                    fontSize = 28.sp,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.fillMaxWidth(),
                    textAlign = TextAlign.Center
                )
                Text(
                    text = when (mode) {
                        "setup" -> "Crie a conta de administrador que vai gerir perfis, carteiras e visibilidade."
                        else -> "Entre com o nome de utilizador e a palavra-passe atribuídos pelo administrador da família."
                    },
                    color = TextMutedColor,
                    fontSize = 13.sp,
                    modifier = Modifier.fillMaxWidth(),
                    textAlign = TextAlign.Center
                )
                Spacer(Modifier.height(4.dp))

                androidx.compose.material3.TextButton(
                    enabled = !loading,
                    onClick = {
                        mode = if (mode == "login") "setup" else "login"
                        error = null
                        message = null
                        password = ""
                        confirm = ""
                        viewModel.clearAccessError()
                    }
                ) {
                    Text(if (mode == "login") "Criar família" else "Já tenho conta · Entrar")
                }
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    (error ?: accessError)?.let {
                        Text(it, color = ErrorRed, fontSize = 13.sp)
                    }
                    message?.let { Text(it, color = SuccessGreen, fontSize = 13.sp) }

                    if (mode == "setup") {
                        LabeledField("Nome da família", familyName, { familyName = it })
                        LabeledField("O seu nome (administrador)", name, { name = it })
                    }
                    LabeledField(
                        if (mode == "login") "Utilizador ou e-mail" else "Nome de utilizador",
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

                    if (mode == "login") {
                        androidx.compose.material3.TextButton(enabled = !loading, onClick = {
                            error = null
                            message = null
                            val email = username.trim()
                            if (!android.util.Patterns.EMAIL_ADDRESS.matcher(email).matches() ||
                                email.endsWith("@familia.financasmt.app", true)) {
                                message = "Indique acima o e-mail já confirmado em Conta. Sem e-mail, um membro pode pedir novas credenciais ao administrador."
                            } else {
                                loading = true
                                com.google.firebase.auth.FirebaseAuth.getInstance().sendPasswordResetEmail(email).addOnCompleteListener {
                                    loading = false
                                    if (it.isSuccessful) message = "Se a conta existir, receberá um link por e-mail."
                                    else error = "Não foi possível processar o pedido. Tente mais tarde."
                                }
                            }
                        }) { Text("Esqueci a palavra-passe") }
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
                                if (password.length < 8) {
                                    error = "A palavra-passe deve ter pelo menos 8 caracteres."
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
                        "Cada família tem os seus dados. O administrador cria os perfis dos restantes membros.",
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
