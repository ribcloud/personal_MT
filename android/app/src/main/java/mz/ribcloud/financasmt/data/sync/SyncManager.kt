package mz.ribcloud.financasmt.data.sync

import android.content.Context
import android.util.Log
import com.google.firebase.database.ChildEventListener
import com.google.firebase.database.DataSnapshot
import com.google.firebase.database.DatabaseError
import com.google.firebase.database.FirebaseDatabase
import com.google.firebase.database.ValueEventListener
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await
import mz.ribcloud.financasmt.data.family.ROLE_ADMIN
import mz.ribcloud.financasmt.data.family.TransactionOriginInfo
import mz.ribcloud.financasmt.data.family.isAdminOnlyOpType
import mz.ribcloud.financasmt.data.family.isConfigOpType
import mz.ribcloud.financasmt.data.family.isMemberOpType
import mz.ribcloud.financasmt.data.local.AppDatabase
import mz.ribcloud.financasmt.data.local.MetaEntity
import mz.ribcloud.financasmt.data.local.OpEntity
import mz.ribcloud.financasmt.data.local.LocalCipher
import mz.ribcloud.financasmt.data.ops.DataOp
import mz.ribcloud.financasmt.data.ops.OPS_SCHEMA_VERSION
import mz.ribcloud.financasmt.data.ops.ProjectionState
import mz.ribcloud.financasmt.data.ops.SOURCE_ANDROID
import mz.ribcloud.financasmt.data.ops.compareOps
import mz.ribcloud.financasmt.data.ops.project
import mz.ribcloud.financasmt.data.ops.transactionOriginFromOps
import org.json.JSONObject
import java.util.UUID

data class SyncStatus(
    val online: Boolean = false,
    val pending: Int = 0,
    val syncing: Boolean = false,
    val lastSyncAt: Long? = null,
    val deviceId: String? = null
)

data class SyncSession(
    val uid: String,
    val familyId: String,
    val profileId: String,
    val role: String,
    val allowedActorProfileIds: List<String> = emptyList()
)

/**
 * Offline-first sync runtime: Room outbox + append-only RTDB transport
 * families/{familyId}/{configOps,ops/{actorProfileId}}/{opId}.
 */
object SyncManager {
    private const val TAG = "SyncManager"
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    private lateinit var appContext: Context
    private lateinit var db: AppDatabase

    private val _projection = MutableStateFlow(ProjectionState())
    val projection: StateFlow<ProjectionState> = _projection.asStateFlow()

    private val _status = MutableStateFlow(SyncStatus())
    val status: StateFlow<SyncStatus> = _status.asStateFlow()

    private data class OpEntry(val op: DataOp, var synced: Boolean)

    @Volatile private var session: SyncSession? = null
    @Volatile private var loadingScope: String? = null
    @Volatile private var loaded = false
    private var scopeKey: String = ""
    private var deviceId: String = ""
    private var lamport: Long = 0L
    private val ops = LinkedHashMap<String, OpEntry>()

    @Volatile private var online = false
    @Volatile private var syncing = false
    private var lastSyncAt: Long? = null
    @Volatile private var flushRunning = false

    private var attachedScope: String? = null
    private var attachedFamilyId: String? = null
    private var configListener: ChildEventListener? = null
    private val actorListeners = LinkedHashMap<String, ChildEventListener>()
    private var connectedListener: ValueEventListener? = null
    private var recomputeJob: Job? = null

    fun init(context: Context) {
        appContext = context.applicationContext
        db = AppDatabase.get(appContext)
    }

    private fun scopeFor(s: SyncSession): String = "${s.familyId}::${s.profileId}"

    private fun sameSession(a: SyncSession?, b: SyncSession?): Boolean =
        a != null && b != null && a.uid == b.uid && a.familyId == b.familyId && a.profileId == b.profileId

    private fun allowedActors(s: SyncSession): List<String> =
        (listOf(s.profileId) + s.allowedActorProfileIds)
            .filter { it.isNotBlank() }
            .distinct()

    private fun isOpAllowed(s: SyncSession, op: DataOp): Boolean {
        if (isConfigOpType(op.type)) return true
        val actor = op.actorProfileId ?: return false
        return actor == s.profileId || s.allowedActorProfileIds.contains(actor)
    }

    fun currentProfileId(): String? = session?.profileId
    fun currentRole(): String? = session?.role
    fun currentSession(): SyncSession? = session

    fun setSession(
        uid: String,
        familyId: String,
        profileId: String,
        role: String,
        allowedActorProfileIds: List<String>
    ) {
        val next = SyncSession(
            uid = uid,
            familyId = familyId,
            profileId = profileId,
            role = role,
            allowedActorProfileIds = allowedActorProfileIds.filter { it.isNotBlank() }.distinct()
        )
        val prev = session
        if (prev != null &&
            prev.uid == next.uid &&
            prev.familyId == next.familyId &&
            prev.profileId == next.profileId
        ) {
            val changed = prev.allowedActorProfileIds.toSet() != next.allowedActorProfileIds.toSet() ||
                prev.role != next.role
            session = next
            if (changed && loaded) {
                scope.launch {
                    applySessionChange(next)
                    if (online) flush(next)
                }
            }
            return
        }
        stopInternal()
        session = next
        loadingScope = scopeFor(next)
        scope.launch { loadSession(next) }
    }

    fun clearSession() {
        session = null
        stopInternal()
    }

    private fun stopInternal() {
        detachFirebase()
        loadingScope = null
        loaded = false
        scopeKey = ""
        online = false
        syncing = false
        flushRunning = false
        lastSyncAt = null
        synchronized(ops) { ops.clear() }
        recomputeJob?.cancel()
        recomputeJob = null
        _projection.value = ProjectionState()
        _status.value = SyncStatus()
    }

    private fun detachFirebase() {
        val database = FirebaseDatabase.getInstance()
        val familyId = attachedFamilyId
        try {
            connectedListener?.let { database.getReference(".info/connected").removeEventListener(it) }
            if (familyId != null) {
                configListener?.let {
                    database.getReference("families").child(familyId).child("configOps").removeEventListener(it)
                }
                for ((actor, listener) in actorListeners) {
                    database.getReference("families").child(familyId).child("ops").child(actor)
                        .removeEventListener(listener)
                }
            }
        } catch (e: Exception) {
            Log.w(TAG, "detach listeners: ${e.message}")
        }
        connectedListener = null
        configListener = null
        actorListeners.clear()
        attachedScope = null
        attachedFamilyId = null
    }

    private suspend fun loadSession(s: SyncSession) {
        val scopeName = scopeFor(s)
        try {
            if (!::db.isInitialized) db = AppDatabase.get(appContext)
            var devId = db.metaDao().get("$scopeName::deviceId")
            if (devId.isNullOrEmpty()) {
                devId = UUID.randomUUID().toString()
                db.metaDao().put(MetaEntity("$scopeName::deviceId", devId))
            }
            deviceId = devId
            var maxLamport = db.metaDao().get("$scopeName::lamport")?.toLongOrNull() ?: 0L

            val stored = db.opDao().getOps(scopeName)
            val dropIds = ArrayList<String>()
            val map = LinkedHashMap<String, OpEntry>()
            for (row in stored) {
                val op = DataOp.fromJsonString(LocalCipher.decrypt(row)) ?: continue
                if (!isOpAllowed(s, op)) {
                    dropIds.add(op.opId)
                    continue
                }
                map[op.opId] = OpEntry(op, row.synced)
                if (op.lamport > maxLamport) maxLamport = op.lamport
            }

            val latestReset = findLatestReset(map.values.map { it.op })
            if (latestReset != null) {
                val pruned = map.entries
                    .filter { it.key != latestReset.opId && compareOps(it.value.op, latestReset) < 0 }
                    .map { it.key }
                for (id in pruned) {
                    map.remove(id)
                    dropIds.add(id)
                }
            }

            if (!sameSession(session, s)) return
            synchronized(ops) {
                ops.clear()
                ops.putAll(map)
            }
            lamport = maxLamport
            scopeKey = scopeName
            try {
                db.metaDao().put(MetaEntity("$scopeName::lamport", lamport.toString()))
                for (id in dropIds) db.opDao().delete(scopeName, id)
            } catch (_: Exception) {
            }
            loaded = true
            recomputeNow()
            val active = session ?: return
            if (active.familyId == s.familyId && active.profileId == s.profileId) {
                attachFirebase(active)
                if (active != s) applySessionChange(active)
            }
        } catch (e: Exception) {
            Log.w(TAG, "Falha ao carregar dados locais: ${e.message}")
        } finally {
            if (loadingScope == scopeName) loadingScope = null
        }
    }

    private suspend fun applySessionChange(s: SyncSession) {
        if (!sameSession(session, s) || !loaded) return
        val removeIds = ArrayList<String>()
        synchronized(ops) {
            val iterator = ops.entries.iterator()
            while (iterator.hasNext()) {
                val entry = iterator.next()
                if (!isOpAllowed(s, entry.value.op)) {
                    removeIds.add(entry.key)
                    iterator.remove()
                }
            }
        }
        if (removeIds.isNotEmpty()) {
            try {
                for (id in removeIds) db.opDao().delete(scopeKey, id)
            } catch (_: Exception) {
            }
            recomputeNow()
        }
        if (attachedScope != scopeKey) return
        val allowed = allowedActors(s)
        val database = FirebaseDatabase.getInstance()
        val familyId = s.familyId
        val toRemove = actorListeners.keys.filter { !allowed.contains(it) }
        for (actor in toRemove) {
            actorListeners.remove(actor)?.let { listener ->
                try {
                    database.getReference("families").child(familyId).child("ops").child(actor)
                        .removeEventListener(listener)
                } catch (_: Exception) {
                }
            }
        }
        for (actor in allowed) attachActorListener(s, actor)
    }

    private fun attachFirebase(s: SyncSession) {
        detachFirebase()
        val scopeName = scopeFor(s)
        attachedScope = scopeName
        attachedFamilyId = s.familyId
        val database = FirebaseDatabase.getInstance()

        val connection = object : ValueEventListener {
            override fun onDataChange(snapshot: DataSnapshot) {
                val nowOnline = snapshot.getValue(Boolean::class.java) == true
                online = nowOnline
                emitStatus()
                if (nowOnline) {
                    val active = session ?: return
                    if (active.familyId != s.familyId || active.profileId != s.profileId) return
                    scope.launch { flush(active) }
                }
            }

            override fun onCancelled(error: DatabaseError) {
                Log.w(TAG, "connection listener: ${error.message}")
            }
        }
        database.getReference(".info/connected").addValueEventListener(connection)
        connectedListener = connection

        val config = object : ChildEventListener {
            override fun onChildAdded(snapshot: DataSnapshot, previousChildName: String?) {
                val op = DataOp.fromFirebaseValue(snapshot.value) ?: return
                // Legacy imports in configOps were visible to every member; ignore them.
                if (op.type == "snapshot.merge") return
                val active = session ?: return
                if (active.familyId != s.familyId || active.profileId != s.profileId) return
                handleRemoteOp(active, op, null)
            }

            override fun onChildChanged(snapshot: DataSnapshot, previousChildName: String?) {}
            override fun onChildRemoved(snapshot: DataSnapshot) {}
            override fun onChildMoved(snapshot: DataSnapshot, previousChildName: String?) {}
            override fun onCancelled(error: DatabaseError) {
                Log.w(TAG, "configOps listener: ${error.message}")
            }
        }
        database.getReference("families").child(s.familyId).child("configOps")
            .addChildEventListener(config)
        configListener = config

        for (actor in allowedActors(s)) attachActorListener(s, actor)
    }

    private fun attachActorListener(s: SyncSession, actor: String) {
        if (actorListeners.containsKey(actor)) return
        val database = FirebaseDatabase.getInstance()
        val listener = object : ChildEventListener {
            override fun onChildAdded(snapshot: DataSnapshot, previousChildName: String?) {
                val op = DataOp.fromFirebaseValue(snapshot.value) ?: return
                val active = session ?: return
                if (active.familyId != s.familyId || active.profileId != s.profileId) return
                handleRemoteOp(active, op, actor)
            }

            override fun onChildChanged(snapshot: DataSnapshot, previousChildName: String?) {}
            override fun onChildRemoved(snapshot: DataSnapshot) {}
            override fun onChildMoved(snapshot: DataSnapshot, previousChildName: String?) {}
            override fun onCancelled(error: DatabaseError) {
                Log.w(TAG, "ops listener ($actor): ${error.message}")
            }
        }
        try {
            database.getReference("families").child(s.familyId).child("ops").child(actor)
                .addChildEventListener(listener)
            actorListeners[actor] = listener
        } catch (e: Exception) {
            Log.w(TAG, "attach ops listener ($actor): ${e.message}")
        }
    }

    private fun findLatestReset(opList: Collection<DataOp>): DataOp? {
        var latest: DataOp? = null
        for (op in opList) {
            if (op.type != "system.reset") continue
            val current = latest
            if (current == null || compareOps(op, current) > 0) latest = op
        }
        return latest
    }

    private fun handleRemoteOp(s: SyncSession, raw: DataOp, actorFromPath: String?) {
        val op = if (actorFromPath != null && raw.actorProfileId.isNullOrBlank()) {
            raw.copy(actorProfileId = actorFromPath)
        } else {
            raw
        }
        val scopeName = scopeFor(s)
        val pruned = ArrayList<String>()
        var isNew = false
        var lamportIncreased = false
        synchronized(ops) {
            if (ops.containsKey(op.opId)) return
            val latestReset = findLatestReset(ops.values.map { it.op })
            if (latestReset != null && compareOps(op, latestReset) < 0) return
            ops[op.opId] = OpEntry(op, true)
            isNew = true
            if (op.lamport > lamport) {
                lamport = op.lamport
                lamportIncreased = true
            }
            if (op.type == "system.reset") {
                val iterator = ops.entries.iterator()
                while (iterator.hasNext()) {
                    val entry = iterator.next()
                    if (entry.key != op.opId && compareOps(entry.value.op, op) < 0) {
                        pruned.add(entry.key)
                        iterator.remove()
                    }
                }
            }
        }
        if (!isNew) return
        scope.launch {
            try {
                if (!sameSession(session, s)) return@launch
                if (lamportIncreased) {
                    db.metaDao().put(MetaEntity("$scopeName::lamport", lamport.toString()))
                }
                for (id in pruned) db.opDao().delete(scopeName, id)
                if (sameSession(session, s) && isOpAllowed(s, op)) {
                    db.opDao().upsert(OpEntity(op.opId, scopeName, LocalCipher.encrypt(scopeName, op.opId, op.toJsonString()), true))
                }
            } catch (e: Exception) {
                Log.w(TAG, "persist remote op: ${e.message}")
            }
        }
        scheduleRecompute()
    }

    private fun scheduleRecompute() {
        recomputeJob?.cancel()
        recomputeJob = scope.launch {
            delay(25)
            recomputeNow()
        }
    }

    private fun recomputeNow() {
        val snapshot = synchronized(ops) { ops.values.map { it.op } }
        _projection.value = project(snapshot)
        emitStatus()
    }

    private fun emitStatus() {
        val pending = synchronized(ops) { ops.values.count { !it.synced } }
        _status.value = SyncStatus(
            online = online,
            pending = pending,
            syncing = syncing,
            lastSyncAt = lastSyncAt,
            deviceId = deviceId.ifEmpty { null }
        )
    }

    suspend fun appendOp(
        type: String,
        payload: JSONObject,
        lamportOverride: Long? = null,
        opIdOverride: String? = null
    ): DataOp {
        val s = session ?: throw Exception("Sessão não iniciada. Inicie sessão novamente.")
        val scopeName = scopeFor(s)
        var waited = 0
        while (!loaded && loadingScope != null && waited < 5000) {
            delay(20)
            waited += 20
        }
        if (!sameSession(session, s)) throw Exception("Sessão não iniciada. Inicie sessão novamente.")

        val config = isConfigOpType(type)
        if (isAdminOnlyOpType(type) && s.role != ROLE_ADMIN) {
            throw Exception("Apenas o administrador pode gerir carteiras, importar ou repor dados.")
        }
        if (!config && !isMemberOpType(type) && type != "snapshot.merge") {
            throw Exception("Operação não suportada.")
        }
        if (!opIdOverride.isNullOrBlank()) {
            val existing = synchronized(ops) { ops[opIdOverride]?.op }
            if (existing != null) return existing
        }

        val opLamport: Long = if (lamportOverride != null) {
            lamportOverride
        } else {
            lamport += 1
            try {
                db.metaDao().put(MetaEntity("$scopeName::lamport", lamport.toString()))
            } catch (_: Exception) {
            }
            lamport
        }
        val opPayload = if (type == "system.reset" && payload.length() == 0) {
            JSONObject().put("resetAt", System.currentTimeMillis())
        } else {
            payload
        }
        val op = DataOp(
            opId = opIdOverride?.takeIf { it.isNotBlank() } ?: UUID.randomUUID().toString(),
            deviceId = deviceId.ifEmpty { "android-device" },
            lamport = opLamport,
            clientTs = System.currentTimeMillis(),
            schemaVersion = OPS_SCHEMA_VERSION,
            type = type,
            payload = opPayload,
            source = SOURCE_ANDROID,
            actorProfileId = s.profileId,
            actorRole = s.role
        )
        synchronized(ops) { ops[op.opId] = OpEntry(op, false) }
        try {
            db.opDao().upsert(OpEntity(op.opId, scopeName, LocalCipher.encrypt(scopeName, op.opId, op.toJsonString()), false))
        } catch (e: Exception) {
            Log.w(TAG, "persist local op: ${e.message}")
        }
        recomputeNow()
        scope.launch { flush(s) }
        return op
    }

    private suspend fun flush(s: SyncSession) {
        if (flushRunning || !online || !sameSession(session, s) || !loaded) return
        flushRunning = true
        syncing = true
        emitStatus()
        try {
            while (online && sameSession(session, s) && loaded) {
                val pending = synchronized(ops) {
                    ops.values.filter { !it.synced && isOpAllowed(s, it.op) }.map { it.op }.sortedWith(::compareOps)
                }
                if (pending.isEmpty()) break
                var failed = false
                for (op in pending) {
                    if (!online || !sameSession(session, s)) break
                    if (isAdminOnlyOpType(op.type) && s.role != ROLE_ADMIN) continue
                    val database = FirebaseDatabase.getInstance()
                    val ref = if (isConfigOpType(op.type)) {
                        database.getReference("families").child(s.familyId)
                            .child("configOps").child(op.opId)
                    } else {
                        val actor = op.actorProfileId?.takeIf { it.isNotBlank() } ?: s.profileId
                        database.getReference("families").child(s.familyId)
                            .child("ops").child(actor).child(op.opId)
                    }
                    val ok = try {
                        ref.setValue(op.toFirebaseMap()).await()
                        true
                    } catch (e: Exception) {
                        val exists = try {
                            ref.get().await().exists()
                        } catch (_: Exception) {
                            false
                        }
                        if (!exists) {
                            Log.w(TAG, "Falha ao enviar ${op.opId}: ${e.message}")
                        }
                        exists
                    }
                    if (!ok) {
                        failed = true
                        break
                    }
                    synchronized(ops) { ops[op.opId]?.synced = true }
                    try {
                        db.opDao().upsert(OpEntity(op.opId, scopeFor(s), LocalCipher.encrypt(scopeFor(s), op.opId, op.toJsonString()), true))
                    } catch (_: Exception) {
                    }
                    emitStatus()
                }
                if (failed) break
            }
            lastSyncAt = System.currentTimeMillis()
        } finally {
            syncing = false
            flushRunning = false
            emitStatus()
        }
    }

    fun getTransactionOrigin(kind: String, entityId: String): TransactionOriginInfo? {
        val snapshot = synchronized(ops) { ops.values.map { it.op } }
        return transactionOriginFromOps(snapshot, kind, entityId)
    }

    suspend fun resetAccount() {
        val s = session ?: throw Exception("Sessão não iniciada.")
        if (s.role != ROLE_ADMIN) {
            throw Exception("Apenas o administrador pode apagar os dados da família.")
        }
        val resetOp = appendOp("system.reset", JSONObject().put("resetAt", System.currentTimeMillis()))
        synchronized(ops) {
            val removeIds = ops.keys.filter { it != resetOp.opId }
            for (id in removeIds) ops.remove(id)
        }
        try {
            val stored = db.opDao().getOps(scopeKey)
            for (row in stored) {
                if (row.opId != resetOp.opId) db.opDao().delete(scopeKey, row.opId)
            }
        } catch (_: Exception) {
        }
        recomputeNow()
        flush(s)
    }
}
