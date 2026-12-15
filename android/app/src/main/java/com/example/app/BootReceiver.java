package com.example.app;

import android.Manifest;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.hardware.Sensor;
import android.hardware.SensorManager;
import android.os.Build;

/** Reinicia el servicio de pasos tras un reinicio si el sensor es la fuente activa. */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
        if (!Intent.ACTION_BOOT_COMPLETED.equals(action)
            && !Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
            return;
        }
        if (!"sensor".equals(StepState.getSource(context))) {
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
            && context.checkSelfPermission(Manifest.permission.ACTIVITY_RECOGNITION)
                != PackageManager.PERMISSION_GRANTED) {
            return;
        }
        SensorManager manager = (SensorManager) context.getSystemService(Context.SENSOR_SERVICE);
        if (manager == null || manager.getDefaultSensor(Sensor.TYPE_STEP_COUNTER) == null) {
            return;
        }
        try {
            context.startForegroundService(new Intent(context, StepTrackingService.class));
        } catch (Exception ignored) {
            // Si el sistema no permite arrancarlo ahora, se reintentará al abrir la app.
        }
    }
}
