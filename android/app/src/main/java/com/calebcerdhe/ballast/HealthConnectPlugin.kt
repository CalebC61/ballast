package com.calebcerdhe.ballast

import androidx.activity.result.ActivityResult
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.records.Record
import androidx.health.connect.client.records.metadata.Metadata
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import androidx.health.connect.client.units.kilocalories
import androidx.health.connect.client.units.meters
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import java.time.Instant
import java.time.ZoneId
import kotlin.math.roundToInt
import kotlin.reflect.KClass
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

@CapacitorPlugin(name = "HealthConnect")
class HealthConnectPlugin : Plugin() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun handleOnDestroy() {
        scope.cancel()
        super.handleOnDestroy()
    }

    @PluginMethod
    fun availability(call: PluginCall) {
        val status = when (HealthConnectClient.getSdkStatus(context)) {
            HealthConnectClient.SDK_AVAILABLE -> "available"
            HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED -> "update"
            else -> "unavailable"
        }
        call.resolve(JSObject().put("status", status))
    }

    @PluginMethod
    fun permissions(call: PluginCall) {
        scope.launch {
            try {
                val client = clientOrNull()
                val granted = client?.permissionController?.getGrantedPermissions().orEmpty()
                call.resolve(JSObject().put("granted", granted.contains(writeExercise())))
            } catch (_: Exception) {
                call.resolve(JSObject().put("granted", false))
            }
        }
    }

    @PluginMethod
    fun connect(call: PluginCall) {
        if (HealthConnectClient.getSdkStatus(context) != HealthConnectClient.SDK_AVAILABLE) {
            call.reject("Health Connect isn't available on this phone.")
            return
        }
        val permissions = setOf(writeExercise(), writeDistance(), writeCalories(), readHeart())
        val intent = PermissionController.createRequestPermissionResultContract().createIntent(context, permissions)
        startActivityForResult(call, intent, "permissionResult")
    }

    @ActivityCallback
    fun permissionResult(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        val granted = PermissionController.createRequestPermissionResultContract()
            .parseResult(result.resultCode, result.data)
        call.resolve(JSObject().put("granted", granted.contains(writeExercise())))
    }

    @PluginMethod
    fun disconnect(call: PluginCall) {
        scope.launch {
            try {
                clientOrNull()?.permissionController?.revokeAllPermissions()
                call.resolve()
            } catch (error: Exception) {
                call.reject(error.message ?: "Could not disconnect Health Connect.")
            }
        }
    }

    @PluginMethod
    fun insert(call: PluginCall) {
        scope.launch {
            try {
                val client = clientOrNull() ?: run {
                    call.reject("Health Connect isn't available on this phone.")
                    return@launch
                }
                val granted = client.permissionController.getGrantedPermissions()
                if (!granted.contains(writeExercise())) {
                    call.reject("Health Connect permission is needed to save workouts.")
                    return@launch
                }
                val start = Instant.parse(call.getString("start"))
                val end = Instant.parse(call.getString("end"))
                val clientId = call.getString("clientId") ?: "ballast"
                val version = System.currentTimeMillis()
                val records = mutableListOf<Record>(
                    ExerciseSessionRecord(
                        startTime = start,
                        startZoneOffset = offset(start),
                        endTime = end,
                        endZoneOffset = offset(end),
                        metadata = Metadata.manualEntry(clientRecordId = clientId, clientRecordVersion = version),
                        exerciseType = exerciseType(call.getString("exerciseType")),
                        title = call.getString("title") ?: "Workout",
                    ),
                )
                var distanceIndex = -1
                var caloriesIndex = -1
                val distance = if (call.data.has("distanceM")) call.data.optDouble("distanceM", 0.0) else 0.0
                val kcal = if (call.data.has("kcal")) call.data.optDouble("kcal", 0.0) else 0.0
                if (distance > 0 && granted.contains(writeDistance())) {
                    distanceIndex = records.size
                    records += DistanceRecord(
                        startTime = start,
                        startZoneOffset = offset(start),
                        endTime = end,
                        endZoneOffset = offset(end),
                        distance = distance.meters,
                        metadata = Metadata.manualEntry(clientRecordId = "$clientId:distance", clientRecordVersion = version),
                    )
                }
                if (kcal > 0 && granted.contains(writeCalories())) {
                    caloriesIndex = records.size
                    records += ActiveCaloriesBurnedRecord(
                        startTime = start,
                        startZoneOffset = offset(start),
                        endTime = end,
                        endZoneOffset = offset(end),
                        energy = kcal.kilocalories,
                        metadata = Metadata.manualEntry(clientRecordId = "$clientId:kcal", clientRecordVersion = version),
                    )
                }
                val ids = client.insertRecords(records).recordIdsList
                val payload = JSObject().put("sessionId", ids.getOrNull(0))
                if (distanceIndex >= 0) payload.put("distanceId", ids.getOrNull(distanceIndex))
                if (caloriesIndex >= 0) payload.put("caloriesId", ids.getOrNull(caloriesIndex))
                call.resolve(payload)
            } catch (error: Exception) {
                call.reject(error.message ?: "Could not write the workout to Health Connect.")
            }
        }
    }

    @PluginMethod
    fun remove(call: PluginCall) {
        scope.launch {
            try {
                val client = clientOrNull()
                val records = call.getArray("records")
                if (client != null && records != null) {
                    for (index in 0 until records.length()) {
                        val item = records.getJSONObject(index) ?: continue
                        val id = item.optString("id")
                        if (id.isBlank()) continue
                        try {
                            client.deleteRecords(recordClass(item.optString("kind")), listOf(id), emptyList())
                        } catch (_: Exception) {
                            // A record that is already gone should not stop the rest.
                        }
                    }
                }
                call.resolve()
            } catch (error: Exception) {
                call.reject(error.message ?: "Could not remove the Health Connect workout.")
            }
        }
    }

    @PluginMethod
    fun heartRate(call: PluginCall) {
        scope.launch {
            try {
                val client = clientOrNull()
                val start = call.getString("start")?.let(Instant::parse)
                val end = call.getString("end")?.let(Instant::parse)
                if (client == null || start == null || end == null || !start.isBefore(end)) {
                    call.resolve(JSObject())
                    return@launch
                }
                val granted = client.permissionController.getGrantedPermissions()
                if (!granted.contains(readHeart())) {
                    call.resolve(JSObject())
                    return@launch
                }
                val response = client.readRecords(
                    ReadRecordsRequest<HeartRateRecord>(timeRangeFilter = TimeRangeFilter.between(start, end)),
                )
                val beats = response.records.flatMap { record -> record.samples.map { it.beatsPerMinute } }
                val peak = beats.maxOrNull()
                if (peak == null) call.resolve(JSObject())
                else call.resolve(JSObject().put("avg", beats.average().roundToInt()).put("max", peak.toInt()))
            } catch (_: Exception) {
                call.resolve(JSObject())
            }
        }
    }

    private fun clientOrNull(): HealthConnectClient? {
        return try {
            if (HealthConnectClient.getSdkStatus(context) != HealthConnectClient.SDK_AVAILABLE) null
            else HealthConnectClient.getOrCreate(context)
        } catch (_: Exception) {
            null
        }
    }

    private fun offset(instant: Instant) = ZoneId.systemDefault().rules.getOffset(instant)

    private fun writeExercise() = HealthPermission.getWritePermission(ExerciseSessionRecord::class)

    private fun writeDistance() = HealthPermission.getWritePermission(DistanceRecord::class)

    private fun writeCalories() = HealthPermission.getWritePermission(ActiveCaloriesBurnedRecord::class)

    private fun readHeart() = HealthPermission.getReadPermission(HeartRateRecord::class)

    private fun exerciseType(name: String?) = when (name) {
        "running" -> ExerciseSessionRecord.EXERCISE_TYPE_RUNNING
        "hiking" -> ExerciseSessionRecord.EXERCISE_TYPE_HIKING
        "walking" -> ExerciseSessionRecord.EXERCISE_TYPE_WALKING
        "hiit" -> ExerciseSessionRecord.EXERCISE_TYPE_HIGH_INTENSITY_INTERVAL_TRAINING
        "bootcamp" -> ExerciseSessionRecord.EXERCISE_TYPE_BOOT_CAMP
        "other" -> ExerciseSessionRecord.EXERCISE_TYPE_OTHER_WORKOUT
        else -> ExerciseSessionRecord.EXERCISE_TYPE_STRENGTH_TRAINING
    }

    private fun recordClass(kind: String): KClass<out Record> = when (kind) {
        "distance" -> DistanceRecord::class
        "calories" -> ActiveCaloriesBurnedRecord::class
        else -> ExerciseSessionRecord::class
    }
}
