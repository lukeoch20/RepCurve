import Foundation
import Capacitor
import StoreKit
import UIKit

/// RepCurve Pro, the one auto-renewing subscription ($4.99 a month, two weeks free for new
/// subscribers), through StoreKit 2 alone: no server and no third-party SDK. Apple signs each
/// transaction and StoreKit checks it on the phone, offline too.
/// JavaScript side: apps/web/src/platform/native.ts (`storeKit()`) and platform/subscription.ts.
/// Product setup: docs/app-store/subscription.md. Local testing: ios/App/RepCurve.storekit.
@objc(RepCurveStorePlugin)
public class RepCurveStorePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "RepCurveStorePlugin"
    public let jsName = "RepCurveStore"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "product", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "purchase", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restore", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "redeemCode", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "manage", returnType: CAPPluginReturnPromise),
    ]

    /// Must match the product id in App Store Connect and in RepCurve.storekit.
    static let productId = "com.repcurve.app.pro.monthly"

    private var updates: Task<Void, Never>?

    override public func load() {
        // Renewals, refunds, Ask to Buy approvals and codes redeemed in the App Store arrive here,
        // even while the app is closed; finish each one and tell the page the status changed.
        updates = Task { [weak self] in
            for await result in Transaction.updates {
                if case .verified(let transaction) = result {
                    await transaction.finish()
                }
                guard let self = self else { return }
                let status = await RepCurveStorePlugin.currentStatus()
                self.notifyListeners("statusChanged", data: status)
            }
        }
    }

    deinit {
        updates?.cancel()
    }

    // MARK: - Methods

    /// The product as the App Store prices it for this person: localized price, period, and
    /// whether they can still have the free trial (one per Apple Account, ever).
    @objc func product(_ call: CAPPluginCall) {
        Task {
            do {
                guard let product = try await Product.products(for: [RepCurveStorePlugin.productId]).first else {
                    call.resolve(["found": false])
                    return
                }
                var out: [String: Any] = [
                    "found": true,
                    "id": product.id,
                    "displayName": product.displayName,
                    "displayPrice": product.displayPrice,
                    "trialEligible": false,
                    "trialDays": 0,
                ]
                if let sub = product.subscription {
                    out["periodUnit"] = RepCurveStorePlugin.unitName(sub.subscriptionPeriod.unit)
                    out["periodValue"] = sub.subscriptionPeriod.value
                    if let intro = sub.introductoryOffer, intro.paymentMode == .freeTrial {
                        out["trialDays"] = RepCurveStorePlugin.days(intro.period)
                        out["trialEligible"] = await sub.isEligibleForIntroOffer
                    }
                }
                call.resolve(out)
            } catch {
                call.resolve(["found": false, "error": error.localizedDescription])
            }
        }
    }

    @objc func status(_ call: CAPPluginCall) {
        Task {
            call.resolve(await RepCurveStorePlugin.currentStatus())
        }
    }

    @objc func purchase(_ call: CAPPluginCall) {
        Task {
            do {
                guard let product = try await Product.products(for: [RepCurveStorePlugin.productId]).first else {
                    call.resolve(["outcome": "unavailable"])
                    return
                }
                let result = try await product.purchase()
                switch result {
                case .success(let verification):
                    if case .verified(let transaction) = verification {
                        await transaction.finish()
                        call.resolve(["outcome": "purchased", "status": await RepCurveStorePlugin.currentStatus()])
                    } else {
                        call.resolve(["outcome": "failed"])
                    }
                case .pending:
                    // Ask to Buy, or a payment that needs attention: Transaction.updates delivers it later.
                    call.resolve(["outcome": "pending"])
                case .userCancelled:
                    call.resolve(["outcome": "cancelled"])
                @unknown default:
                    call.resolve(["outcome": "failed"])
                }
            } catch {
                call.resolve(["outcome": "failed", "error": error.localizedDescription])
            }
        }
    }

    /// "Restore purchases": asks the App Store for this Apple Account's transactions again.
    @objc func restore(_ call: CAPPluginCall) {
        Task {
            do {
                try await AppStore.sync()
            } catch {
                // Cancelled sign-in, or offline: report whatever StoreKit already knows.
            }
            call.resolve(await RepCurveStorePlugin.currentStatus())
        }
    }

    /// Apple's own sheet for typing an offer code (the codes Luke hands to friends).
    @objc func redeemCode(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if #available(iOS 16.0, *), let scene = self.windowScene() {
                Task { @MainActor in
                    do {
                        try await AppStore.presentOfferCodeRedeemSheet(in: scene)
                    } catch {
                        // Dismissed or failed; a redeemed code arrives through Transaction.updates.
                    }
                    call.resolve()
                }
            } else {
                SKPaymentQueue.default().presentCodeRedemptionSheet()
                call.resolve()
            }
        }
    }

    /// Apple's manage-subscription sheet (cancel, or see the renewal date).
    @objc func manage(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let scene = self.windowScene() else {
                call.resolve(["shown": false])
                return
            }
            Task { @MainActor in
                do {
                    try await AppStore.showManageSubscriptions(in: scene)
                    call.resolve(["shown": true])
                } catch {
                    call.resolve(["shown": false])
                }
            }
        }
    }

    // MARK: - Helpers

    /// Whether this Apple Account has RepCurve Pro now, from StoreKit's signed, cached entitlements.
    static func currentStatus() async -> [String: Any] {
        for await result in Transaction.currentEntitlements {
            guard case .verified(let transaction) = result,
                  transaction.productID == productId,
                  transaction.revocationDate == nil else { continue }
            if let expires = transaction.expirationDate, expires < Date() { continue }
            var out: [String: Any] = [
                "active": true,
                "productId": transaction.productID,
                "offer": offerKind(transaction),
            ]
            if let expires = transaction.expirationDate {
                out["expiresAt"] = expires.timeIntervalSince1970 * 1000
            }
            if let willRenew = await willAutoRenew() {
                out["willRenew"] = willRenew
            }
            return out
        }
        return ["active": false]
    }

    /// "trial" (the two free weeks), "code" (an offer code), or "paid".
    private static func offerKind(_ transaction: Transaction) -> String {
        if #available(iOS 17.2, *) {
            if let offer = transaction.offer {
                if offer.type == .introductory { return "trial" }
                if offer.type == .code { return "code" }
            }
            return "paid"
        }
        if transaction.offerType == .introductory { return "trial" }
        if transaction.offerType == .code { return "code" }
        return "paid"
    }

    private static func willAutoRenew() async -> Bool? {
        guard let product = try? await Product.products(for: [productId]).first,
              let statuses = try? await product.subscription?.status else { return nil }
        for status in statuses {
            if case .verified(let info) = status.renewalInfo {
                return info.willAutoRenew
            }
        }
        return nil
    }

    private static func unitName(_ unit: Product.SubscriptionPeriod.Unit) -> String {
        switch unit {
        case .day: return "day"
        case .week: return "week"
        case .month: return "month"
        case .year: return "year"
        @unknown default: return "month"
        }
    }

    private static func days(_ period: Product.SubscriptionPeriod) -> Int {
        switch period.unit {
        case .day: return period.value
        case .week: return period.value * 7
        case .month: return period.value * 30
        case .year: return period.value * 365
        @unknown default: return period.value
        }
    }

    private func windowScene() -> UIWindowScene? {
        if let scene = bridge?.viewController?.view.window?.windowScene { return scene }
        return UIApplication.shared.connectedScenes.first { $0.activationState == .foregroundActive } as? UIWindowScene
    }
}
