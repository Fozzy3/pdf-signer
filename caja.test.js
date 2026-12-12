import { test } from 'node:test'
import assert from 'node:assert/strict'
import { redimensionar, dentro } from './public/caja.js'

const hoja = { ancho: 600, alto: 800 }, c = { x: 100, y: 200, w: 90, h: 30 } // y desde abajo, como el PDF
const cerca = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`)

test('cada esquina deja fija la opuesta y conserva la proporción', () => {
  for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const r = redimensionar(c, [sx, sy], sx * 45, sy * 15, hoja)
    cerca(r.w, 135); cerca(r.h, 45)
    cerca(sx > 0 ? r.x : r.x + r.w, sx > 0 ? c.x : c.x + c.w)
    cerca(sy > 0 ? r.y : r.y + r.h, sy > 0 ? c.y : c.y + c.h)
  }
})
test('sin mover el puntero no cambia nada', () => assert.deepEqual(redimensionar(c, [1, 1], 0, 0, hoja), c))
test('hacia adentro achica, con un mínimo legible y sin voltearse', () => {
  cerca(redimensionar(c, [1, -1], -45, 15, hoja).w, 45)
  cerca(redimensionar(c, [1, -1], -900, 900, hoja).h, 8)
})
test('no se sale de la hoja y sigue proporcional', () => {
  for (const e of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const r = redimensionar(c, e, e[0] * 5000, e[1] * 5000, hoja)
    assert.ok(r.x >= -1e-6 && r.y >= -1e-6 && r.x + r.w <= 600 + 1e-6 && r.y + r.h <= 800 + 1e-6)
    cerca(r.w / r.h, 3)
  }
})
test('dentro: un retoque sigue en su sitio, mudarse a la casilla vecina no', () => {
  assert.ok(dentro(c, c))
  assert.ok(dentro({ ...c, x: 105, y: 206 }, c))
  assert.ok(!dentro({ ...c, x: 190 }, c))
  assert.ok(!dentro({ x: 60, y: 190, w: 180, h: 60 }, c))
})
