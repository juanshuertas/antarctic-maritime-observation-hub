// swift-tools-version: 6.0
// O.L.E.A. para iPhone: proyecto SwiftPM que se compila con xtool (sin Xcode).
// xtool espera exactamente un producto de biblioteca: es la app.
import PackageDescription

let package = Package(
    name: "OLEA",
    defaultLocalization: "es",
    platforms: [.iOS(.v17)],
    products: [
        .library(name: "OLEA", targets: ["OLEA"]),
    ],
    targets: [
        .target(
            name: "OLEA",
            // `www` es un enlace a ../../../shared/www: la misma pantalla de inicio que usa Android.
            resources: [.copy("www")]
        ),
    ]
)
