// Lector mínimo de la estructura de un GIF, para los e2e de export (F7.3).
//
// Buscar el byte 0x2C a ojo daría falsos positivos dentro de los datos LZW:
// hay que caminar la estructura de bloques.

/** Cuenta descriptores de imagen (frames) de un GIF ya en memoria. */
export function gifFrameCount(bytes: Buffer): number {
  const packed = bytes[10]!
  let p = 13
  if (packed & 0x80) p += 3 * (2 << (packed & 7)) // tabla de color global
  let frames = 0
  while (p < bytes.length) {
    const block = bytes[p]!
    if (block === 0x3B) break // trailer
    if (block === 0x21) { // extensión: etiqueta + sub-bloques
      p += 2
      while (bytes[p] !== 0) p += bytes[p]! + 1
      p += 1
      continue
    }
    if (block === 0x2C) { // descriptor de imagen
      frames += 1
      const localFlags = bytes[p + 9]!
      p += 10
      if (localFlags & 0x80) p += 3 * (2 << (localFlags & 7)) // tabla local
      p += 1 // tamaño mínimo de código LZW
      while (bytes[p] !== 0) p += bytes[p]! + 1
      p += 1
      continue
    }
    break // byte inesperado: estructura rota
  }
  return frames
}
