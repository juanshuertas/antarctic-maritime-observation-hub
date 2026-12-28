# O.L.E.A. móvil (iPhone y Android/Samsung)

App de O.L.E.A. que abre el **Observatorio** (mapa antártico en vivo) y las demás secciones del sitio
público, con una pantalla de inicio propia que se ve aunque no haya conexión.

## Cómo está hecha

```
apps/mobile/
├── shared/www/        Pantalla de inicio (HTML/CSS/JS), la misma en iPhone y Android
├── ios/               App de iPhone: paquete SwiftPM para compilar con xtool (sin Xcode)
│   ├── Package.swift, xtool.yml, Info.plist, AppIcon.png
│   └── Sources/OLEA/  SwiftUI + WKWebView; www es un enlace a ../../../shared/www
└── android/           App de Android (Samsung y demás): Kotlin + WebView, Gradle
```

- **Por qué así:** el sitio de O.L.E.A. se actualiza a diario (corrientes, hielo, nivel del mar). La app
  carga esas páginas en vivo desde `https://juanshuertas.github.io/antarctic-maritime-observation-hub/olea/`,
  así que cada cambio del sitio llega al teléfono sin publicar otra versión. Las dos apps nativas son
  pequeñas (un archivo de código cada una) y comparten la pantalla de inicio.
- **Por qué no Capacitor, Flutter o React Native:** todos necesitan Xcode para iPhone. xtool compila
  paquetes SwiftPM en Linux/WSL, así que la app de iPhone es SwiftPM puro.
- **Comportamiento:** las páginas del sitio se abren dentro de la app; cualquier otro enlace se abre en
  el navegador del teléfono. El botón dorado con la casa vuelve al inicio. Si falla la conexión, la app
  vuelve al inicio y ofrece reintentar. La ubicación y la cámara solo se piden cuando una página de
  observación de campo las necesita.
- **Diseño:** tarjetas por sección con los colores de los ODS que el sitio ya usa (14 Vida submarina,
  13 Acción por el clima, 17 Alianzas). La app Samsung Global Goals sirvió solo como referencia de estilo;
  no se copió ningún logo, icono ni código suyo.

## Android en un Samsung

**Lo más rápido (sin instalar nada en el computador):**

1. En GitHub, abre la pestaña **Actions** › **OLEA app móvil** › la última ejecución en verde.
2. Descarga **olea-android-apk** (llega como .zip) y sácale `app-debug.apk`.
3. Pásalo al teléfono (cable, Drive o correo) y ábrelo. Si el teléfono lo pide, permite
   **Instalar aplicaciones desconocidas** para la app con la que lo abriste.

Es una versión de prueba, firmada con la llave de prueba de Android. Sirve para usarla y mostrarla,
no para subirla a una tienda.

**Con Android Studio (para cambiar código):**

1. Instala Android Studio y elige **Open** › `apps/mobile/android`.
2. En el Samsung: Ajustes › Acerca del teléfono › Información de software › toca 7 veces
   **Número de compilación**. Luego Ajustes › Opciones de desarrollador › activa **Depuración USB**.
3. Conecta el teléfono por cable y pulsa **Run**.

Desde una terminal también sirve: `cd apps/mobile/android` y `./gradlew assembleDebug`
(en Windows `gradlew.bat assembleDebug`). El APK queda en `app/build/outputs/apk/debug/`.

## iPhone con xtool

xtool funciona en Linux o en Windows con WSL. Todo lo que sigue se hace dentro de WSL (Ubuntu).

1. Instala xtool siguiendo la guía oficial: https://xtool.sh/documentation/xtooldocs/installation-linux
   (pide el compilador de Swift y `usbmuxd`).
2. Corre `xtool setup`. Te pedirá iniciar sesión con tu Apple ID y el archivo `Xcode.xip`, que se
   descarga con tu Apple ID desde la página de desarrolladores de Apple. Esos dos pasos son tuyos.
3. Conecta el iPhone por cable. En Windows (PowerShell como administrador) compártelo con WSL:
   `usbipd list`, luego `usbipd bind --busid <id>` y `usbipd attach --wsl --busid <id>`.
4. Clona el repositorio **dentro de WSL** (en Windows el enlace `www` no se copia bien):
   ```bash
   git clone https://github.com/juanshuertas/antarctic-maritime-observation-hub.git
   cd antarctic-maritime-observation-hub/apps/mobile/ios
   ```
5. Corre `xtool dev`. Compila, firma con tu Apple ID e instala la app en el iPhone.
6. En el iPhone: Ajustes › Privacidad y seguridad › **Modo de desarrollador** (actívalo), y
   Ajustes › General › **VPN y gestión de dispositivos** › confía en tu Apple ID.

Con un Apple ID gratuito la app instalada así deja de abrir a los 7 días; se vuelve a instalar con
`xtool dev`. Si Apple dice que el identificador ya existe, cambia `bundleID` en `ios/xtool.yml`.

`xtool dev build --ipa` genera un archivo .ipa en lugar de instalar.

## Publicar en las tiendas

Es un paso aparte y lo decides tú. Necesita tus cuentas de desarrollador (Apple Developer Program,
Google Play Console o Samsung Galaxy Store), una llave de firma tuya y aceptar los términos de cada
tienda. Apple suele rechazar apps que solo muestran un sitio web; la pantalla de inicio propia ayuda,
pero puede que pidan más funciones nativas antes de aprobarla.

## Cambiar la pantalla de inicio

Edita `shared/www/` y vuelve a compilar: Android la toma de ahí directamente y iPhone a través del
enlace `ios/Sources/OLEA/www`. Las direcciones del sitio están en `shared/www/app.js` (`SITE`),
`ios/Sources/OLEA/OLEAWebView.swift` (`OLEASite`) y `android/.../MainActivity.kt` (`SITE`).


## Tarjeta NFC

La página del pasaporte puede grabar y leer la tarjeta desde la app (`OleaCard` en Android, `OLEACard.swift`
en iPhone). En la tarjeta solo va el enlace de verificación firmado: ni nombre, ni foto, ni registros.

- **Android:** funciona con cualquier teléfono con NFC.
- **iPhone:** Apple solo da el permiso de NFC a cuentas de desarrollador de pago. Cuando la tengas, quita el
  `#` de `entitlementsPath` en `ios/xtool.yml`. Sin ese permiso la app avisa y el resto funciona igual.
