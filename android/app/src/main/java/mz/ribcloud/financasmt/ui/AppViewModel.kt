package mz.ribcloud.financasmt.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.google.firebase.auth.FirebaseUser
import com.google.firebase.database.DataSnapshot
import com.google.firebase.database.DatabaseError
import com.google.firebase.database.DatabaseReference
import com.google.firebase.database.FirebaseDatabase
import com.google.firebase.database.ValueEventListener
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import mz.ribcloud.financasmt.BuildConfig
import mz.ribcloud.financasmt.data.auth.AuthRepository
import mz.ribcloud.financasmt.data.auth.familyErrorMessage
import mz.ribcloud.financasmt.data.family.FamilyProfile
import mz.ribcloud.financasmt.data.family.FamilyVisibility
import mz.ribcloud.financasmt.data.family.ROLE_ADMIN
import mz.ribcloud.financasmt.data.family.ROLE_MEMBER
import mz.ribcloud.financasmt.data.family.parseFamilyName
import mz.ribcloud.financasmt.data.family.parseFamilyProfiles
import mz.ribcloud.financasmt.data.family.parseFamilyVisibility
import mz.ribcloud.financasmt.data.family.resolveAllowedActorIds
import mz.ribcloud.financasmt.data.family.validatePassword
import mz.ribcloud.financasmt.data.repo.Commands
import mz.ribcloud.financasmt.data.sync.SyncManager
import mz.ribcloud.financasmt.update.UpdateInfo
import mz.ribcloud.financasmt.update.UpdateRepository
import java.io.File

data class FamilyUiState(
    val authResolved: Boolean = false,
    val firebaseUser: FirebaseUser? = null,
    val loadingFamily: Boolean = false,
    val uid: String? = null,
    val familyId: String? = null,
    val familyName: String = "Família",
    val profile: FamilyProfile? = null,
    val profiles: List<FamilyProfile> = emptyList(),
    val visibility: FamilyVisibility = FamilyVisibility(),
    val isAdmin: Boolean = false,
    val allowedActorProfileIds: List<String> = emptyList(),
    val sessionReady: Boolean = false
)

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
    private val authRepo = AuthRepository(application)
    private val app = application

    val user: StateFlow<FirebaseUser?> = authRepo.userFlow.stateIn(
        viewModelScope,
        SharingStarted.Eagerly,
        authRepo.currentUser
    )
    val projection = SyncManager.projection
    val syncStatus = SyncManager.status

    private val _session = MutableStateFlow(FamilyUiState())
    val session: StateFlow<FamilyUiState> = _session.asStateFlow()

    private val _accessError = MutableStateFlow<String?>(null)
    val accessError: StateFlow<String?> = _accessError.asStateFlow()

    private val _updateState = MutableStateFlow(UpdateUiState())
    val updateState: StateFlow<UpdateUiState> = _updateState.asStateFlow()

    @Volatile
    private var autoCheckDone = false

    @Volatile
    private var recurringAutomationRunning = false

    fun processDueRecurringAutomations() {
        if (recurringAutomationRunning) return
        recurringAutomationRunning = true
        viewModelScope.launch {
            try {
                Commands.runDueRecurringAutoLaunch()
            } catch (_: Exception) {
            } finally {
                recurringAutomationRunning = false
            }
        }
    }

    // Family watcher state
    private var watchUid: String? = null
    private var userIndexRef: DatabaseReference? = null
    private var userIndexListener: ValueEventListener? = null
    private var profilesRef: DatabaseReference? = null
    private var profilesListener: ValueEventListener? = null
    private var metaRef: DatabaseReference? = null
    private var metaListener: ValueEventListener? = null
    private var visibilityRef: DatabaseReference? = null
    private var visibilityListener: ValueEventListener? = null
    private var watchedProfileId: String? = null
    private var indexFamilyId: String? = null
    private var indexProfileId: String? = null
    private var indexRole: String = ROLE_MEMBER
    private var profilesLoaded = false
    private var profiles: List<FamilyProfile> = emptyList()
    private var metaLoaded = false
    private var familyName: String = "Família"
    private var visibilityLoaded = false
    private var visibility: FamilyVisibility = FamilyVisibility()

    init {
        viewModelScope.launch {
            authRepo.userFlow.collect { user -> handleAuthUser(user) }
        }
    }

    private fun handleAuthUser(user: FirebaseUser?) {
        if (user == null) {
            detachFamilyWatchers()
            SyncManager.clearSession()
            _session.value = FamilyUiState(authResolved = true, firebaseUser = null)
            return
        }
        if (watchUid == user.uid) return
        detachFamilyWatchers()
        SyncManager.clearSession()
        watchUid = user.uid
        _accessError.value = null
        profilesLoaded = false
        profiles = emptyList()
        metaLoaded = false
        familyName = "Família"
        visibilityLoaded = false
        visibility = FamilyVisibility()
        indexFamilyId = null
        indexProfileId = null
        indexRole = ROLE_MEMBER
        watchedProfileId = null
        _session.value = FamilyUiState(
            authResolved = true,
            firebaseUser = user,
            loadingFamily = true,
            uid = user.uid
        )

        val uid = user.uid
        val database = FirebaseDatabase.getInstance()
        val ref = database.getReference("userIndex").child(uid)
        val listener = object : ValueEventListener {
            override fun onDataChange(snapshot: DataSnapshot) {
                if (watchUid != uid) return
                val raw = snapshot.value as? Map<*, *>
                val active = raw?.get("active") == true
                val familyId = raw?.get("familyId") as? String
                val profileId = raw?.get("profileId") as? String
                if (raw == null || !active || familyId.isNullOrBlank() || !familyId.matches(Regex("[A-Za-z0-9_-]+")) || profileId.isNullOrBlank()) {
                    denyAccess("A sua conta não tem acesso ativo à família. Contacte o administrador.")
                    return
                }
                val role = if (raw["role"] == ROLE_ADMIN) ROLE_ADMIN else ROLE_MEMBER
                val familyChanged = indexFamilyId != familyId
                indexFamilyId = familyId
                indexProfileId = profileId
                indexRole = role
                if (familyChanged || watchedProfileId != profileId) {
                    attachProfileListeners(uid, familyId, profileId)
                }
                recomputeSession()
            }

            override fun onCancelled(error: DatabaseError) {
                if (watchUid == uid) {
                    denyAccess("Não foi possível validar o seu acesso à família.")
                }
            }
        }
        ref.addValueEventListener(listener)
        userIndexRef = ref
        userIndexListener = listener
    }

    private fun attachProfileListeners(uid: String, familyId: String, profileId: String) {
        detachProfileListeners()
        watchedProfileId = profileId
        profilesLoaded = false
        metaLoaded = false
        visibilityLoaded = false
        profiles = emptyList()
        familyName = "Família"
        visibility = FamilyVisibility()
        val database = FirebaseDatabase.getInstance()

        val familyRef = database.getReference("families").child(familyId)

        val pRef = familyRef.child("profiles")
        val pListener = object : ValueEventListener {
            override fun onDataChange(snapshot: DataSnapshot) {
                if (watchUid != uid || watchedProfileId != profileId) return
                profiles = parseFamilyProfiles(snapshot.value)
                profilesLoaded = true
                recomputeSession()
            }

            override fun onCancelled(error: DatabaseError) {
                if (watchUid == uid) denyAccess("Não foi possível carregar os perfis da família.")
            }
        }
        pRef.addValueEventListener(pListener)
        profilesRef = pRef
        profilesListener = pListener

        val mRef = familyRef.child("meta")
        val mListener = object : ValueEventListener {
            override fun onDataChange(snapshot: DataSnapshot) {
                if (watchUid != uid || watchedProfileId != profileId) return
                familyName = parseFamilyName(snapshot.value)
                metaLoaded = true
                recomputeSession()
            }

            override fun onCancelled(error: DatabaseError) {
                if (watchUid == uid) denyAccess("Não foi possível carregar os dados da família.")
            }
        }
        mRef.addValueEventListener(mListener)
        metaRef = mRef
        metaListener = mListener

        val vRef = familyRef.child("visibility").child(profileId)
        val vListener = object : ValueEventListener {
            override fun onDataChange(snapshot: DataSnapshot) {
                if (watchUid != uid || watchedProfileId != profileId) return
                visibility = parseFamilyVisibility(snapshot.value)
                visibilityLoaded = true
                recomputeSession()
            }

            override fun onCancelled(error: DatabaseError) {
                if (watchUid == uid) denyAccess("Não foi possível carregar as regras de visibilidade.")
            }
        }
        vRef.addValueEventListener(vListener)
        visibilityRef = vRef
        visibilityListener = vListener
    }

    private fun recomputeSession() {
        val uid = watchUid ?: return
        val familyId = indexFamilyId ?: return
        val profileId = indexProfileId ?: return
        if (!profilesLoaded || !metaLoaded || !visibilityLoaded) {
            _session.update {
                it.copy(loadingFamily = true, uid = uid, familyId = familyId, sessionReady = false)
            }
            return
        }
        val profile = profiles.find { it.id == profileId }
        if (profile == null || !profile.active || profile.deleted) {
            denyAccess("O seu perfil foi desativado ou removido. Contacte o administrador.")
            return
        }
        val role = if (profile.isAdmin || indexRole == ROLE_ADMIN) ROLE_ADMIN else ROLE_MEMBER
        val allowed = if (role == ROLE_ADMIN) {
            profiles.map { it.id }
        } else {
            resolveAllowedActorIds(
                role = ROLE_MEMBER,
                viewerProfileId = profileId,
                visibility = visibility,
                allProfileIds = profiles.filter { !it.deleted }.map { it.id }
            )
        }
        _session.value = FamilyUiState(
            authResolved = true,
            firebaseUser = _session.value.firebaseUser,
            loadingFamily = false,
            uid = uid,
            familyId = familyId,
            familyName = familyName,
            profile = profile,
            profiles = profiles,
            visibility = visibility,
            isAdmin = role == ROLE_ADMIN,
            allowedActorProfileIds = allowed,
            sessionReady = true
        )
        SyncManager.setSession(uid, familyId, profileId, role, allowed)
    }

    private fun denyAccess(message: String) {
        _accessError.value = message
        detachFamilyWatchers()
        SyncManager.clearSession()
        _session.value = FamilyUiState(authResolved = true, firebaseUser = null, loadingFamily = false)
        authRepo.signOut()
    }

    private fun detachProfileListeners() {
        try {
            profilesListener?.let { profilesRef?.removeEventListener(it) }
            metaListener?.let { metaRef?.removeEventListener(it) }
            visibilityListener?.let { visibilityRef?.removeEventListener(it) }
        } catch (_: Exception) {
        }
        profilesListener = null
        metaListener = null
        visibilityListener = null
        profilesRef = null
        metaRef = null
        visibilityRef = null
        watchedProfileId = null
        profilesLoaded = false
        metaLoaded = false
        visibilityLoaded = false
    }

    private fun detachFamilyWatchers() {
        detachProfileListeners()
        try {
            userIndexListener?.let { userIndexRef?.removeEventListener(it) }
        } catch (_: Exception) {
        }
        userIndexListener = null
        userIndexRef = null
        watchUid = null
        indexFamilyId = null
        indexProfileId = null
        indexRole = ROLE_MEMBER
        profiles = emptyList()
        familyName = "Família"
        visibility = FamilyVisibility()
    }

    fun clearAccessError() {
        _accessError.value = null
    }

    // --- Autenticação / bootstrap ---

    fun signIn(username: String, password: String, onResult: (String?) -> Unit) {
        viewModelScope.launch {
            _accessError.value = null
            try {
                authRepo.signIn(username, password)
                onResult(null)
            } catch (e: Exception) {
                onResult(familyErrorMessage(e, "Utilizador ou palavra-passe incorretos."))
            }
        }
    }

    fun bootstrapFamily(
        familyName: String,
        name: String,
        username: String,
        password: String,
        confirm: String,
        onResult: (String?) -> Unit
    ) {
        viewModelScope.launch {
            validatePassword(password)?.let {
                onResult(it)
                return@launch
            }
            if (password != confirm) {
                onResult("As palavras-passe não coincidem.")
                return@launch
            }
            _accessError.value = null
            try {
                authRepo.bootstrapFamily(familyName, name, username, password)
                onResult(null)
            } catch (e: Exception) {
                onResult(familyErrorMessage(e))
            }
        }
    }

    fun signOut() {
        authRepo.signOut()
    }

    // --- Administração de perfis / visibilidade ---

    fun createProfile(
        name: String,
        username: String,
        password: String,
        confirm: String,
        onResult: (String?) -> Unit
    ) {
        viewModelScope.launch {
            validatePassword(password)?.let {
                onResult(it); return@launch
            }
            if (password != confirm) {
                onResult("As palavras-passe não coincidem."); return@launch
            }
            try {
                authRepo.createFamilyProfile(name, username, password)
                onResult(null)
            } catch (e: Exception) {
                onResult(familyErrorMessage(e))
            }
        }
    }

    fun renameProfile(profileId: String, name: String, onResult: (String?) -> Unit) {
        viewModelScope.launch {
            try {
                authRepo.renameFamilyProfile(profileId, name)
                onResult(null)
            } catch (e: Exception) {
                onResult(familyErrorMessage(e))
            }
        }
    }

    fun setProfileActive(profileId: String, active: Boolean, onResult: (String?) -> Unit) {
        viewModelScope.launch {
            try {
                authRepo.setFamilyProfileActive(profileId, active)
                onResult(null)
            } catch (e: Exception) {
                onResult(familyErrorMessage(e))
            }
        }
    }

    fun deleteProfile(profileId: String, onResult: (String?) -> Unit) {
        viewModelScope.launch {
            try {
                authRepo.deleteFamilyProfile(profileId)
                onResult(null)
            } catch (e: Exception) {
                onResult(familyErrorMessage(e))
            }
        }
    }

    fun reissueCredentials(
        profileId: String,
        name: String,
        username: String,
        password: String,
        confirm: String,
        onResult: (String?) -> Unit
    ) {
        viewModelScope.launch {
            validatePassword(password)?.let {
                onResult(it); return@launch
            }
            if (password != confirm) {
                onResult("As palavras-passe não coincidem."); return@launch
            }
            try {
                authRepo.reissueFamilyCredentials(profileId, name, username, password)
                onResult(null)
            } catch (e: Exception) {
                onResult(familyErrorMessage(e))
            }
        }
    }

    fun updateAdminCredentials(
        familyName: String,
        name: String,
        username: String,
        currentPassword: String,
        newPassword: String,
        confirm: String,
        onResult: (String?) -> Unit
    ) {
        viewModelScope.launch {
            if (newPassword.isNotEmpty()) {
                validatePassword(newPassword)?.let {
                    onResult(it); return@launch
                }
                if (newPassword != confirm) {
                    onResult("As palavras-passe não coincidem."); return@launch
                }
            }
            try {
                authRepo.updateAdminCredentials(familyName, name, username, currentPassword, newPassword)
                onResult(null)
            } catch (e: Exception) {
                onResult(familyErrorMessage(e))
            }
        }
    }

    fun setProfileVisibility(
        profileId: String,
        mode: String,
        selectedProfileIds: List<String>,
        onResult: (String?) -> Unit
    ) {
        viewModelScope.launch {
            try {
                authRepo.setProfileVisibility(profileId, mode, selectedProfileIds)
                onResult(null)
            } catch (e: Exception) {
                onResult(familyErrorMessage(e))
            }
        }
    }

    // --- Backup / reset (admin) ---

    fun exportBackup(onResult: (String?, String?) -> Unit) {
        viewModelScope.launch {
            try {
                onResult(Commands.buildExportJson(), null)
            } catch (e: Exception) {
                onResult(null, familyErrorMessage(e))
            }
        }
    }

    fun importBackup(raw: String, onResult: (Int?, String?) -> Unit) {
        viewModelScope.launch {
            if (!_session.value.isAdmin) {
                onResult(null, "Apenas o administrador pode importar dados.")
                return@launch
            }
            try {
                val count = Commands.importBackup(raw)
                onResult(count, null)
            } catch (e: Exception) {
                onResult(null, familyErrorMessage(e))
            }
        }
    }

    fun resetAllData(onResult: (String?) -> Unit) {
        viewModelScope.launch {
            if (!_session.value.isAdmin) {
                onResult("Apenas o administrador pode apagar os dados da família.")
                return@launch
            }
            try {
                Commands.resetAllData()
                onResult(null)
            } catch (e: Exception) {
                onResult(familyErrorMessage(e))
            }
        }
    }

    // --- Atualizações ---

    fun checkForUpdates(manual: Boolean = false) {
        if (BuildConfig.BUILD_TYPE == "staging") {
            if (manual) _updateState.update { it.copy(message = "Para atualizar, baixe o APK em personal-mt.store e abra o ficheiro no telemóvel.") }
            return
        }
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
                    UpdateRepository.installApk(app, file, info)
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
            val info = _updateState.value.info ?: return
            viewModelScope.launch {
                try {
                    UpdateRepository.installApk(app, file, info)
                } catch (e: Exception) {
                    _updateState.update { it.copy(error = e.message ?: "Atualização inválida.") }
                }
            }
        }
    }

    fun dismissUpdateDialog() {
        _updateState.update { if (it.info?.mandatory == true) it else it.copy(info = null, error = null) }
    }

    fun clearUpdateMessages() {
        _updateState.update { it.copy(message = null, error = null) }
    }
}
