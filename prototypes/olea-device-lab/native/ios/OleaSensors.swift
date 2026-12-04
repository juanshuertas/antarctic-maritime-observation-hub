import Foundation
import CoreMotion
import CoreLocation
import AVFoundation
import ARKit

/// API inventory only. This function neither requests permission nor collects samples.
struct OleaSensors {
    @MainActor
    static func inventory() -> [String: Any] {
        let motion = CMMotionManager()
        return [
            "schema": "olea-native-inventory/1",
            "platform": "ios",
            "status": "availability_not_measured",
            "accelerometer": motion.isAccelerometerAvailable,
            "gyroscope": motion.isGyroAvailable,
            "magnetometer": motion.isMagnetometerAvailable,
            "deviceMotion": motion.isDeviceMotionAvailable,
            "relativeBarometricAltitude": CMAltimeter.isRelativeAltitudeAvailable(),
            "arWorldTracking": ARWorldTrackingConfiguration.isSupported,
            "arSceneDepth": ARWorldTrackingConfiguration.supportsFrameSemantics(.sceneDepth),
            "rearWideCamera": AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back) != nil,
            "cameraAuthorization": AVCaptureDevice.authorizationStatus(for: .video).rawValue,
            "locationAuthorization": CLLocationManager().authorizationStatus.rawValue
        ]
    }
}
