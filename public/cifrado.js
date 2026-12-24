// AES-GCM con llave derivada de la contraseña (PBKDF2-SHA256). Igual en el navegador y en cifrar.mjs.
// Formato: sal(16) | iv(12) | cifrado, en base64. Si la contraseña está mal o el archivo cambió, descifrar lanza.
const { subtle } = crypto, AES = { name: 'AES-GCM', length: 256 }
export const aB64 = b => btoa(Array.from(new Uint8Array(b), c => String.fromCharCode(c)).join(''))
export const deB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0))

async function derivar(pass, salt) {
  const base = await subtle.importKey('raw', new TextEncoder().encode(pass.normalize('NFC')), 'PBKDF2', false, ['deriveKey'])
  return subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' }, base, AES, true, ['encrypt', 'decrypt'])
}
export const llaveDe = (pass, blob) => derivar(pass, deB64(blob).slice(0, 16))
export const exportar = async llave => aB64(await subtle.exportKey('raw', llave))
export const importar = s => subtle.importKey('raw', deB64(s), AES, true, ['decrypt'])

export async function cifrar(texto, pass) {
  const sal = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12))
  const c = await subtle.encrypt({ name: 'AES-GCM', iv }, await derivar(pass, sal), new TextEncoder().encode(texto))
  return aB64(new Uint8Array([...sal, ...iv, ...new Uint8Array(c)]))
}
export async function descifrar(blob, llave) {
  const b = deB64(blob)
  return new TextDecoder().decode(await subtle.decrypt({ name: 'AES-GCM', iv: b.slice(16, 28) }, llave, b.slice(28)))
}
