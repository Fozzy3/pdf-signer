import { test } from 'node:test'
import assert from 'node:assert/strict'
import { leerPagina } from './public/detectar.js'
import { aTexto, comprobar, leerCodigos, nuevaLlave, sellar, sinCodigos } from './public/registro.js'

const pag = (...s) => ({ texto: s.join(''), campos: [] })
const mia = nuevaLlave(), hojas = [pag('Acta de ', 'prueba'), pag('Valor: $1.250.000')]
const fecha = new Date('2026-12-24T15:15:00Z'), sello = await sellar(fecha, hojas, mia)

test('mismo texto → original, aunque otro programa lo parta distinto', async () => {
  const r = await comprobar(sello, [pag('Acta', ' de prueba'), hojas[1]], mia)
  assert.deepEqual(r, { caso: 'igual', fecha, mudas: [] })
})
test('no pasa por original si cambió el texto, un campo, las hojas, la llave o si es una imagen', async () => {
  for (const [paginas, llave, caso] of [
    [[hojas[0], pag('Valor: $12.500.000')], mia, 'cambio'],
    [[hojas[0], { ...hojas[1], campos: ['0'] }], mia, 'cambio'],
    [[...hojas, pag('Anexo')], mia, 'cambio'],
    [hojas, nuevaLlave(), 'ajeno'],
    [[pag(), pag()], mia, 'imagen'],
  ]) assert.equal((await comprobar(sello, paginas, llave)).caso, caso)
})
test('avisa qué hojas son imagen y no se pueden comparar', async () => {
  const conFoto = [hojas[0], pag()]
  assert.deepEqual((await comprobar(await sellar(fecha, conFoto, mia), conFoto, mia)).mudas, [2])
})
test('un minuto después el sello es otro', async () => {
  const otro = await sellar(new Date(+fecha + 60000), hojas, mia)
  assert.ok(sello.filter((b, i) => b === otro[i]).length <= 2)
})
test('el hash en texto se lee pegado a otras palabras y no cambia la huella de la hoja', async () => {
  const codigo = aTexto(sello)
  assert.match(codigo, /^[0-9A-Z]{4}(-[0-9A-Z]{4}){4}$/)
  const hoja = pag('Valor: $1.250.000', 'SUPERVISOR', codigo, 'FIN')
  assert.deepEqual(leerCodigos(hoja.texto), [sello])
  assert.equal(sinCodigos(hoja.texto), 'Valor:$1.250.000SUPERVISORFIN')
  assert.ok((await comprobar(sello, [hojas[0], pag(hojas[1].texto, codigo)], mia)).caso === 'igual')
})
test('un texto que solo parece un hash se queda donde está', () => {
  const codigo = aTexto(sello), falso = (codigo[0] === 'A' ? 'B' : 'A') + codigo.slice(1)
  for (const t of [falso, 'ABCD-1234-EFGH-5678-JKMN']) { assert.deepEqual(leerCodigos(t), []); assert.equal(sinCodigos(t), t) }
})
test('la huella cubre también el texto vertical, que no sirve para ubicar firmas', async () => {
  const item = (str, transform) => ({ str, transform, width: 10, height: 10 })
  const p = await leerPagina({
    getViewport: () => ({ width: 100, height: 100, convertToViewportPoint: (x, y) => [x, 100 - y] }),
    getTextContent: async () => ({ items: [item('normal', [10, 0, 0, 10, 5, 5]), item(' vertical', [0, 10, -10, 0, 5, 5])] }),
  })
  assert.deepEqual([p.items.length, p.texto], [1, 'normal vertical'])
})
