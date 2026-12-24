// Los dibujos del sello. Cada uno tiene 96 celdas, llenas o vacías: 10 bytes de datos y 2 de control.
// Las medidas son fracciones del radio (o del semiancho). Cambiarlas deja ilegibles los sellos ya hechos; el color sí se puede cambiar.
export const DATOS = 10
const T = Math.PI * 2, G = T / 360
const AZUL = '#1c3f94', DESDE = '#0b4fd0', HASTA = '#7a1fc4'

const control = datos => { let a = 1, b = 0; for (const x of datos) { a = (a + x) % 251; b = (b + a) % 251 } return [a, b] }
export const conControl = datos => Uint8Array.from([...datos, ...control(datos)])
export const sinControl = bytes => { const datos = bytes.slice(0, DATOS); return control(datos).every((c, i) => c === bytes[DATOS + i]) ? datos : undefined }

const aro = (g, x, r, grosor) => { g.lineWidth = grosor; g.beginPath(); g.arc(x, 0, r, 0, T); g.stroke() }
const bola = (g, x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, T); g.fill() }

// Roseta: seis curvas de 8 lóbulos que al cruzarse forman pétalos. Cada pétalo es una celda.
const polar = (r, a) => [r * Math.sin(a), -r * Math.cos(a)], cos = grados => Math.cos(grados * G), radio = v => 0.6 + 0.385 * v
const curva = (g, puntos) => { g.beginPath(); for (const p of puntos) g.lineTo(...p); g.closePath(); g.stroke() }
const vuelta = (n, f) => Array.from({ length: n }, (_, k) => polar(f(k * 360 / n), k * T / n))
const orilla = vuelta(576, a => radio(cos(Math.min(8 * a % 60, 60 - 8 * a % 60)))) // siempre completa: da el tamaño y el lugar
const petalos = Array.from({ length: 96 }, (_, i) => {
  const o = i < 48 ? 0 : 30, a = (i % 48 + o / 60) * T / 48, [x, y] = polar(radio((cos(o + 30) * 2 + (cos(o) + cos(o + 60)) / 2) / 3), a)
  return { x, y, a, o }
})

// `ax` y `ay`: medio ancho y medio alto. `linea`: el dibujo es una línea con las celdas encima. `borde`: puntos que siempre tienen tinta.
export const DIBUJOS = {
  puntos: {
    nombre: 'Puntos', ax: 1, ay: 0.008, linea: true,
    celdas: Array.from({ length: 96 }, (_, i) => ({ x: -1 + (i % 32 + 0.5) / 16, y: -0.055 - 0.055 * Math.floor(i / 32) })),
    pintar(g, llenas) { g.lineWidth = 0.016; g.beginPath(); g.moveTo(-1, 0); g.lineTo(1, 0); g.stroke(); for (const c of llenas) bola(g, c.x, c.y, 0.017) },
  },
  girasol: {
    nombre: 'Girasol', ax: 1, ay: 1, borde: vuelta(72, () => 0.98),
    celdas: Array.from({ length: 96 }, (_, i) => { const r = 0.86 * Math.sqrt((i + 1.5) / 97), a = i * 2.399963; return { x: r * Math.cos(a), y: r * Math.sin(a), r: 0.045 + 0.02 * r } }),
    pintar(g, llenas) { aro(g, 0, 0.98, 0.04); for (const c of llenas) bola(g, c.x, c.y, c.r) },
  },
  aro: {
    nombre: 'Doble aro', ax: 1, ay: 0.51, borde: [-0.49, 0.49].flatMap(cx => vuelta(48, () => 0.494).map(([x, y]) => [x + cx, y])),
    celdas: [-0.49, 0.49].flatMap(cx => [[20, 0.24], [28, 0.37]].flatMap(([n, r]) => Array.from({ length: n }, (_, i) => { const a = (i + 0.5) * T / n - T / 4; return { x: cx + r * Math.cos(a), y: r * Math.sin(a), cx, r, a, d: T / n } }))),
    pintar(g, llenas) {
      for (const x of [-0.49, 0.49]) { aro(g, x, 0.494, 0.032); bola(g, x, 0, 0.07) }
      g.lineWidth = 0.06
      for (const c of llenas) { g.beginPath(); g.arc(c.cx, 0, c.r, c.a - c.d / 2, c.a + c.d / 2 + 0.02); g.stroke() }
    },
  },
  roseta: {
    nombre: 'Roseta', ax: 1, ay: 1, color: AZUL, borde: orilla.filter((_, k) => k % 6 === 0), celdas: petalos,
    pintar(g, llenas) {
      g.lineJoin = 'round'; g.lineWidth = 0.012
      for (let q = 0; q < 6; q++) curva(g, vuelta(360, a => radio(cos(8 * a + 60 * q))))
      g.lineWidth = 0.03
      curva(g, orilla)
      for (const { a, o } of llenas) {
        g.beginPath()
        for (let u = -30; u <= 30; u += 5) g.lineTo(...polar(radio(cos(o + Math.abs(u))), a + u * G / 8))
        for (let u = 30; u >= -30; u -= 5) g.lineTo(...polar(radio(cos(o + 60 - Math.abs(u))), a + u * G / 8))
        g.closePath(); g.fill()
      }
    },
  },
}

// Pinta el sello con centro en 0,0 y tamaño 1: quien llama mueve y escala el lienzo.
export function pintar(g, tipo, datos) {
  const d = DIBUJOS[tipo], bytes = conControl(datos), tinta = d.linea ? g.createLinearGradient(-1, 0, 1, 0) : g.createLinearGradient(-0.8, -0.8, 0.8, 0.8)
  tinta.addColorStop(0, d.color ?? DESDE); tinta.addColorStop(1, d.color ?? HASTA)
  g.strokeStyle = g.fillStyle = tinta
  d.pintar(g, d.celdas.filter((_, i) => bytes[i >> 3] >> 7 - i % 8 & 1))
}

// Busca sellos en los píxeles de una hoja y devuelve los datos de cada uno, sin repetir.
// Dos pasadas: solo la tinta de color (el trazo y el texto son negros) y cualquier tinta, para los sellos que perdieron el color en una copia o un escaneo.
// ponytail: sin corrección de errores; una celda tapada o borrosa lo deja ilegible. Si hace falta leerlo de fotos, cambiar el control por Reed-Solomon.
export const leer = img => [...new Map([20, -1].flatMap(croma => leerTinta(img, croma)).map(x => [String(x), x])).values()]

function leerTinta({ data, width: w, height: h }, croma) {
  const mancha = new Int32Array(w * h), pila = new Int32Array(w * h), hallados = [] // mancha: 0 es papel, 1 tinta sin mirar, 2 en adelante a qué mancha pertenece
  const luz = k => 0.299 * data[k] + 0.587 * data[k + 1] + 0.114 * data[k + 2], vecinos = [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1]
  for (let y = 1; y < h - 1; y++) for (let i = y * w + 1, fin = i + w - 2; i < fin; i++) { // sin la orilla de la hoja: así ningún vecino se sale
    const k = 4 * i, r = data[k], v = data[k + 1], b = data[k + 2]
    if (r > 184 && v > 184 && b > 184) continue
    if (0.299 * r + 0.587 * v + 0.114 * b < 185 && Math.max(r, v, b) - Math.min(r, v, b) > croma) mancha[i] = 1 // el JPEG de un escaneo destiñe el color pero conserva la luz
  }
  for (let i = 0, id = 1; i < mancha.length; i++) {
    if (mancha[i] !== 1) continue
    let n = 0, tope = 1, x0 = w, x1 = 0, y0 = h, y1 = 0
    pila[0] = i; mancha[i] = ++id
    while (tope) {
      const j = pila[--tope], x = j % w, y = (j - x) / w
      n++
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
      for (let q = 0; q < 8; q++) { const v = j + vecinos[q]; if (mancha[v] === 1) { mancha[v] = id; pila[tope++] = v } }
    }
    const an = x1 - x0 + 1, al = y1 - y0 + 1
    if (an < 30) continue
    for (const d of Object.values(DIBUJOS)) {
      let giros = [0, -1, 1, -2, 2].map(g => g * G), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2 // un escaneo queda uno o dos grados torcido
      if (d.linea) {
        if (an * an < 15 * n) continue
        const l = linea(mancha, w, id, x0, x1, y0, y1)
        if (!l || Math.abs(l.giro) > 0.09) continue
        giros = [l.giro]; cy = l.cy
      } else if (Math.abs(an / al * d.ay / d.ax - 1) > 0.12) continue
      for (const giro of giros) {
        const co = Math.cos(giro), si = Math.sin(giro), e = an / 2 / d.ax / (d.linea ? co : 1)
        const alrededor = (x, y, f) => { // los nueve píxeles de ese punto del dibujo
          const X = Math.round(cx + e * (x * co - y * si)), Y = Math.round(cy + e * (x * si + y * co)), out = []
          for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) out.push(f((Y + q) * w + X + p))
          return out
        }
        if (d.borde && d.borde.filter(([x, y]) => alrededor(x, y, j => mancha[j] === id).includes(true)).length < d.borde.length * 0.9) continue // una letra o un logo
        const datos = leerCeldas(d.celdas.map(c => alrededor(c.x, c.y, j => luz(4 * j)).reduce((a, b) => a + b) / 9))
        if (datos) { hallados.push(datos); break }
      }
    }
  }
  return hallados
}

// La inclinación y la altura de una línea salen de su borde de abajo: arriba tiene puntos pegados.
function linea(mancha, w, id, x0, x1, y0, y1) {
  const cx = (x0 + x1) / 2, grosores = []
  let k = 0, sx = 0, sy = 0, sxx = 0, sxy = 0
  for (let x = x0; x <= x1; x++) {
    let y = y1, g = 0
    while (y >= y0 && mancha[y * w + x] !== id) y--
    if (y < y0) return
    const X = x - cx
    k++; sx += X; sy += y; sxx += X * X; sxy += X * y
    while (y - g >= y0 && mancha[(y - g) * w + x] === id) g++
    grosores.push(g)
  }
  const p = (k * sxy - sx * sy) / (k * sxx - sx * sx)
  return { giro: Math.atan(p), cy: (sy - p * sx) / k - (grosores.sort((a, b) => a - b)[grosores.length >> 2] - 1) / 2 }
}

// De la luz de cada celda a los datos. El umbral separa las celdas en dos grupos, claras y oscuras: así aguanta escaneos pálidos.
function leerCeldas(luz) {
  const min = Math.min(...luz), max = Math.max(...luz), media = l => l.reduce((a, b) => a + b, 0) / l.length
  if (!(max - min > 50)) return // también si el dibujo se sale de la hoja: la luz da NaN
  let u = (min + max) / 2
  for (let v = 0; v < 6; v++) u = (media(luz.filter(x => x < u)) + media(luz.filter(x => x >= u))) / 2
  return sinControl(Uint8Array.from({ length: DATOS + 2 }, (_, k) => luz.slice(8 * k, 8 * k + 8).reduce((b, x) => b << 1 | x < u, 0)))
}
