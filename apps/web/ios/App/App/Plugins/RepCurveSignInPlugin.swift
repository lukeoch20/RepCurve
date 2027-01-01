import Foundation
import AuthenticationServices
import Capacitor
import CryptoKit

/// "Continue with Apple" and "Continue with Google": shows the provider's own sign-in and returns the
/// signed proof of who the person is (an ID token), which the account server checks.
/// JavaScript side: apps/web/src/platform/providerSignIn.ts.
///
/// Each token carries the hash of a one-time value made here (the nonce). The server is given the value
/// itself, so a token copied from somewhere else is refused.
@objc(RepCurveSignInPlugin)
public class RepCurveSignInPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "RepCurveSignInPlugin"
    public let jsName = "RepCurveSignIn"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "apple", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "google", returnType: CAPPluginReturnPromise),
    ]

    /// The one sign-in on screen. Main thread only.
    private var call: CAPPluginCall?
    private var nonce = ""
    private var appleRequest: ASAuthorizationController?
    private var googlePage: ASWebAuthenticationSession?

    @objc func isAvailable(_ call: CAPPluginCall) {
        call.resolve(["available": true])
    }

    // MARK: Apple

    /// Resolves with the token, its nonce, and a code that lets the server end the app's access when
    /// the account is deleted (supabase/functions/unlink-apple).
    @objc func apple(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.begin(call) else { return }
            let request = ASAuthorizationAppleIDProvider().createRequest()
            request.requestedScopes = [.email]
            request.nonce = Self.hex(self.nonce)
            let controller = ASAuthorizationController(authorizationRequests: [request])
            controller.delegate = self
            controller.presentationContextProvider = self
            self.appleRequest = controller
            controller.performRequests()
        }
    }

    // MARK: Google

    /// Google's documented flow for apps, without its SDK: Google's page in the system's sign-in
    /// browser, then a one-time code (tied to this request by PKCE) swapped for the token. An iPhone
    /// client has no secret.
    @objc func google(_ call: CAPPluginCall) {
        let suffix = ".apps.googleusercontent.com"
        guard let client = call.getString("clientId"), client.hasSuffix(suffix) else {
            call.reject("clientId is required", "failed")
            return
        }
        DispatchQueue.main.async {
            guard self.begin(call) else { return }
            let scheme = "com.googleusercontent.apps." + client.dropLast(suffix.count)
            let redirect = scheme + ":/oauth2redirect"
            let verifier = Self.random()
            let state = Self.random()
            var url = URLComponents(string: "https://accounts.google.com/o/oauth2/v2/auth")!
            url.queryItems = [
                URLQueryItem(name: "client_id", value: client),
                URLQueryItem(name: "redirect_uri", value: redirect),
                URLQueryItem(name: "response_type", value: "code"),
                URLQueryItem(name: "scope", value: "openid email"),
                URLQueryItem(name: "state", value: state),
                URLQueryItem(name: "nonce", value: Self.hex(self.nonce)),
                URLQueryItem(name: "code_challenge", value: Self.base64url(Data(SHA256.hash(data: Data(verifier.utf8))))),
                URLQueryItem(name: "code_challenge_method", value: "S256"),
                // Ask which account, rather than quietly using the last one.
                URLQueryItem(name: "prompt", value: "select_account"),
            ]
            let page = ASWebAuthenticationSession(url: url.url!, callbackURLScheme: scheme) { [weak self] back, error in
                DispatchQueue.main.async {
                    guard let self = self else { return }
                    if let error = error {
                        let cancelled = (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin
                        return self.fail(cancelled ? "cancelled" : "failed", error.localizedDescription)
                    }
                    let items = back.flatMap { URLComponents(url: $0, resolvingAgainstBaseURL: false) }?.queryItems ?? []
                    let value = { (name: String) in items.first { $0.name == name }?.value }
                    guard value("state") == state else { return self.fail("failed", "state mismatch") }
                    guard let code = value("code") else {
                        return self.fail(value("error") == "access_denied" ? "cancelled" : "failed", value("error") ?? "no code")
                    }
                    self.swap(code: code, verifier: verifier, client: client, redirect: redirect)
                }
            }
            page.presentationContextProvider = self
            self.googlePage = page
            if !page.start() { self.fail("failed", "could not open the sign-in page") }
        }
    }

    private func swap(code: String, verifier: String, client: String, redirect: String) {
        var form = URLComponents()
        form.queryItems = [
            URLQueryItem(name: "client_id", value: client),
            URLQueryItem(name: "code", value: code),
            URLQueryItem(name: "code_verifier", value: verifier),
            URLQueryItem(name: "grant_type", value: "authorization_code"),
            URLQueryItem(name: "redirect_uri", value: redirect),
        ]
        var request = URLRequest(url: URL(string: "https://oauth2.googleapis.com/token")!, timeoutInterval: 30)
        request.httpMethod = "POST"
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        // "+" means a space in a form, and URLComponents leaves it as it is.
        request.httpBody = form.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B").data(using: .utf8)
        URLSession.shared.dataTask(with: request) { data, _, error in
            let answer = data.flatMap { try? JSONSerialization.jsonObject(with: $0) } as? [String: Any]
            DispatchQueue.main.async {
                if let token = answer?["id_token"] as? String {
                    self.finish(["token": token, "nonce": self.nonce])
                } else {
                    self.fail(error == nil ? "failed" : "offline", error?.localizedDescription ?? (answer?["error"] as? String) ?? "no token")
                }
            }
        }.resume()
    }

    // MARK: One at a time

    private func begin(_ call: CAPPluginCall) -> Bool {
        guard self.call == nil else {
            call.reject("a sign-in is already open", "failed")
            return false
        }
        self.call = call
        nonce = Self.random()
        return true
    }

    private func finish(_ result: [String: Any]) {
        let done = end()
        done?.resolve(result)
    }

    private func fail(_ code: String, _ message: String) {
        let done = end()
        done?.reject(message, code)
    }

    private func end() -> CAPPluginCall? {
        let done = call
        call = nil
        appleRequest = nil
        googlePage = nil
        return done
    }

    /// 32 random bytes, from the system's secure source, as 43 URL-safe characters.
    private static func random() -> String {
        base64url(SymmetricKey(size: .bits256).withUnsafeBytes { Data($0) })
    }

    private static func base64url(_ data: Data) -> String {
        data.base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }

    private static func hex(_ text: String) -> String {
        SHA256.hash(data: Data(text.utf8)).map { String(format: "%02x", $0) }.joined()
    }
}

extension RepCurveSignInPlugin: ASAuthorizationControllerDelegate {
    public func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        guard let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
              let token = credential.identityToken.flatMap({ String(data: $0, encoding: .utf8) }) else {
            return fail("failed", "no token")
        }
        var result: [String: Any] = ["token": token, "nonce": nonce]
        if let code = credential.authorizationCode.flatMap({ String(data: $0, encoding: .utf8) }) { result["code"] = code }
        finish(result)
    }

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        let cancelled = (error as? ASAuthorizationError)?.code == .canceled
        fail(cancelled ? "cancelled" : "failed", error.localizedDescription)
    }
}

extension RepCurveSignInPlugin: ASAuthorizationControllerPresentationContextProviding, ASWebAuthenticationPresentationContextProviding {
    public func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor { anchor }
    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor { anchor }
    private var anchor: ASPresentationAnchor { bridge?.viewController?.view.window ?? ASPresentationAnchor() }
}
