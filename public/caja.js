// Cajas { x, y, w, h } en puntos del PDF, con y desde abajo.
const MIN = 8 // alto mínimo legible

// Arrastrar la esquina [sx, sy] (±1) en (dx, dy): la opuesta queda fija y se conserva la proporción.
export function redimensionar(c, [sx, sy], dx, dy, hoja) {
  const k = 1 + (sx * dx * c.w + sy * dy * c.h) / (c.w ** 2 + c.h ** 2)
  const fx = sx > 0 ? c.x : c.x + c.w, fy = sy > 0 ? c.y : c.y + c.h
  const tope = Math.min((sx > 0 ? hoja.ancho - fx : fx) / c.w, (sy > 0 ? hoja.alto - fy : fy) / c.h)
  const s = Math.min(tope, Math.max(MIN / c.h, k)), w = c.w * s, h = c.h * s
  return { x: sx > 0 ? fx : fx - w, y: sy > 0 ? fy : fy - h, w, h }
}

// ¿Sigue en el sitio que se detectó? Deja margen para retocarla, no para pasarse al espacio de al lado.
export const dentro = (c, s) =>
  c.x >= s.x - s.w * 0.12 && c.x + c.w <= s.x + s.w * 1.12 && c.y >= s.y - s.h / 2 && c.y + c.h <= s.y + s.h * 1.5
