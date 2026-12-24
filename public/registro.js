// Lo que guarda cada sello, en 10 bytes: un código (6) que solo sale con esta llave, esta hora y este texto, y la hora en minutos (4), cifrada.
// Va en el dibujo (figura.js) o, donde el dibujo no cabe, en texto. Nadie sin la llave puede hacerlo ni leer la hora.
// ponytail: solo compara texto. Una imagen cambiada o puesta encima no se nota; para eso haría falta una firma digital certificada.
import { aB64, deB64 } from './cifrado.js'
import { conControl, sinControl } from './figura.js'

const { subtle } = crypto, enBytes = texto => new TextEncoder().encode(texto)
export const nuevaLlave = () => aB64(crypto.getRandomValues(new Uint8Array(32)))
const hmac = async (llave, datos) => new Uint8Array(await subtle.sign('HMAC', await subtle.importKey('raw', deB64(llave), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), datos))

// Sin espacios: cada programa parte el texto distinto. Al actualizar pdf.js, comprobar que los PDF ya firmados siguen coincidiendo.
const textos = paginas => paginas.map(p => [sinCodigos(p.texto), ...p.campos].join('').normalize('NFKC').replace(/\s+/g, ''))
const codigoDe = async (minuto, hojas, llave) => (await hmac(llave, enBytes(JSON.stringify([minuto, hojas])))).slice(0, 6)
const tapar = async (hora, codigo, llave) => { const m = await hmac(llave, codigo); return hora.map((b, i) => b ^ m[i]) }

export async function sellar(fecha, paginas, llave) {
  const minuto = Math.floor(fecha / 60000), codigo = await codigoDe(minuto, textos(paginas), llave), hora = new Uint8Array(4)
  new DataView(hora.buffer).setUint32(0, minuto)
  return new Uint8Array([...codigo, ...await tapar(hora, codigo, llave)])
}

// `caso`: 'igual' (es el texto que se firmó), 'cambio' (no lo es), 'imagen' (sin texto para comparar) o 'ajeno' (de otro Firmador).
// `mudas`: las hojas que son imagen; de esas no se puede decir nada.
export async function comprobar(sello, paginas, llave) {
  const codigo = sello.slice(0, 6), hora = await tapar(sello.slice(6), codigo, llave), minuto = new DataView(hora.buffer).getUint32(0)
  const fecha = new Date(minuto * 60000), hojas = textos(paginas), mudas = hojas.flatMap((h, i) => h ? [] : [i + 1])
  const caso = fecha < new Date('2026-12-01') || fecha > Date.now() + 864e5 ? 'ajeno' // con otra llave la hora sale al azar
    : mudas.length === hojas.length ? 'imagen'
    : (await codigoDe(minuto, hojas, llave)).some((b, i) => b !== codigo[i]) ? 'cambio' : 'igual'
  return { caso, fecha, mudas }
}

// ---------- El sello en texto: 20 letras y números, sin I, L, O ni U para no confundirlas ----------
const LETRAS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ', FORMA = /[0-9A-Z]{4}(?:[-\u00ad\u2010\u2011][0-9A-Z]{4}){4}/g
export function aTexto(sello) {
  const bits = [...conControl(sello)].map(b => b.toString(2).padStart(8, '0')).join('') + '0000'
  return bits.match(/.{5}/g).map(b => LETRAS[parseInt(b, 2)]).join('').match(/.{4}/g).join('-')
}
function deTexto(codigo) {
  const bits = [...codigo.replace(/[^0-9A-Z]/g, '')].map(c => LETRAS.indexOf(c).toString(2).padStart(5, '0')).join('')
  return bits.endsWith('0000') && !bits.includes('-') ? sinControl(Uint8Array.from(bits.match(/.{8}/g), b => parseInt(b, 2))) : undefined
}
export const leerCodigos = texto => (texto.replace(/\s+/g, '').match(FORMA) ?? []).map(deTexto).filter(Boolean)
export const sinCodigos = texto => texto.replace(/\s+/g, '').replace(FORMA, c => deTexto(c) ? '' : c)
