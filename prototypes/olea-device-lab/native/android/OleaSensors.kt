package org.olea.prototype

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorManager
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import org.json.JSONArray
import org.json.JSONObject

/** Inventory, not measurements. Invoke locally, with no identifier collection or transmission. */
object OleaSensors {
    fun inventory(context: Context): JSONObject {
        val manager = context.getSystemService(SensorManager::class.java)
        val sensors = JSONArray()
        manager?.getSensorList(Sensor.TYPE_ALL)?.forEach { s ->
            sensors.put(JSONObject().put("type", s.type)
                .put("androidType", s.stringType)
                .put("reportingMode", s.reportingMode)
                .put("minimumDelayUs", s.minDelay)
                .put("maximumRange", s.maximumRange.toDouble().takeIf { it.isFinite() } ?: JSONObject.NULL)
                .put("resolution", s.resolution.toDouble().takeIf { it.isFinite() } ?: JSONObject.NULL))
        }
        val cams = context.getSystemService(CameraManager::class.java)
        val cameras = JSONArray()
        val cameraState = if (cams == null) "service_unavailable" else try {
            cams.cameraIdList.forEach { cameraId ->
                val c = cams.getCameraCharacteristics(cameraId)
                val capabilities = c.get(CameraCharacteristics.REQUEST_AVAILABLE_CAPABILITIES) ?: intArrayOf()
                cameras.put(JSONObject()
                    .put("facing", c.get(CameraCharacteristics.LENS_FACING) ?: JSONObject.NULL)
                    .put("rawCapability", capabilities.contains(CameraCharacteristics.REQUEST_AVAILABLE_CAPABILITIES_RAW))
                    .put("depthCapability", capabilities.contains(CameraCharacteristics.REQUEST_AVAILABLE_CAPABILITIES_DEPTH_OUTPUT)))
            }
            "enumerated_not_measured"
        } catch (_: SecurityException) {
            "permission_restricted"
        } catch (_: android.hardware.camera2.CameraAccessException) {
            "camera_access_error"
        }
        return JSONObject().put("schema", "olea-native-inventory/1")
            .put("platform", "android")
            .put("sensorsState", if (manager == null) "service_unavailable" else "enumerated_not_measured")
            .put("sensors", sensors).put("camerasState", cameraState).put("cameras", cameras)
    }
}
