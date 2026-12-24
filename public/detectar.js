// Decide dónde va la firma a partir del texto de cada página. Sin DOM ni PDF: solo posiciones.
// Entrada: [{ ancho, alto, items: [{ s, x, y, w, h }] }]  (puntos PDF, y = línea base desde abajo)
// Salida:  { puestos: [{ pagina, cx, y, alto, tipo, piso }], seguro, motivo, nombres, confirmar?, opciones? }
//          confirmar = texto del documento que el usuario debe reconocer como esta persona.
//          opciones = espacios de firma sin nombre: el PDF no dice de quién son y elige el usuario.
//          Sin puestos = no encontró dónde; nunca propone un lugar cualquiera.
//          y = borde inferior de la firma; de piso hacia arriba la hoja debe estar en blanco.

const ESPACIO_MIN = 25 // medido en documentos reales: puestos 29–138 pt, tablas y encabezados 0–16
const ALTO = 33
const ALTO_CELDA = 9
const TITULOS = new Set(['PROF', 'PROFESOR', 'PROFESORA', 'PHD', 'DR', 'DRA', 'ING', 'MSC', 'MG', 'DOCTOR', 'DOCTORA', 'SR', 'SRA'])
const DESPEDIDA = /^(CORDIALMENTE|ATENTAMENTE|RESPETUOSAMENTE)\b/
const CARGO = /^(JEFE|SUPERVISORA?|CONTRATISTA|COORDINADORA?|DIRECTORA?|DECANO|DECANA|RECTORA?|VICERRECTORA?|SECRETARI[OA]|REPRESENTANTE|ORDENADORA?|INTERVENTORA?|JURAD[OA])\b/

const limpiar = s => s.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase()
const palabras = s => limpiar(s).replace(/\./g, '').split(/[^A-Z]+/).filter(p => p && !TITULOS.has(p))
const solape = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w
const esRaya = s => /^[\s_.\-–—]*$/.test(s)

// Iguales, inicial ("J." = José) o una letra de diferencia en palabras largas (Gonsález = González).
function mismaPalabra(a, b) {
  if (a === b) return true
  if (a.length === 1 || b.length === 1) return a[0] === b[0]
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (a[i] === b[i]) i++
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i)
}

// 3 = mismo nombre, 2 = el mismo más corto, más largo o con un error, 1 = solo comparte algo, 0 = otro
function nivel(bloque, firmante) {
  const b = new Set(bloque)
  if (firmante.size > 1 && b.size === firmante.size && [...b].every(p => firmante.has(p))) return 3
  if (b.size < 2 || b.size > Math.max(firmante.size, 4) + 1) return 0
  const comunes = [...b].filter(p => [...firmante].some(f => mismaPalabra(p, f)))
  const firmes = [...b].filter(p => p.length > 2 && [...firmante].some(f => f.length > 2 && mismaPalabra(p, f)))
  if (firmes.length > 1 && (comunes.length === b.size || comunes.length >= firmante.size)) return 2
  return firmes.some(p => p.length > 3) ? 1 : 0
}

// Une los trozos seguidos de una misma línea; un hueco grande separa columnas.
function bloques(items) {
  const out = []
  for (const i of items.filter(i => i.s.trim()).sort((a, b) => Math.abs(a.y - b.y) > 2 ? b.y - a.y : a.x - b.x)) {
    const u = out.at(-1)
    const hueco = u && i.x - (u.x + u.w)
    if (u && Math.abs(u.y - i.y) <= 2 && hueco > -2 && hueco < i.h) {
      u.s += (hueco > i.h * 0.15 ? ' ' : '') + i.s
      u.w = i.x + i.w - u.x
      u.h = Math.max(u.h, i.h)
    } else out.push({ ...i })
  }
  return out
}

// Fila "FIRMAS" con casillas vacías a la derecha: una por cada columna que traiga encabezado (JURADO 1, JURADO 2…).
function casillas(bs, n) {
  const out = []
  for (const f of bs.filter(b => /^FIRMAS?:?$/.test(limpiar(b.s).trim()))) {
    const derecha = bs.filter(b => b.x > f.x + f.w && b.y > f.y - f.h && b.y - f.y < 300)
    if (derecha.some(b => Math.abs(b.y - f.y) < f.h)) continue // la fila ya tiene texto
    const cols = []
    for (const b of derecha) {
      const c = cols.find(c => solape(c, b))
      if (c) c.filas.push(b)
      else cols.push({ x: b.x, w: b.w, filas: [b] })
    }
    const utiles = cols.filter(c => c.filas.length > 1 && c.filas.some(b => /[A-Z]/.test(limpiar(b.s))))
      .map(c => ({ ...c, cx: c.filas[0].x + c.filas[0].w / 2 })).sort((a, b) => a.cx - b.cx)
    const paso = Math.min(...utiles.slice(1).map((c, i) => c.cx - utiles[i].cx), 190)
    for (const c of utiles) {
      const medio = f.y + f.h * 0.35, techo = Math.min(...c.filas.map(b => b.y - b.h * 0.25))
      const alto = Math.min(ALTO, (techo - medio) * 2)
      if (alto < 8) continue
      const titulo = c.filas.filter(b => /[A-Z]/.test(limpiar(b.s))).at(-1) // el más cercano a la casilla
      out.push({ pagina: n, cx: c.cx, y: medio - alto / 2, alto, anchoMax: paso * 0.8, tipo: 'casilla', etiqueta: titulo.s.trim(), piso: medio - alto / 2 })
    }
  }
  return out
}

function analizar(pagina, n, firmantes) {
  const bs = bloques(pagina.items)
  const esFirma = b => /^\(?FIRMA\)?\s*:?[\s_]*$/.test(limpiar(b.s))
  const nombres = []
  for (const b of bs) {
    const texto = b.s.trim().replace(/^nombres?( completo)?\s*:\s*/i, '')
    const niv = Math.max(...firmantes.map(f => nivel(palabras(texto), f)))
    if (!niv) continue
    const techo = Math.min(pagina.alto, ...bs.filter(o => o.y > b.y + 2 && solape(o, b) && !esRaya(o.s)).map(o => o.y - o.h * 0.2))
    const espacio = techo - (b.y + b.h * 0.8)
    const cierre =
      bs.some(o => DESPEDIDA.test(limpiar(o.s).trim()) && o.y > b.y && o.y - b.y < 100) ||
      bs.some(o => CARGO.test(limpiar(o.s).trim()) && o.y < b.y && b.y - o.y < b.h * 2 && solape(o, b))
    nombres.push({
      b, espacio, cierre, nivel: niv, pagina: n, texto,
      puesto: { pagina: n, cx: b.x + b.w / 2, y: b.y + b.h * 0.5, alto: ALTO, tipo: 'nombre', piso: b.y + b.h * 0.9 },
    })
    // "Firma:____" con el nombre debajo. Si también hay una raya abajo, no se sabe cuál es la suya.
    const cerca = bs.filter(o => esFirma(o) && /[_(]/.test(o.s) && solape(o, b) && Math.abs(o.y - b.y) < 45)
    const suya = cerca.length === 1 && cerca[0].y > b.y && cerca[0]
    if (suya) {
      const libre = Math.min(pagina.alto, ...bs.filter(o => o.y > suya.y + 2 && solape(o, suya)).map(o => o.y - o.h * 0.2)) - suya.y
      Object.assign(nombres.at(-1), { espacio: libre, cierre: true,
        puesto: { pagina: n, cx: suya.x + suya.w / 2, y: suya.y + 1, alto: ALTO, tipo: 'raya', etiqueta: texto, piso: suya.y + suya.h } })
    }
  }
  const celdas = []
  for (const f of bs.filter(b => limpiar(b.s).trim() === 'FIRMA')) {
    if (!bs.some(o => limpiar(o.s).trim() === 'NOMBRE' && Math.abs(o.y - f.y) < 3)) continue
    for (const { b, nivel } of nombres)
      if (nivel > 1 && b.y < f.y && f.y - b.y < 60 && b.x + b.w < f.x)
        celdas.push({ pagina: n, cx: f.x + f.w / 2, y: b.y - 2, alto: ALTO_CELDA, tipo: 'celda', piso: b.y - 1, techo: b.y + b.h * 0.7 }) // la firma de la fila de arriba suele invadir
  }
  const rayas = bs.filter(b => esFirma(b) && !celdas.length)
    .map((b, i) => ({ pagina: n, cx: b.x + b.w / 2, y: b.y, alto: ALTO, tipo: 'raya', etiqueta: `Firma ${i + 1}`, piso: b.y + b.h }))
  return { nombres, celdas, rayas, casillas: casillas(bs, n) }
}

// alias = textos que el usuario ya confirmó que son esta persona
export function detectar(paginas, nombre, alias = []) {
  const firmantes = [nombre, ...alias].map(n => new Set(palabras(n)))
  const r = paginas.map((p, n) => analizar(p, n, firmantes))
  const todos = r.flatMap(p => p.nombres), celdas = r.flatMap(p => p.celdas), rayas = r.flatMap(p => p.rayas), libres = r.flatMap(p => p.casillas)
  const nombres = todos.filter(c => c.nivel > 1), fuertes = nombres.filter(c => c.espacio >= ESPACIO_MIN)
  const duda = (puestos, motivo) => ({ puestos, seguro: false, motivo, nombres })
  const pregunta = (c, puestos) => ({
    ...duda(puestos, `Aquí dice «${c.texto}» y la firma está guardada como «${nombre}». ¿Es la misma persona?`), nombres: [c], confirmar: c.texto,
  })

  if (fuertes.length === 1 && fuertes[0].nivel === 3 && fuertes[0].cierre)
    return { puestos: [fuertes[0].puesto, ...celdas], seguro: true, motivo: '', nombres }
  if (fuertes.length) {
    const valor = c => c.nivel * 2 + c.cierre * 4
    const mejor = fuertes.reduce((a, b) => valor(b) >= valor(a) ? b : a) // en empate, el último del documento
    if (mejor.nivel < 3) return pregunta(mejor, [mejor.puesto, ...celdas])
    return duda([mejor.puesto, ...celdas], fuertes.length > 1 ? `El nombre aparece en ${fuertes.length} lugares donde cabría la firma.`
      : 'El nombre está, pero no es claro que ahí se firme.')
  }
  if (celdas.length) return duda(celdas, 'El nombre solo aparece en la tabla de firmas.')
  const opciones = libres.length ? libres : rayas.length > 1 ? rayas : undefined
  if (opciones) return { ...duda([], `Este PDF no dice quién firma en cada espacio. Toca el de ${nombre}.`), opciones }
  if (nombres.length) return duda([nombres.at(-1).puesto], 'Hay poco espacio encima del nombre.')
  const vago = todos.findLast(c => c.espacio >= ESPACIO_MIN && c.cierre)
  if (vago) return pregunta(vago, [vago.puesto])
  if (rayas.length) return duda([rayas.at(-1)], `No encontré a «${nombre}», pero hay un espacio de firma sin nombre.`)
  return duda([], `No encontré a «${nombre}» en este PDF.`)
}

// El nombre del firmante que queda justo debajo de la firma, si lo hay.
export const sobreNombre = (p, ancho, nombres) => nombres.find(({ pagina, b }) =>
  pagina === p.pagina && p.y >= b.y && p.y <= b.y + b.h * 2.5 &&
  Math.min(p.cx + ancho / 2, b.x + b.w) - Math.max(p.cx - ancho / 2, b.x) >= Math.min(ancho, b.w) / 2)

// Texto de una página de pdf.js tal como se ve (con rotación y recorte aplicados). Omite texto girado.
export async function leerPagina(page) {
  const vista = page.getViewport({ scale: 1 })
  const { items } = await page.getTextContent()
  return {
    ancho: vista.width, alto: vista.height, texto: items.map(i => i.str).join(''), // todo, también lo vertical
    items: items.flatMap(i => {
      const [a, b, , , e, f] = i.transform
      const [x, y] = vista.convertToViewportPoint(e, f), [x2, y2] = vista.convertToViewportPoint(e + a, f + b)
      return x2 > x && Math.abs(y2 - y) < 0.1 * (x2 - x) ? [{ s: i.str, x, y: vista.height - y, w: i.width, h: i.height }] : []
    }),
  }
}
