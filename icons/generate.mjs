import {deflateSync, crc32} from 'node:zlib'
import {writeFileSync} from 'node:fs'

function number(value) {
  const buffer = Buffer.alloc(4)
  buffer.writeUInt32BE(value)
  return buffer
}
function chunk(name, data) {
  const body = Buffer.concat([Buffer.from(name), data])
  return Buffer.concat([number(data.length), body, number(crc32(body))])
}
for (const size of [16, 32, 48, 128]) {
  const rows = []
  for (let y = 0; y < size; y++) {
    rows.push(0)
    for (let x = 0; x < size; x++) {
      const u = (x + .5) * 16 / size
      const v = (y + .5) * 16 / size
      const corner = Math.hypot(Math.max(0, Math.abs(u-8)-4), Math.max(0, Math.abs(v-8)-4))
      const bar = u >= 3 && u < 13 && v >= 4 && v < 12 && (v-4)%3 < 2
      rows.push(...(bar ? (v < 6 ? [116,240,214,255] : [255,255,255,255]) :
        [36,86,206,corner > 4 ? 0 : 255]))
    }
  }
  writeFileSync(new URL(size + '.png', import.meta.url), Buffer.concat([
    Buffer.from('89504e470d0a1a0a','hex'),
    chunk('IHDR', Buffer.concat([number(size), number(size), Buffer.from([8,6,0,0,0])])),
    chunk('IDAT', deflateSync(Buffer.from(rows))), chunk('IEND', Buffer.alloc(0))
  ]))
}
