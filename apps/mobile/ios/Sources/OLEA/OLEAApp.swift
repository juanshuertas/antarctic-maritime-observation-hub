import SwiftUI

/// O.L.E.A. para iPhone. La app muestra la pantalla de inicio incluida en el paquete
/// (www/index.html) y abre las secciones del sitio público de O.L.E.A. en la misma vista.
@main
struct OLEAApp: App {
    var body: some Scene {
        WindowGroup {
            ContentView()
                .preferredColorScheme(.dark)
        }
    }
}

struct ContentView: View {
    @StateObject private var browser = OLEABrowser()

    var body: some View {
        ZStack(alignment: .bottomLeading) {
            Color(red: 2 / 255, green: 6 / 255, blue: 12 / 255).ignoresSafeArea()
            OLEAWebView(browser: browser)
                .ignoresSafeArea(edges: .bottom)

            if browser.isLoading {
                ProgressView()
                    .progressViewStyle(.linear)
                    .tint(Color(red: 226 / 255, green: 197 / 255, blue: 123 / 255))
                    .frame(maxHeight: .infinity, alignment: .top)
            }

            if !browser.isHome {
                Button {
                    browser.goHome()
                } label: {
                    Label("Inicio", systemImage: "house.fill")
                        .labelStyle(.iconOnly)
                        .font(.system(size: 18, weight: .semibold))
                        .foregroundStyle(Color(red: 2 / 255, green: 6 / 255, blue: 12 / 255))
                        .frame(width: 48, height: 48)
                        .background(Circle().fill(Color(red: 226 / 255, green: 197 / 255, blue: 123 / 255)))
                        .shadow(radius: 4, y: 2)
                }
                .accessibilityLabel("Volver al inicio de O.L.E.A.")
                .padding(.leading, 16)
                .padding(.bottom, 24)
            }
        }
    }
}
