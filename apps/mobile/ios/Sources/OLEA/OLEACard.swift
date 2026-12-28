@preconcurrency import CoreNFC
import WebKit

/// Puente entre la página del pasaporte y el chip NFC del iPhone. La página pide «write» o «read»;
/// la respuesta vuelve por `window.oleaNfcResult(ok, texto)`. En la tarjeta solo va un enlace.
@MainActor
final class OLEACard: NSObject, WKScriptMessageHandler {
    weak var webView: WKWebView?
    private var reader: CardSession?

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame,
              let page = message.frameInfo.request.url, OLEASite.isInside(page),
              let body = message.body as? [String: Any], body["type"] as? String == "nfc",
              let action = body["action"] as? String
        else { return }

        guard NFCNDEFReaderSession.readingAvailable else {
            answer(false, "Este iPhone o esta copia de la app no tienen permiso para usar NFC.")
            return
        }
        var link: URL?
        if action == "write" {
            guard let text = body["url"] as? String, text.utf8.count < 480,
                  let url = URL(string: text), OLEASite.isInside(url), url.path.hasSuffix("/verificar")
            else {
                answer(false, "Ese enlace no es una credencial de O.L.E.A.")
                return
            }
            link = url
        }
        let session = CardSession(link: link) { [weak self] ok, text in
            Task { @MainActor in
                self?.answer(ok, text)
                self?.reader = nil
            }
        }
        reader = session
        session.begin()
    }

    private func answer(_ ok: Bool, _ text: String) {
        webView?.callAsyncJavaScript(
            "window.oleaNfcResult && window.oleaNfcResult(ok, text)",
            arguments: ["ok": ok, "text": text],
            in: nil,
            in: .page,
            completionHandler: nil
        )
    }
}

/// Una sola lectura o escritura. CoreNFC llama a este objeto desde su propia cola.
final class CardSession: NSObject, NFCNDEFReaderSessionDelegate, @unchecked Sendable {
    private let link: URL?
    private let done: @Sendable (Bool, String) -> Void
    private let lock = NSLock()
    private var finished = false
    private var session: NFCNDEFReaderSession?

    init(link: URL?, done: @escaping @Sendable (Bool, String) -> Void) {
        self.link = link
        self.done = done
    }

    func begin() {
        let session = NFCNDEFReaderSession(delegate: self, queue: nil, invalidateAfterFirstRead: false)
        session.alertMessage = link == nil ? "Acerca la tarjeta para leerla." : "Acerca la tarjeta para grabarla."
        self.session = session
        session.begin()
    }

    private func finish(_ ok: Bool, _ text: String) {
        lock.lock()
        let first = !finished
        finished = true
        lock.unlock()
        if first { done(ok, text) }
    }

    func readerSessionDidBecomeActive(_ session: NFCNDEFReaderSession) {}

    func readerSession(_ session: NFCNDEFReaderSession, didInvalidateWithError error: any Error) {
        finish(false, "Se canceló o se agotó el tiempo.")
    }

    func readerSession(_ session: NFCNDEFReaderSession, didDetectNDEFs messages: [NFCNDEFMessage]) {}

    func readerSession(_ session: NFCNDEFReaderSession, didDetect tags: [any NFCNDEFTag]) {
        guard tags.count == 1, let tag = tags.first else {
            session.alertMessage = "Hay más de una tarjeta. Deja solo una."
            session.restartPolling()
            return
        }
        session.connect(to: tag) { [self] error in
            if error != nil { return fail(session, "No se pudo conectar con la tarjeta.") }
            if let link { write(link, to: tag, session) } else { read(tag, session) }
        }
    }

    private func fail(_ session: NFCNDEFReaderSession, _ text: String) {
        finish(false, text)
        session.invalidate(errorMessage: text)
    }

    private func write(_ link: URL, to tag: any NFCNDEFTag, _ session: NFCNDEFReaderSession) {
        guard let record = NFCNDEFPayload.wellKnownTypeURIPayload(url: link) else {
            return fail(session, "No se pudo preparar el enlace.")
        }
        let message = NFCNDEFMessage(records: [record])
        tag.queryNDEFStatus { [self] status, capacity, error in
            guard error == nil, status == .readWrite else {
                return fail(session, "La tarjeta no se puede grabar.")
            }
            guard message.length <= capacity else {
                return fail(session, "La tarjeta es muy pequeña. Usa una NTAG215 o NTAG216.")
            }
            tag.writeNDEF(message) { [self] error in
                if error != nil { return fail(session, "No se grabó. Inténtalo otra vez.") }
                finish(true, "")
                session.alertMessage = "Tarjeta grabada."
                session.invalidate()
            }
        }
    }

    private func read(_ tag: any NFCNDEFTag, _ session: NFCNDEFReaderSession) {
        tag.readNDEF { [self] message, _ in
            guard let url = message?.records.lazy.compactMap({ $0.wellKnownTypeURIPayload() }).first else {
                return fail(session, "La tarjeta no tiene una credencial de O.L.E.A.")
            }
            finish(true, url.absoluteString)
            session.invalidate()
        }
    }
}
