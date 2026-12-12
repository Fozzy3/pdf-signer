# Firmador

Eliges quién firma, sueltas el PDF y se descarga firmado. Si hay duda sobre el lugar, muestra la hoja para ajustarlo: la firma se arrastra y cambia de tamaño desde las esquinas.

Es una página estática. Los PDF no salen del dispositivo.

## Firmas y contraseña

Las firmas se publican cifradas (AES-GCM, llave derivada de la contraseña con PBKDF2-SHA256, 600.000 iteraciones). Sin la contraseña no se pueden ver ni usar.

1. Guarda cada imagen en `firmas/` con el nombre completo de la persona: `Ana Lucía Peña Ruiz.png`. Esa carpeta está en `.gitignore`.
2. Ejecuta `node cifrar.mjs` y escribe la contraseña. El resultado queda en `public/firmas.js`.
3. Para cambiar la contraseña: `CAMBIAR=1 node cifrar.mjs`.

La página publicada incluye el archivo cifrado, así que cualquiera puede descargarlo y probar contraseñas. Usa cuatro o cinco palabras al azar. Cambiar la contraseña no protege las versiones que ya estén en el historial de git.

Las firmas que se agregan desde la página quedan solo en ese navegador, sin cifrar.

## App de Android

`android/construir.sh` crea `android/firmador.apk` con esta misma página adentro. Agrega lo que el navegador no puede: aparecer en «Abrir con» y enviar el PDF firmado a WhatsApp. No pide permiso de internet.

- Necesita Java, el SDK de Android con `build-tools;36.1.0` y `platforms;android-36`, y Android 10 o superior en el celular.
- Si cambian las firmas o la página, hay que construirla e instalarla otra vez.
- Guarda una copia de `android/llave.jks`. Sin ella no se puede actualizar la app ya instalada: toca desinstalarla primero.

## Comandos

- Usar en el PC: `python3 -m http.server 8123 --bind 127.0.0.1 -d public` y abrir http://127.0.0.1:8123
- Pruebas: `node --test` (Node 22 o superior)
- Ver qué decidiría con PDF reales: `node corpus.js "Nombre Completo" <carpeta>`
- Publicar: cada push a `main` despliega `public/` en GitHub Pages. El despliegue se detiene si hay firmas sin cifrar.

Estampa una imagen; no es una firma digital certificada.
