import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cifrar, descifrar, llaveDe, exportar, importar } from './public/cifrado.js'

const FRASE = 'una frase larga de prueba', texto = JSON.stringify([{ nombre: 'Ana Lucía Peña', datos: 'x'.repeat(200000) }])
const blob = await cifrar(texto, FRASE)

test('la contraseña correcta abre, también con la llave recordada', async () => {
  const llave = await llaveDe(FRASE, blob)
  assert.equal(await descifrar(blob, llave), texto)
  assert.equal(await descifrar(blob, await importar(await exportar(llave))), texto)
})
test('una contraseña equivocada no abre', async () => assert.rejects(descifrar(blob, await llaveDe(FRASE + ' ', blob))))
test('un archivo alterado no abre', async () => {
  const i = blob.length - 20, otro = blob.slice(0, i) + (blob[i] === 'A' ? 'B' : 'A') + blob.slice(i + 1)
  await assert.rejects(descifrar(otro, await llaveDe(FRASE, otro)))
})
test('cifrar dos veces lo mismo da resultados distintos y nada queda legible', async () => {
  assert.notEqual(await cifrar(texto, FRASE), blob)
  assert.ok(!Buffer.from(blob, 'base64').toString('latin1').includes('nombre'))
})
