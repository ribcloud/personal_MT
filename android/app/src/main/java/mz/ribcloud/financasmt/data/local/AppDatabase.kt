package mz.ribcloud.financasmt.data.local

import android.content.Context
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase

@Entity(tableName = "ops", primaryKeys = ["uid", "opId"])
data class OpEntity(
    val opId: String,
    val uid: String,
    val opJson: String,
    val synced: Boolean
)

@Entity(tableName = "meta")
data class MetaEntity(
    @PrimaryKey val key: String,
    val value: String
)

@Dao
interface OpDao {
    @Query("SELECT * FROM ops WHERE uid = :uid")
    suspend fun getOps(uid: String): List<OpEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(entity: OpEntity)

    @Query("DELETE FROM ops WHERE uid = :uid AND opId = :opId")
    suspend fun delete(uid: String, opId: String)
}

@Dao
interface MetaDao {
    @Query("SELECT value FROM meta WHERE `key` = :key")
    suspend fun get(key: String): String?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun put(entity: MetaEntity)
}

@Database(entities = [OpEntity::class, MetaEntity::class], version = 3, exportSchema = false)
abstract class AppDatabase : RoomDatabase() {
    abstract fun opDao(): OpDao
    abstract fun metaDao(): MetaDao

    companion object {
        // Migrate inside Room's transaction. A key or storage failure rolls back all rows.
        private val encryptOps = object : androidx.room.migration.Migration(2, 3) {
            override fun migrate(db: androidx.sqlite.db.SupportSQLiteDatabase) {
                db.execSQL("CREATE TABLE ops_secure (opId TEXT NOT NULL, uid TEXT NOT NULL, opJson TEXT NOT NULL, synced INTEGER NOT NULL, PRIMARY KEY(uid, opId))")
                db.query("SELECT uid, opId, opJson, synced FROM ops").use { rows ->
                    while (rows.moveToNext()) {
                        val scope = rows.getString(0)
                        val id = rows.getString(1)
                        val encrypted = LocalCipher.encrypt(scope, id, rows.getString(2))
                        db.execSQL("INSERT INTO ops_secure (uid, opId, opJson, synced) VALUES (?, ?, ?, ?)",
                            arrayOf(scope, id, encrypted, rows.getInt(3)))
                    }
                }
                db.execSQL("DROP TABLE ops")
                db.execSQL("ALTER TABLE ops_secure RENAME TO ops")
            }
        }

        @Volatile
        private var instance: AppDatabase? = null

        fun get(context: Context): AppDatabase = instance ?: synchronized(this) {
            instance ?: Room.databaseBuilder(
                context.applicationContext,
                AppDatabase::class.java,
                "financas-mt.db"
            ).addMigrations(encryptOps).build().also { instance = it }
        }
    }
}
