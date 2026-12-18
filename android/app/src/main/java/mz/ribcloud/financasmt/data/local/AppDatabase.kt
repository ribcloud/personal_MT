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

@Entity(tableName = "ops")
data class OpEntity(
    @PrimaryKey val opId: String,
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

@Database(entities = [OpEntity::class, MetaEntity::class], version = 2, exportSchema = false)
abstract class AppDatabase : RoomDatabase() {
    abstract fun opDao(): OpDao
    abstract fun metaDao(): MetaDao

    companion object {
        @Volatile
        private var instance: AppDatabase? = null

        fun get(context: Context): AppDatabase = instance ?: synchronized(this) {
            instance ?: Room.databaseBuilder(
                context.applicationContext,
                AppDatabase::class.java,
                "financas-mt.db"
            ).fallbackToDestructiveMigration().build().also { instance = it }
        }
    }
}
