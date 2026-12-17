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
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import mz.ribcloud.financasmt.ui.AppViewModel
import mz.ribcloud.financasmt.ui.components.FinancasCard
import mz.ribcloud.financasmt.ui.components.LabeledField
import mz.ribcloud.financasmt.ui.components.PrimaryButton
import mz.ribcloud.financasmt.ui.theme.Background
import mz.ribcloud.financasmt.ui.theme.ErrorRed
import mz.ribcloud.financasmt.ui.theme.PrimaryPurple
import mz.ribcloud.financasmt.ui.theme.SuccessGreen
import mz.ribcloud.financasmt.ui.theme.TextMutedColor
import mz.ribcloud.financasmt.ui.theme.TextPrimaryColor

@Composable
fun LoginScreen(viewModel: AppViewModel) {
    var mode by remember { mutableStateOf("login") }
    var name by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var confirm by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    var message by remember { mutableStateOf<String?>(null) }
    var loading by remember { mutableStateOf(false) }

    fun changeMode(next: String) {
        mode = next
        error = null
        message = null
        password = ""
        confirm = ""
    }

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
                    text = "Finanças MT",
                    color = PrimaryPurple,
                    fontSize = 28.sp,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.fillMaxWidth(),
                    textAlign = TextAlign.Center
                )
                Text(
                    text = when (mode) {
                        "login" -> "Entre para sincronizar os dados com a web"
                        "signup" -> "Cada pessoa deve ter a sua própria conta"
                        else -> "Enviaremos um link para o seu e-mail"
                    },
                    color = TextMutedColor,
                    fontSize = 13.sp,
                    modifier = Modifier.fillMaxWidth(),
                    textAlign = TextAlign.Center
                )
                Spacer(Modifier.height(4.dp))

                if (mode == "signup") {
                    LabeledField("Nome completo", name, { name = it })
                }
                LabeledField("E-mail", email, { email = it }, keyboardType = KeyboardType.Email)
                if (mode != "reset") {
                    LabeledField(
                        "Palavra-passe",
                        password,
                        { password = it },
                        keyboardType = KeyboardType.Password
                    )
                }
                if (mode == "signup") {
                    LabeledField(
                        "Confirmar palavra-passe",
                        confirm,
                        { confirm = it },
                        keyboardType = KeyboardType.Password
                    )
                }

                error?.let { Text(it, color = ErrorRed, fontSize = 13.sp) }
                message?.let { Text(it, color = SuccessGreen, fontSize = 13.sp) }

                PrimaryButton(
                    text = when {
                        loading -> "A processar..."
                        mode == "login" -> "Entrar"
                        mode == "signup" -> "Criar conta"
                        else -> "Enviar link de recuperação"
                    },
                    onClick = {
                        if (loading) return@PrimaryButton
                        error = null
                        message = null
                        loading = true
                        when (mode) {
                            "login" -> viewModel.signIn(email, password) { err ->
                                loading = false
                                error = err
                            }
                            "signup" -> viewModel.signUp(name, email, password, confirm) { err ->
                                loading = false
                                error = err
                            }
                            else -> viewModel.sendReset(email) { err ->
                                loading = false
                                error = err
                                if (err == null) message = "Se existir uma conta com este e-mail, receberá um link para redefinir a palavra-passe."
                            }
                        }
                    },
                    enabled = !loading && email.isNotBlank() && (mode == "reset" || password.isNotBlank()),
                    modifier = Modifier.fillMaxWidth()
                )

                if (mode == "login") {
                    TextButton(onClick = { changeMode("reset") }, modifier = Modifier.align(Alignment.CenterHorizontally)) {
                        Text("Esqueci-me da palavra-passe", color = PrimaryPurple, fontSize = 13.sp)
                    }
                    TextButton(onClick = { changeMode("signup") }, modifier = Modifier.align(Alignment.CenterHorizontally)) {
                        Text("Ainda não tem conta? Criar conta", color = TextMutedColor, fontSize = 13.sp)
                    }
                } else {
                    TextButton(onClick = { changeMode("login") }, modifier = Modifier.align(Alignment.CenterHorizontally)) {
                        Text(if (mode == "signup") "Já tenho conta" else "Voltar ao início de sessão", color = PrimaryPurple, fontSize = 13.sp)
                    }
                }

                Text(
                    text = "Ligação segura através do Firebase Auth. Os dados de cada conta são privados.",
                    color = TextMutedColor,
                    fontSize = 11.sp,
                    modifier = Modifier.fillMaxWidth(),
                    textAlign = TextAlign.Center
                )
            }
        }
    }
}
