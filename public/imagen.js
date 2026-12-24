// La firma dentro del PDF, liviana: a la resolución que hace falta y con 4 bits por valor.
const PPP = 300, MINIMO = 200 // px de alto de la firma sola: con menos, el sello no se lee en firmas pequeñas

const empacar = (v, porFila) => { // dos valores de 4 bits por byte; cada fila empieza en un byte nuevo
  const f = Math.ceil(porFila / 2), out = new Uint8Array(f * v.length / porFila)
  v.forEach((x, i) => { const c = i % porFila; out[(i - c) / porFila * f + (c >> 1)] |= c & 1 ? x : x << 4 })
  return out
}

export function compactar({ data, width, height }) {
  const n = width * height, color = new Uint8Array(3 * n), alfa = new Uint8Array(n)
  for (let i = 0; i < n; i++) {
    const a = data[4 * i + 3]
    alfa[i] = Math.round(a / 255 * 5) * 3 // 6 tonos
    for (let c = 0; c < 3; c++) color[3 * i + c] = a > 40 || !i ? Math.round(data[4 * i + c] / 17) : color[3 * i + c - 3] // lo que no se ve repite el color anterior
  }
  return { color: empacar(color, 3 * width), alfa: empacar(alfa, width) }
}

// `alto`: lo que medirá en la hoja, en puntos. Devuelve la referencia de la imagen en el PDF.
export async function incrustar(pdf, f, alto) {
  const img = new Image()
  img.src = f.img
  await img.decode()
  const Height = Math.min(img.naturalHeight, Math.max(Math.ceil(MINIMO * (f.veces ?? 1)), Math.ceil(alto / 72 * PPP))), Width = Math.ceil(Height * f.razon)
  const c = document.createElement('canvas'), g = c.getContext('2d')
  Object.assign(c, { width: Width, height: Height })
  g.imageSmoothingQuality = 'high'
  g.drawImage(img, 0, 0, Width, Height)
  const { color, alfa } = compactar(g.getImageData(0, 0, Width, Height)), x = pdf.context
  const guardar = (bytes, dic) => x.register(x.flateStream(bytes, { Type: 'XObject', Subtype: 'Image', Width, Height, BitsPerComponent: 4, ...dic }))
  return guardar(color, { ColorSpace: 'DeviceRGB', SMask: guardar(alfa, { ColorSpace: 'DeviceGray' }) })
}
