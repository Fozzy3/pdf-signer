// La firma con el trazo engrosado y el sello: el dibujo (figura.js) o, si no cabe, el texto sobre el borde de abajo.
import { pintar } from './figura.js'

const H = 400 // alto en el que se dibuja la firma; todas las medidas de aquí son para ese alto
const GROSOR = 2 // 1 es más fino, 3 o más empasta las letras
export const COLA = 0.16 // campo debajo del texto para la cola de la Q

const formato = new Intl.DateTimeFormat('es-CO', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'shortOffset' })
export const fechaHora = fecha => formato.format(fecha)

// Dónde va cada dibujo sobre una firma de ancho `w`: centro, tamaño, borde derecho y los círculos en que se borra el trazo para que no lo tape.
const SITIOS = {
  girasol: w => ({ x: 0.97 * w + 175, y: 223, escala: 175, derecha: 177, huecos: [[0, 189]] }),
  aro: w => ({ x: 0.97 * w + 240, y: 275, escala: 240, derecha: 242, huecos: [[-118, 132], [118, 132]] }),
  roseta: w => ({ x: Math.max(152, 0.78 * w), y: 248, escala: 150, derecha: 490, huecos: [[0, 157]] }),
}

// Devuelve la firma lista para estampar. `veces`: cuánto más alta es la imagen que la firma sola.
// Con `figura` lleva el dibujo `tipo`. Con `codigo`, `img` solo le abre campo al texto, que va como texto de verdad en el PDF; `vista` lo trae pintado para la pantalla.
export async function dibujar(f, { tipo, figura, fecha, codigo }) {
  const trazo = new Image()
  trazo.src = f.img
  await trazo.decode()
  const w = Math.min((H - 2 * GROSOR) * f.razon, 1000), alto = w / f.razon, W = w + 2 * GROSOR
  const s = figura && tipo !== 'puntos' && SITIOS[tipo](W), base = s ? H : alto + 2 * GROSOR
  const c = document.createElement('canvas'), g = c.getContext('2d')
  c.width = Math.ceil(s ? s.x + s.derecha : W)
  c.height = Math.ceil(figura && !s ? base + 0.1 * W + 12 : base) // los puntos van debajo de la firma
  const veces = c.height / base
  for (const r of [GROSOR, GROSOR / 2, 0]) for (let i = 0; i < 16; i++)
    g.drawImage(trazo, GROSOR + r * Math.cos(i * Math.PI / 8), (base - alto) / 2 + r * Math.sin(i * Math.PI / 8), w, alto)
  g.globalCompositeOperation = 'source-in' // un solo tono: el trazo a lápiz o mal escaneado queda parejo
  g.fillStyle = '#1a1a22'
  g.fillRect(0, 0, c.width, c.height)
  if (figura) {
    const { x, y, escala, huecos } = s || { x: W / 2, y: c.height - 5, escala: W / 2, huecos: [] }
    g.globalCompositeOperation = 'destination-out'
    for (const [dx, r] of huecos) { g.beginPath(); g.arc(x + dx, y, r, 0, Math.PI * 2); g.fill() }
    if (tipo === 'roseta') { // al lado: fecha, hora y el comienzo del código
      const hex = Array.from(figura.slice(0, 4), b => b.toString(16).padStart(2, '0')).join('').toUpperCase()
      Object.assign(g, { font: 'bold 54px Arial, Helvetica, sans-serif', lineJoin: 'round', lineWidth: 14 })
      ;[...fechaHora(fecha).split(/,? /).slice(0, 2), `${hex.slice(0, 4)}-${hex.slice(4)}`].forEach((t, i) => {
        g.globalCompositeOperation = 'destination-out'; g.strokeText(t, x + 164, 216 + 58 * i)
        Object.assign(g, { globalCompositeOperation: 'source-over', fillStyle: '#1c3f94' }); g.fillText(t, x + 164, 216 + 58 * i)
      })
    }
    g.globalCompositeOperation = 'source-over'
    g.translate(x, y); g.scale(escala, escala)
    pintar(g, tipo, figura)
  }
  if (!codigo) return { ...f, img: c.toDataURL('image/png'), razon: c.width / c.height, veces }
  g.font = 'bold 100px Helvetica, Arial, sans-serif'
  const px = 100 * c.width / g.measureText(codigo).width
  Object.assign(g, { font: `bold ${px}px Helvetica, Arial, sans-serif`, lineJoin: 'round', lineWidth: px / 3, globalCompositeOperation: 'destination-out' })
  g.strokeText(codigo, 0, c.height - px * COLA)
  const img = c.toDataURL('image/png')
  Object.assign(g, { globalCompositeOperation: 'source-over', fillStyle: '#4338ca' })
  g.fillText(codigo, 0, c.height - px * COLA)
  return { ...f, img, vista: c.toDataURL('image/png'), razon: c.width / c.height, veces }
}
