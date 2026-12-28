import SwiftUI
import UIKit
import WebKit

/// Dirección pública del sitio de O.L.E.A. Solo estas páginas se abren dentro de la app;
/// cualquier otro enlace se abre en Safari.
enum OLEASite {
    static let host = "juanshuertas.github.io"
    static let pathPrefix = "/antarctic-maritime-observation-hub/olea/"

    static func isInside(_ url: URL) -> Bool {
        guard url.scheme == "https", url.host == host else { return false }
        return url.path + "/" == pathPrefix || url.path.hasPrefix(pathPrefix)
    }
}

/// Estado de la vista web que la interfaz de SwiftUI necesita ver.
@MainActor
final class OLEABrowser: NSObject, ObservableObject {
    @Published var isHome = true
    @Published var isLoading = false

    let webView: WKWebView
    private let card = OLEACard()

    private var homeURL: URL? {
        Bundle.module.url(forResource: "index", withExtension: "html", subdirectory: "www")
    }

    init(startAtHome: Bool = true) {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.websiteDataStore = .default()
        config.defaultWebpagePreferences.allowsContentJavaScript = true

        config.userContentController.add(card, name: "olea")

        webView = WKWebView(frame: .zero, configuration: config)
        webView.isOpaque = false
        webView.backgroundColor = UIColor(red: 2 / 255, green: 6 / 255, blue: 12 / 255, alpha: 1)
        webView.scrollView.backgroundColor = webView.backgroundColor
        webView.allowsBackForwardNavigationGestures = true
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        super.init()
        webView.navigationDelegate = self
        webView.uiDelegate = self
        card.webView = webView
        if startAtHome { goHome() }
    }

    func goHome(offlineRetry failedURL: URL? = nil) {
        guard let home = homeURL else { return }
        var target = home
        if let failedURL, var parts = URLComponents(url: home, resolvingAgainstBaseURL: false) {
            parts.queryItems = [
                URLQueryItem(name: "offline", value: "1"),
                URLQueryItem(name: "retry", value: failedURL.absoluteString),
            ]
            target = parts.url ?? home
        }
        webView.loadFileURL(target, allowingReadAccessTo: home.deletingLastPathComponent())
    }

    private func refreshState() {
        isHome = webView.url?.isFileURL ?? true
    }
}

extension OLEABrowser: WKNavigationDelegate {
    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction
    ) async -> WKNavigationActionPolicy {
        guard let url = navigationAction.request.url else { return .cancel }

        // Marcos internos (mapas, cámaras incrustadas) se cargan sin restricción.
        if navigationAction.targetFrame?.isMainFrame == false { return .allow }

        if url.isFileURL || url.scheme == "about" || OLEASite.isInside(url) { return .allow }

        // Todo lo demás (otras webs, correo, teléfono) sale de la app.
        if ["http", "https", "mailto", "tel"].contains(url.scheme ?? "") {
            UIApplication.shared.open(url, options: [:], completionHandler: nil)
        }
        return .cancel
    }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        isLoading = true
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        refreshState()
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        isLoading = false
        refreshState()
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: any Error) {
        isLoading = false
        refreshState()
    }

    func webView(
        _ webView: WKWebView,
        didFailProvisionalNavigation navigation: WKNavigation!,
        withError error: any Error
    ) {
        isLoading = false
        let nsError = error as NSError
        if nsError.domain == NSURLErrorDomain && nsError.code == NSURLErrorCancelled { return }
        // Sin red o sin servidor: volver al inicio incluido en la app y ofrecer el reintento.
        let failed = (nsError.userInfo[NSURLErrorFailingURLErrorKey] as? URL)
        goHome(offlineRetry: failed.flatMap { OLEASite.isInside($0) ? $0 : nil })
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.reload()
    }
}

extension OLEABrowser: WKUIDelegate {
    /// Enlaces con target="_blank": los del sitio se abren aquí mismo, los demás en Safari.
    func webView(
        _ webView: WKWebView,
        createWebViewWith configuration: WKWebViewConfiguration,
        for navigationAction: WKNavigationAction,
        windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        if let url = navigationAction.request.url {
            if OLEASite.isInside(url) {
                webView.load(URLRequest(url: url))
            } else if url.scheme == "https" || url.scheme == "http" {
                UIApplication.shared.open(url, options: [:], completionHandler: nil)
            }
        }
        return nil
    }
}

/// Puente entre SwiftUI y WKWebView.
struct OLEAWebView: UIViewRepresentable {
    let browser: OLEABrowser

    func makeUIView(context: Context) -> WKWebView { browser.webView }

    func updateUIView(_ uiView: WKWebView, context: Context) {}
}
