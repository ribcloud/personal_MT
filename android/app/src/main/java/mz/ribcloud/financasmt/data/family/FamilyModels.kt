package mz.ribcloud.financasmt.data.family

import java.text.Normalizer

const val FAMILY_ID = "principal"
const val USERNAME_DOMAIN = "familia.financasmt.app"
const val MIN_PASSWORD_LENGTH = 6
const val ROLE_ADMIN = "admin"
const val ROLE_MEMBER = "member"
const val TRANSACTION_EDIT_WINDOW_MS = 60L * 60L * 1000L

val CONFIG_OP_TYPES = setOf(
    "wallet.create", "wallet.delete", "system.reset"
)

val MEMBER_OP_TYPES = setOf(
    "expense.create", "expense.update", "expense.delete",
    "income.create", "income.update", "income.delete",
    "transfer",
    "debt.create", "debt.update", "debt.delete", "debt.amortize",
    "goal.create", "goal.update", "goal.delete", "goal.deposit",
    "recurring.create", "recurring.update", "recurring.delete",
    "budget.create", "budget.update", "budget.delete"
)

fun isConfigOpType(type: String): Boolean = type in CONFIG_OP_TYPES
fun isMemberOpType(type: String): Boolean = type in MEMBER_OP_TYPES
fun isAdminOnlyOpType(type: String): Boolean = isConfigOpType(type) || type == "snapshot.merge"

data class FamilyProfile(
    val id: String,
    val name: String,
    val username: String,
    val role: String,
    val active: Boolean,
    val deleted: Boolean = false,
    val createdAt: Long = 0L,
    val updatedAt: Long? = null
) {
    val isAdmin: Boolean get() = role == ROLE_ADMIN
}

data class FamilyVisibility(
    val mode: String = "restricted",
    val profileIds: Map<String, Boolean> = emptyMap()
) {
    val isAll: Boolean get() = mode == "all"
}

data class TransactionOriginInfo(
    val type: String,
    val actorProfileId: String?,
    val clientTs: Long
)

data class TransactionMutability(
    val allowed: Boolean,
    val reason: String? = null
)

fun normalizeUsername(raw: String): String {
    val decomposed = Normalizer.normalize(raw ?: "", Normalizer.Form.NFD)
    return decomposed
        .replace(Regex("\\p{M}+"), "")
        .trim()
        .lowercase()
        .replace(Regex("\\s+"), "")
}

fun validateUsername(raw: String): String? {
    val username = normalizeUsername(raw)
    if (username.isEmpty()) return "Indique um nome de utilizador."
    if (username.length < 3 || username.length > 24) {
        return "O utilizador deve ter entre 3 e 24 caracteres."
    }
    if (!Regex("^[a-z0-9._-]+$").matches(username)) {
        return "O utilizador só pode ter letras, números, ponto, hífen ou underscore."
    }
    if (username.startsWith(".") || username.endsWith(".") || username.contains("..")) {
        return "O utilizador não pode começar, terminar ou ter pontos seguidos."
    }
    return null
}

fun usernameToEmail(username: String): String =
    "${normalizeUsername(username)}@$USERNAME_DOMAIN"

fun validatePassword(password: String): String? {
    if (password.length < MIN_PASSWORD_LENGTH) {
        return "A palavra-passe deve ter pelo menos $MIN_PASSWORD_LENGTH caracteres."
    }
    return null
}

fun validateProfileName(name: String): String? {
    val trimmed = name.trim()
    if (trimmed.length < 2) return "Indique um nome com pelo menos 2 caracteres."
    if (trimmed.length > 80) return "O nome deve ter menos de 80 caracteres."
    return null
}

private fun Any?.asString(key: String): String? {
    val map = this as? Map<*, *> ?: return null
    val value = map[key] ?: return null
    return if (value is String) value else value.toString()
}

private fun Any?.asLong(key: String, default: Long = 0L): Long {
    val map = this as? Map<*, *> ?: return default
    return (map[key] as? Number)?.toLong() ?: default
}

private fun Any?.asBool(key: String, default: Boolean = false): Boolean {
    val map = this as? Map<*, *> ?: return default
    val value = map[key] ?: return default
    return value as? Boolean ?: default
}

fun parseFamilyProfiles(raw: Any?): List<FamilyProfile> {
    val root = raw as? Map<*, *> ?: return emptyList()
    val list = ArrayList<FamilyProfile>()
    for ((key, value) in root) {
        val id = key as? String ?: continue
        val map = value as? Map<*, *> ?: continue
        val name = map.asString("name")?.trim().orEmpty()
        if (name.isEmpty()) continue
        val role = if (map.asString("role") == ROLE_ADMIN) ROLE_ADMIN else ROLE_MEMBER
        list.add(
            FamilyProfile(
                id = id,
                name = name,
                username = map.asString("username").orEmpty(),
                role = role,
                active = map.asBool("active"),
                deleted = map.asBool("deleted"),
                createdAt = map.asLong("createdAt"),
                updatedAt = map["updatedAt"]?.let { (it as? Number)?.toLong() }
            )
        )
    }
    return list.sortedWith(
        compareBy<FamilyProfile> { if (it.isAdmin) 0 else 1 }
            .thenBy { it.createdAt }
            .thenBy { it.name.lowercase() }
    )
}

fun parseFamilyVisibility(raw: Any?): FamilyVisibility {
    val map = raw as? Map<*, *> ?: return FamilyVisibility()
    val mode = if (map.asString("mode") == "all") "all" else "restricted"
    val ids = LinkedHashMap<String, Boolean>()
    val rawIds = map["profileIds"] as? Map<*, *>
    if (rawIds != null) {
        for ((key, value) in rawIds) {
            val id = key as? String ?: continue
            if (value == true) ids[id] = true
        }
    }
    return FamilyVisibility(mode = mode, profileIds = ids)
}

fun parseFamilyName(raw: Any?): String {
    val name = raw.asString("name")?.trim().orEmpty()
    return name.ifEmpty { "Família" }
}

fun resolveAllowedActorIds(
    role: String,
    viewerProfileId: String,
    visibility: FamilyVisibility?,
    allProfileIds: List<String>
): List<String> {
    val all = LinkedHashSet<String>()
    allProfileIds.filter { it.isNotBlank() }.forEach { all.add(it) }
    if (viewerProfileId.isNotBlank()) all.add(viewerProfileId)
    if (role == ROLE_ADMIN || visibility == null || visibility.isAll) {
        return all.toList()
    }
    val allowed = LinkedHashSet<String>()
    if (viewerProfileId.isNotBlank()) allowed.add(viewerProfileId)
    for ((id, value) in visibility.profileIds) {
        if (value && all.contains(id)) allowed.add(id)
    }
    return allowed.toList()
}

fun visibilitySummary(
    role: String,
    viewerProfileId: String,
    visibility: FamilyVisibility?,
    profiles: List<FamilyProfile>
): String {
    if (role == ROLE_ADMIN) return "Toda a família"
    val normalized = visibility ?: FamilyVisibility()
    if (normalized.isAll) return "Toda a família"
    val names = profiles
        .filter { it.id != viewerProfileId && normalized.profileIds[it.id] == true }
        .map { it.name }
        .filter { it.isNotBlank() }
    if (names.isEmpty()) return "Apenas os seus registos"
    return "Os seus + ${names.joinToString(", ")}"
}

fun profileLabel(profiles: List<FamilyProfile>, profileId: String?): String {
    if (profileId.isNullOrBlank()) return "Sem perfil"
    return profiles.find { it.id == profileId }?.name ?: "Perfil removido"
}

fun checkTransactionMutable(
    viewerProfileId: String?,
    origin: TransactionOriginInfo?,
    now: Long,
    viewerRole: String = ROLE_MEMBER
): TransactionMutability {
    if (viewerProfileId.isNullOrBlank()) {
        return TransactionMutability(false, "Sessão inválida.")
    }
    if (origin == null) {
        return TransactionMutability(false, "Não foi possível confirmar a autoria desta transação.")
    }
    if (origin.type == "transfer") {
        if (viewerRole == ROLE_ADMIN) return TransactionMutability(true)
        return TransactionMutability(
            false,
            "Apenas o administrador pode editar ou apagar transferências entre carteiras."
        )
    }
    if (origin.actorProfileId.isNullOrBlank() || origin.actorProfileId != viewerProfileId) {
        return TransactionMutability(false, "Só pode editar ou apagar as suas próprias transações.")
    }
    if (now - origin.clientTs > TRANSACTION_EDIT_WINDOW_MS) {
        return TransactionMutability(false, "O prazo de 1 hora para editar ou apagar esta transação expirou.")
    }
    return TransactionMutability(true)
}
