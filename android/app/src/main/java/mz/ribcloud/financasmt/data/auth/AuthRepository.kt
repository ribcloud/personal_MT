package mz.ribcloud.financasmt.data.auth

import android.content.Context
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.EmailAuthProvider
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseAuthException
import com.google.firebase.auth.FirebaseUser
import com.google.firebase.auth.userProfileChangeRequest
import com.google.firebase.database.FirebaseDatabase
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.tasks.await
import mz.ribcloud.financasmt.data.family.FAMILY_ID
import mz.ribcloud.financasmt.data.family.normalizeUsername
import mz.ribcloud.financasmt.data.family.usernameToEmail
import mz.ribcloud.financasmt.data.family.validatePassword
import mz.ribcloud.financasmt.data.family.validateProfileName
import mz.ribcloud.financasmt.data.family.validateUsername
import java.util.UUID

fun familyErrorMessage(error: Throwable?, fallback: String = "Não foi possível concluir a operação. Tente novamente."): String {
    if (error == null) return fallback
    val code = (error as? FirebaseAuthException)?.errorCode.orEmpty()
    val message = error.message.orEmpty()
    return when {
        code == "ERROR_EMAIL_ALREADY_IN_USE" -> "Este nome de utilizador já está em uso. Escolha outro."
        code == "ERROR_WEAK_PASSWORD" -> "A palavra-passe deve ter pelo menos 6 caracteres."
        code == "ERROR_REQUIRES_RECENT_LOGIN" -> "Por segurança, termine sessão e volte a iniciar sessão antes de alterar as credenciais."
        code in setOf(
            "ERROR_INVALID_EMAIL", "ERROR_USER_NOT_FOUND", "ERROR_WRONG_PASSWORD",
            "ERROR_INVALID_CREDENTIAL", "ERROR_INVALID_LOGIN_CREDENTIALS"
        ) -> "Utilizador ou palavra-passe incorretos."
        code == "ERROR_TOO_MANY_REQUESTS" -> "Demasiadas tentativas. Aguarde alguns minutos e tente novamente."
        code in setOf("ERROR_NETWORK_REQUEST_FAILED", "ERROR_NETWORK_ERROR") ->
            "Falha de rede. Verifique a ligação à Internet."
        code == "ERROR_OPERATION_NOT_ALLOWED" ->
            "O início de sessão por utilizador não está ativo no Firebase."
        message.contains("Permission denied", ignoreCase = true) ||
            message.contains("PERMISSION_DENIED", ignoreCase = true) ->
            "Sem permissão para concluir esta operação. Apenas o administrador da família pode fazê-lo."
        message.contains("network", ignoreCase = true) ->
            "Falha de rede. Verifique a ligação à Internet."
        error is FirebaseAuthException -> fallback
        message.isNotBlank() -> message
        else -> fallback
    }
}

private fun Any?.asMap(): Map<*, *>? = this as? Map<*, *>

class AuthRepository(private val context: Context) {
    private val auth: FirebaseAuth get() = FirebaseAuth.getInstance()

    val currentUser: FirebaseUser? get() = auth.currentUser

    val userFlow: Flow<FirebaseUser?> = callbackFlow {
        val listener = FirebaseAuth.AuthStateListener { trySend(it.currentUser) }
        auth.addAuthStateListener(listener)
        awaitClose { auth.removeAuthStateListener(listener) }
    }

    suspend fun familyExists(): Boolean {
        return try {
            FirebaseDatabase.getInstance().getReference("system/family").get().await().exists()
        } catch (e: Exception) {
            throw Exception(familyErrorMessage(e))
        }
    }

    suspend fun signIn(username: String, password: String): FirebaseUser {
        val usernameError = validateUsername(username)
        if (usernameError != null) throw Exception(usernameError)
        if (password.isBlank()) throw Exception("Indique a palavra-passe.")
        return try {
            val result = auth.signInWithEmailAndPassword(usernameToEmail(username), password).await()
            result.user ?: throw Exception("Não foi possível iniciar sessão.")
        } catch (e: Exception) {
            throw Exception(familyErrorMessage(e, "Utilizador ou palavra-passe incorretos."))
        }
    }

    suspend fun bootstrapFamily(
        familyName: String,
        name: String,
        username: String,
        password: String
    ) {
        val trimmedFamily = familyName.trim()
        val trimmedName = name.trim()
        if (trimmedFamily.length < 2) throw Exception("Indique um nome para a família.")
        validateProfileName(trimmedName)?.let { throw Exception(it) }
        validateUsername(username)?.let { throw Exception(it) }
        validatePassword(password)?.let { throw Exception(it) }
        if (familyExists()) {
            throw Exception("Já existe uma família configurada. Entre com o seu utilizador.")
        }

        val normalized = normalizeUsername(username)
        val email = usernameToEmail(normalized)
        val now = System.currentTimeMillis()
        val profileId = UUID.randomUUID().toString()
        val (app, secondaryAuth) = createSecondaryAuth()
        val secondaryDb = FirebaseDatabase.getInstance(app)
        var createdUser: FirebaseUser? = null
        try {
            val credential = secondaryAuth.createUserWithEmailAndPassword(email, password).await()
            createdUser = credential.user ?: throw Exception("Não foi possível criar a conta de administrador.")
            updateDisplayName(createdUser, trimmedName)

            try {
                secondaryDb.getReference("system/family").setValue(
                    mapOf(
                        "familyId" to FAMILY_ID,
                        "adminUid" to createdUser.uid,
                        "createdAt" to now
                    )
                ).await()
            } catch (_: Exception) {
                throw Exception("Já existe uma família configurada. Entre com o seu utilizador.")
            }

            val tree = mapOf(
                "meta" to mapOf(
                    "name" to trimmedFamily,
                    "adminUid" to createdUser.uid,
                    "createdAt" to now
                ),
                "members" to mapOf(
                    createdUser.uid to mapOf(
                        "profileId" to profileId,
                        "role" to "admin",
                        "active" to true,
                        "username" to normalized,
                        "createdAt" to now
                    )
                ),
                "profiles" to mapOf(
                    profileId to mapOf(
                        "name" to trimmedName,
                        "username" to normalized,
                        "role" to "admin",
                        "active" to true,
                        "deleted" to false,
                        "createdAt" to now
                    )
                )
            )
            secondaryDb.getReference("families/$FAMILY_ID").setValue(tree).await()
            secondaryDb.getReference("userIndex/${createdUser.uid}").setValue(
                mapOf(
                    "familyId" to FAMILY_ID,
                    "profileId" to profileId,
                    "role" to "admin",
                    "active" to true,
                    "username" to normalized,
                    "createdAt" to now
                )
            ).await()
        } catch (e: Exception) {
            throw Exception(familyErrorMessage(e, "Não foi possível configurar a família."))
        } finally {
            cleanupSecondary(app, secondaryAuth)
        }

        try {
            auth.signInWithEmailAndPassword(email, password).await()
        } catch (e: Exception) {
            throw Exception(
                familyErrorMessage(e, "Família criada, mas não foi possível iniciar sessão.")
            )
        }
    }

    suspend fun createFamilyProfile(name: String, username: String, password: String): String {
        val trimmedName = name.trim()
        validateProfileName(trimmedName)?.let { throw Exception(it) }
        validateUsername(username)?.let { throw Exception(it) }
        validatePassword(password)?.let { throw Exception(it) }
        if (auth.currentUser == null) throw Exception("Sessão expirada. Inicie sessão novamente.")

        val normalized = normalizeUsername(username)
        val email = usernameToEmail(normalized)
        val now = System.currentTimeMillis()
        val profileId = UUID.randomUUID().toString()
        val (app, secondaryAuth) = createSecondaryAuth()
        var createdUser: FirebaseUser? = null
        try {
            val credential = secondaryAuth.createUserWithEmailAndPassword(email, password).await()
            createdUser = credential.user ?: throw Exception("Não foi possível criar o utilizador.")
            updateDisplayName(createdUser, trimmedName)

            val updates = hashMapOf<String, Any?>(
                "families/$FAMILY_ID/profiles/$profileId" to mapOf(
                    "name" to trimmedName,
                    "username" to normalized,
                    "role" to "member",
                    "active" to true,
                    "deleted" to false,
                    "createdAt" to now
                ),
                "families/$FAMILY_ID/members/${createdUser.uid}" to mapOf(
                    "profileId" to profileId,
                    "role" to "member",
                    "active" to true,
                    "username" to normalized,
                    "createdAt" to now
                ),
                "userIndex/${createdUser.uid}" to mapOf(
                    "familyId" to FAMILY_ID,
                    "profileId" to profileId,
                    "role" to "member",
                    "active" to true,
                    "username" to normalized,
                    "createdAt" to now
                ),
                "families/$FAMILY_ID/visibility/$profileId" to mapOf(
                    "mode" to "restricted",
                    "updatedAt" to now
                )
            )
            FirebaseDatabase.getInstance().reference.updateChildren(updates).await()
            return profileId
        } catch (e: Exception) {
            if (createdUser != null) {
                try {
                    secondaryAuth.currentUser?.delete()?.await()
                } catch (_: Exception) {
                }
            }
            throw Exception(familyErrorMessage(e))
        } finally {
            cleanupSecondary(app, secondaryAuth)
        }
    }

    private suspend fun currentAdminProfileId(): String {
        val user = auth.currentUser ?: throw Exception("Sessão expirada. Inicie sessão novamente.")
        val snapshot = FirebaseDatabase.getInstance()
            .getReference("userIndex/${user.uid}").get().await()
        val profileId = snapshot.value.asMap()?.get("profileId") as? String
        if (profileId.isNullOrBlank()) throw Exception("Sessão sem perfil de administrador.")
        return profileId
    }

    suspend fun renameFamilyProfile(profileId: String, name: String) {
        val trimmed = name.trim()
        validateProfileName(trimmed)?.let { throw Exception(it) }
        try {
            FirebaseDatabase.getInstance()
                .getReference("families/$FAMILY_ID/profiles/$profileId")
                .updateChildren(mapOf("name" to trimmed, "updatedAt" to System.currentTimeMillis()))
                .await()
        } catch (e: Exception) {
            throw Exception(familyErrorMessage(e))
        }
    }

    private suspend fun readProfileAndMemberUids(profileId: String): Pair<Map<*, *>, List<String>> {
        val database = FirebaseDatabase.getInstance()
        val profileSnapshot = try {
            database.getReference("families/$FAMILY_ID/profiles/$profileId").get().await()
        } catch (e: Exception) {
            throw Exception(familyErrorMessage(e))
        }
        val profile = profileSnapshot.value.asMap() ?: throw Exception("Perfil não encontrado.")
        val membersSnapshot = try {
            database.getReference("families/$FAMILY_ID/members").get().await()
        } catch (e: Exception) {
            throw Exception(familyErrorMessage(e))
        }
        val members = membersSnapshot.value.asMap() ?: emptyMap<Any, Any>()
        val uids = ArrayList<String>()
        for ((key, value) in members) {
            val uid = key as? String ?: continue
            val member = value.asMap() ?: continue
            if (member["profileId"] == profileId) uids.add(uid)
        }
        return profile to uids
    }

    suspend fun setFamilyProfileActive(profileId: String, active: Boolean) {
        val actorProfileId = currentAdminProfileId()
        if (profileId == actorProfileId) {
            throw Exception("Não pode desativar o seu próprio perfil de administrador.")
        }
        val (profile, uids) = readProfileAndMemberUids(profileId)
        if (profile["deleted"] == true) {
            throw Exception("Este perfil foi apagado e não pode ser reativado.")
        }
        val now = System.currentTimeMillis()
        val updates = hashMapOf<String, Any?>(
            "families/$FAMILY_ID/profiles/$profileId/active" to active,
            "families/$FAMILY_ID/profiles/$profileId/updatedAt" to now
        )
        for (uid in uids) {
            updates["families/$FAMILY_ID/members/$uid/active"] = active
            updates["families/$FAMILY_ID/members/$uid/updatedAt"] = now
            updates["userIndex/$uid/active"] = active
        }
        try {
            FirebaseDatabase.getInstance().reference.updateChildren(updates).await()
        } catch (e: Exception) {
            throw Exception(familyErrorMessage(e))
        }
    }

    suspend fun deleteFamilyProfile(profileId: String) {
        val actorProfileId = currentAdminProfileId()
        if (profileId == actorProfileId) {
            throw Exception("Não pode apagar o seu próprio perfil de administrador.")
        }
        val (_, uids) = readProfileAndMemberUids(profileId)
        val now = System.currentTimeMillis()
        val updates = hashMapOf<String, Any?>(
            "families/$FAMILY_ID/profiles/$profileId/active" to false,
            "families/$FAMILY_ID/profiles/$profileId/deleted" to true,
            "families/$FAMILY_ID/profiles/$profileId/deletedAt" to now,
            "families/$FAMILY_ID/profiles/$profileId/updatedAt" to now,
            "families/$FAMILY_ID/visibility/$profileId" to null
        )
        for (uid in uids) {
            updates["families/$FAMILY_ID/members/$uid/active"] = false
            updates["families/$FAMILY_ID/members/$uid/updatedAt"] = now
            updates["userIndex/$uid/active"] = false
        }
        try {
            FirebaseDatabase.getInstance().reference.updateChildren(updates).await()
        } catch (e: Exception) {
            throw Exception(familyErrorMessage(e))
        }
    }

    suspend fun reissueFamilyCredentials(
        profileId: String,
        name: String,
        username: String,
        password: String
    ) {
        val trimmedName = name.trim()
        validateProfileName(trimmedName)?.let { throw Exception(it) }
        validateUsername(username)?.let { throw Exception(it) }
        validatePassword(password)?.let { throw Exception(it) }
        if (auth.currentUser == null) throw Exception("Sessão expirada. Inicie sessão novamente.")
        val actorProfileId = currentAdminProfileId()
        if (profileId == actorProfileId) {
            throw Exception("As credenciais do administrador não podem ser reemitidas por aqui.")
        }
        val (profile, oldUids) = readProfileAndMemberUids(profileId)
        if (profile["deleted"] == true) throw Exception("Este perfil foi apagado.")
        val normalized = normalizeUsername(username)
        if (normalized == profile["username"]) {
            throw Exception(
                "Para reemitir credenciais escolha um novo nome de utilizador. O nome antigo continua reservado no Firebase Auth."
            )
        }
        val role = if (profile["role"] == "admin") "admin" else "member"
        val active = profile["active"] == true
        val createdAt = (profile["createdAt"] as? Number)?.toLong() ?: System.currentTimeMillis()
        val now = System.currentTimeMillis()
        val email = usernameToEmail(normalized)
        val (app, secondaryAuth) = createSecondaryAuth()
        var createdUser: FirebaseUser? = null
        try {
            val credential = secondaryAuth.createUserWithEmailAndPassword(email, password).await()
            createdUser = credential.user ?: throw Exception("Não foi possível criar o utilizador.")
            updateDisplayName(createdUser, trimmedName)
            val updates = hashMapOf<String, Any?>(
                "families/$FAMILY_ID/profiles/$profileId" to mapOf(
                    "name" to trimmedName,
                    "username" to normalized,
                    "role" to role,
                    "active" to active,
                    "deleted" to false,
                    "createdAt" to createdAt,
                    "updatedAt" to now
                ),
                "families/$FAMILY_ID/members/${createdUser.uid}" to mapOf(
                    "profileId" to profileId,
                    "role" to role,
                    "active" to active,
                    "username" to normalized,
                    "createdAt" to now
                ),
                "userIndex/${createdUser.uid}" to mapOf(
                    "familyId" to FAMILY_ID,
                    "profileId" to profileId,
                    "role" to role,
                    "active" to active,
                    "username" to normalized,
                    "createdAt" to now
                )
            )
            for (oldUid in oldUids) {
                updates["families/$FAMILY_ID/members/$oldUid"] = null
                updates["userIndex/$oldUid"] = null
            }
            FirebaseDatabase.getInstance().reference.updateChildren(updates).await()
        } catch (e: Exception) {
            if (createdUser != null) {
                try {
                    secondaryAuth.currentUser?.delete()?.await()
                } catch (_: Exception) {
                }
            }
            throw Exception(familyErrorMessage(e))
        } finally {
            cleanupSecondary(app, secondaryAuth)
        }
    }

    suspend fun updateAdminCredentials(
        familyName: String,
        name: String,
        username: String,
        currentPassword: String,
        newPassword: String
    ) {
        val trimmedFamily = familyName.trim()
        if (trimmedFamily.length < 2) throw Exception("Indique um nome para a família.")
        val trimmedName = name.trim()
        validateProfileName(trimmedName)?.let { throw Exception(it) }
        validateUsername(username)?.let { throw Exception(it) }
        if (currentPassword.isBlank()) throw Exception("Indique a palavra-passe atual.")
        if (newPassword.isNotBlank()) validatePassword(newPassword)?.let { throw Exception(it) }

        val user = auth.currentUser ?: throw Exception("Sessão expirada. Inicie sessão novamente.")
        val currentEmail = user.email ?: throw Exception("A sessão não tem e-mail associado.")
        val profileId = currentAdminProfileId()
        val normalized = normalizeUsername(username)
        val newEmail = usernameToEmail(normalized)
        val finalPassword = newPassword.ifBlank { currentPassword }
        validatePassword(finalPassword)?.let { throw Exception(it) }

        try {
            val credential = EmailAuthProvider.getCredential(currentEmail, currentPassword)
            user.reauthenticate(credential).await()
        } catch (e: Exception) {
            val code = (e as? FirebaseAuthException)?.errorCode.orEmpty()
            if (code in setOf(
                    "ERROR_WRONG_PASSWORD", "ERROR_INVALID_CREDENTIAL", "ERROR_INVALID_LOGIN_CREDENTIALS"
                )
            ) {
                throw Exception("Palavra-passe atual incorreta.")
            }
            throw Exception(familyErrorMessage(e))
        }

        val needsNewAuth = !user.email.equals(newEmail, ignoreCase = true)
        if (needsNewAuth) {
            // Firebase requires e-mail verification before updateEmail(); synthetic
            // usernames cannot receive e-mail, so reissue the admin auth user while
            // keeping the same profileId/history.
            val oldUid = user.uid
            val (app, secondaryAuth) = createSecondaryAuth()
            var createdUser: FirebaseUser? = null
            try {
                val credential = secondaryAuth.createUserWithEmailAndPassword(newEmail, finalPassword).await()
                createdUser = credential.user ?: throw Exception("Não foi possível criar o novo utilizador.")
                updateDisplayName(createdUser, trimmedName)
                val newUid = createdUser.uid
                val now = System.currentTimeMillis()
                val updates = hashMapOf<String, Any?>(
                    "families/$FAMILY_ID/meta/name" to trimmedFamily,
                    "families/$FAMILY_ID/meta/adminUid" to newUid,
                    "families/$FAMILY_ID/profiles/$profileId/name" to trimmedName,
                    "families/$FAMILY_ID/profiles/$profileId/username" to normalized,
                    "families/$FAMILY_ID/profiles/$profileId/updatedAt" to now,
                    "families/$FAMILY_ID/members/$newUid" to mapOf(
                        "profileId" to profileId,
                        "role" to "admin",
                        "active" to true,
                        "username" to normalized,
                        "createdAt" to now
                    ),
                    "userIndex/$newUid" to mapOf(
                        "familyId" to FAMILY_ID,
                        "profileId" to profileId,
                        "role" to "admin",
                        "active" to true,
                        "username" to normalized,
                        "createdAt" to now
                    ),
                    "families/$FAMILY_ID/members/$oldUid" to null,
                    "userIndex/$oldUid" to null
                )
                FirebaseDatabase.getInstance().reference.updateChildren(updates).await()
            } catch (e: Exception) {
                if (createdUser != null) {
                    try { secondaryAuth.currentUser?.delete()?.await() } catch (_: Exception) {}
                }
                throw Exception(familyErrorMessage(e))
            } finally {
                cleanupSecondary(app, secondaryAuth)
            }
            try {
                auth.signOut()
                auth.signInWithEmailAndPassword(newEmail, finalPassword).await()
            } catch (e: Exception) {
                throw Exception(
                    familyErrorMessage(
                        e,
                        "Credenciais alteradas, mas não foi possível renovar a sessão. Inicie sessão com os novos dados."
                    )
                )
            }
            return
        }

        try {
            if (newPassword.isNotBlank()) {
                user.updatePassword(newPassword).await()
            }
            updateDisplayName(user, trimmedName)
        } catch (e: Exception) {
            throw Exception(familyErrorMessage(e))
        }

        val now = System.currentTimeMillis()
        val updates = hashMapOf<String, Any?>(
            "families/$FAMILY_ID/meta/name" to trimmedFamily,
            "families/$FAMILY_ID/profiles/$profileId/name" to trimmedName,
            "families/$FAMILY_ID/profiles/$profileId/username" to normalized,
            "families/$FAMILY_ID/profiles/$profileId/updatedAt" to now,
            "families/$FAMILY_ID/members/${user.uid}/username" to normalized,
            "families/$FAMILY_ID/members/${user.uid}/updatedAt" to now,
            "userIndex/${user.uid}/username" to normalized,
            "userIndex/${user.uid}/updatedAt" to now
        )
        try {
            FirebaseDatabase.getInstance().reference.updateChildren(updates).await()
        } catch (e: Exception) {
            throw Exception(familyErrorMessage(e))
        }
    }

    suspend fun setProfileVisibility(
        profileId: String,
        mode: String,
        selectedProfileIds: List<String>
    ) {
        val normalizedMode = if (mode == "all") "all" else "restricted"
        val profileIds = LinkedHashMap<String, Any?>()
        if (normalizedMode == "restricted") {
            for (id in selectedProfileIds) {
                if (id.isNotBlank() && id != profileId) profileIds[id] = true
            }
        }
        val updates = hashMapOf<String, Any?>(
            "mode" to normalizedMode,
            "profileIds" to if (normalizedMode == "restricted") profileIds else null,
            "updatedAt" to System.currentTimeMillis()
        )
        try {
            FirebaseDatabase.getInstance()
                .getReference("families/$FAMILY_ID/visibility/$profileId")
                .updateChildren(updates)
                .await()
        } catch (e: Exception) {
            throw Exception(familyErrorMessage(e))
        }
    }

    fun signOut() {
        auth.signOut()
    }

    private suspend fun updateDisplayName(user: FirebaseUser, name: String) {
        try {
            user.updateProfile(userProfileChangeRequest { displayName = name }).await()
        } catch (_: Exception) {
        }
    }

    private fun createSecondaryAuth(): Pair<FirebaseApp, FirebaseAuth> {
        val options = FirebaseApp.getInstance().options
        val app = FirebaseApp.initializeApp(
            context,
            options,
            "provision-${System.currentTimeMillis()}-${UUID.randomUUID().toString().take(6)}"
        ) ?: throw Exception("Não foi possível preparar a conta temporária.")
        return app to FirebaseAuth.getInstance(app)
    }

    private suspend fun cleanupSecondary(app: FirebaseApp, secondaryAuth: FirebaseAuth) {
        try {
            secondaryAuth.signOut()
        } catch (_: Exception) {
        }
        try {
            app.delete()
        } catch (_: Exception) {
        }
    }
}
