package com.example.app;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.hardware.Sensor;
import android.hardware.SensorManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;

import androidx.activity.result.ActivityResult;
import androidx.annotation.Nullable;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Pasos del día. Primero intenta Health Connect (si está disponible, hay permiso y tiene datos);
 * si no, usa TYPE_STEP_COUNTER con un servicio en primer plano que mantiene la base diaria.
 */
@CapacitorPlugin(
    name = "StepCounter",
    permissions = {
        @Permission(strings = {Manifest.permission.ACTIVITY_RECOGNITION}, alias = "activity")
    }
)
public class StepCounterPlugin extends Plugin {
    private static final String SOURCE_HEALTH = "health";
    private static final String SOURCE_SENSOR = "sensor";
    private static final String SOURCE_NONE = "none";

    private boolean hasStepSensor = false;
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    @Nullable private String resolvedSource = null;
    private final StepTrackingService.StepListener stepListener = steps -> {
        try {
            JSObject result = new JSObject();
            result.put("steps", steps);
            execute(() -> notifyListeners("steps", result));
        } catch (Exception ignored) {
            // Si el puente ya no está vivo, el servicio sigue guardando el contador.
        }
    };

    @Override
    public void load() {
        SensorManager manager = (SensorManager) getContext().getSystemService(Context.SENSOR_SERVICE);
        hasStepSensor = manager != null && manager.getDefaultSensor(Sensor.TYPE_STEP_COUNTER) != null;
    }

    @PluginMethod
    public void getToday(PluginCall call) {
        if (SOURCE_HEALTH.equals(resolvedSource)) {
            readHealth(call);
        } else if (SOURCE_SENSOR.equals(resolvedSource)) {
            startSensor(call);
        } else {
            resolveSource(call);
        }
    }

    /**
     * Decide la fuente una vez por proceso: Health Connect si está disponible, hay permiso y
     * tiene datos; en cualquier otro caso, el sensor con el servicio en primer plano.
     */
    private void resolveSource(final PluginCall call) {
        if (!HealthSteps.isAvailable(getContext())) {
            resolvedSource = SOURCE_SENSOR;
            startSensor(call);
            return;
        }
        final Context context = getContext();
        executor.execute(() -> {
            boolean granted = HealthSteps.hasPermission(context);
            if (!granted) {
                mainHandler.post(() -> requestHealthPermission(call));
                return;
            }
            boolean hasData = HealthSteps.hasData(context);
            Long today = hasData ? HealthSteps.today(context) : null;
            mainHandler.post(() -> {
                if (hasData) {
                    useHealth(call, today != null ? today : 0L);
                } else {
                    resolvedSource = SOURCE_SENSOR;
                    startSensor(call);
                }
            });
        });
    }

    private void requestHealthPermission(PluginCall call) {
        if (getActivity() == null) {
            resolvedSource = SOURCE_SENSOR;
            startSensor(call);
            return;
        }
        try {
            startActivityForResult(call, HealthSteps.permissionIntent(getContext()), "healthPermissionResult");
        } catch (Exception error) {
            resolvedSource = SOURCE_SENSOR;
            startSensor(call);
        }
    }

    @ActivityCallback
    private void healthPermissionResult(PluginCall call, ActivityResult result) {
        if (call == null) {
            return;
        }
        boolean granted = result.getResultCode() == Activity.RESULT_OK
            && HealthSteps.parseGranted(result.getResultCode(), result.getData());
        if (!granted) {
            resolvedSource = SOURCE_SENSOR;
            startSensor(call);
            return;
        }
        final Context context = getContext();
        executor.execute(() -> {
            boolean hasData = HealthSteps.hasData(context);
            Long today = hasData ? HealthSteps.today(context) : null;
            mainHandler.post(() -> {
                if (hasData) {
                    useHealth(call, today != null ? today : 0L);
                } else {
                    resolvedSource = SOURCE_SENSOR;
                    startSensor(call);
                }
            });
        });
    }

    private void useHealth(PluginCall call, long steps) {
        resolvedSource = SOURCE_HEALTH;
        Context context = getContext();
        StepState.setSource(context, SOURCE_HEALTH);
        StepTrackingService.clearStepListener(stepListener);
        try {
            context.stopService(new Intent(context, StepTrackingService.class));
        } catch (Exception ignored) {}
        JSObject result = new JSObject();
        result.put("available", true);
        result.put("steps", steps);
        result.put("source", SOURCE_HEALTH);
        call.resolve(result);
    }

    private void readHealth(PluginCall call) {
        final Context context = getContext();
        executor.execute(() -> {
            Long today = HealthSteps.today(context);
            JSObject result = new JSObject();
            result.put("available", true);
            result.put("steps", today != null ? today : 0L);
            result.put("source", SOURCE_HEALTH);
            call.resolve(result);
        });
    }

    private void startSensor(PluginCall call) {
        if (!hasStepSensor) {
            resolveUnavailable(call);
            return;
        }
        boolean needsActivity = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
            && getPermissionState("activity") != PermissionState.GRANTED;
        if (needsActivity) {
            requestPermissionForAlias("activity", call, "sensorPermissionResult");
            return;
        }
        finishSensor(call);
    }

    @PermissionCallback
    private void sensorPermissionResult(PluginCall call) {
        boolean activityGranted = Build.VERSION.SDK_INT < Build.VERSION_CODES.Q
            || getPermissionState("activity") == PermissionState.GRANTED;
        if (!activityGranted) {
            resolveUnavailable(call);
            return;
        }
        finishSensor(call);
    }

    private void resolveUnavailable(PluginCall call) {
        JSObject result = new JSObject();
        result.put("available", false);
        result.put("steps", -1);
        result.put("source", SOURCE_NONE);
        call.resolve(result);
    }

    private void finishSensor(PluginCall call) {
        resolvedSource = SOURCE_SENSOR;
        Context context = getContext();
        StepState.setSource(context, SOURCE_SENSOR);
        startTrackingService(context);
        StepTrackingService.setStepListener(stepListener);
        JSObject result = new JSObject();
        result.put("available", true);
        result.put("steps", StepState.todaySteps(context));
        result.put("source", SOURCE_SENSOR);
        call.resolve(result);
    }

    private void startTrackingService(Context context) {
        try {
            context.startForegroundService(new Intent(context, StepTrackingService.class));
        } catch (Exception ignored) {
            // El plugin sigue escuchando mientras la app esté abierta.
        }
    }

    /** Historial de pasos por fecha local (solo cuando la fuente es Health Connect). */
    @PluginMethod
    public void history(PluginCall call) {
        final int days = Math.max(1, call.getInt("days", 365));
        final Context context = getContext();
        if (!SOURCE_HEALTH.equals(resolvedSource)) {
            JSObject steps = new JSObject();
            if (SOURCE_SENSOR.equals(resolvedSource)) {
                Map<String, Long> pending = StepState.history(context);
                for (Map.Entry<String, Long> entry : pending.entrySet()) {
                    steps.put(entry.getKey(), entry.getValue());
                }
            }
            JSObject out = new JSObject();
            out.put("source", resolvedSource != null ? resolvedSource : "");
            out.put("steps", steps);
            call.resolve(out);
            return;
        }
        executor.execute(() -> {
            Map<String, Long> map = HealthSteps.history(context, days);
            JSObject steps = new JSObject();
            for (Map.Entry<String, Long> entry : map.entrySet()) {
                steps.put(entry.getKey(), entry.getValue());
            }
            JSObject result = new JSObject();
            result.put("source", SOURCE_HEALTH);
            result.put("steps", steps);
            call.resolve(result);
        });
    }

    @Override
    protected void handleOnDestroy() {
        StepTrackingService.clearStepListener(stepListener);
    }
}
