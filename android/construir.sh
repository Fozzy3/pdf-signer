#!/usr/bin/env bash
# Crea android/firmador.apk con la página de public/ adentro. Necesita el SDK de Android y Java.
set -euo pipefail
cd "$(dirname "$0")"
SDK="${ANDROID_HOME:-$HOME/Android/Sdk}"; H="$SDK/build-tools/36.1.0"; JAR="$SDK/platforms/android-36/android.jar"
T="$(mktemp -d)"; trap 'rm -r "$T"' EXIT
grep -q "CIFRADO = ''" ../public/firmas.js && { echo "Faltan las firmas: ejecuta node cifrar.mjs"; exit 1; }
# La llave identifica la app: si se pierde, hay que desinstalar antes de instalar otra versión.
[ -f llave.jks ] || { keytool -genkeypair -keystore llave.jks -storepass firmador -alias firmador -keyalg RSA -keysize 3072 -validity 20000 -dname "CN=Firmador" 2>/dev/null; chmod 600 llave.jks; }
cp -r res "$T/res"; mkdir "$T/res/drawable"; cp ../public/icono.png "$T/res/drawable/"
"$H/aapt2" compile --dir "$T/res" -o "$T/res.zip"
"$H/aapt2" link -I "$JAR" --manifest AndroidManifest.xml -A ../public --java "$T/gen" --version-code "$(date +%y%j%H%M)" --version-name "$(date +%Y.%m.%d)" -o "$T/base.apk" "$T/res.zip"
javac -Xlint:-options --release 17 -cp "$JAR" -d "$T/clases" "$T/gen/co/firmador/R.java" src/co/firmador/Principal.java
"$H/d8" --release --min-api 29 --lib "$JAR" --output "$T" $(find "$T/clases" -name '*.class')
(cd "$T" && zip -q base.apk classes.dex)
"$H/zipalign" -f 4 "$T/base.apk" "$T/alineado.apk"
"$H/apksigner" sign --ks llave.jks --ks-pass pass:firmador --out firmador.apk "$T/alineado.apk"
rm -f firmador.apk.idsig
echo "Listo: $PWD/firmador.apk ($(du -h firmador.apk | cut -f1))"
