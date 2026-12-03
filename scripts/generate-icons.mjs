import { deflateSync } from 'zlib'
import { mkdirSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function crc32(buffer) {
  let c = 0xffffffff
  for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length, 0)
  const typeBuffer = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0)
  return Buffer.concat([length, typeBuffer, data, crc])
}

function encodePng(size, pixels) {
  const raw = Buffer.alloc(size * (size * 4 + 1))
  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1)
    raw[rowStart] = 0
    pixels.copy(raw, rowStart + 1, y * size * 4, (y + 1) * size * 4)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ])
}

function mix(a, b, t) {
  return a + (b - a) * t
}

function drawIcon(size) {
  const pixels = Buffer.alloc(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = ((x + 0.5) / size) * 2 - 1
      const v = ((y + 0.5) / size) * 2 - 1
      const qx = Math.abs(u) - 0.74
      const qy = Math.abs(v) - 0.74
      const dist =
        Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - 0.2
      const alpha = Math.max(0, Math.min(1, 0.5 - dist * size * 0.06))
      const t = Math.max(0, Math.min(1, (u + v + 2) / 4))
      const glow = Math.max(0, 1 - Math.hypot(u * 0.8, v * 0.9))
      const r = mix(10, 59, t) + glow * 40
      const g = mix(6, 7, t) + glow * 18
      const b = mix(16, 100, t) + glow * 60
      const d = Math.hypot(u, v)
      const rays =
        Math.exp(-110 * u * u) * Math.exp(-7 * v * v) + Math.exp(-110 * v * v) * Math.exp(-7 * u * u)
      const core = Math.exp(-24 * d * d)
      const star = Math.min(1, rays * 0.85 + core * 0.95)
      const border = Math.max(0, 1 - Math.abs(dist + 0.02) * size * 0.12)
      const index = (y * size + x) * 4
      pixels[index] = Math.min(255, r + star * 225 + border * 20)
      pixels[index + 1] = Math.min(255, g + star * 200 + border * 12)
      pixels[index + 2] = Math.min(255, b + star * 255 + border * 30)
      pixels[index + 3] = Math.round(alpha * 255)
    }
  }
  return encodePng(size, pixels)
}

mkdirSync(join(root, 'build'), { recursive: true })
mkdirSync(join(root, 'resources'), { recursive: true })
writeFileSync(join(root, 'build', 'icon.png'), drawIcon(512))
writeFileSync(join(root, 'build', 'tray.png'), drawIcon(32))
writeFileSync(join(root, 'resources', 'tray.png'), drawIcon(32))
writeFileSync(join(root, 'resources', 'icon.png'), drawIcon(256))
console.log('Generated build/icon.png, build/tray.png, resources/tray.png, resources/icon.png')