import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deflateSync } from 'node:zlib'
import { compactar } from './public/imagen.js'

const imagen = (w, h, f) => ({ width: w, height: h, data: Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => f((i >> 2) % w, Math.floor((i >> 2) / w))[i & 3]) })

test('dos valores por byte y cada fila empieza en un byte nuevo', () => {
  const { color, alfa } = compactar(imagen(3, 2, x => x === 1 ? [255, 0, 119, 255] : [0, 0, 0, 0]))
  assert.deepEqual([...alfa], [0x0f, 0x00, 0x0f, 0x00])
  assert.equal(color.length, 2 * 5) // 9 valores por fila
})

test('la transparencia queda en 6 tonos, a un 10 % del original como mucho', () => {
  const { alfa } = compactar(imagen(256, 1, x => [0, 0, 0, x])), tonos = [...alfa].flatMap(b => [b >> 4, b & 15])
  assert.equal(new Set(tonos).size, 6)
  tonos.forEach((t, x) => assert.ok(Math.abs(t / 15 - x / 255) <= 0.1))
})

test('lo transparente repite el color anterior y no gasta espacio', () => {
  const ruido = (x, y) => (x * 7919 + y * 104729) % 251
  const { color } = compactar(imagen(200, 100, (x, y) => x % 40 < 4 ? [26, 26, 34, 255] : [ruido(x, y), ruido(y, x), ruido(x + y, x), 10]))
  assert.ok(deflateSync(color).length < 200)
})
