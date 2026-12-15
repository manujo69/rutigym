package com.example.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.provider.Settings;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.Map;

/**
 * Estado del contador compartido entre el plugin y el servicio en primer plano.
 *
 * TYPE_STEP_COUNTER da el total desde el arranque del teléfono. Para contar desde las 00:00 se
 * guarda la base del día y el último total conocido: al cambiar de día, la base del día nuevo es
 * el último total de ayer, de modo que los pasos de la mañana se cuentan completos aunque el
 * primer evento del día llegue más tarde.
 */
final class StepState {
    private static final String PREFS = "rutigym_steps";
    private static final String KEY_DAY = "day";
    private static final String KEY_BASELINE = "baseline";
    private static final String KEY_TOTAL = "total";
    private static final String KEY_TOTAL_DAY = "total_day";
    private static final String KEY_SOURCE = "source";
    private static final String KEY_CARRY = "carry";
    private static final String KEY_BOOT_COUNT = "boot_count";
    private static final String KEY_HISTORY_PREFIX = "hist_";

    private StepState() {}

    /** Procesa una lectura del sensor y devuelve los pasos de hoy. */
    static synchronized long onTotal(Context context, long total) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        LocalDate now = LocalDate.now();
        String today = now.toString();
        String savedDay = prefs.getString(KEY_DAY, "");
        long baseline = prefs.getLong(KEY_BASELINE, -1L);
        long lastTotal = prefs.getLong(KEY_TOTAL, -1L);
        String lastDay = prefs.getString(KEY_TOTAL_DAY, "");
        long carry = prefs.getLong(KEY_CARRY, 0L);
        int bootCount = Settings.Global.getInt(context.getContentResolver(), Settings.Global.BOOT_COUNT, -1);
        long savedBootCount = prefs.getLong(KEY_BOOT_COUNT, -1L);

        boolean bootChanged = bootCount >= 0 && savedBootCount >= 0 && bootCount != savedBootCount;
        boolean counterReset = lastTotal >= 0 && total < lastTotal;

        String closedDay = null;
        long closedSteps = 0L;

        if (bootChanged || counterReset) {
            // El teléfono se reinició: el sensor vuelve a cero, pero lo andado hoy se conserva.
            if (today.equals(savedDay)) {
                carry += Math.max(0L, lastTotal - Math.max(0L, baseline));
            } else {
                if (baseline >= 0 && lastTotal >= 0 && !savedDay.isEmpty()) {
                    closedDay = savedDay;
                    closedSteps = carry + Math.max(0L, lastTotal - Math.max(0L, baseline));
                }
                carry = 0L;
            }
            baseline = 0L;
            savedDay = today;
        } else if (!today.equals(savedDay) || baseline < 0) {
            if (baseline >= 0 && lastTotal >= 0 && !savedDay.isEmpty()) {
                closedDay = savedDay;
                closedSteps = carry + Math.max(0L, lastTotal - Math.max(0L, baseline));
            }
            boolean yesterday = lastTotal >= 0
                && total >= lastTotal
                && lastDay.equals(now.minusDays(1).toString());
            baseline = yesterday ? lastTotal : total;
            savedDay = today;
            carry = 0L;
        }

        SharedPreferences.Editor editor = prefs.edit()
            .putString(KEY_DAY, savedDay)
            .putLong(KEY_BASELINE, baseline)
            .putLong(KEY_TOTAL, total)
            .putString(KEY_TOTAL_DAY, today)
            .putLong(KEY_CARRY, carry)
            .putLong(KEY_BOOT_COUNT, bootCount);
        if (closedDay != null) {
            editor.putLong(KEY_HISTORY_PREFIX + closedDay, Math.max(0L, closedSteps));
        }
        editor.apply();
        return Math.max(0L, carry + Math.max(0L, total - Math.max(0L, baseline)));
    }

    /** Pasos de hoy, o -1 si todavía no hay una lectura de hoy. */
    static synchronized long todaySteps(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String today = LocalDate.now().toString();
        long baseline = prefs.getLong(KEY_BASELINE, -1L);
        long total = prefs.getLong(KEY_TOTAL, -1L);
        if (!today.equals(prefs.getString(KEY_DAY, "")) || baseline < 0 || total < 0) {
            return -1L;
        }
        long carry = prefs.getLong(KEY_CARRY, 0L);
        return Math.max(0L, carry + Math.max(0L, total - baseline));
    }

    /** Días ya cerrados por el servicio, listos para volcar en SQLite (fecha → pasos). */
    static synchronized Map<String, Long> history(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        Map<String, Long> out = new HashMap<>();
        for (Map.Entry<String, ?> entry : prefs.getAll().entrySet()) {
            if (entry.getKey().startsWith(KEY_HISTORY_PREFIX) && entry.getValue() instanceof Long) {
                String date = entry.getKey().substring(KEY_HISTORY_PREFIX.length());
                if (date.matches("\\d{4}-\\d{2}-\\d{2}")) {
                    out.put(date, (Long) entry.getValue());
                }
            }
        }
        return out;
    }

    /** Fuente elegida ("health" o "sensor"), para que el receptor de arranque sepa qué hacer. */
    static synchronized void setSource(Context context, String source) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_SOURCE, source)
            .apply();
    }

    static synchronized String getSource(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString(KEY_SOURCE, "");
    }
}
