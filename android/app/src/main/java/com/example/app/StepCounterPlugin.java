package com.example.app;

import android.Manifest;
import android.content.Context;
import android.content.SharedPreferences;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Build;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * Pasos del día a partir del sensor TYPE_STEP_COUNTER.
 *
 * El sensor informa los pasos desde el arranque del teléfono, así que se guarda
 * una línea base por fecha local: los pasos del día son la diferencia.
 */
@CapacitorPlugin(
    name = "StepCounter",
    permissions = {@Permission(strings = {Manifest.permission.ACTIVITY_RECOGNITION}, alias = "activity")}
)
public class StepCounterPlugin extends Plugin implements SensorEventListener {

    private static final String PREFS = "rutigym_steps";

    private SensorManager sensorManager;
    private Sensor stepSensor;
    private long baseline = -1L;
    private long latest = -1L;
    private boolean listening = false;

    @Override
    public void load() {
        sensorManager = (SensorManager) getContext().getSystemService(Context.SENSOR_SERVICE);
        if (sensorManager != null) {
            stepSensor = sensorManager.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
        }
    }

    @PluginMethod
    public void getToday(PluginCall call) {
        if (needsPermission()) {
            requestPermissionForAlias("activity", call, "activityResult");
            return;
        }
        respond(call);
    }

    @PermissionCallback
    private void activityResult(PluginCall call) {
        if (needsPermission()) {
            JSObject result = new JSObject();
            result.put("available", false);
            result.put("steps", -1);
            call.resolve(result);
            return;
        }
        respond(call);
    }

    private boolean needsPermission() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
            && getPermissionState("activity") != PermissionState.GRANTED;
    }

    private void respond(PluginCall call) {
        JSObject result = new JSObject();
        boolean available = stepSensor != null && !needsPermission();
        result.put("available", available);
        if (!available) {
            result.put("steps", -1);
            call.resolve(result);
            return;
        }
        startListening();
        result.put("steps", todaySteps());
        call.resolve(result);
    }

    private void startListening() {
        if (!listening && stepSensor != null && sensorManager != null) {
            sensorManager.registerListener(this, stepSensor, SensorManager.SENSOR_DELAY_NORMAL);
            listening = true;
        }
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        if (event.sensor.getType() != Sensor.TYPE_STEP_COUNTER) {
            return;
        }
        latest = (long) event.values[0];
        ensureBaseline(latest);

        JSObject result = new JSObject();
        result.put("steps", todaySteps());
        notifyListeners("steps", result);
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {}

    /** Fija la base del día; si el teléfono se reinició, la base cae al valor actual. */
    private void ensureBaseline(long total) {
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String today = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
        String savedDay = prefs.getString("day", "");
        long saved = prefs.getLong("baseline", -1L);

        if (!today.equals(savedDay) || saved < 0 || total < saved) {
            baseline = total;
            prefs.edit().putString("day", today).putLong("baseline", baseline).apply();
            return;
        }
        baseline = saved;
    }

    /** -1 mientras el sensor no haya dado una lectura en esta ejecución. */
    private long todaySteps() {
        if (baseline < 0 || latest < 0) {
            return -1L;
        }
        return Math.max(0, latest - baseline);
    }

    @Override
    protected void handleOnDestroy() {
        if (sensorManager != null && listening) {
            sensorManager.unregisterListener(this);
            listening = false;
        }
    }
}
