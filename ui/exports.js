import { layout, bounds, pathFor } from './graph.js'
import { t, esc, titleStatus, select, tip, toast, clamp } from './common.js'
import { dialog } from './dialog.js'
import { exportFile } from './bridge.js'
const safe = str => esc(str).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
const canvas = document.createElement('canvas'),
  measure = canvas.getContext('2d')
function wrap(str, max, size, count, bold = false) {
  measure.font = `${bold ? '600' : '400'} ${size}px -apple-system, "Segoe UI", "Microsoft YaHei", sans-serif`
  const lines = ['']
  for (const c of Array.from(str.replace(/\s+/g, ' '))) {
    if (measure.measureText(lines.at(-1) + c).width > max) {
      if (lines.length >= count) {
        lines[lines.length - 1] = lines.at(-1).slice(0, -1) + '…'
        break
      }
      lines.push(c)
    } else lines[lines.length - 1] += c
  }
  return lines
}
export function svgFor(title, L, a) {
  const { width, height } = bounds(L),
    { w, h } = L,
    u = w / 244
  const text = (str, x, y, size, color = '#24364e', bold = false, max = 210, count = 1) =>
    wrap(str, max * u, size * u, count, bold)
      .map(
        (line, i) =>
          `<text x="${x * u}" y="${(y + i * size * 1.34) * u}" fill="${color}" font-weight="${bold ? 650 : 400}" font-size="${size * u}">${safe(line)}</text>`
      )
      .join('')
  return `<svg width="${Math.ceil(width)}" height="${Math.ceil(height + 52)}" viewBox="0 0 ${width} ${height + 52}" xmlns="http://www.w3.org/2000/svg" font-family="-apple-system,Segoe UI,Microsoft YaHei,sans-serif"><rect width="100%" height="100%" fill="white"/>
 <defs><marker id="arrow" markerWidth="6" markerHeight="6" refX="6" refY="3" orient="auto"><path d="M0 0L6 3L0 6Z" fill="#8798b2"/></marker></defs>
 <text x="28" y="34" fill="#15243d" font-weight="650" font-size="18">${safe(wrap(title, width - 58, 18, 1, true)[0])}</text>
 <g transform="translate(0 52)">${L.edges
   .filter(e => !e.ref || a.refs)
   .map(
     e =>
       `<path fill="none" stroke="#8798b2" stroke-width="${a.stroke}" ${e.ref ? 'stroke-dasharray="6 4"' : a.arrows ? 'marker-end="url(#arrow)"' : ''} d="${pathFor(L, e)}"/>`
   )
   .join('')}
 ${L.nodes
   .map(n => {
     const { x, y } = L.positions.get(n.id)
     return `<g transform="translate(${x} ${y})"><rect x=".5" y=".5" width="${w}" height="${h}" rx="8" fill="#fff" stroke="#a7b5c9" stroke-width="1.3"/>
  <rect x="0" y="${14 * u}" width="${3 * u}" height="${16 * u}" rx="1" fill="${a.accent}"/>
  ${text(n.title, 15, 26, 15, '#15243d', true, 214, 2)}
  ${text(n.summary || n.result || n.next, 15, 71, 13, '#354359', false, 214, 2)}
  ${text(titleStatus(n.status), 15, 123, 12, a.accent, true, 99)}
  ${text(n.group, 127, 123, 12, '#5a6b83', false, 104)}</g>`
   })
   .join('')}</g></svg>`
}
async function raster(svg, w, h) {
  const image = new Image()
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    image.src = url
    await image.decode()
    const ratio = Math.min(2.5, 8000 / w, 8000 / h, Math.sqrt(18000000 / w / h))
    if (ratio < 0.25) throw Error('size')
    const c = document.createElement('canvas')
    c.width = Math.ceil(w * ratio)
    c.height = Math.ceil(h * ratio)
    c.getContext('2d').drawImage(image, 0, 0, c.width, c.height)
    return c
  } finally {
    URL.revokeObjectURL(url)
  }
}
function pdf(c) {
  const jpeg = atob(c.toDataURL('image/jpeg', 0.97).split(',')[1]),
    w = c.width,
    h = c.height
  const scale = Math.min(1440 / w, 1080 / h),
    pw = Math.round(w * scale),
    ph = Math.round(h * scale)
  const content = `q ${pw} 0 0 ${ph} 0 0 cm /Image Do Q`
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Image 4 0 R >> >> /Contents 5 0 R >>`,
    `<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /BitsPerComponent 8 /ColorSpace /DeviceRGB /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n${jpeg}\nendstream`,
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`
  ]
  let raw = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n',
    index = '0000000000 65535 f \n'
  objects.forEach((o, i) => {
    index += String(raw.length).padStart(10, '0') + ' 00000 n \n'
    raw += `${i + 1} 0 obj\n${o}\nendobj\n`
  })
  raw += `xref\n0 6\n${index}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${raw.length}\n%%EOF\n`
  return btoa(raw)
}
async function slides(p, L, c) {
  const deck = new window.PptxGenJS()
  deck.layout = 'LAYOUT_WIDE'
  deck.title = p.name
  deck.author = 'Research Routes'
  deck.company = ''
  const s = deck.addSlide(),
    r = Math.min(12.7 / c.width, 6.95 / c.height)
  s.addImage({
    data: c.toDataURL('image/png'),
    x: (13.333 - r * c.width) / 2,
    y: (7.5 - r * c.height) / 2,
    w: r * c.width,
    h: r * c.height
  })
  for (let start = 0; start < L.nodes.length; start += 6) {
    const slide = deck.addSlide()
    slide.addText(p.name, {
      x: 0.55,
      y: 0.23,
      w: 12,
      h: 0.54,
      fontSize: 22,
      bold: true,
      color: '183251',
      fit: 'shrink'
    })
    L.nodes.slice(start, start + 6).forEach((n, i) => {
      const x = (i % 2) * 6.24 + 0.55,
        y = Math.floor(i / 2) * 2.08 + 1
      slide.addText(n.group + '  /  ' + titleStatus(n.status), {
        x,
        y,
        w: 5.95,
        h: 0.32,
        fontSize: 11,
        color: '2655A0',
        fit: 'shrink'
      })
      slide.addText(n.title, {
        x,
        y: y + 0.36,
        w: 5.95,
        h: 0.5,
        fontSize: 16,
        bold: true,
        color: '152134',
        fit: 'shrink'
      })
      slide.addText([n.summary, n.result, n.next].filter(Boolean).join('\n').slice(0, 340), {
        x,
        y: y + 0.88,
        w: 5.95,
        h: 1,
        fontSize: 12,
        color: '44536B',
        fit: 'shrink',
        valign: 'top'
      })
    })
  }
  return deck.write({ outputType: 'base64', compression: true })
}
export async function encodeMap(p, L, a, fmt) {
  const svg = svgFor(p.name, L, a)
  if (fmt === 'svg') return svg
  const { width, height } = bounds(L)
  const c = await raster(svg, width, height + 52)
  if (fmt === 'pptx') return slides(p, L, c)
  return fmt === 'pdf' ? pdf(c) : c.toDataURL('image/png').split(',')[1]
}
export function offerExports(p, active, a) {
  if (!p.nodes.length) {
    toast(t('请先添加步骤。', 'Add a step first.'))
    return
  }
  dialog({
    title: t('导出路线图', 'Export map'),
    submit: t('导出', 'Export'),
    content: `<div class="fields">${select('scope', t('导出范围', 'Scope'), [...(active ? [['current', t('当前视图', 'Current view')]] : []), ['full', t('整个项目', 'Entire project')]], active ? 'current' : 'full')}
 ${select(
   'format',
   t('格式', 'Format'),
   [
     ['png', 'PNG'],
     ['svg', 'SVG'],
     ['pdf', 'PDF'],
     ['pptx', t('PowerPoint · 路线图和可编辑步骤页', 'PowerPoint · map and editable notes')]
   ],
   'png'
 )}
 ${tip(t('只导出这张图上的内容，演示文稿还包括步骤摘要、结果和下一步。大图建议使用 SVG。', 'Exports the map. Slides also include summaries, outcomes and next steps. Use SVG for large maps.'))}</div>`,
    apply: async data => {
      const fmt = data.get('format'),
        L = data.get('scope') === 'current' ? active : layout(p.nodes, a.font, p.view.positions)
      const payload = await encodeMap(p, L, a, fmt)
      if (await exportFile('Research-Map.' + fmt, payload, fmt !== 'svg'))
        toast(t('已导出路线图', 'Map exported'))
    }
  })
}
