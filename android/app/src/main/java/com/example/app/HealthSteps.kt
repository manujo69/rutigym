package com.example.app

import android.content.Context
import android.content.Intent
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.request.AggregateGroupByPeriodRequest
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import kotlinx.coroutines.runBlocking
import java.time.Instant
import java.time.LocalDate
import java.time.Period
import java.time.ZoneId

/** Puente con Health Connect: disponibilidad, permiso y pasos agregados por día. */
object HealthSteps {
    private const val PROVIDER = "com.google.android.apps.healthdata"
    private val readSteps = HealthPermission.getReadPermission(StepsRecord::class)

    @JvmStatic
    fun isAvailable(context: Context): Boolean {
        if (android.os.Build.VERSION.SDK_INT < 28) return false
        return HealthConnectClient.getSdkStatus(context, PROVIDER) == HealthConnectClient.SDK_AVAILABLE
    }

    @JvmStatic
    fun permissionIntent(context: Context): Intent =
        PermissionController.createRequestPermissionResultContract()
            .createIntent(context, setOf(readSteps))

    @JvmStatic
    fun parseGranted(resultCode: Int, data: Intent?): Boolean = runCatching {
        PermissionController.createRequestPermissionResultContract()
            .parseResult(resultCode, data)
            .contains(readSteps)
    }.getOrDefault(false)

    @JvmStatic
    fun hasPermission(context: Context): Boolean = runBlocking {
        try {
            HealthConnectClient.getOrCreate(context)
                .permissionController
                .getGrantedPermissions()
                .contains(readSteps)
        } catch (e: Exception) {
            false
        }
    }

    /** ¿Hay algún registro de pasos en los últimos días? Evita elegir HC si está vacío. */
    @JvmStatic
    fun hasData(context: Context): Boolean = runBlocking {
        try {
            val zone = ZoneId.systemDefault()
            val now = Instant.now()
            val start = LocalDate.now(zone).minusDays(7).atStartOfDay(zone).toInstant()
            val response = HealthConnectClient.getOrCreate(context).readRecords(
                ReadRecordsRequest(
                    recordType = StepsRecord::class,
                    timeRangeFilter = TimeRangeFilter.between(start, now),
                    pageSize = 1
                )
            )
            response.records.isNotEmpty()
        } catch (e: Exception) {
            false
        }
    }

    /** Pasos de hoy desde las 00:00 locales, o null si HC no tiene datos para hoy. */
    @JvmStatic
    fun today(context: Context): Long? = runBlocking {
        try {
            val zone = ZoneId.systemDefault()
            val start = LocalDate.now(zone).atStartOfDay(zone).toInstant()
            val response = HealthConnectClient.getOrCreate(context).aggregate(
                AggregateRequest(
                    metrics = setOf(StepsRecord.COUNT_TOTAL),
                    timeRangeFilter = TimeRangeFilter.between(start, Instant.now())
                )
            )
            response[StepsRecord.COUNT_TOTAL]
        } catch (e: Exception) {
            -1L
        }
    }

    /** Pasos por fecha local de los últimos `days` días. */
    @JvmStatic
    fun history(context: Context, days: Int): Map<String, Long> = runBlocking {
        try {
            val zone = ZoneId.systemDefault()
            val today = LocalDate.now(zone)
            val start = today.minusDays((days - 1).coerceAtLeast(0).toLong()).atStartOfDay()
            val end = today.plusDays(1).atStartOfDay()
            val response = HealthConnectClient.getOrCreate(context).aggregateGroupByPeriod(
                AggregateGroupByPeriodRequest(
                    metrics = setOf(StepsRecord.COUNT_TOTAL),
                    timeRangeFilter = TimeRangeFilter.between(start, end),
                    timeRangeSlicer = Period.ofDays(1)
                )
            )
            val out = mutableMapOf<String, Long>()
            for (bucket in response) {
                val steps = bucket.result[StepsRecord.COUNT_TOTAL] ?: continue
                out[bucket.startTime.toLocalDate().toString()] = steps
            }
            out
        } catch (e: Exception) {
            emptyMap()
        }
    }
}
