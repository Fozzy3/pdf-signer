// Muestra qué decidiría el detector en PDFs reales (sin la comprobación de zona en blanco, que necesita navegador).
// Uso: node corpus.js "Nombre Completo" <carpeta o pdf>...
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { detectar, leerPagina } from './public/detectar.js'
globalThis.DOMMatrix ??= class {}
globalThis.Path2D ??= class {}
const V = join(import.meta.dirname, 'public/vendor/pdfjs/')
const pdfjs = await import(V + 'pdf.min.mjs')
pdfjs.GlobalWorkerOptions.workerSrc = V + 'pdf.worker.min.mjs'

const [nombre, ...rutas] = process.argv.slice(2)
const pdfs = rutas.flatMap(r => statSync(r).isDirectory()
  ? readdirSync(r, { recursive: true }).filter(f => /\.pdf$/i.test(f) && !f.includes('node_modules')).map(f => join(r, f)) : [r])
const cuenta = { seguro: 0, duda: 0, sinNombre: 0, error: 0 }
for (const f of pdfs) {
  try {
    const tarea = pdfjs.getDocument({ data: new Uint8Array(readFileSync(resolve(f))), verbosity: 0 })
    const doc = await tarea.promise
    const paginas = []
    for (let n = 1; n <= doc.numPages; n++) paginas.push(await leerPagina(await doc.getPage(n)))
    await tarea.destroy()
    const r = detectar(paginas, nombre)
    if (r.opciones) { cuenta.elegir = (cuenta.elegir ?? 0) + 1; console.log(`elegir ${f.split('/').pop().slice(0, 78)} | ${r.opciones.map(o => `${o.etiqueta} p${o.pagina + 1}`).join(', ')}`); continue }
    if (!r.puestos.length || (!r.seguro && r.puestos[0].tipo === 'raya')) { cuenta.sinNombre++; continue }
    cuenta[r.seguro ? 'seguro' : 'duda']++
    const donde = r.puestos.map(p => `${p.tipo} p${p.pagina + 1}/${paginas.length} (${p.cx.toFixed()},${p.y.toFixed()})`).join(' + ')
    console.log(`${r.seguro ? 'SEGURO' : 'duda  '} ${f.split('/').pop().slice(0, 78)} | ${donde} ${r.motivo}`)
  } catch (e) { cuenta.error++; console.log(`ERROR  ${f.split('/').pop().slice(0, 78)} | ${e.name}: ${e.message.slice(0, 60)}`) }
}
console.log(cuenta)
