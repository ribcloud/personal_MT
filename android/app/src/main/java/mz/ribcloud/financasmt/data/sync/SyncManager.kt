package mz.ribcloud.financasmt.data.sync

import android.content.Context
import android.util.Log
import com.google.firebase.database.ChildEventListener
import com.google.firebase.database.DataSnapshot
import com.google.firebase.database.DatabaseError
import com.google.firebase.database.DatabaseReference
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
import mz.ribcloud.financasmt.data.local.AppDatabase
import mz.ribcloud.financasmt.data.local.MetaEntity
import mz.ribcloud.financasmt.data.local.OpEntity
import mz.ribcloud.financasmt.data.ops.DATA_COLLECTIONS
import mz.ribcloud.financasmt.data.ops.DataOp
import mz.ribcloud.financasmt.data.ops.OPS_SCHEMA_VERSION
import mz.ribcloud.financasmt.data.ops.ProjectionState
import mz.ribcloud.financasmt.data.ops.SOURCE_ANDROID
import mz.ribcloud.financasmt.data.ops.buildSnapshotMergeOp
import mz.ribcloud.financasmt.data.ops.compareOps
import mz.ribcloud.financasmt.data.ops.project
import mz.ribcloud.financasmt.data.ops.toList
import org.json.JSONObject
import java.util.UUID

data class SyncStatus(
    val online: Boolean = false,
    val pending: Int = 0,
    val syncing: Boolean = false,
    val lastSyncAt: Long? = null,
    val deviceId: String? = null
)

/**
 * Offline-first sync runtime: Room outbox + append-only RTDB transport
 * (users/{uid}/ops/{opId}), com projeção determinística igual à web.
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

    @Volatile private var currentUid: String? = null
    @Volatile private var loadingUid: String? = null
    @Volatile private var loaded = false
    private var deviceId: String = ""
    private var lamport: Long = 0L
    private val ops = LinkedHashMap<String, OpEntry>()

    @Volatile private var online = false
    @Volatile private var syncing = false
    private var lastSyncAt: Long? = null
    @Volatile private var migrated = false
    @Volatile private var migrationRunning = false
    @Volatile private var flushRunning = false

    private var attachedUid: String? = null
    private var opsListener: ChildEventListener? = null
    private var connectedListener: ValueEventListener? = null
    private var recomputeJob: Job? = null

    fun init(context: Context) {
        appContext = context.applicationContext
        db = AppDatabase.get(appContext)
    }

    fun start(uid: String) {
        if (currentUid == uid && (loaded || loadingUid == uid)) return
        stopInternal()
        currentUid = uid
        loadingUid = uid
        loaded = false
        scope.launch { loadUser(uid) }
    }

    fun stop() {
        stopInternal()
        currentUid = null
    }

    private fun stopInternal() {
        detachFirebase()
        loadingUid = null
        loaded = false
        migrated = false
        migrationRunning = false
        online = false
        syncing = false
        lastSyncAt = null
        synchronized(ops) { ops.clear() }
        recomputeJob?.cancel()
        recomputeJob = null
        _projection.value = ProjectionState()
        _status.value = SyncStatus()
    }

    private fun detachFirebase() {
        val uid = attachedUid ?: return
        val database = FirebaseDatabase.getInstance()
        try {
            connectedListener?.let { database.getReference(".info/connected").removeEventListener(it) }
            opsListener?.let {
                database.getReference("users").child(uid).child("ops").removeEventListener(it)
            }
        } catch (e: Exception) {
            Log.w(TAG, "detach listeners: ${e.message}")
        }
        connectedListener = null
        opsListener = null
        attachedUid = null
    }

    private suspend fun loadUser(uid: String) {
        try {
            if (!::db.isInitialized) db = AppDatabase.get(appContext)
            var devId = db.metaDao().get("$uid::deviceId")
            if (devId.isNullOrEmpty()) {
                devId = UUID.randomUUID().toString()
                db.metaDao().put(MetaEntity("$uid::deviceId", devId))
            }
            deviceId = devId
            lamport = db.metaDao().get("$uid::lamport")?.toLongOrNull() ?: 0L
            migrated = db.metaDao().get("$uid::migrated") == "1"

            val stored = db.opDao().getOps(uid)
            synchronized(ops) {
                ops.clear()
                for (row in stored) {
                    val op = DataOp.fromJsonString(row.opJson) ?: continue
                    ops[op.opId] = OpEntry(op, row.synced)
                    if (op.lamport > lamport) lamport = op.lamport
                }
            }
            recomputeNow()
            loaded = true
            if (currentUid == uid) {
                attachFirebase(uid)
            }
        } catch (e: Exception) {
            Log.w(TAG, "Falha ao carregar dados locais: ${e.message}")
        } finally {
            if (loadingUid == uid) loadingUid = null
        }
    }

    private fun attachFirebase(uid: String) {
        detachFirebase()
        attachedUid = uid
        val database = FirebaseDatabase.getInstance()

        val connection = object : ValueEventListener {
            override fun onDataChange(snapshot: DataSnapshot) {
                val nowOnline = snapshot.getValue(Boolean::class.java) == true
                val wasOnline = online
                online = nowOnline
                emitStatus()
                if (nowOnline && currentUid == uid) {
                    scope.launch {
                        if (!migrated || !wasOnline) ensureRemoteMigration(uid)
                        flush(uid)
                    }
                }
            }

            override fun onCancelled(error: DatabaseError) {
                Log.w(TAG, "connection listener: ${error.message}")
            }
        }
        database.getReference(".info/connected").addValueEventListener(connection)
        connectedListener = connection

        val child = object : ChildEventListener {
            override fun onChildAdded(snapshot: DataSnapshot, previousChildName: String?) {
                val op = DataOp.fromFirebaseValue(snapshot.value) ?: return
                scope.launch {
                    var isNew = false
                    synchronized(ops) {
                        if (!ops.containsKey(op.opId)) {
                            ops[op.opId] = OpEntry(op, true)
                            if (op.lamport > lamport) lamport = op.lamport
                            isNew = true
                        }
                    }
                    if (isNew && currentUid == uid) {
                        if (op.lamport >= lamport) {
                            try {
                                db.metaDao().put(MetaEntity("$uid::lamport", lamport.toString()))
                            } catch (_: Exception) {
                            }
                        }
                        try {
                            db.opDao().upsert(OpEntity(op.opId, uid, op.toJsonString(), true))
                        } catch (e: Exception) {
                            Log.w(TAG, "persist remote op: ${e.message}")
                        }
                        scheduleRecompute()
                    }
                }
            }

            override fun onChildChanged(snapshot: DataSnapshot, previousChildName: String?) {}
            override fun onChildRemoved(snapshot: DataSnapshot) {}
            override fun onChildMoved(snapshot: DataSnapshot, previousChildName: String?) {}
            override fun onCancelled(error: DatabaseError) {
                Log.w(TAG, "ops listener: ${error.message}")
            }
        }
        database.getReference("users").child(uid).child("ops").addChildEventListener(child)
        opsListener = child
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

    suspend fun appendOp(type: String, payload: JSONObject, lamportOverride: Long? = null): DataOp {
        val uid = currentUid ?: throw IllegalStateException("Sem sessão ativa")
        var waited = 0
        while (!loaded && loadingUid != null && waited < 5000) {
            delay(20)
            waited += 20
        }
        val opLamport: Long = if (lamportOverride != null) {
            lamportOverride
        } else {
            lamport += 1
            try {
                db.metaDao().put(MetaEntity("$uid::lamport", lamport.toString()))
            } catch (_: Exception) {
            }
            lamport
        }
        val op = DataOp(
            opId = UUID.randomUUID().toString(),
            deviceId = deviceId.ifEmpty { "android-device" },
            lamport = opLamport,
            clientTs = System.currentTimeMillis(),
            schemaVersion = OPS_SCHEMA_VERSION,
            type = type,
            payload = payload,
            source = SOURCE_ANDROID
        )
        synchronized(ops) { ops[op.opId] = OpEntry(op, false) }
        try {
            db.opDao().upsert(OpEntity(op.opId, uid, op.toJsonString(), false))
        } catch (e: Exception) {
            Log.w(TAG, "persist local op: ${e.message}")
        }
        recomputeNow()
        scope.launch { flush(uid) }
        return op
    }

    private suspend fun flush(uid: String) {
        if (flushRunning || !online || currentUid != uid) return
        flushRunning = true
        syncing = true
        emitStatus()
        try {
            while (online && currentUid == uid) {
                val pending = synchronized(ops) {
                    ops.values.filter { !it.synced }.map { it.op }.sortedWith(::compareOps)
                }
                if (pending.isEmpty()) break
                var failed = false
                for (op in pending) {
                    if (!online || currentUid != uid) break
                    val opRef = FirebaseDatabase.getInstance()
                        .getReference("users").child(uid).child("ops").child(op.opId)
                    val ok = try {
                        opRef.setValue(op.toFirebaseMap()).await()
                        true
                    } catch (e: Exception) {
                        val exists = try {
                            opRef.get().await().exists()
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
                        db.opDao().upsert(OpEntity(op.opId, uid, op.toJsonString(), true))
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

    private suspend fun ensureRemoteMigration(uid: String) {
        if (migrated || migrationRunning || currentUid != uid) return
        migrationRunning = true
        try {
            val database = FirebaseDatabase.getInstance()
            val userRef = database.getReference("users").child(uid)
            val marker = userRef.child("meta").child("opsMigratedAt").get().await()
            if (marker.exists()) {
                migrated = true
                db.metaDao().put(MetaEntity("$uid::migrated", "1"))
                return
            }

            val collections = LinkedHashMap<String, Any?>()
            for (collection in DATA_COLLECTIONS) {
                try {
                    val snapshot = userRef.child(collection).get().await()
                    val list = toList(snapshot.value)
                    if (list.isNotEmpty()) collections[collection] = list
                } catch (e: Exception) {
                    Log.w(TAG, "legacy $collection: ${e.message}")
                }
            }

            val hasLegacy = collections.isNotEmpty()
            val localEmpty = synchronized(ops) { ops.isEmpty() }
            if (hasLegacy && localEmpty) {
                val remoteOps = try {
                    userRef.child("ops").get().await()
                } catch (_: Exception) {
                    null
                }
                if (remoteOps != null && !remoteOps.exists()) {
                    val op = buildSnapshotMergeOp(
                        opId = UUID.randomUUID().toString(),
                        deviceId = deviceId.ifEmpty { "android-device" },
                        clientTs = System.currentTimeMillis(),
                        collections = collections,
                        lamport = 0L,
                        source = SOURCE_ANDROID
                    )
                    synchronized(ops) { ops[op.opId] = OpEntry(op, false) }
                    try {
                        db.opDao().upsert(OpEntity(op.opId, uid, op.toJsonString(), false))
                    } catch (_: Exception) {
                    }
                    recomputeNow()
                }
            }

            userRef.child("meta").child("opsMigratedAt").setValue(System.currentTimeMillis()).await()
            migrated = true
            db.metaDao().put(MetaEntity("$uid::migrated", "1"))
            flush(uid)
        } catch (e: Exception) {
            Log.w(TAG, "Migração adiada: ${e.message}")
        } finally {
            migrationRunning = false
        }
    }

    suspend fun resetAccount() {
        val uid = currentUid ?: return
        val resetOp = appendOp("system.reset", JSONObject())
        synchronized(ops) {
            val removeIds = ops.keys.filter { it != resetOp.opId }
            for (id in removeIds) ops.remove(id)
        }
        try {
            val stored = db.opDao().getOps(uid)
            for (row in stored) {
                if (row.opId != resetOp.opId) db.opDao().delete(uid, row.opId)
            }
        } catch (_: Exception) {
        }
        recomputeNow()
        try {
            val userRef = FirebaseDatabase.getInstance().getReference("users").child(uid)
            for (collection in DATA_COLLECTIONS) {
                userRef.child(collection).removeValue().await()
            }
            userRef.child("profiles").removeValue().await()
            userRef.child("remote_commands").removeValue().await()
            userRef.child("meta").child("opsMigratedAt").setValue(System.currentTimeMillis()).await()
            migrated = true
            db.metaDao().put(MetaEntity("$uid::migrated", "1"))
        } catch (e: Exception) {
            Log.w(TAG, "reset remoto: ${e.message}")
        }
        flush(uid)
    }
}
