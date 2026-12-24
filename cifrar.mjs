// Cifra las imágenes de firmas/ y las deja en public/firmas.js, que es lo único que se publica.
//   node cifrar.mjs              pide la contraseña sin mostrarla
//   CAMBIAR=1 node cifrar.mjs    para cambiar la contraseña (pide la actual)
//   NUEVA=1 node cifrar.mjs      si se olvidó: pone otra sin pedir la actual
// El nombre del archivo es el nombre de quien firma: "Ana Lucía Peña Ruiz.png"
// Con ".sello" antes de la extensión, sale con el trazo engrosado y un sello que guarda la fecha y se puede comprobar: "Ana Lucía Peña Ruiz.sello.png"
// La llave de los sellos va cifrada con las firmas. Si se pierde, los PDF ya sellados dejan de reconocerse: por eso CAMBIAR pide la contraseña actual. Con NUEVA la llave también es nueva.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { extname, join, parse } from 'node:path'
import { cifrar, descifrar, llaveDe } from './public/cifrado.js'
import { nuevaLlave } from './public/registro.js'
import { CIFRADO } from './public/firmas.js'

const aqui = import.meta.dirname, TIPOS = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }
const salir = m => { console.error(m); process.exit(1) }
const pedir = texto => {
  try { return execFileSync('bash', ['-c', 'read -rsp "$1" p </dev/tty; echo >/dev/tty; printf %s "$p"', '_', texto], { stdio: ['inherit', 'pipe', 'inherit'] }).toString() }
  catch { salir('Ejecútalo en una terminal para poder escribir la contraseña.') }
}

const dir = join(aqui, 'firmas')
const firmas = (existsSync(dir) ? readdirSync(dir) : []).filter(f => TIPOS[extname(f).toLowerCase()]).map(f => ({
  nombre: parse(f).name.replace(/\.sello$/i, '').normalize('NFC').trim(), sello: /\.sello\.\w+$/i.test(f), tipo: TIPOS[extname(f).toLowerCase()], datos: readFileSync(join(dir, f)).toString('base64'),
}))
if (!firmas.length) salir('No hay imágenes en firmas/. Guarda ahí cada firma con el nombre completo de la persona, por ejemplo "Ana Lucía Peña Ruiz.png".')
const corto = firmas.find(f => f.nombre.split(/\s+/).length < 2)
if (corto) salir(`"${corto.nombre}" necesita al menos un nombre y un apellido.`)

const { PASS, PASS_ACTUAL, CAMBIAR, NUEVA } = process.env, abrir = CIFRADO && !NUEVA
if (CIFRADO && NUEVA) console.log('Contraseña y llave nuevas. Los PDF que ya sellaste con la anterior dejarán de reconocerse.')
const actual = abrir && CAMBIAR ? PASS_ACTUAL ?? pedir('Contraseña actual: ') : undefined
const pass = PASS ?? pedir(CAMBIAR || NUEVA ? 'Contraseña nueva: ' : 'Contraseña: ')
// El cifrado queda público y cualquiera puede probar contraseñas sin límite: una corta no protege nada.
if (pass.length < 16) salir('Usa al menos 16 caracteres, por ejemplo cuatro o cinco palabras al azar.')
let llave
if (abrir) {
  try { ({ llave } = JSON.parse(await descifrar(CIFRADO, await llaveDe(actual ?? pass, CIFRADO)))) }
  catch { salir('Esa contraseña no abre las firmas actuales. No cambié nada. (Para cambiarla: CAMBIAR=1 node cifrar.mjs. Si la olvidaste: NUEVA=1 node cifrar.mjs)') }
}
if ((!abrir || CAMBIAR) && !PASS && pedir('Repítela: ') !== pass) salir('No coinciden. No cambié nada.')

writeFileSync(join(aqui, 'public/firmas.js'), `export const CIFRADO = '${await cifrar(JSON.stringify({ firmas, llave: llave ?? nuevaLlave() }), pass)}'\n`)
console.log(`Cifradas ${firmas.length}: ${firmas.map(f => f.nombre).join(', ')}`)
