import * as pdfjs from './vendor/pdfjs/pdf.min.mjs'
import { PDFDocument, StandardFonts, degrees, drawImage, rgb } from './vendor/pdf-lib/pdf-lib.esm.min.js'
import { detectar, leerPagina, sobreNombre } from './detectar.js'
import { dentro, redimensionar } from './caja.js'
import { descifrar, exportar, importar, llaveDe } from './cifrado.js'
import { CIFRADO } from './firmas.js'
import { incrustar } from './imagen.js'
import { COLA, dibujar, fechaHora } from './sello.js'
import { DIBUJOS, leer, pintar } from './figura.js'
import { aTexto, comprobar, leerCodigos, sellar, sinCodigos } from './registro.js'

const V = new URL('./vendor/pdfjs/', import.meta.url).href
pdfjs.GlobalWorkerOptions.workerSrc = V + 'pdf.worker.min.mjs'
const $ = id => document.getElementById(id)
const abrir = bytes => pdfjs.getDocument({ // pdf.js se queda con el buffer: se le pasa una copia
  data: bytes.slice(), cMapUrl: V + 'cmaps/', standardFontDataUrl: V + 'standard_fonts/', wasmUrl: V + 'wasm/', iccUrl: V + 'iccs/', verbosity: 0,
}).promise

// ---------- Firmas: las del sitio (cifradas) y las agregadas en este dispositivo ----------
let delSitio = [], locales = JSON.parse(localStorage.firmas ?? '[]'), firmas = [] // [{ id, nombre, img, razon }]  razon = ancho/alto
const alias = JSON.parse(localStorage.alias ?? '{}') // { id: [como aparece en los PDF] }, ya confirmado por la persona
const aliasDe = f => [...f.alias ?? [], ...alias[f.id] ?? []]
const firmaActual = () => firmas.find(f => f.id === localStorage.ultima) ?? firmas[0]
let llaveSellos // va cifrada con las firmas del sitio; sin ella no hay sello, porque no habría cómo comprobarlo
const TIPOS = { ...Object.fromEntries(Object.entries(DIBUJOS).map(([k, d]) => [k, d.nombre])), no: 'Sin sello' }
const sellos = JSON.parse(localStorage.sellos ?? '{}') // { id: tipo }, solo las firmas que no siguen al predeterminado
let defecto = localStorage.defecto ?? 'puntos'
const engrosa = f => f.sello || locales.includes(f)
const selloDe = f => !llaveSellos ? 'no' : sellos[f.id] ?? (engrosa(f) ? defecto : 'no')

const ICONOS = {
  bien: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M8 12.5l2.7 2.7L16 9.8', ojo: 'M12 4 2.8 20h18.4zM12 10v4M12 17v.01', mal: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7.5v5M12 16v.01',
  espera: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7v5l3 2', no: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M5.6 18.4 18.4 5.6',
}
const crear = (tipo, props = {}, ...hijos) => { const e = Object.assign(document.createElement(tipo), props); e.append(...hijos); return e }
const icono = clase => { const t = crear('template', { innerHTML: `<svg class="icono ${clase}" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONOS[clase]}"/></svg>` }); return t.content.firstChild }
const tarjeta = (nombre, clase, marcada, alElegir, ...hijos) => {
  const r = crear('input', { type: 'radio', name: nombre, checked: marcada })
  r.onchange = alElegir
  return crear('label', { className: 'tarjeta ' + clase }, r, ...hijos)
}

const EJEMPLO = Uint8Array.of(94, 11, 0, 189, 158, 101, 0, 249, 26, 126) // datos cualquiera, para mostrar cómo se ve cada sello
const miniatura = tipo => {
  if (tipo === 'no') return icono('no')
  const [w, h, escala, x, y] = { puntos: [60, 13, 59, 59.5, 11.5], aro: [62, 32, 30, 31, 16] }[tipo] ?? [38, 38, 18.5, 19, 19] // de los puntos, solo la primera mitad
  const c = crear('canvas', { width: w * 3, height: h * 3 }), g = c.getContext('2d')
  c.style.width = w + 'px'
  g.setTransform(3 * escala, 0, 0, 3 * escala, 3 * x, 3 * y)
  pintar(g, tipo, EJEMPLO)
  return c
}

function pintarFirmas() {
  firmas = [...delSitio, ...locales.filter(l => !delSitio.some(s => s.nombre.toLowerCase() === l.nombre.toLowerCase()))]
  const f = firmaActual()
  $('firmas').replaceChildren(...firmas.map(x => tarjeta('firma', 'firma', x === f, () => { localStorage.ultima = x.id; cambioFirma() }, crear('img', { src: x.img, alt: '' }), crear('span', { textContent: x.nombre }))))
  $('quien').textContent = f ? `Firma ${f.nombre}` : 'Primero agrega una firma'
  $('quitar-firma').hidden = !locales.includes(f)
  $('agregar').className = f ? '' : 'principal'
  $('s-sello').hidden = !llaveSellos || !f
  $('s-comprobar').hidden = !llaveSellos
  if (f && llaveSellos) pintarSelloDe(f)
}
let muestra = 0
async function pintarSelloDe(f) {
  const tipo = selloDe(f), esta = ++muestra
  $('sellos').replaceChildren(...Object.entries(TIPOS).map(([k, nombre]) => tarjeta('sello', 'opcion-sello', k === tipo, () => elegirSello(k), miniatura(k), nombre)))
  $('n-defecto').textContent = TIPOS[defecto]
  $('predeterminar').hidden = tipo === defecto
  $('nombre-previa').textContent = f.nombre
  const { img } = tipo !== 'no' ? await dibujar(f, { tipo, figura: EJEMPLO, fecha: new Date() }) : engrosa(f) ? await dibujar(f, {}) : f
  if (esta === muestra) $('previa').src = img // si no, ya eligió otro
}
function elegirSello(tipo) {
  const f = firmaActual()
  if (engrosa(f) && tipo === defecto) delete sellos[f.id]; else sellos[f.id] = tipo
  localStorage.sellos = JSON.stringify(sellos)
  cambioFirma()
}
$('predeterminar').onclick = () => { localStorage.defecto = defecto = selloDe(firmaActual()); elegirSello(defecto) }
function cambioFirma() { // al volver a pintar, el foco sigue en la opción elegida
  const grupo = document.activeElement?.name
  pintarFirmas()
  if (grupo) document.querySelector(`[name=${grupo}]:checked`)?.focus({ preventScroll: true })
  recolocar()
}
function guardarFirmas(nuevas) {
  localStorage.firmas = JSON.stringify(nuevas) // si no cabe, lanza antes de cambiar nada
  locales = nuevas
  pintarFirmas()
}

// Papel → transparente y sin márgenes. ponytail: un solo umbral para toda la foto; con sombras fuertes haría falta uno local.
async function limpiarImagen(archivo) {
  const mapa = await createImageBitmap(archivo)
  const k = Math.min(1, 1000 / Math.max(mapa.width, mapa.height))
  const c = new OffscreenCanvas(Math.max(1, Math.round(mapa.width * k)), Math.max(1, Math.round(mapa.height * k)))
  const g = c.getContext('2d', { willReadFrequently: true })
  g.drawImage(mapa, 0, 0, c.width, c.height)
  const d = g.getImageData(0, 0, c.width, c.height), p = d.data
  const luz = i => 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2]
  let transparente = false
  const hist = new Uint32Array(256)
  for (let i = 0; i < p.length; i += 4) { if (p[i + 3] < 250) transparente = true; hist[Math.round(luz(i))]++ }
  if (!transparente) {
    let papel = 255
    for (let n = 0; papel > 0 && (n += hist[papel]) < p.length / 8; papel--); // mediana = tono del papel
    const claro = papel * 0.82, oscuro = papel * 0.5
    for (let i = 0; i < p.length; i += 4) p[i + 3] = 255 * Math.min(1, Math.max(0, (claro - luz(i)) / (claro - oscuro)))
    g.putImageData(d, 0, 0)
  }
  let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++)
    if (p[(y * c.width + x) * 4 + 3] > 40) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
  if (x1 - x0 < 10 || y1 - y0 < 5) throw new Error('No encontré trazos en la imagen. Usa una foto con la firma oscura sobre papel blanco.')
  const s = document.createElement('canvas')
  s.width = x1 - x0 + 1; s.height = y1 - y0 + 1
  s.getContext('2d').drawImage(c, -x0, -y0)
  return { img: s.toDataURL('image/png'), razon: s.width / s.height }
}

let nueva = null
$('agregar').onclick = () => {
  nueva = null
  $('nueva').querySelector('form').reset()
  $('muestra').hidden = true
  $('error-firma').textContent = ''
  $('nueva').showModal()
}
$('cancelar').onclick = () => $('nueva').close()
$('imagen').onchange = async () => {
  nueva = null
  $('muestra').hidden = true
  $('error-firma').textContent = ''
  if (!$('imagen').files[0]) return
  try {
    nueva = await limpiarImagen($('imagen').files[0])
    Object.assign($('muestra'), { src: nueva.img, hidden: false })
  } catch (e) { $('error-firma').textContent = e.message.startsWith('No encontré') ? e.message : 'No pude abrir esa imagen. Prueba con un PNG o JPG.' }
}
$('guardar').onclick = () => {
  const nombre = $('nombre').value.trim().replace(/\s+/g, ' ')
  if (nombre.split(' ').length < 2) { $('error-firma').textContent = 'Escribe al menos un nombre y un apellido.'; return $('nombre').focus() }
  if (!nueva) { $('error-firma').textContent ||= 'Elige la imagen de la firma.'; return }
  const f = { id: Date.now().toString(36), nombre, ...nueva }
  try { guardarFirmas([...locales, f]) } catch { $('error-firma').textContent = 'No queda espacio para otra firma. Quita una que no uses.'; return }
  localStorage.ultima = f.id
  navigator.storage?.persist?.()
  $('nueva').close()
  cambioFirma()
}
$('nueva').querySelector('form').onsubmit = e => { e.preventDefault(); $('guardar').click() }
$('quitar-firma').onclick = e => { // dos toques: el primero pregunta
  const b = e.currentTarget
  if (b.dataset.seguro) { guardarFirmas(locales.filter(f => f !== firmaActual())); recolocar() }
  else { b.dataset.seguro = 1; b.textContent = `¿Quitar la de ${firmaActual().nombre}?`; setTimeout(restaurar, 4000); return }
  restaurar()
  function restaurar() { delete b.dataset.seguro; b.textContent = 'Quitar esta firma' }
}

// ---------- Documentos ----------
const docs = []
let actual = null, elegido = 0
const firmaDe = (p, d) => p.sellada ? d.sellada : d.trazo // donde el dibujo no cabe va el sello en texto
const veces = (p, d) => firmaDe(p, d).veces ?? 1
const ancho = (p, d) => p.alto * firmaDe(p, d).razon
const caja = (p, d) => ({ x: p.cx - ancho(p, d) / 2, y: p.y, w: ancho(p, d), h: p.alto })
const ajustar = (p, d) => { // dentro de la hoja
  const h = d.paginas[p.pagina], w = ancho(p, d)
  p.cx = Math.max(w / 2, Math.min(h.ancho - w / 2, p.cx))
  p.y = Math.max(0, Math.min(h.alto - p.alto, p.y))
}

async function lienzoDe(page, escala) {
  const viewport = page.getViewport({ scale: escala }), c = document.createElement('canvas')
  c.width = Math.round(viewport.width); c.height = Math.round(viewport.height)
  await page.render({ canvas: c, viewport }).promise
  return c
}

// ¿Está en blanco el lugar de la firma? Las rayas (filas casi llenas) no cuentan; `p.raya` queda con la altura de la que cruza la firma por abajo.
async function zonaLibre(d, p) {
  const E = 2, c = await lienzoDe(await d.pdf.getPage(p.pagina + 1), E), b = caja(p, d), H = d.paginas[p.pagina].alto
  const techo = Math.min(b.y + b.h, p.techo ?? Infinity), x = Math.max(0, Math.round(b.x * E)), y = Math.max(0, Math.round((H - techo) * E))
  const w = Math.round(b.w * E), h = Math.round((techo - Math.max(b.y, p.piso)) * E)
  if (w < 1 || h < 1) return false
  const { data } = c.getContext('2d').getImageData(x, y, w, h)
  const tono = i => Math.min(data[i], data[i + 1], data[i + 2]), hist = new Uint32Array(256)
  for (let i = 0; i < data.length; i += 4) hist[tono(i)]++
  const fondo = hist.indexOf(Math.max(...hist)) // las casillas pueden ser grises
  if (fondo < 150) return false
  let tinta = 0
  p.raya = 0
  for (let f = 0; f < h; f++) {
    let n = 0
    for (let q = 0; q < w; q++) { if (tono((f * w + q) * 4) < fondo - 55) n++ }
    if (n < w * 0.6) tinta += n
    else if (techo - f / E - b.y < b.h * 0.6) p.raya ||= techo - f / E
  }
  // Medido: celdas vacías 0–1,5 % (se cuela la firma de arriba), celdas firmadas 20–22 %.
  return tinta <= w * h * (p.tipo === 'celda' ? 0.04 : 0.002)
}

async function ponerSello(d) {
  const f = d.firma, tipo = selloDe(f), fecha = new Date()
  Object.assign(d, { tipo, sello: null, sellada: f, trazo: f })
  if (tipo === 'no') { if (engrosa(f)) d.trazo = d.sellada = await dibujar(f, {}); return }
  d.sello = await sellar(fecha, d.paginas, llaveSellos)
  d.sellada = await dibujar(f, { tipo, figura: d.sello, fecha })
  d.trazo = await dibujar(f, { codigo: aTexto(d.sello) })
}

const MAS = 1.3 // la firma se propone así de más grande si el espacio está libre; si no, al tamaño que da el detector
async function colocar(d) {
  d.firma = firmaActual()
  await ponerSello(d)
  d.yaFirmo = false
  const r = detectar(d.paginas, d.firma.nombre, aliasDe(d.firma))
  for (const p of [...r.puestos, ...r.opciones ?? []]) {
    const { alto: normal, cx, y } = p, fija = p.tipo === 'celda' || p.tipo === 'casilla', grande = fija ? normal : normal * MAS // esas ya llenan su fila
    const encajar = (alto, sellada) => {
      Object.assign(p, { cx, y, sellada, subida: 0 })
      p.alto = Math.min(fija ? alto : alto * veces(p, d), // `alto` es el de la firma sola
        (p.anchoMax ?? (p.tipo === 'celda' ? 60 : 190)) / firmaDe(p, d).razon)
      if (p.tipo === 'casilla') p.y += (normal - p.alto) / 2 // sigue centrada en la casilla
      if (d.sello && p.tipo === 'nombre') p.y = p.piso + (sellada ? 8 : 1) // ni el sello ni el código pisan el nombre
      ajustar(p, d)
      p.sitio = caja(p, d)
    }
    const cabe = async (alto, sellada) => {
      encajar(alto, sellada)
      if (sellada && p.alto / veces(p, d) < 16 || !await zonaLibre(d, p)) return false // más bajo, el sello no se lee
      if (!d.sello || p.tipo !== 'nombre' || !p.raya) return true
      p.subida = p.raya + 1.5 - p.y // se firma encima de la raya: si cruza el sello, no se lee
      p.y += p.subida
      ajustar(p, d)
      p.sitio = caja(p, d)
      return zonaLibre(d, p)
    }
    await cabe(grande, !!d.sello) || await cabe(normal, !!d.sello) || await cabe(normal, false) || await cabe(normal * 0.75, false) || encajar(normal, false)
  }
  Object.assign(d, { confirmar: undefined, opciones: undefined, ...r, pag: (r.puestos[0] ?? r.opciones?.[0])?.pagina ?? d.registros[0]?.pagina ?? d.paginas.length - 1 })
  const duda = m => { d.seguro = false; d.motivo = m }
  if (d.puestos.some(p => d.girada[p.pagina])) duda('La página está girada.')
  for (const p of d.puestos) if (p.piso && !await zonaLibre(d, p)) {
    if (d.registros.length) { Object.assign(d, { yaFirmo: true, puestos: [], seguro: false, motivo: '' }); break } // no se propone otra firma encima de la sellada
    duda('Ya hay algo escrito donde va la firma. ¿Ya está firmado? No trae sello del Firmador: no puedo saber si es original.')
    break
  }
  if (d.seguro && !verificado(d)) duda('No pude comprobar el lugar.')
  if (d.opciones) {
    const ocupadas = []
    for (const p of d.opciones) if (!await zonaLibre(d, p)) ocupadas.push(p)
    d.opciones = d.opciones.filter(p => !ocupadas.includes(p))
    if (ocupadas.length) d.motivo = `Ya hay algo en ${ocupadas.map(p => `«${p.etiqueta}»`).join(' y ')}. ` + (d.opciones.length ? `Si falta la de ${d.firma.nombre}, toca su espacio.` : '¿Ya está firmado?')
  }
  if (d.digital) duda('Este PDF tiene una firma digital. Si lo firmas aquí, esa firma digital dejará de ser válida.')
  if (d.paginas.every(p => !p.items.length)) duda('No pude leer el texto de este PDF: está escaneado o de lado.')
  d.estado = 'revisar'
}

// Cambió el sello o quien firma: se ubica de nuevo. Lo que la persona movió o puso a mano se queda donde lo dejó.
async function reubicar(d) {
  const firma = d.firma, antes = d.puestos.map(p => ({ p, solo: p.alto / veces(p, d), quieto: enSitio(d, p) }))
  await colocar(d)
  if (firma !== d.firma) return
  const nuevos = antes.map(({ p, solo, quieto }) => {
    const igual = quieto && [...d.puestos, ...d.opciones ?? []].find(o => o.pagina === p.pagina && o.etiqueta === p.etiqueta && Math.abs(o.cx - p.cx) < 1)
    const n = { ...igual || { ...p, sellada: !!d.sello } }
    if (!igual) { n.alto = Math.min(solo * veces(n, d), 190 / firmaDe(n, d).razon); ajustar(n, d) }
    return n
  })
  if (nuevos.length) { d.puestos = nuevos; d.pag = nuevos[0].pagina }
}

// Cada firma está sobre el nombre de quien firma, o sigue en el espacio que se detectó.
const sobre = (d, p) => sobreNombre({ ...p, y: p.y - (p.subida ?? 0) }, ancho(p, d), d.nombres)
const enSitio = (d, p) => p.sitio && dentro(caja(p, d), p.sitio)
const elegida = (d, p) => p.etiqueta && enSitio(d, p)
const verificado = d => d.puestos.some(p => sobre(d, p) || elegida(d, p)) && d.puestos.every(p => sobre(d, p) || enSitio(d, p))
const lugar = d => { // "sobre «X»" o "en el espacio «JURADO 2»"
  const p = d.puestos.find(p => sobre(d, p) || elegida(d, p))
  return sobre(d, p) ? `sobre «${sobre(d, p).texto}»` : `en el espacio «${p.etiqueta}»`
}

// Compara píxel a píxel la hoja original y la firmada: solo puede cambiar el recuadro de cada firma.
async function soloCambioLaFirma(d, pdf) {
  const E = 2, M = 2
  for (const n of new Set(d.puestos.map(p => p.pagina))) {
    const [a, b] = await Promise.all([d.pdf, pdf].map(async x => lienzoDe(await x.getPage(n + 1), E)))
    const { width: w, height: h } = a, H = d.paginas[n].alto
    const A = a.getContext('2d').getImageData(0, 0, w, h).data, B = b.getContext('2d').getImageData(0, 0, w, h).data
    const cajas = d.puestos.filter(p => p.pagina === n).map(p => ({ ...caja(p, d), cambios: 0 }))
    for (let i = 0; i < A.length; i += 4) {
      if (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]) < 60) continue
      const x = (i / 4 % w) / E, y = H - Math.floor(i / 4 / w) / E
      const dentro = cajas.filter(c => x >= c.x - M && x <= c.x + c.w + M && y >= c.y - M && y <= c.y + c.h + M)
      if (!dentro.length) return false
      for (const c of dentro) c.cambios++
    }
    if (cajas.some(c => !c.cambios)) return false
  }
  return true
}

async function estampar(d) {
  const salida = await PDFDocument.load(d.bytes, { updateMetadata: false })
  await ponerSello(d) // con la hora de firmar, no la de abrir el PDF
  const imgs = new Map(), letra = d.sello && !d.puestos.every(p => p.sellada) && await salida.embedFont(StandardFonts.HelveticaBold)
  for (const p of d.puestos) {
    const f = firmaDe(p, d), img = imgs.get(f) ?? await incrustar(salida, f, Math.max(...d.puestos.map(p => caja(p, d).h)))
    imgs.set(f, img)
    const page = await d.pdf.getPage(p.pagina + 1), v = page.getViewport({ scale: 1 }), b = caja(p, d)
    const [x, y] = v.convertToPdfPoint(b.x, v.height - b.y)
    const hoja = salida.getPage(p.pagina)
    hoja.pushOperators(...drawImage(hoja.node.newXObject('Firma', img), { x, y, width: b.w, height: b.h, rotate: degrees(v.rotation), xSkew: degrees(0), ySkew: degrees(0) }))
    if (letra && !p.sellada) { // el sello en texto ocupa el ancho de la firma, sobre su borde de abajo
      const codigo = aTexto(d.sello), size = b.w / letra.widthOfTextAtSize(codigo, 1), [tx, ty] = v.convertToPdfPoint(b.x, v.height - b.y - size * COLA)
      hoja.drawText(codigo, { x: tx, y: ty, size, font: letra, color: rgb(0.26, 0.22, 0.79), rotate: degrees(v.rotation) })
    }
  }
  const bytes = await salida.save()
  // Comprobación: el resultado abre, tiene las mismas páginas y el mismo texto, y solo cambió donde va la firma.
  const pdf = await abrir(bytes), leido = await leerTodo(pdf)
  const texto = ps => JSON.stringify(ps.map(p => sinCodigos(p.texto)))
  if (pdf.numPages !== d.pdf.numPages || texto(leido) !== texto(d.paginas) || !await soloCambioLaFirma(d, pdf)) throw new Error('El resultado no coincide con el original')
  if (d.sello && !(await sellosDe(pdf, leido, d.puestos.map(p => p.pagina))).has(String(d.sello))) { // un fondo de color puede dejar ilegible el dibujo
    if (!d.puestos.some(p => p.sellada)) throw new Error('El sello no se puede leer')
    for (const p of d.puestos) p.sellada = false
    return estampar(d)
  }
  Object.assign(d, { salida: bytes, salidaPdf: pdf, estado: 'firmado' })
}

// Sellos de un PDF, en dibujo o en texto: { sello, pagina }, sin repetir.
// ponytail: un tercio de segundo por hoja con imágenes; si pesa en PDF largos, mirar solo el recuadro de cada imagen.
async function sellosDe(pdf, paginas, cuales = paginas.keys()) {
  const hallados = new Map()
  for (const n of new Set(cuales)) {
    const agregar = sellos => { for (const s of sellos) if (!hallados.has(String(s))) hallados.set(String(s), { sello: s, pagina: n }) }
    agregar(leerCodigos(paginas[n].texto))
    const page = await pdf.getPage(n + 1), { fnArray } = await page.getOperatorList()
    if (!fnArray.includes(pdfjs.OPS.paintImageXObject) && !fnArray.includes(pdfjs.OPS.paintInlineImageXObject)) continue // sin imágenes no hay dibujo
    const { ancho, alto } = paginas[n], c = await lienzoDe(page, Math.min(4, Math.sqrt(16e6 / (ancho * alto))))
    agregar(leer(c.getContext('2d').getImageData(0, 0, c.width, c.height)))
  }
  return hallados
}

async function leerTodo(pdf) {
  const out = []
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n), notas = await page.getAnnotations()
    out.push({
      ...await leerPagina(page),
      campos: notas.flatMap(a => [a.fieldValue ?? '', a.contentsObj?.str ?? '']).map(String), // formularios y notas: se ven en la hoja pero no son su texto
    })
  }
  return out
}

const archivoFirmado = d => new File([d.salida], d.nombre.replace(/\.pdf$/i, '') + ' - firmado.pdf', { type: 'application/pdf' })
const app = window.FirmadorApp // solo existe dentro del APK (android/)
const enBase64 = blob => new Promise((si, no) => { const r = new FileReader(); r.onload = () => si(r.result.split(',')[1]); r.onerror = () => no(r.error); r.readAsDataURL(blob) })
async function descargar(d) {
  if (app) return d.uri = app.guardar(archivoFirmado(d).name, await enBase64(archivoFirmado(d)), d.uri ?? '')
  const a = document.createElement('a'), f = archivoFirmado(d)
  Object.assign(a, { href: URL.createObjectURL(f), download: f.name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}

function fallo(d, e) {
  console.error(e)
  d.estado = 'error'
  d.motivo = e.name === 'PasswordException' || /encrypt/i.test(e.name + e.message) ? 'Está protegido con contraseña. Guarda una copia sin protección y vuelve a intentarlo.'
    : e.name === 'InvalidPDFException' ? 'El archivo está dañado o no es un PDF.'
    : 'No pude firmarlo. El original quedó igual.'
}

async function recibir(archivos) {
  if (!firmas.length) return $('agregar').click()
  if (enFirmas()) history.back()
  const nuevos = [...archivos].map(a => ({ archivo: a, nombre: a.name, estado: 'leyendo' }))
  docs.unshift(...nuevos)
  ver(nuevos[0], true)
  for (const d of nuevos) {
    try {
      d.bytes = new Uint8Array(await d.archivo.arrayBuffer())
      d.pdf = await abrir(d.bytes)
      d.paginas = await leerTodo(d.pdf)
      d.girada = []
      for (let n = 1; n <= d.pdf.numPages; n++) d.girada.push((await d.pdf.getPage(n)).rotate !== 0)
      d.digital = new TextDecoder('latin1').decode(d.bytes).includes('/ByteRange')
      d.registros = []
      if (llaveSellos) for (const { sello, pagina } of (await sellosDe(d.pdf, d.paginas)).values()) d.registros.push({ pagina, ...await comprobar(sello, d.paginas, llaveSellos) })
      await colocar(d)
      if (d.seguro && !d.registros.length) { // si ya trae un sello, quizá solo quieren comprobarlo
        await estampar(d)
        await descargar(d)
      }
    } catch (e) { fallo(d, e) }
    d === actual ? ver(d) : pintarLista()
  }
  const falta = nuevos.find(d => d.estado === 'revisar')
  ver(falta ?? nuevos[0], !!falta)
}

let cola = Promise.resolve() // de a uno: quien prueba varios sellos seguidos no debe mezclar medidas
const recolocar = () => cola = cola.then(async () => { // cambió la firma o el sello: lo pendiente se vuelve a ubicar
  if (!firmas.length) { docs.length = 0; return ver(null) }
  for (const d of docs) if (d.estado === 'revisar') await reubicar(d).catch(e => fallo(d, e))
  ver(actual)
})

// ---------- Pantalla ----------
const cuando = fecha => { const [dia, hora] = fechaHora(fecha).split(/,? /); return `el ${dia} a las ${hora}` }
const faltan = mudas => mudas.length ? `No puedo comparar ${mudas.length > 1 ? 'las hojas' : 'la hoja'} ${mudas.join(', ')}: ${mudas.length > 1 ? 'son imágenes' : 'es una imagen'}.` : ''
const recuadro = (clase, titulo, ...hijos) => crear('div', { className: 'resultado' }, icono(clase), crear('h3', { className: clase, textContent: titulo }), ...hijos)
const RESULTADO = { // lo que dice el sello que ya trae un PDF: clase, título y explicación
  igual: r => ['bien', 'Firma original', `Sellada ${cuando(r.fecha)}. El texto sigue igual. ${faltan(r.mudas)}`],
  cambio: r => ['mal', 'El sello no corresponde a este texto', `Es del ${cuando(r.fecha).slice(3)}. Lo cambiaron después o el sello viene de otro PDF.`],
  imagen: r => ['ojo', 'Falta comparar el texto', `Trae un sello del ${cuando(r.fecha).slice(3)}, pero este PDF es una imagen. Compáralo con el original en Firmas.`],
  ajeno: () => ['mal', 'El sello no salió de este Firmador', 'No lo tomes como original.'],
}
const estadoDe = d => { // icono, y qué dice en la lista
  if (d.estado === 'leyendo') return ['espera', 'Leyendo…']
  if (d.estado === 'error') return ['mal', 'No se firmó']
  if (d.estado === 'firmado') return ['bien', `Firmado por ${d.firma.nombre}`]
  if (!d.registros.length) return ['ojo', 'Falta revisar']
  const clases = d.registros.map(r => RESULTADO[r.caso](r)[0]), clase = ['mal', 'ojo', 'bien'].find(c => clases.includes(c))
  return [clase, clase === 'bien' ? 'Firma original' : 'Revisa el sello']
}
function pintarLista() {
  document.body.classList.toggle('con-docs', docs.length > 0)
  $('t-soltar').textContent = docs.length ? 'Firmar otro PDF' : 'Elegir PDF'
  $('lista').replaceChildren(...docs.map(d => {
    const [clase, texto] = estadoDe(d), b = crear('button', { type: 'button', disabled: d.estado === 'leyendo' }, icono(clase), crear('b', { textContent: d.nombre }), crear('small', { className: clase, textContent: texto }))
    b.setAttribute('aria-current', d === actual)
    b.onclick = () => ver(d, true)
    return crear('li', {}, b)
  }))
}

function ver(d, mover) {
  actual = d
  elegido = 0
  pintarLista()
  $('visor').hidden = !d
  if (!d) return
  const error = d.estado === 'error', firmado = d.estado === 'firmado', leyendo = d.estado === 'leyendo'
  $('t-visor').textContent = d.nombre
  $('registros').replaceChildren(...error ? [recuadro('mal', 'No se firmó', crear('p', { textContent: d.motivo }))]
    : (d.registros ?? []).map(r => { const [clase, titulo, texto] = RESULTADO[r.caso](r); return recuadro(clase, titulo, crear('p', { textContent: texto })) }))
  $('aviso').textContent = error || leyendo || firmado || d.confirmar ? '' : d.motivo
  $('esqueleto').hidden = !leyendo
  $('hoja').hidden = $('barra').hidden = error || leyendo
  $('paginas').hidden = error || leyendo || d.paginas.length < 2
  if (leyendo) return mover && $('visor').scrollIntoView({ block: 'start' })
  $('otra').hidden = $('quitar').hidden = $('firmar').hidden = firmado
  const yo = firmaActual(), cambio = firmado && (d.firma !== yo || d.tipo !== selloDe(yo)) // eligió otra firma u otro sello después de firmar
  $('corregir').hidden = !firmado || cambio
  $('refirmar').hidden = !cambio
  $('refirmar').textContent = 'Firmar de nuevo ' + (d.firma !== yo ? 'con esta firma' : selloDe(yo) === 'no' ? 'sin sello' : `con ${TIPOS[selloDe(yo)]}`)
  $('descargar').hidden = !firmado
  $('whatsapp').hidden = !firmado || !d.uri
  $('compartir').hidden = !firmado || !(app ? d.uri : navigator.canShare?.({ files: [archivoFirmado(d)] }))
  const celular = !app && matchMedia('(pointer: coarse)').matches && !$('compartir').hidden // el iPhone puede frenar la descarga automática
  if (app) $('compartir').textContent = 'Otra app'
  $('compartir').className = celular ? 'principal' : ''
  $('descargar').className = celular || app ? '' : 'principal'
  if (!error) pintarPagina()
  if (!mover || enFirmas()) return
  const p = !error && !(d.estado === 'revisar' && d.registros.length) && (d.puestos[0] ?? d.opciones?.[0]) // la firma, a la vista y por encima de la barra fija
  if (p) {
    const r = $('hoja').getBoundingClientRect()
    scrollBy(0, r.top + r.height * (1 - (p.y + p.alto / 2) / d.paginas[p.pagina].alto) - (innerHeight - $('barra').offsetHeight) / 2)
  }
  else $('visor').scrollIntoView({ block: 'start' })
}

let turno = 0
async function pintarPagina() {
  if (enFirmas()) return // la hoja no está a la vista: al volver se pinta
  const d = actual, t = ++turno
  $('pagina').textContent = `${d.pag + 1} de ${d.paginas.length}`
  $('anterior').disabled = d.pag === 0
  $('siguiente').disabled = d.pag === d.paginas.length - 1
  $('lienzo').width = 1 // borra la hoja anterior: nunca mostrar la de otro documento
  pintarSellos()
  const page = await (d.estado === 'firmado' ? d.salidaPdf : d.pdf).getPage(d.pag + 1)
  const escala = Math.min(3, $('hoja').clientWidth * devicePixelRatio / d.paginas[d.pag].ancho)
  const c = await lienzoDe(page, escala)
  if (t !== turno) return // ya se pidió otra página
  Object.assign($('lienzo'), { width: c.width, height: c.height })
  $('lienzo').getContext('2d').drawImage(c, 0, 0)
}

function pintarSellos() {
  const d = actual
  const sellos = d.estado !== 'revisar' ? [] : d.puestos.flatMap((p, i) => p.pagina === d.pag ? [sello(d, p, i)] : [])
  const opciones = d.estado === 'revisar' && !d.puestos.length ? (d.opciones ?? []).filter(p => p.pagina === d.pag).map(p => opcion(d, p)) : []
  $('capa').replaceChildren(...sellos, ...opciones)
  const h = d.paginas[d.pag]
  $('lienzo').style.aspectRatio = `${h.ancho} / ${h.alto}`
  $('capa').className = libre(d) ? 'libre' : ''
  pintarVerificacion()
}

const libre = d => d.estado === 'revisar' && !d.puestos.length && !d.opciones?.length // tocar la hoja pone la firma

const peso = bytes => bytes.length < 1e6 ? `${Math.round(bytes.length / 1024)} KB` : `${(bytes.length / 1048576).toFixed(1).replace('.', ',')} MB`
function pintarVerificacion() {
  const d = actual, hay = d.puestos.length > 0, bien = verificado(d)
  if (d.estado === 'firmado') {
    $('verif').className = 'bien'
    return $('verif').replaceChildren(`Listo. La firma quedó ${bien ? lugar(d) : 'donde la pusiste'}${d.sello ? ', con sello' : ''}.`,
      crear('small', { className: 'suave', textContent: `El PDF pasó de ${peso(d.bytes)} a ${peso(d.salida)}.${!app ? '' : d.uri ? ' Está en Descargas.' : ' No pude guardarlo en Descargas.'}` }))
  }
  $('verif').className = bien ? 'bien' : hay ? 'mal' : ''
  $('verif').textContent = !hay ? (d.opciones?.length ? `Toca el espacio donde firma ${d.firma.nombre}.` : d.yaFirmo ? 'Si falta otra firma, toca la hoja donde va.' : `Toca la hoja donde va la firma de ${d.firma.nombre}.`)
    : d.confirmar && bien ? d.motivo
    : bien ? `La firma está ${lugar(d)}.`
    : `La firma no está sobre el nombre de ${d.firma.nombre}.`
  $('firmar').textContent = d.confirmar && bien ? 'Sí, es la misma persona: firmar' : bien || !hay ? (app ? 'Firmar' : 'Firmar y descargar') : 'Firmar ahí de todos modos'
  $('firmar').hidden = $('quitar').hidden = !hay
  $('otra').textContent = hay ? 'Otra firma' : 'En otro lugar'
}

const ubicarEn = (b, d, p) => {
  const c = caja(p, d), h = d.paginas[p.pagina]
  Object.assign(b.style, { left: `${c.x / h.ancho * 100}%`, bottom: `${c.y / h.alto * 100}%`, width: `${c.w / h.ancho * 100}%`, height: `${c.h / h.alto * 100}%` })
}

function opcion(d, p) {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = 'opcion'
  b.setAttribute('aria-label', `Firmar en ${p.etiqueta}`)
  b.onclick = () => { d.puestos = [{ ...p }]; elegido = 0; $('aviso').textContent = ''; pintarSellos() }
  ubicarEn(b, d, p)
  return b
}

// Se mueve arrastrándola y cambia de tamaño desde las esquinas. Con teclado: flechas, + y −, Supr.
function sello(d, p, i) {
  const b = document.createElement('div'), img = new Image(), h = d.paginas[p.pagina]
  const ubicar = () => { ajustar(p, d); ubicarEn(b, d, p); pintarVerificacion() }
  const escalar = (c, esquina, dx, dy) => {
    const r = redimensionar(c, esquina, dx, dy, h)
    Object.assign(p, { cx: r.x + r.w / 2, y: r.y, alto: r.h })
    ubicar()
  }
  const elegir = () => {
    elegido = i
    for (const s of $('capa').children) s.setAttribute('aria-pressed', s === b)
  }
  b.className = 'sello'
  b.tabIndex = 0
  b.setAttribute('role', 'button')
  b.setAttribute('aria-label', `Firma de ${d.firma.nombre}. Muévela con las flechas, cambia el tamaño con más y menos.`)
  b.setAttribute('aria-pressed', i === elegido)
  Object.assign(img, { src: firmaDe(p, d).vista ?? firmaDe(p, d).img, alt: '', draggable: false })
  b.append(img, ...[[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([sx, sy]) => {
    const a = document.createElement('span')
    a.className = `asa ${sy > 0 ? 'arriba' : 'abajo'} ${sx > 0 ? 'der' : 'izq'}`
    a.esquina = [sx, sy]
    return a
  }))
  b.onfocus = elegir
  b.onpointerdown = e => {
    if (!e.isPrimary || e.button) return
    elegir()
    b.setPointerCapture(e.pointerId)
    const k = h.ancho / $('hoja').clientWidth, { clientX: x, clientY: y, target: { esquina } } = e, { cx, y: y0 } = p, c = caja(p, d)
    b.style.cursor = getComputedStyle(e.target).cursor
    b.onpointermove = m => {
      const dx = (m.clientX - x) * k, dy = (y - m.clientY) * k
      if (esquina) return escalar(c, esquina, dx, dy)
      p.cx = cx + dx; p.y = y0 + dy
      ubicar()
    }
    b.onlostpointercapture = () => { b.onpointermove = null; b.style.cursor = '' }
  }
  b.onkeydown = e => {
    const paso = e.shiftKey ? 10 : 1, mover = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]
    const tam = { '+': 1, '=': 1, '-': -1 }[e.key]
    if (mover) { p.cx += mover[0] * paso; p.y += mover[1] * paso; ubicar() }
    else if (tam) escalar(caja(p, d), [1, 1], tam * 2 * firmaDe(p, d).razon, tam * 2)
    else if (e.key === 'Delete' || e.key === 'Backspace') $('quitar').click()
    else return
    e.preventDefault()
  }
  ajustar(p, d)
  ubicarEn(b, d, p)
  return b
}

$('quitar').onclick = () => { actual.puestos.splice(elegido, 1); elegido = Math.max(0, elegido - 1); pintarSellos() }
function poner(cx, medio) {
  const d = actual, alto = Math.min(33 * MAS * (d.sellada.veces ?? 1), 190 / d.sellada.razon)
  elegido = d.puestos.push({ pagina: d.pag, cx, y: medio - alto / 2, alto, tipo: 'manual', sellada: !!d.sello }) - 1
  pintarSellos()
}
$('otra').onclick = () => { const h = actual.paginas[actual.pag]; poner(h.ancho / 2, h.alto / 2); $('capa').lastElementChild.scrollIntoView({ block: 'center' }) }
$('capa').onclick = e => {
  if (e.target !== $('capa') || !libre(actual)) return
  const k = actual.paginas[actual.pag].ancho / $('hoja').clientWidth
  poner(e.offsetX * k, actual.paginas[actual.pag].alto - e.offsetY * k)
}
$('anterior').onclick = () => { actual.pag--; pintarPagina() }
$('siguiente').onclick = () => { actual.pag++; pintarPagina() }
$('firmar').onclick = async () => {
  const d = actual
  Object.assign($('firmar'), { disabled: true, textContent: 'Firmando…' })
  const reconocido = verificado(d) && d.confirmar
  try {
    await estampar(d)
    await descargar(d)
    if (reconocido) { (alias[d.firma.id] ??= []).push(reconocido); localStorage.alias = JSON.stringify(alias) } // la próxima vez no pregunta
  } catch (e) { fallo(d, e) }
  $('firmar').disabled = false
  if (d === actual) ver(d, true); else pintarLista()
}
$('descargar').onclick = async () => {
  const d = actual
  await descargar(d)
  if (!app) return // el navegador ya muestra la descarga; Android no avisa nada
  if (d === actual) ver(d)
  $('descargar').textContent = d.uri ? 'Guardado' : 'No se guardó'
  setTimeout(() => { $('descargar').textContent = 'Descargar' }, 2500)
}
$('whatsapp').onclick = () => app.enviar(actual.uri, true)
$('compartir').onclick = () => app ? app.enviar(actual.uri, false) : navigator.share({ files: [archivoFirmado(actual)] }).catch(() => {}) // cancelar no es un error
$('corregir').onclick = () => { Object.assign(actual, { estado: 'revisar', motivo: '', confirmar: undefined }); ver(actual, true) }
$('refirmar').onclick = async () => {
  const d = actual
  Object.assign($('refirmar'), { disabled: true, textContent: 'Firmando…' })
  try {
    await reubicar(d)
    if (d.puestos.length && !d.confirmar) { await estampar(d); await descargar(d) } // si no hay un lugar claro, queda para revisar
  } catch (e) { fallo(d, e) }
  $('refirmar').disabled = false
  if (d === actual) ver(d, true); else pintarLista()
}

// ---------- Firmas: la vista donde se configura todo. Es un paso del historial, para que "atrás" vuelva al inicio ----------
const enFirmas = () => !!history.state?.firmas
let abierta = false, altura = 0
function pintarVista() {
  if (!abierta) return
  $('config').hidden = !enFirmas()
  $('inicio').hidden = enFirmas()
  if (!enFirmas()) { comprobado = null; pintarComprobado(); if (actual) ver(actual) }
  scrollTo(0, enFirmas() ? 0 : altura)
}
addEventListener('popstate', pintarVista)
$('ajustes').onclick = () => { altura = scrollY; history.pushState({ firmas: true }, ''); pintarVista() }
$('volver').onclick = () => history.back()

// ---------- Comprobar una firma: ¿el sello es de este documento? ----------
let comprobado = null, comparando = false // { nombre, paginas, sellos, motivo, con: { nombre, paginas, motivo } }
async function leerPDF(archivo) {
  const x = { nombre: archivo.name }
  try {
    const pdf = await abrir(new Uint8Array(await archivo.arrayBuffer()))
    x.paginas = await leerTodo(pdf)
    x.sellos = [...(await sellosDe(pdf, x.paginas)).values()].map(s => s.sello)
  } catch (e) { fallo(x, e); if (/^No pude/.test(x.motivo)) x.motivo = 'No pude leerlo.' }
  return x
}
async function comprobarPDF(archivo, original) {
  const antes = comprobado, este = comprobado = { nombre: original ? antes.nombre : archivo.name, leyendo: true }
  await pintarComprobado()
  const leido = await leerPDF(archivo)
  if (comprobado !== este) return // eligió otro mientras tanto
  comprobado = original ? { ...antes, con: leido } : leido
  await pintarComprobado()
  $('comprobado').scrollIntoView({ block: 'nearest' })
}
async function dictamen({ nombre, paginas, sellos, motivo, leyendo, con }) { // clase, título, puntos y si se puede comparar con el original
  if (leyendo) return ['espera', 'Comprobando…', []]
  if (motivo) return ['mal', 'No pude abrirlo', [['mal', motivo]]]
  if (!sellos.length) return ['ojo', 'No encontré un sello', [['ojo', 'No puedo saber si la firma es original. Solo se comprueban las firmas con sello, y en un escaneo borroso puede no leerse.']]]
  const r = await Promise.all(sellos.map(s => comprobar(s, paginas, llaveSellos))), hay = caso => r.some(x => x.caso === caso)
  if (hay('ajeno')) return ['mal', 'El sello no salió de este Firmador', [['mal', 'No lo tomes como original.']]]
  const salio = r.map(x => ['bien', `El sello salió de tu Firmador, ${cuando(x.fecha)}.`]), mudas = faltan(r[0].mudas)
  if (!hay('cambio') && !hay('imagen')) return ['bien', 'La firma es de este documento', [...salio, ['bien', 'El texto es el mismo que se firmó.'], ...mudas ? [['ojo', mudas]] : []]]
  if (con) {
    const c = con.motivo ? [] : await Promise.all(sellos.map(s => comprobar(s, con.paginas, llaveSellos)))
    if (con.motivo || c.some(x => x.caso === 'imagen')) return ['ojo', 'No pude comparar', [...salio, ['ojo', `«${con.nombre}»: ${con.motivo ?? 'también es una imagen. Elige el PDF original, con texto.'}`]], true]
    if (c.some(x => x.caso === 'cambio')) return ['mal', 'La firma no es de ese documento', [...salio, ['mal', `El sello no coincide con «${con.nombre}».`]], true]
    return [hay('cambio') ? 'ojo' : 'bien', 'La firma es del documento original', [...salio, ['bien', `El sello coincide con «${con.nombre}».`], ['ojo', `Revisa tú que «${nombre}» diga lo mismo que ese PDF.`]]]
  }
  return hay('imagen') ? ['ojo', 'Falta comparar el texto', [...salio, ['ojo', 'Es un escaneo y no puedo leer su texto. Elige el PDF original para saber si la firma es de ese documento.']], true]
    : ['mal', 'La firma no es de este documento', [...salio, ['mal', 'El texto no es el que se firmó: lo cambiaron después o copiaron la firma de otro PDF. Si es un escaneo con texto reconocido, compáralo con el original.']], true]
}
async function pintarComprobado() {
  const este = comprobado, d = este && await dictamen(este)
  if (este !== comprobado) return
  $('comprobar').textContent = este ? 'Elegir otro PDF' : 'Elegir PDF firmado'
  $('comparar').hidden = !d?.[3]
  $('comparar').textContent = este?.con ? 'Comparar con otro PDF' : 'Elegir PDF original'
  if (!d) return $('comprobado').replaceChildren()
  const [clase, titulo, puntos] = d
  $('comprobado').replaceChildren(recuadro(clase, titulo, crear('small', { textContent: este.nombre }), ...puntos.length ? [crear('ul', {}, ...puntos.map(([c, t]) => crear('li', {}, icono(c), crear('span', { textContent: t }))))] : []))
}
$('comprobar').onclick = () => { comparando = false; $('para-comprobar').click() }
$('comparar').onclick = () => { comparando = true; $('para-comprobar').click() }
$('para-comprobar').onchange = e => { if (e.target.files[0]) comprobarPDF(e.target.files[0], comparando); e.target.value = '' }

const abierto = () => abierta && !$('nueva').open
$('archivos').onchange = e => { recibir(e.target.files); e.target.value = '' }
addEventListener('dragover', e => { e.preventDefault(); if (!abierto()) return; document.body.classList.add('encima') })
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('encima') })
addEventListener('drop', e => {
  e.preventDefault()
  document.body.classList.remove('encima')
  if (!abierto() || !e.dataTransfer.files.length) return
  if (enFirmas() && llaveSellos) comprobarPDF(e.dataTransfer.files[0]); else recibir(e.dataTransfer.files)
})

// ---------- Candado: la contraseña abre las firmas del sitio ----------
async function entrar(llave) {
  const dentro = JSON.parse(await descifrar(CIFRADO, llave)), lista = dentro.firmas ?? dentro // lanza si la contraseña no es. Sin .firmas: cifrado de antes de los sellos
  llaveSellos = dentro.llave
  delSitio = []
  for (const { nombre, tipo, datos, sello } of lista) {
    try { delSitio.push({ id: 'sitio:' + nombre, nombre, sello, ...await limpiarImagen(new Blob([Uint8Array.from(atob(datos), c => c.charCodeAt(0))], { type: tipo })) }) }
    catch (e) { console.error(e); $('error-firmas').textContent += `No pude abrir la imagen de ${nombre}. ` }
  }
  mostrar()
}
// "Abrir con Firmador": Android guarda el PDF y la página lo recoge en cuanto está abierta.
window.recibirDeApp = async () => {
  if (!app || !abierta) return
  const nuevos = JSON.parse(app.pendientes())
  if (!nuevos.length) return
  $('nueva').close()
  recibir(await Promise.all(nuevos.map(async ({ ruta, nombre }) => {
    const r = await fetch(ruta)
    return new File([await r.blob()], /\.pdf$/i.test(nombre) ? nombre : nombre + '.pdf', { type: 'application/pdf' })
  })))
}
function mostrar() {
  $('carga').hidden = true
  $('candado').hidden = true
  $('bloquear').hidden = !CIFRADO
  abierta = true
  pintarFirmas()
  pintarVista()
  recibirDeApp()
}
$('candado').onsubmit = async e => {
  e.preventDefault()
  Object.assign($('entrar'), { disabled: true, textContent: 'Abriendo…' })
  $('error-clave').textContent = ''
  try {
    const llave = await llaveDe($('clave').value, CIFRADO)
    await entrar(llave)
    $('clave').value = ''
    if ($('recordar').checked) localStorage['firmador-llave'] = await exportar(llave)
  } catch { $('error-clave').textContent = 'Esa contraseña no abre las firmas.'; $('clave').select() }
  Object.assign($('entrar'), { disabled: false, textContent: 'Abrir' })
}
$('bloquear').onclick = () => { localStorage.removeItem('firmador-llave'); addEventListener('popstate', () => location.reload()); history.back() }

if (!CIFRADO) mostrar()
else try { await entrar(await importar(localStorage['firmador-llave'])) }
catch { localStorage.removeItem('firmador-llave'); $('carga').hidden = true; $('candado').hidden = false; $('clave').focus() } // sin llave, o cambió la contraseña
