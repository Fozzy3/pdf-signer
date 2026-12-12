import * as pdfjs from './vendor/pdfjs/pdf.min.mjs'
import { PDFDocument, degrees } from './vendor/pdf-lib/pdf-lib.esm.min.js'
import { detectar, leerPagina, sobreNombre } from './detectar.js'
import { dentro, redimensionar } from './caja.js'
import { descifrar, exportar, importar, llaveDe } from './cifrado.js'
import { CIFRADO } from './firmas.js'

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

function pintarFirmas() {
  firmas = [...delSitio, ...locales.filter(l => !delSitio.some(s => s.nombre.toLowerCase() === l.nombre.toLowerCase()))]
  $('firmas').replaceChildren(...firmas.map(f => {
    const l = document.createElement('label'), r = document.createElement('input'), i = new Image(), s = document.createElement('span')
    l.className = 'firma'
    Object.assign(r, { type: 'radio', name: 'firma', checked: f === firmaActual() })
    r.onchange = () => { localStorage.ultima = f.id; pintarFirmas(); recolocar() }
    Object.assign(i, { src: f.img, alt: '' })
    s.textContent = f.nombre
    l.append(r, i, s)
    return l
  }))
  $('soltar').hidden = !firmas.length
  $('quitar-firma').hidden = !locales.includes(firmaActual())
  $('agregar').className = firmas.length ? '' : 'principal'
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
  pintarFirmas()
  $('nueva').close()
  recolocar()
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
const ancho = (p, d) => p.alto * d.firma.razon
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

// ¿Está en blanco el lugar de la firma? Las rayas (filas casi llenas) no cuentan.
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
  for (let f = 0; f < h; f++) {
    let n = 0
    for (let q = 0; q < w; q++) { if (tono((f * w + q) * 4) < fondo - 55) n++ }
    if (n < w * 0.6) tinta += n
  }
  // Medido: celdas vacías 0–1,5 % (se cuela la firma de arriba), celdas firmadas 20–22 %.
  return tinta <= w * h * (p.tipo === 'celda' ? 0.04 : 0.002)
}

async function colocar(d) {
  d.firma = firmaActual()
  const r = detectar(d.paginas, d.firma.nombre, aliasDe(d.firma))
  for (const p of [...r.puestos, ...r.opciones ?? []]) {
    const antes = p.alto
    p.alto = Math.min(p.alto, (p.anchoMax ?? (p.tipo === 'celda' ? 60 : 190)) / d.firma.razon)
    if (p.tipo === 'casilla') p.y += (antes - p.alto) / 2 // sigue centrada en la casilla
    ajustar(p, d)
    p.sitio = caja(p, d)
  }
  Object.assign(d, { confirmar: undefined, opciones: undefined, ...r, pag: (r.puestos[0] ?? r.opciones?.[0])?.pagina ?? d.paginas.length - 1 })
  const duda = m => { d.seguro = false; d.motivo = m }
  if (d.puestos.some(p => d.girada[p.pagina])) duda('La página está girada.')
  for (const p of d.puestos) if (p.piso && !await zonaLibre(d, p)) { duda('Ya hay algo escrito donde va la firma. ¿Ya está firmado?'); break }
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

// Cada firma está sobre el nombre de quien firma, o sigue en el espacio que se detectó.
const sobre = (d, p) => sobreNombre(p, ancho(p, d), d.nombres)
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
  const img = await salida.embedPng(d.firma.img)
  for (const p of d.puestos) {
    const page = await d.pdf.getPage(p.pagina + 1), v = page.getViewport({ scale: 1 }), b = caja(p, d)
    const [x, y] = v.convertToPdfPoint(b.x, v.height - b.y)
    salida.getPage(p.pagina).drawImage(img, { x, y, width: b.w, height: b.h, rotate: degrees(v.rotation) })
  }
  const bytes = await salida.save()
  // Comprobación: el resultado abre, tiene las mismas páginas y el mismo texto, y solo cambió donde va la firma.
  const pdf = await abrir(bytes)
  const texto = ps => JSON.stringify(ps.map(p => p.items.map(i => i.s)))
  if (pdf.numPages !== d.pdf.numPages || texto(await leerTodo(pdf)) !== texto(d.paginas) || !await soloCambioLaFirma(d, pdf)) throw new Error('El resultado no coincide con el original')
  Object.assign(d, { salida: bytes, salidaPdf: pdf, estado: 'firmado' })
}

async function leerTodo(pdf) {
  const out = []
  for (let n = 1; n <= pdf.numPages; n++) out.push(await leerPagina(await pdf.getPage(n)))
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
  const nuevos = [...archivos].map(a => ({ archivo: a, nombre: a.name, estado: 'leyendo' }))
  docs.unshift(...nuevos)
  pintarLista()
  for (const d of nuevos) {
    try {
      d.bytes = new Uint8Array(await d.archivo.arrayBuffer())
      d.pdf = await abrir(d.bytes)
      d.paginas = await leerTodo(d.pdf)
      d.girada = []
      for (let n = 1; n <= d.pdf.numPages; n++) d.girada.push((await d.pdf.getPage(n)).rotate !== 0)
      d.digital = new TextDecoder('latin1').decode(d.bytes).includes('/ByteRange')
      await colocar(d)
      if (d.seguro) { await estampar(d); await descargar(d) }
    } catch (e) { fallo(d, e) }
    pintarLista()
  }
  const falta = nuevos.find(d => d.estado === 'revisar')
  ver(falta ?? nuevos[0], !!falta)
}

async function recolocar() { // cambió el firmante: lo pendiente se vuelve a ubicar
  if (!firmas.length) { docs.length = 0; return ver(null) }
  for (const d of docs) if (d.estado === 'revisar') await colocar(d).catch(e => fallo(d, e))
  ver(actual)
}

// ---------- Pantalla ----------
const ESTADOS = { leyendo: 'Leyendo…', revisar: 'Falta revisar', firmado: 'Firmado', error: 'No se firmó' }
function pintarLista() {
  document.body.classList.toggle('con-docs', docs.length > 0)
  $('t-soltar').textContent = docs.length ? 'Firmar otro PDF' : 'Elegir PDF'
  $('lista').replaceChildren(...docs.map(d => {
    const li = document.createElement('li'), b = document.createElement('button'), n = document.createElement('b'), s = document.createElement('span')
    b.type = 'button'
    b.disabled = d.estado === 'leyendo'
    b.setAttribute('aria-current', d === actual)
    b.onclick = () => ver(d, true)
    n.textContent = d.nombre
    s.textContent = d.estado === 'firmado' ? `Firmado por ${d.firma.nombre}` : ESTADOS[d.estado]
    s.className = d.estado
    b.append(n, s); li.append(b)
    return li
  }))
}

function ver(d, mover) {
  actual = d
  elegido = 0
  pintarLista()
  $('visor').hidden = !d
  if (!d) return
  const error = d.estado === 'error', firmado = d.estado === 'firmado'
  $('t-visor').textContent = d.nombre
  $('aviso').textContent = error ? d.motivo : firmado || d.confirmar ? '' : d.motivo
  $('hoja').hidden = $('barra').hidden = error
  $('paginas').hidden = error || d.paginas.length < 2
  $('otra').hidden = $('quitar').hidden = $('firmar').hidden = firmado
  $('corregir').hidden = !firmado
  $('descargar').hidden = !firmado || !!app
  $('whatsapp').hidden = !firmado || !d.uri
  $('compartir').hidden = !firmado || !(app ? d.uri : navigator.canShare?.({ files: [archivoFirmado(d)] }))
  const celular = !app && matchMedia('(pointer: coarse)').matches && !$('compartir').hidden // el iPhone puede frenar la descarga automática
  if (app) $('compartir').textContent = 'Otra app'
  $('compartir').className = celular ? 'principal' : ''
  $('descargar').className = celular ? '' : 'principal'
  if (!error) pintarPagina()
  if (!mover) return
  const p = !error && (d.puestos[0] ?? d.opciones?.[0]) // la firma, a la vista y por encima de la barra fija
  if (p) {
    const r = $('hoja').getBoundingClientRect()
    scrollBy(0, r.top + r.height * (1 - (p.y + p.alto / 2) / d.paginas[p.pagina].alto) - (innerHeight - $('barra').offsetHeight) / 2)
  }
  else $('visor').scrollIntoView({ block: 'start' })
}

let turno = 0
async function pintarPagina() {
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

function pintarVerificacion() {
  const d = actual, hay = d.puestos.length > 0, bien = verificado(d)
  if (d.estado === 'firmado') {
    $('verif').className = 'bien'
    return $('verif').textContent = `Listo. La firma quedó ${bien ? lugar(d) : 'donde la pusiste'}.${!app ? '' : d.uri ? ' El PDF está en Descargas.' : ' No pude guardar el PDF en Descargas.'}`
  }
  $('verif').className = bien ? 'bien' : hay ? 'mal' : ''
  $('verif').textContent = !hay ? (d.opciones?.length ? `Toca el espacio donde firma ${d.firma.nombre}.` : `Toca la hoja donde va la firma de ${d.firma.nombre}.`)
    : d.confirmar && bien ? d.motivo
    : bien ? `La firma está ${lugar(d)}.`
    : `La firma no está sobre el nombre de ${d.firma.nombre}.`
  $('firmar').textContent = d.confirmar && bien ? 'Sí, es la misma persona: firmar' : bien || !hay ? (app ? 'Firmar' : 'Firmar y descargar') : 'Firmar ahí de todos modos'
  $('firmar').disabled = $('quitar').disabled = !hay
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
  Object.assign(img, { src: d.firma.img, alt: '', draggable: false })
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
    else if (tam) escalar(caja(p, d), [1, 1], tam * 2 * d.firma.razon, tam * 2)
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
  const d = actual, alto = Math.min(33, 190 / d.firma.razon)
  elegido = d.puestos.push({ pagina: d.pag, cx, y: medio - alto / 2, alto, tipo: 'manual' }) - 1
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
  $('firmar').disabled = true
  const reconocido = verificado(d) && d.confirmar
  try {
    await estampar(d)
    await descargar(d)
    if (reconocido) { (alias[d.firma.id] ??= []).push(reconocido); localStorage.alias = JSON.stringify(alias) } // la próxima vez no pregunta
  } catch (e) { fallo(d, e) }
  $('firmar').disabled = false
  if (d === actual) ver(d, true); else pintarLista()
}
$('descargar').onclick = () => descargar(actual)
$('whatsapp').onclick = () => app.enviar(actual.uri, true)
$('compartir').onclick = () => app ? app.enviar(actual.uri, false) : navigator.share({ files: [archivoFirmado(actual)] }).catch(() => {}) // cancelar no es un error
$('corregir').onclick = () => { Object.assign(actual, { estado: 'revisar', motivo: '', confirmar: undefined }); ver(actual, true) }

const abierto = () => !document.querySelector('main').hidden && !$('nueva').open
$('archivos').onchange = e => { recibir(e.target.files); e.target.value = '' }
addEventListener('dragover', e => { e.preventDefault(); if (!abierto()) return; document.body.classList.add('encima') })
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('encima') })
addEventListener('drop', e => {
  e.preventDefault()
  document.body.classList.remove('encima')
  if (abierto() && e.dataTransfer.files.length) recibir(e.dataTransfer.files)
})

// ---------- Candado: la contraseña abre las firmas del sitio ----------
async function entrar(llave) {
  const lista = JSON.parse(await descifrar(CIFRADO, llave)) // lanza si la contraseña no es
  delSitio = []
  for (const { nombre, tipo, datos } of lista) {
    try { delSitio.push({ id: 'sitio:' + nombre, nombre, ...await limpiarImagen(new Blob([Uint8Array.from(atob(datos), c => c.charCodeAt(0))], { type: tipo })) }) }
    catch (e) { console.error(e); $('error-firmas').textContent += `No pude abrir la imagen de ${nombre}. ` }
  }
  mostrar()
}
// "Abrir con Firmador": Android guarda el PDF y la página lo recoge en cuanto está abierta.
window.recibirDeApp = async () => {
  if (!app || document.querySelector('main').hidden) return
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
  document.querySelector('main').hidden = false
  $('bloquear').hidden = !CIFRADO
  pintarFirmas()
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
$('bloquear').onclick = () => { localStorage.removeItem('firmador-llave'); location.reload() }

if (!CIFRADO) mostrar()
else try { await entrar(await importar(localStorage['firmador-llave'])) }
catch { localStorage.removeItem('firmador-llave'); $('carga').hidden = true; $('candado').hidden = false; $('clave').focus() } // sin llave, o cambió la contraseña
