const fs = require('node:fs'),
  sharp = require('sharp'),
  cp = require('node:child_process'),
  os = require('node:os'),
  path = require('node:path')
;(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rr-icon-')),
    iconset = path.join(dir, 'App.iconset')
  fs.mkdirSync(iconset)
  try {
    const svg = fs.readFileSync('ui/mark.svg'),
      out = 'native/icons/',
      sizes = [16, 32, 48, 64, 128, 256, 512, 1024],
      imgs = {}
    for (const size of sizes) {
      imgs[size] = await sharp(svg, { density: 1024 }).resize(size).png().toBuffer()
    }
    for (const size of [16, 32, 128, 256, 512])
      for (const scale of [1, 2])
        fs.writeFileSync(
          path.join(iconset, 'icon_' + size + 'x' + size + (scale === 2 ? '@2x' : '') + '.png'),
          imgs[size * scale]
        )
    for (const size of [32, 128, 256])
      fs.writeFileSync(out + (size === 256 ? '128x128@2x' : size + 'x' + size) + '.png', imgs[size])
    fs.writeFileSync(out + 'icon.png', imgs[512])
    const win = sizes.slice(0, 6),
      head = Buffer.alloc(6 + win.length * 16)
    head.writeUInt16LE(1, 2)
    head.writeUInt16LE(win.length, 4)
    let offset = head.length
    for (const [i, size] of win.entries()) {
      const n = i * 16 + 6
      head[n] = head[n + 1] = size % 256
      head.writeUInt16LE(1, n + 4)
      head.writeUInt16LE(32, n + 6)
      head.writeUInt32LE(imgs[size].length, n + 8)
      head.writeUInt32LE(offset, n + 12)
      offset += imgs[size].length
    }
    fs.writeFileSync(out + 'icon.ico', Buffer.concat([head, ...win.map(k => imgs[k])]))
    cp.execFileSync('iconutil', ['--convert', 'icns', iconset, '--output', out + 'icon.icns'])
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})()
