package mz.ribcloud.financasmt.data.ops

import org.json.JSONArray
import org.json.JSONObject

fun JSONObject.nstr(key: String): String? {
    if (!has(key) || isNull(key)) return null
    val value = opt(key) ?: return null
    return if (value is String) value else value.toString()
}

fun JSONObject.str(key: String, default: String = ""): String = nstr(key) ?: default

fun JSONObject.dbl(key: String, default: Double = 0.0): Double {
    if (!has(key) || isNull(key)) return default
    return when (val value = opt(key)) {
        is Number -> value.toDouble()
        is String -> value.toDoubleOrNull() ?: default
        else -> default
    }
}

fun JSONObject.lng(key: String, default: Long = 0L): Long {
    if (!has(key) || isNull(key)) return default
    return when (val value = opt(key)) {
        is Number -> value.toLong()
        is String -> value.toLongOrNull() ?: default
        else -> default
    }
}

fun JSONObject.bool(key: String, default: Boolean = false): Boolean {
    if (!has(key) || isNull(key)) return default
    return optBoolean(key, default)
}

fun JSONObject.copyJson(): JSONObject = JSONObject(this.toString())

fun JSONObject.putAny(key: String, value: Any?): JSONObject {
    when (value) {
        null -> put(key, JSONObject.NULL)
        is JSONObject, is JSONArray -> put(key, value)
        is Map<*, *>, is Iterable<*>, is Array<*> -> put(key, plainToJson(value))
        else -> put(key, value)
    }
    return this
}

fun jsonObjectOf(vararg pairs: Pair<String, Any?>): JSONObject {
    val obj = JSONObject()
    for ((key, value) in pairs) obj.putAny(key, value)
    return obj
}

/** Converts plain Kotlin values (Map/List/primitives) into JSON values. */
fun plainToJson(value: Any?): Any {
    return when (value) {
        null -> JSONObject.NULL
        is JSONObject, is JSONArray -> value
        is Map<*, *> -> {
            val obj = JSONObject()
            for ((key, item) in value) {
                if (item == null) continue
                obj.put(key.toString(), plainToJson(item))
            }
            obj
        }
        is Iterable<*> -> {
            val array = JSONArray()
            for (item in value) {
                if (item != null) array.put(plainToJson(item))
            }
            array
        }
        is Array<*> -> {
            val array = JSONArray()
            for (item in value) {
                if (item != null) array.put(plainToJson(item))
            }
            array
        }
        is Boolean, is Number, is String -> value
        else -> value.toString()
    }
}

/** Converts JSON values into plain Kotlin values accepted by Firebase RTDB. */
fun jsonToPlain(value: Any?): Any? {
    return when (value) {
        null, JSONObject.NULL -> null
        is JSONObject -> {
            val map = LinkedHashMap<String, Any?>()
            val keys = value.keys()
            while (keys.hasNext()) {
                val key = keys.next()
                val plain = jsonToPlain(value.opt(key))
                if (plain != null) map[key] = plain
            }
            map
        }
        is JSONArray -> {
            val list = ArrayList<Any?>()
            for (i in 0 until value.length()) {
                val plain = jsonToPlain(value.opt(i))
                if (plain != null) list.add(plain)
            }
            list
        }
        else -> value
    }
}

fun toJsonObject(raw: Any?): JSONObject? {
    return when (raw) {
        null, JSONObject.NULL -> null
        is JSONObject -> raw
        is Map<*, *> -> plainToJson(raw) as? JSONObject
        is String -> try {
            JSONObject(raw)
        } catch (_: Exception) {
            null
        }
        else -> null
    }
}

fun toList(value: Any?): List<Any?> {
    return when (value) {
        null, JSONObject.NULL -> emptyList()
        is JSONArray -> {
            val result = ArrayList<Any?>()
            for (i in 0 until value.length()) {
                val item = value.opt(i)
                if (item != null && item != JSONObject.NULL) result.add(item)
            }
            result
        }
        is JSONObject -> {
            val result = ArrayList<Any?>()
            val keys = value.keys()
            while (keys.hasNext()) {
                val item = value.opt(keys.next())
                if (item != null && item != JSONObject.NULL) result.add(item)
            }
            result
        }
        is Map<*, *> -> value.values.filter { it != null }
        is Collection<*> -> value.filterNotNull()
        is Array<*> -> value.filterNotNull()
        else -> emptyList()
    }
}
