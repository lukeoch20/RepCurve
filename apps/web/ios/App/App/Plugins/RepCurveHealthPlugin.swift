import Foundation
import Capacitor
import HealthKit

/// Apple Health for RepCurve: saves a finished workout, and reads the latest body weight.
/// JavaScript side: apps/web/src/platform/native.ts (`health()`) and platform/healthSync.ts.
@objc(RepCurveHealthPlugin)
public class RepCurveHealthPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "RepCurveHealthPlugin"
    public let jsName = "RepCurveHealth"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestAccess", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveWorkout", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "latestBodyWeight", returnType: CAPPluginReturnPromise),
    ]

    private let store = HKHealthStore()

    private var shareTypes: Set<HKSampleType> {
        var types: Set<HKSampleType> = [HKObjectType.workoutType()]
        if let energy = HKObjectType.quantityType(forIdentifier: .activeEnergyBurned) { types.insert(energy) }
        return types
    }

    private var readTypes: Set<HKObjectType> {
        var types: Set<HKObjectType> = []
        if let mass = HKObjectType.quantityType(forIdentifier: .bodyMass) { types.insert(mass) }
        return types
    }

    @objc func isAvailable(_ call: CAPPluginCall) {
        call.resolve(["available": HKHealthStore.isHealthDataAvailable()])
    }

    @objc func requestAccess(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            call.resolve(["granted": false])
            return
        }
        store.requestAuthorization(toShare: shareTypes, read: readTypes) { ok, _ in
            // Health never says whether reading was allowed; saving workouts is what counts.
            let status = self.store.authorizationStatus(for: HKObjectType.workoutType())
            call.resolve(["granted": ok && status == .sharingAuthorized])
        }
    }

    @objc func saveWorkout(_ call: CAPPluginCall) {
        guard let start = call.getDouble("start"), let end = call.getDouble("end"), end > start else {
            call.reject("start and end are required")
            return
        }
        let startDate = Date(timeIntervalSince1970: start / 1000)
        let endDate = Date(timeIntervalSince1970: end / 1000)
        let config = HKWorkoutConfiguration()
        config.activityType = Self.activity(call.getString("kind") ?? "strength")
        config.locationType = .indoor
        let builder = HKWorkoutBuilder(healthStore: store, configuration: config, device: .local())

        builder.beginCollection(withStart: startDate) { ok, error in
            guard ok else {
                call.reject(error?.localizedDescription ?? "Couldn't start the workout")
                return
            }
            let finish = {
                builder.endCollection(withEnd: endDate) { _, error in
                    if let error = error {
                        call.reject(error.localizedDescription)
                        return
                    }
                    builder.finishWorkout { _, error in
                        if let error = error { call.reject(error.localizedDescription) } else { call.resolve() }
                    }
                }
            }
            if let kcal = call.getDouble("kcal"), kcal > 0, let type = HKObjectType.quantityType(forIdentifier: .activeEnergyBurned) {
                let sample = HKQuantitySample(type: type, quantity: HKQuantity(unit: .kilocalorie(), doubleValue: kcal), start: startDate, end: endDate)
                builder.add([sample]) { _, _ in finish() }
            } else {
                finish()
            }
        }
    }

    @objc func latestBodyWeight(_ call: CAPPluginCall) {
        guard let type = HKObjectType.quantityType(forIdentifier: .bodyMass) else {
            call.resolve(["kg": NSNull()])
            return
        }
        let newest = NSSortDescriptor(key: HKSampleSortIdentifierEndDate, ascending: false)
        let query = HKSampleQuery(sampleType: type, predicate: nil, limit: 1, sortDescriptors: [newest]) { _, samples, _ in
            guard let sample = samples?.first as? HKQuantitySample else {
                call.resolve(["kg": NSNull()])
                return
            }
            call.resolve(["kg": sample.quantity.doubleValue(for: .gramUnit(with: .kilo))])
        }
        store.execute(query)
    }

    private static func activity(_ kind: String) -> HKWorkoutActivityType {
        switch kind {
        case "walking": return .walking
        case "running": return .running
        case "cycling": return .cycling
        case "elliptical": return .elliptical
        case "rowing": return .rowing
        case "stairs": return .stairClimbing
        case "jumpRope": return .jumpRope
        case "mixedCardio": return .mixedCardio
        case "flexibility": return .flexibility
        default: return .traditionalStrengthTraining
        }
    }
}
