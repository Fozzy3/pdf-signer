import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DATOS, DIBUJOS, leer, pintar } from './public/figura.js'

const BOLA = { puntos: 0.02, girasol: 0.07, aro: 0.045, roseta: 0.04 } // lo que hay que tapar para cambiar una celda
const TAU = Math.PI * 2, datos = Uint8Array.from({ length: DATOS }, (_, i) => (i * 73 + 41) & 255)
// Un lienzo mínimo, sin navegador: guarda los trazos a 4 veces el tamaño y los reduce al final, como un escáner.
function hoja(tipo, e, { giro = 0, w = 460, h = 300, cx = 230.3, cy = 150.6, tinta = [60, 60, 200], cambiar, bytes = datos } = {}) {
  const K = 4, W = w * K, m = new Uint8Array(W * h * K), co = Math.cos(giro), si = Math.sin(giro)
  let trazos = []
  const a = (x, y) => [(cx + e * (x * co - y * si)) * K, (cy + e * (x * si + y * co)) * K]
  const punto = (x, y, r, v = 1) => { for (let j = Math.ceil(y - r); j <= y + r; j++) for (let i = Math.ceil(x - r); i <= x + r; i++) if ((i - x) ** 2 + (j - y) ** 2 <= r * r && i >= 0 && i < W && j >= 0 && j < h * K) m[j * W + i] = v }
  const g = {
    createLinearGradient: () => ({ addColorStop() {} }), lineWidth: 1,
    beginPath() { trazos = [] },
    moveTo(x, y) { trazos.push([a(x, y)]) },
    lineTo(x, y) { trazos.length ? trazos.at(-1).push(a(x, y)) : this.moveTo(x, y) },
    arc(x, y, r, d, f) { for (let k = 0; k <= 90; k++) { const t = d + (f - d) * k / 90; this.lineTo(x + r * Math.cos(t), y + r * Math.sin(t)) } },
    closePath() { trazos.at(-1).push(trazos.at(-1)[0]) },
    stroke() { // las puntas de un trazo abierto llegan justo hasta su extremo, como en un navegador
      const r = Math.max(0.6, this.lineWidth * e * K / 2)
      for (const t of trazos) {
        const abierto = t[0] !== t.at(-1), lejos = (x, y) => !abierto || [t[0], t.at(-1)].every(([X, Y]) => Math.hypot(X - x, Y - y) >= r)
        for (let k = 1; k < t.length; k++) {
          const [[x, y], [X, Y]] = [t[k - 1], t[k]], n = Math.ceil(Math.hypot(X - x, Y - y)) || 1
          for (let q = 0; q <= n; q++) { const p = [x + (X - x) * q / n, y + (Y - y) * q / n]; if (lejos(...p)) punto(...p, r) }
        }
      }
    },
    fill() { for (const t of trazos) { const ys = t.map(p => p[1]); for (let j = Math.ceil(Math.min(...ys)); j <= Math.max(...ys); j++) { const xs = t.flatMap(([x, y], k) => { const [X, Y] = t[(k + 1) % t.length]; return y <= j !== Y <= j ? [x + (j - y) * (X - x) / (Y - y)] : [] }).sort((p, q) => p - q); for (let q = 0; q < xs.length; q += 2) for (let i = Math.ceil(xs[q]); i <= xs[q + 1]; i++) m[j * W + i] = 1 } } },
  }
  pintar(g, tipo, bytes)
  if (cambiar !== undefined) { const c = DIBUJOS[tipo].celdas[cambiar], [x, y] = a(c.x, c.y); punto(x, y, BOLA[tipo] * e * K, m[Math.round(y) * W + Math.round(x)] ? 0 : 1) }
  const data = new Uint8ClampedArray(w * h * 4).fill(255)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let n = 0
    for (let j = 0; j < K; j++) for (let i = 0; i < K; i++) n += m[(y * K + j) * W + x * K + i]
    for (let c = 0; c < 3; c++) data[(y * w + x) * 4 + c] = 255 - (255 - tinta[c]) * n / K / K
  }
  return { data, width: w, height: h }
}
const TAMANOS = { puntos: [200, 130], girasol: [110, 60], aro: [200, 90], roseta: [120, 62] } // radio en píxeles

for (const [tipo, tamanos] of Object.entries(TAMANOS)) {
  const e = tamanos[1]
  test(`${tipo}: lo que se dibuja se vuelve a leer, en grande y en pequeño`, () => { for (const e of tamanos) assert.deepEqual(leer(hoja(tipo, e)), [datos], `tamaño ${e}`) })
  test(`${tipo}: aguanta una hoja algo torcida`, () => { for (const g of [-2, -1, 1, 2]) assert.deepEqual(leer(hoja(tipo, e, { giro: g * TAU / 360 })), [datos], `${g} grados`) })
  test(`${tipo}: se lee en blanco y negro`, () => assert.deepEqual(leer(hoja(tipo, e, { tinta: [70, 70, 70] })), [datos]))
  test(`${tipo}: una celda cambiada no se lee como si nada`, () => { for (const c of [5, 60]) assert.deepEqual(leer(hoja(tipo, tamanos[0], { cambiar: c })), [], `celda ${c}`) })
}
test('una hoja en blanco, una raya, un círculo o renglones de letras no traen sello', () => {
  const w = 400, h = 300, vacia = () => new Uint8ClampedArray(w * h * 4).fill(255), poner = (d, x, y) => d.fill(30, (y * w + x) * 4, (y * w + x) * 4 + 3)
  const raya = vacia(), circulo = vacia(), letras = vacia()
  for (let x = 20; x < 380; x++) for (const y of [200, 201]) { poner(raya, x, y); poner(letras, x, y) }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (Math.abs(Math.hypot(x - 200, y - 150) - 80) < 2) poner(circulo, x, y)
  for (let y = 160; y < 196; y++) for (let x = 20; x < 380; x++) if ((Math.imul(x >> 2, 7919) ^ Math.imul(y >> 2, 104729)) % 3 === 0) poner(letras, x, y)
  for (const data of [vacia(), raya, circulo, letras]) assert.deepEqual(leer({ data, width: w, height: h }), [])
})
test('en una hoja con dos sellos lee también el que perdió el color', () => {
  const otros = datos.map(b => b ^ 90), a = hoja('puntos', 200), b = hoja('girasol', 110, { tinta: [70, 70, 70], bytes: otros }), data = new Uint8ClampedArray(a.data.length * 2)
  data.set(a.data); data.set(b.data, a.data.length)
  assert.deepEqual(leer({ data, width: a.width, height: 2 * a.height }), [datos, otros])
})
