package mz.ribcloud.financasmt.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.google.firebase.auth.FirebaseAuthException
import com.google.firebase.auth.FirebaseUser
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import mz.ribcloud.financasmt.BuildConfig
import mz.ribcloud.financasmt.data.auth.AuthRepository
import mz.ribcloud.financasmt.data.sync.SyncManager
import mz.ribcloud.financasmt.update.UpdateInfo
import mz.ribcloud.financasmt.update.UpdateRepository
import java.io.File

data class UpdateUiState(
    val checking: Boolean = false,
    val info: UpdateInfo? = null,
    val currentVersion: String = "${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})",
    val downloading: Boolean = false,
    val progress: Int? = null,
    val error: String? = null,
    val message: String? = null,
    val apkFile: File? = null,
    val needsInstallPermission: Boolean = false
)

class AppViewModel(application: Application) : AndroidViewModel(application) {
    private val authRepo = AuthRepository()
    private val app = application

    val user: StateFlow<FirebaseUser?> = authRepo.userFlow.stateIn(
        viewModelScope,
        SharingStarted.Eagerly,
        authRepo.currentUser
    )
    val projection = SyncManager.projection
    val syncStatus = SyncManager.status

    private val _updateState = MutableStateFlow(UpdateUiState())
    val updateState: StateFlow<UpdateUiState> = _updateState.asStateFlow()

    @Volatile
    private var autoCheckDone = false

    init {
        viewModelScope.launch {
            authRepo.userFlow.collect { user ->
                if (user != null) SyncManager.start(user.uid) else SyncManager.stop()
            }
        }
    }

    fun signIn(email: String, password: String, onResult: (String?) -> Unit) {
        viewModelScope.launch {
            try {
                authRepo.signIn(email, password)
                onResult(null)
            } catch (e: Exception) {
                onResult(authErrorMessage(e))
            }
        }
    }

    fun signUp(name: String, email: String, password: String, confirm: String, onResult: (String?) -> Unit) {
        viewModelScope.launch {
            if (name.trim().length < 2) {
                onResult("Indique o seu nome.")
                return@launch
            }
            if (password.length < 6) {
                onResult("A palavra-passe deve ter pelo menos 6 caracteres.")
                return@launch
            }
            if (password != confirm) {
                onResult("As palavras-passe não coincidem.")
                return@launch
            }
            try {
                authRepo.signUp(name, email, password)
                onResult(null)
            } catch (e: Exception) {
                onResult(authErrorMessage(e))
            }
        }
    }

    fun sendReset(email: String, onResult: (String?) -> Unit) {
        viewModelScope.launch {
            try {
                authRepo.sendPasswordReset(email)
                onResult(null)
            } catch (e: Exception) {
                onResult(authErrorMessage(e))
            }
        }
    }

    fun signOut() {
        authRepo.signOut()
    }

    fun checkForUpdates(manual: Boolean = false) {
        viewModelScope.launch {
            _updateState.update { it.copy(checking = true, error = null, message = null) }
            val info = UpdateRepository.fetchLatest()
            if (info == null) {
                _updateState.update {
                    it.copy(
                        checking = false,
                        message = if (manual) "Não foi possível verificar atualizações agora. Verifique a internet." else null
                    )
                }
                return@launch
            }
            if (!UpdateRepository.isNewer(info)) {
                _updateState.update {
                    it.copy(
                        checking = false,
                        message = if (manual) "A app já está atualizada (${BuildConfig.VERSION_NAME})." else null
                    )
                }
                return@launch
            }
            _updateState.update { it.copy(checking = false, info = info) }
        }
    }

    fun checkForUpdatesOnStartIfNeeded() {
        if (autoCheckDone) return
        autoCheckDone = true
        checkForUpdates(manual = false)
    }

    fun downloadAndInstall() {
        val info = _updateState.value.info ?: return
        viewModelScope.launch {
            _updateState.update { it.copy(downloading = true, progress = 0, error = null, needsInstallPermission = false) }
            try {
                val file = UpdateRepository.downloadApk(app, info) { percent ->
                    _updateState.update { it.copy(progress = percent) }
                }
                _updateState.update { it.copy(downloading = false, progress = null, apkFile = file) }
                if (!UpdateRepository.canInstallPackages(app)) {
                    _updateState.update {
                        it.copy(
                            needsInstallPermission = true,
                            message = "Autorize a instalação de apps desconhecidas para a Finanças MT e toque em Instalar."
                        )
                    }
                    UpdateRepository.openInstallPermissionSettings(app)
                } else {
                    UpdateRepository.installApk(app, file)
                }
            } catch (e: Exception) {
                _updateState.update {
                    it.copy(
                        downloading = false,
                        progress = null,
                        error = e.message ?: "Falha ao descarregar a atualização."
                    )
                }
            }
        }
    }

    fun installDownloaded() {
        val file = _updateState.value.apkFile ?: return
        if (!UpdateRepository.canInstallPackages(app)) {
            _updateState.update { it.copy(needsInstallPermission = true) }
            UpdateRepository.openInstallPermissionSettings(app)
        } else {
            UpdateRepository.installApk(app, file)
        }
    }

    fun dismissUpdateDialog() {
        _updateState.update { if (it.info?.mandatory == true) it else it.copy(info = null, error = null) }
    }

    fun clearUpdateMessages() {
        _updateState.update { it.copy(message = null, error = null) }
    }

    private fun authErrorMessage(error: Exception): String {
        val code = (error as? FirebaseAuthException)?.errorCode ?: ""
        return when (code) {
            "ERROR_INVALID_API_KEY" -> "A configuração do Firebase está incompleta."
            "ERROR_OPERATION_NOT_ALLOWED" -> "O início de sessão por e-mail não está ativo no Firebase."
            "ERROR_EMAIL_ALREADY_IN_USE" -> "Já existe uma conta com este e-mail. Experimente iniciar sessão."
            "ERROR_INVALID_EMAIL" -> "O endereço de e-mail não é válido."
            "ERROR_WEAK_PASSWORD" -> "A palavra-passe deve ter pelo menos 6 caracteres."
            "ERROR_USER_NOT_FOUND", "ERROR_WRONG_PASSWORD", "ERROR_INVALID_CREDENTIAL", "ERROR_INVALID_LOGIN_CREDENTIALS" ->
                "E-mail ou palavra-passe incorretos."
            "ERROR_TOO_MANY_REQUESTS" -> "Demasiadas tentativas. Aguarde alguns minutos."
            "ERROR_NETWORK_REQUEST_FAILED", "ERROR_NETWORK_ERROR" -> "Falha de rede. Verifique a ligação à Internet."
            else -> error.message ?: "Não foi possível concluir a operação."
        }
    }
}
