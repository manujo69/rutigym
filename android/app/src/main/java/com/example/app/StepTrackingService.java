package com.example.app;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Build;
import android.os.IBinder;

import androidx.annotation.Nullable;

/**
 * Servicio en primer plano que mantiene la base diaria de pasos al día aunque la app esté
 * cerrada. Solo se usa cuando Health Connect no está disponible o no tiene datos.
 */
public class StepTrackingService extends Service implements SensorEventListener {
    private static final String CHANNEL_ID = "step_tracking";
    private static final int NOTIFICATION_ID = 4101;

    /** El plugin se suscribe aquí para recibir los pasos ya calculados (un solo dueño del sensor). */
    public interface StepListener {
        void onSteps(long steps);
    }

    private static volatile StepListener stepListener;

    public static void setStepListener(StepListener listener) {
        stepListener = listener;
    }

    public static void clearStepListener(StepListener listener) {
        if (stepListener == listener) {
            stepListener = null;
        }
    }

    private SensorManager sensorManager;
    private Sensor stepSensor;
    private boolean listening = false;

    @Override
    public void onCreate() {
        super.onCreate();
        sensorManager = (SensorManager) getSystemService(Context.SENSOR_SERVICE);
        if (sensorManager != null) {
            stepSensor = sensorManager.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
        }
        createChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (stepSensor == null || !hasActivityPermission()) {
            stopSelf();
            return START_NOT_STICKY;
        }
        try {
            startInForeground();
        } catch (SecurityException error) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (!listening && sensorManager != null) {
            listening = sensorManager.registerListener(this, stepSensor, SensorManager.SENSOR_DELAY_NORMAL);
        }
        return START_STICKY;
    }

    private void startInForeground() {
        Notification notification = new Notification.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_step_notification)
            .setContentTitle("Rutigym")
            .setContentText("Contando pasos")
            .setOngoing(true)
            .build();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH);
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
    }

    private void createChannel() {
        NotificationChannel channel = new NotificationChannel(
            CHANNEL_ID,
            "Contador de pasos",
            NotificationManager.IMPORTANCE_LOW
        );
        channel.setDescription("Mantiene el conteo de pasos desde las 00:00.");
        channel.setShowBadge(false);
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager != null) {
            manager.createNotificationChannel(channel);
        }
    }

    private boolean hasActivityPermission() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            return true;
        }
        return checkSelfPermission(Manifest.permission.ACTIVITY_RECOGNITION)
            == PackageManager.PERMISSION_GRANTED;
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        if (event.sensor.getType() != Sensor.TYPE_STEP_COUNTER) {
            return;
        }
        long steps = StepState.onTotal(this, (long) event.values[0]);
        StepListener listener = stepListener;
        if (listener != null) {
            listener.onSteps(steps);
        }
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {}

    @Override
    public void onDestroy() {
        if (sensorManager != null && listening) {
            sensorManager.unregisterListener(this);
            listening = false;
        }
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
