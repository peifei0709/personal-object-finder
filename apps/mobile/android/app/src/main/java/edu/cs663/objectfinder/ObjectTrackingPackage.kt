package edu.cs663.objectfinder

import android.content.Intent
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import com.facebook.react.uimanager.ViewManager

class ObjectTrackingModule(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  override fun getName() = "ObjectTracking"
  override fun getConstants(): MutableMap<String, Any> = mutableMapOf(
    "apiUrl" to BuildConfig.API_OVERRIDE,
    "modelVariant" to BuildConfig.MODEL_VARIANT
  )

  @ReactMethod
  fun open(api: String, token: String, objectId: String, name: String, promise: Promise) {
    val activity = reactApplicationContext.currentActivity
    if (activity == null) { promise.reject("NO_ACTIVITY", "Camera cannot open yet"); return }
    activity.runOnUiThread {
      try {
        activity.startActivity(Intent(activity, edu.cs663.objectfinder.nativetracking.MainActivity::class.java)
          .putExtra("api", api).putExtra("token", token).putExtra("objectId", objectId).putExtra("objectName", name))
        promise.resolve(null)
      } catch (error: Exception) { promise.reject("OPEN_FAILED", error) }
    }
  }
}

class ObjectTrackingPackage : ReactPackage {
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> = listOf(ObjectTrackingModule(context))
  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}
