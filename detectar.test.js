import test from 'node:test'
import assert from 'node:assert/strict'
import * as D from './public/detectar.js'

const { detectar, sobreNombre } = D
// Geometría copiada de documentos reales; nombres inventados. y = línea base, desde abajo.
const ANA = 'Ana Lucía Pérez Gómez'
const t = (s, x, y, h = 10, w = s.length * h * 0.5) => ({ s, x, y, w, h })
const pag = (...items) => ({ ancho: 612, alto: 792, items })
const parrafo = y => t('Texto corrido del documento que ocupa todo el ancho de la hoja y sigue.', 85, y, 10, 460)
const carta = [parrafo(280), t('Cordialmente,', 85, 244), t('Prof. Ana Lucía Pérez Gómez, PhD.', 85, 198), t('Coordinadora Doctorado', 85, 187)]
const tabla = [
  t('Nombre', 226, 154, 7), t('Cargo/Vinculación', 364, 154, 7), t('Firma', 494, 154, 7),
  t('Proyectó', 90, 146, 7), t('Luis Mario Rojas Díaz', 153, 146, 7),
  t('Revisó y Aprobó', 90, 138, 7), t('Prof. Ana Lucía Pérez Gómez', 153, 138, 7), t('Coordinadora', 335, 138, 7),
]

test('certificado: nombre solo con cargo debajo → seguro y centrado', () => {
  const r = detectar([pag(parrafo(330), t('ANA LUCIA PEREZ GOMEZ', 204, 230, 12, 176), t('JEFE DE', 270, 216, 12))], ANA)
  assert.equal(r.seguro, true)
  assert.equal(r.puestos.length, 1)
  assert.equal(r.puestos[0].cx, 292)
  assert.ok(r.puestos[0].y > 230 && r.puestos[0].y < 242)
})

test('apellidos primero, con otra persona al lado → seguro, sobre el nombre correcto', () => {
  const r = detectar([pag(parrafo(160), t('LUIS MARIO ROJAS DIAZ', 60, 111, 12), t('CONTRATISTA', 80, 92, 12),
    t('PÉREZ GÓMEZ ANA LUCÍA', 350, 111, 12, 170), t('SUPERVISOR', 400, 92, 12))], ANA)
  assert.equal(r.seguro, true)
  assert.equal(r.puestos[0].cx, 435)
})

test('nombre partido en varios trozos de la misma línea', () => {
  const r = detectar([pag(parrafo(330), t('ANA LUCIA', 204, 230, 12, 60), t('PEREZ GOMEZ', 267, 230, 12, 80), t('JEFE', 270, 216, 12))], ANA)
  assert.equal(r.seguro, true)
})

test('paz y salvo: firma principal y celda de la tabla', () => {
  const r = detectar([pag(...carta, ...tabla)], ANA)
  assert.equal(r.seguro, true)
  assert.deepEqual(r.puestos.map(p => p.tipo), ['nombre', 'celda'])
  assert.ok(r.puestos[1].alto < 12)
  assert.ok(Math.abs(r.puestos[1].y - 138) < 4)
})

test('solo figura en la tabla → duda', () => {
  const r = detectar([pag(...tabla)], ANA)
  assert.equal(r.seguro, false)
  assert.equal(r.puestos[0].tipo, 'celda')
})

test('portada o recibo: nombre solo con espacio pero sin cierre → duda', () => {
  const r = detectar([pag(parrafo(600), t('Ana Lucía Pérez Gómez', 204, 400), t('Código 20261234', 204, 380))], ANA)
  assert.equal(r.seguro, false)
  assert.equal(r.puestos.length, 1)
})

test('nombre solo dentro de un párrafo → no pone ninguna firma', () => {
  const r = detectar([pag(parrafo(500)), pag(parrafo(500), t('La profesora Ana Lucía Pérez Gómez aprobó el plan.', 85, 400))], ANA)
  assert.equal(r.seguro, false)
  assert.deepEqual(r.puestos, [])
})

test('dos puestos con espacio → duda, propone el que tiene cierre', () => {
  const r = detectar([pag(parrafo(700), t(ANA, 200, 600)), pag(...carta)], ANA)
  assert.equal(r.seguro, false)
  assert.equal(r.puestos[0].pagina, 1)
})

test('sin espacio encima del nombre → duda', () => {
  const r = detectar([pag(parrafo(242), t(ANA, 85, 230), t('Directora', 85, 218))], ANA)
  assert.equal(r.seguro, false)
})

test('la raya de firma no cuenta como texto', () => {
  const r = detectar([pag(parrafo(330), t('______________', 85, 242), t(ANA, 85, 230), t('Directora', 85, 218))], ANA)
  assert.equal(r.seguro, true)
})

test('nombre incompleto → duda, pero lo propone', () => {
  const r = detectar([pag(parrafo(330), t('Ana Pérez', 85, 230), t('Directora', 85, 218))], ANA)
  assert.equal(r.seguro, false)
  assert.equal(r.puestos[0].pagina, 0)
  assert.ok(r.puestos[0].y < 250)
})

test('"Firma:____" sin nombre → duda sobre la raya', () => {
  const r = detectar([pag(parrafo(330), t('Firma:______________', 85, 140))], ANA)
  assert.equal(r.seguro, false)
  assert.ok(Math.abs(r.puestos[0].y - 140) < 10)
})

test('sin texto o con firmante de una sola palabra → nunca seguro', () => {
  assert.equal(detectar([pag()], ANA).seguro, false)
  assert.equal(detectar([pag(parrafo(330), t('Ana', 85, 230), t('Directora', 85, 218))], 'Ana').seguro, false)
})

// Caso real: la firma se guardó con un nombre distinto al impreso y quedó puesta en cualquier parte.
const cert = pag(parrafo(330), t('ANA LUCIA PEREZ GOMEZ', 204, 230, 12, 176), t('JEFE DE', 270, 216, 12))
for (const guardado of ['Ana Pérez', 'Ana Pérez Gómez', 'Ana L. Pérez Gómez', 'Ana Lucía Pérez', 'Ana Lucía Peres Gómez', 'Dra. Ana Lucía Pérez Gómez Coordinadora', 'Firma Lucía'])
  test(`guardada como "${guardado}" → la pone sobre el nombre, pero pregunta`, () => {
    const r = detectar([cert], guardado)
    assert.equal(r.seguro, false)
    assert.equal(r.puestos.length, 1)
    assert.equal(r.puestos[0].cx, 292)
    assert.ok(r.puestos[0].y > 230 && r.puestos[0].y < 242)
    assert.match(r.motivo, /ANA LUCIA PEREZ GOMEZ/)
  })

test('con el nombre del documento ya confirmado → seguro', () => {
  assert.equal(detectar([cert], 'Ana Pérez', ['ANA LUCIA PEREZ GOMEZ']).seguro, true)
})

test('otra persona con nombre parecido → nunca seguro; sin nada en común → no pone firma', () => {
  const otro = n => pag(parrafo(330), t(n, 204, 230, 12, 176), t('JEFE DE', 270, 216, 12))
  assert.equal(detectar([otro('ANA MARIA PEREZ RUIZ')], 'Ana Pérez').seguro, false)
  assert.equal(detectar([otro('ANA LUCIA PEREZ RUIZ')], ANA).seguro, false)
  assert.deepEqual(detectar([otro('LUIS MARIO ROJAS DIAZ')], ANA).puestos, [])
})

test('sobreNombre: distingue encima del nombre, debajo y al lado', () => {
  const { nombres, puestos: [p] } = detectar([cert], ANA)
  assert.equal(sobreNombre(p, 100, nombres)?.texto, 'ANA LUCIA PEREZ GOMEZ')
  assert.equal(sobreNombre({ ...p, y: 110 }, 100, nombres), undefined)
  assert.equal(sobreNombre({ ...p, cx: 500 }, 100, nombres), undefined)
  assert.equal(sobreNombre({ ...p, y: 300 }, 100, nombres), undefined)
})

// Formato de evaluación: fila FIRMAS con una casilla por jurado y sin nombres.
const col = (x, ...filas) => filas.map(([s, y]) => t(s, x - s.length * 2.5, y))
const formato = [
  t('PUNTAJE TOTAL DEL INFORME', 220, 174), t('FIRMAS', 509, 154, 14, 42),
  ...col(597, ['EVALUACIÓN', 256], ['JURADO 1', 243], ['15', 225], ['50', 174]),
  ...col(679, ['EVALUACIÓN', 256], ['JURADO 2', 243], ['15', 225], ['50', 174]),
]
test('fila FIRMAS sin nombres → ofrece cada casilla y no elige', () => {
  const r = detectar([pag(parrafo(500), ...formato)], ANA)
  assert.equal(r.seguro, false)
  assert.deepEqual(r.puestos, [])
  assert.deepEqual(r.opciones.map(o => o.etiqueta), ['JURADO 1', 'JURADO 2'])
  const [a, b] = r.opciones
  assert.ok(Math.abs(a.cx - 597) < 3 && Math.abs(b.cx - 679) < 3)
  assert.ok(b.y > 135 && b.y + b.alto < 173, 'cabe en la fila sin tocar el puntaje')
  assert.ok(b.anchoMax < 82)
})

test('el nombre en un encabezado no le gana a la fila FIRMAS', () => {
  const r = detectar([pag(parrafo(512), t(ANA, 85, 500), ...formato)], ANA)
  assert.equal(r.opciones?.length, 2)
})

test('encabezado "Firma" de una tabla con nombres no se confunde con fila FIRMAS', () => {
  assert.equal(detectar([pag(parrafo(300), ...tabla)], 'Otro Señor Distinto').opciones, undefined)
})

test('varias rayas "Firma:____" → las ofrece todas', () => {
  const r = detectar([pag(parrafo(330), t('Firma:______________', 60, 140), t('Firma:______________', 320, 140))], ANA)
  assert.deepEqual(r.puestos, [])
  assert.equal(r.opciones.length, 2)
})

test('"Jurado" debajo del nombre es cierre', () => {
  assert.equal(detectar([pag(parrafo(330), t('Ing. ANA LUCÍA PÉREZ GÓMEZ PhD.', 204, 230, 12), t('JURADO', 270, 216, 12))], ANA).seguro, true)
})

// Bloque "Firma:____ / Nombre: X / Cargo: Y"
const raya = (x, y) => t('Firma:____________________', x, y)
test('"Nombre: X" debajo de su raya → seguro, en la raya de esa persona', () => {
  const r = detectar([pag(parrafo(330), raya(60, 140), t('Nombre: LUIS MARIO ROJAS DIAZ', 60, 122), raya(330, 140), t('Nombre: ANA LUCIA PEREZ GOMEZ', 330, 122))], ANA)
  assert.equal(r.seguro, true)
  assert.equal(r.puestos.length, 1)
  assert.ok(r.puestos[0].cx > 330)
  assert.ok(Math.abs(r.puestos[0].y - 140) < 6)
})

test('nombre arriba y raya abajo → nunca usa la raya de la persona anterior', () => {
  const r = detectar([pag(parrafo(330), t('Nombre: LUIS MARIO ROJAS DIAZ', 60, 200), raya(60, 180), t('Nombre: ANA LUCIA PEREZ GOMEZ', 60, 150), raya(60, 130))], ANA)
  assert.equal(r.seguro, false)
  assert.equal(r.opciones.length, 2)
})

test('"(FIRMA)" con el cargo y el nombre debajo → seguro, cada quien en la suya', () => {
  const r = detectar([pag(parrafo(330), t('(FIRMA)', 100, 140, 6), t('Nombre del Contratista', 80, 132, 6), t('Luis Mario Rojas Díaz', 80, 125, 6),
    t('(FIRMA)', 400, 140, 6), t('Nombre del Supervisor', 380, 132, 6), t('Ana Lucía Pérez Gómez', 380, 125, 6))], ANA)
  assert.equal(r.seguro, true)
  assert.ok(Math.abs(r.puestos[0].cx - 410) < 5)
})
