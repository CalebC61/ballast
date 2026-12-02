package com.calebcerdhe.ballast;

import androidx.activity.result.ActivityResult;
import androidx.health.connect.client.HealthConnectClient;
import androidx.health.connect.client.PermissionController;
import androidx.health.connect.client.permission.HealthPermission;
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord;
import androidx.health.connect.client.records.DistanceRecord;
import androidx.health.connect.client.records.ExerciseSessionRecord;
import androidx.health.connect.client.records.HeartRateRecord;
import androidx.health.connect.client.records.Record;
import androidx.health.connect.client.records.metadata.Metadata;
import androidx.health.connect.client.request.ReadRecordsRequest;
import androidx.health.connect.client.response.InsertRecordsResponse;
import androidx.health.connect.client.response.ReadRecordsResponse;
import androidx.health.connect.client.time.TimeRangeFilter;
import androidx.health.connect.client.units.Energy;
import androidx.health.connect.client.units.Length;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import kotlin.coroutines.Continuation;
import kotlin.jvm.JvmClassMappingKt;
import kotlin.jvm.functions.Function2;
import kotlin.reflect.KClass;
import kotlinx.coroutines.BuildersKt;
import kotlinx.coroutines.CoroutineScope;
import kotlinx.coroutines.Dispatchers;
import org.json.JSONObject;

@CapacitorPlugin(name = "HealthConnect")
public class HealthConnectPlugin extends Plugin {
    @PluginMethod
    public void availability(PluginCall call) {
        int status = HealthConnectClient.getSdkStatus(getContext());
        String name = "unavailable";
        if (status == HealthConnectClient.SDK_AVAILABLE) name = "available";
        else if (status == HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED) name = "update";
        call.resolve(new JSObject().put("status", name));
    }

    @PluginMethod
    public void permissions(PluginCall call) {
        try {
            HealthConnectClient client = clientOrNull();
            boolean granted = client != null && granted(client).contains(writeExercise());
            call.resolve(new JSObject().put("granted", granted));
        } catch (Exception error) {
            call.resolve(new JSObject().put("granted", false));
        }
    }

    @PluginMethod
    public void connect(PluginCall call) {
        if (HealthConnectClient.getSdkStatus(getContext()) != HealthConnectClient.SDK_AVAILABLE) {
            call.reject("Health Connect isn't available on this phone.");
            return;
        }
        Set<String> permissions = new HashSet<>();
        permissions.add(writeExercise());
        permissions.add(writeDistance());
        permissions.add(writeCalories());
        permissions.add(readHeart());
        android.content.Intent intent = PermissionController.createRequestPermissionResultContract().createIntent(getContext(), permissions);
        startActivityForResult(call, intent, "permissionResult");
    }

    @ActivityCallback
    public void permissionResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Set<String> granted = PermissionController.createRequestPermissionResultContract().parseResult(result.getResultCode(), result.getData());
        call.resolve(new JSObject().put("granted", granted.contains(writeExercise())));
    }

    @PluginMethod
    public void disconnect(PluginCall call) {
        try {
            HealthConnectClient client = clientOrNull();
            if (client != null) {
                block(cont -> client.getPermissionController().revokeAllPermissions(cont));
            }
            call.resolve();
        } catch (Exception error) {
            call.reject(error.getMessage() != null ? error.getMessage() : "Could not disconnect Health Connect.");
        }
    }

    @PluginMethod
    public void insert(PluginCall call) {
        try {
            HealthConnectClient client = clientOrNull();
            if (client == null) {
                call.reject("Health Connect isn't available on this phone.");
                return;
            }
            Set<String> granted = granted(client);
            if (!granted.contains(writeExercise())) {
                call.reject("Health Connect permission is needed to save workouts.");
                return;
            }
            Instant start = Instant.parse(call.getString("start"));
            Instant end = Instant.parse(call.getString("end"));
            String clientId = call.getString("clientId", "ballast");
            long version = System.currentTimeMillis();
            List<Record> records = new ArrayList<>();
            records.add(new ExerciseSessionRecord(
                start, offset(start), end, offset(end),
                Metadata.manualEntry(clientId, version),
                exerciseType(call.getString("exerciseType")),
                call.getString("title", "Workout")
            ));
            int distanceIndex = -1;
            int caloriesIndex = -1;
            double distance = call.getData().has("distanceM") ? call.getData().optDouble("distanceM", 0) : 0;
            double kcal = call.getData().has("kcal") ? call.getData().optDouble("kcal", 0) : 0;
            if (distance > 0 && granted.contains(writeDistance())) {
                distanceIndex = records.size();
                records.add(new DistanceRecord(
                    start, offset(start), end, offset(end),
                    Length.meters(distance),
                    Metadata.manualEntry(clientId + ":distance", version)
                ));
            }
            if (kcal > 0 && granted.contains(writeCalories())) {
                caloriesIndex = records.size();
                records.add(new ActiveCaloriesBurnedRecord(
                    start, offset(start), end, offset(end),
                    Energy.kilocalories(kcal),
                    Metadata.manualEntry(clientId + ":kcal", version)
                ));
            }
            InsertRecordsResponse response = block(cont -> client.insertRecords(records, cont));
            List<String> ids = response.getRecordIdsList();
            JSObject payload = new JSObject().put("sessionId", ids.isEmpty() ? null : ids.get(0));
            if (distanceIndex >= 0 && distanceIndex < ids.size()) payload.put("distanceId", ids.get(distanceIndex));
            if (caloriesIndex >= 0 && caloriesIndex < ids.size()) payload.put("caloriesId", ids.get(caloriesIndex));
            call.resolve(payload);
        } catch (Exception error) {
            call.reject(error.getMessage() != null ? error.getMessage() : "Could not write the workout to Health Connect.");
        }
    }

    @PluginMethod
    public void remove(PluginCall call) {
        try {
            HealthConnectClient client = clientOrNull();
            JSArray records = call.getArray("records");
            if (client != null && records != null) {
                for (int i = 0; i < records.length(); i++) {
                    JSONObject item = records.getJSONObject(i);
                    String id = item.optString("id");
                    if (id.isEmpty()) continue;
                    try {
                        KClass<? extends Record> type = recordClass(item.optString("kind"));
                        block(cont -> client.deleteRecords(type, Collections.singletonList(id), Collections.emptyList(), cont));
                    } catch (Exception ignored) {
                        // A record that is already gone should not stop the rest.
                    }
                }
            }
            call.resolve();
        } catch (Exception error) {
            call.reject(error.getMessage() != null ? error.getMessage() : "Could not remove the Health Connect workout.");
        }
    }

    @PluginMethod
    public void heartRate(PluginCall call) {
        try {
            HealthConnectClient client = clientOrNull();
            String startRaw = call.getString("start");
            String endRaw = call.getString("end");
            if (client == null || startRaw == null || endRaw == null) {
                call.resolve(new JSObject());
                return;
            }
            Instant start = Instant.parse(startRaw);
            Instant end = Instant.parse(endRaw);
            if (!start.isBefore(end) || !granted(client).contains(readHeart())) {
                call.resolve(new JSObject());
                return;
            }
            ReadRecordsRequest<HeartRateRecord> request = new ReadRecordsRequest<>(
                JvmClassMappingKt.getKotlinClass(HeartRateRecord.class),
                TimeRangeFilter.between(start, end),
                Collections.emptySet(),
                true,
                1000,
                null
            );
            ReadRecordsResponse<HeartRateRecord> response = block(cont -> client.readRecords(request, cont));
            long sum = 0;
            long count = 0;
            long max = 0;
            for (HeartRateRecord record : response.getRecords()) {
                for (HeartRateRecord.Sample sample : record.getSamples()) {
                    long bpm = sample.getBeatsPerMinute();
                    sum += bpm;
                    count += 1;
                    if (bpm > max) max = bpm;
                }
            }
            if (count == 0) call.resolve(new JSObject());
            else call.resolve(new JSObject().put("avg", Math.round((double) sum / count)).put("max", max));
        } catch (Exception error) {
            call.resolve(new JSObject());
        }
    }

    private HealthConnectClient clientOrNull() {
        try {
            if (getContext() == null || HealthConnectClient.getSdkStatus(getContext()) != HealthConnectClient.SDK_AVAILABLE) return null;
            return HealthConnectClient.getOrCreate(getContext());
        } catch (Exception error) {
            return null;
        }
    }

    @SuppressWarnings("unchecked")
    private Set<String> granted(HealthConnectClient client) throws InterruptedException {
        return block(cont -> client.getPermissionController().getGrantedPermissions(cont));
    }

    @SuppressWarnings({"unchecked", "rawtypes"})
    private static <T> T block(Suspend<T> call) throws InterruptedException {
        return (T) BuildersKt.runBlocking(Dispatchers.getIO(), (Function2<CoroutineScope, Continuation, Object>) (scope, continuation) -> call.run(continuation));
    }

    private interface Suspend<T> {
        Object run(Continuation<? super T> continuation);
    }

    private static ZoneOffset offset(Instant instant) {
        return ZoneId.systemDefault().getRules().getOffset(instant);
    }

    private static String writeExercise() {
        return HealthPermission.getWritePermission(JvmClassMappingKt.getKotlinClass(ExerciseSessionRecord.class));
    }

    private static String writeDistance() {
        return HealthPermission.getWritePermission(JvmClassMappingKt.getKotlinClass(DistanceRecord.class));
    }

    private static String writeCalories() {
        return HealthPermission.getWritePermission(JvmClassMappingKt.getKotlinClass(ActiveCaloriesBurnedRecord.class));
    }

    private static String readHeart() {
        return HealthPermission.getReadPermission(JvmClassMappingKt.getKotlinClass(HeartRateRecord.class));
    }

    private static int exerciseType(String name) {
        if ("running".equals(name)) return ExerciseSessionRecord.EXERCISE_TYPE_RUNNING;
        if ("hiking".equals(name)) return ExerciseSessionRecord.EXERCISE_TYPE_HIKING;
        if ("walking".equals(name)) return ExerciseSessionRecord.EXERCISE_TYPE_WALKING;
        if ("hiit".equals(name)) return ExerciseSessionRecord.EXERCISE_TYPE_HIGH_INTENSITY_INTERVAL_TRAINING;
        if ("bootcamp".equals(name)) return ExerciseSessionRecord.EXERCISE_TYPE_BOOT_CAMP;
        if ("other".equals(name)) return ExerciseSessionRecord.EXERCISE_TYPE_OTHER_WORKOUT;
        return ExerciseSessionRecord.EXERCISE_TYPE_STRENGTH_TRAINING;
    }

    private static KClass<? extends Record> recordClass(String kind) {
        if ("distance".equals(kind)) return JvmClassMappingKt.getKotlinClass(DistanceRecord.class);
        if ("calories".equals(kind)) return JvmClassMappingKt.getKotlinClass(ActiveCaloriesBurnedRecord.class);
        return JvmClassMappingKt.getKotlinClass(ExerciseSessionRecord.class);
    }
}
