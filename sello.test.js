import { test } from 'node:test'
import assert from 'node:assert/strict'
process.env.TZ = 'America/Bogota'
const { fechaHora } = await import('./public/sello.js')

test('la fecha lleva hora y zona', () => assert.match(fechaHora(new Date('2026-03-05T02:07:00Z')), /^04\/03\/2026,? 21:07 GMT-5$/))
