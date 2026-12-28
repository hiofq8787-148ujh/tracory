import { t, esc, glyph, icon, dot, titleStatus, reading } from './common.js'

// Switch contents without changing a step's world coordinates or hit area.
// The percentage on the toolbar and the inclusive thresholds use the same rounding.
export const scales = [
  [0, 72, '标题与状态', 'Titles'],
  [80, 100, '任务摘要', 'Summary'],
  [120, 139, '当前成果', 'Results'],
  [160, 194, '下一步与数据', 'Next & data'],
  [210, 229, '详细记录', 'Details']
]
export function scaleIndex(percent) {
  return scales.reduce((found, [start], i) => (percent >= start ? i : found), 0)
}
export const levelName = ([, , zh, en]) => t(zh, en)
const shorten = (s, len) =>
  s.length > len ? s.slice(0, len - 1).replace(/[\uD800-\uDBFF]$/, '') + '…' : s
function brief(body) {
  if (!body) return ''
  if (/\$[^\n]+\$/.test(body))
    return t('公式和推导见「数据与证明」。', 'Open Evidence for the derivation.')
  return shorten(body, 900)
    .replace(/^#{1,4} /gm, '')
    .replace(/\*\*/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}
const excerpt = s => esc(shorten(s, 300))
const row = (cl, label, s) =>
  s
    ? `<span class="detailLine ${cl}"><span>${label}</span><span class="clamp">${excerpt(s)}</span></span>`
    : ''

// Use the same "label = value" syntax as the inspector. Preview the recorded
// rows in their original order. Never average unlike units or invent readings.
function readings(data) {
  const rows = data
    .split('\n')
    .map(s => s.trim())
    .filter(Boolean)
  if (!rows.length) return ''
  const samples = rows
    .slice(0, 6)
    .map(s => {
      const i = s.search(/[=＝]/),
        caption = i < 0 ? '' : s.slice(0, i).trim(),
        value = i < 0 ? s : s.slice(i + 1).trim()
      return `<span class="samplePair">${caption ? `<span class="cut">${excerpt(caption)}</span>` : ''}<b class="cut">${excerpt(value)}</b></span>`
    })
    .join('')
  const shown = limit =>
    rows.length <= limit
      ? rows.length + ' ' + t('条', rows.length === 1 ? 'row' : 'rows')
      : limit + '/' + rows.length
  return `<span class="samples"><span class="sampleHead"><span>${t('数据', 'Data')}</span><span class="firstTwo">${shown(2)}</span><span class="firstSix">${shown(6)}</span></span><span class="sampleGrid">${samples}</span></span>`
}
export function details(n, picked = false) {
  const notes = n.body ? brief(n.body) : ''
  const source = n.data.trim() ? readings(n.data) : ''
  const extra = [n.result, n.next].filter(Boolean)
  let more = ''
  if (!source && notes && (n.summary || extra.length)) {
    more = row('snippet', t('记录', 'Notes'), notes)
    if (picked && n.kind === 'proof') {
      const eqs = n.body.match(/\$\$[\s\S]*?\$\$/g)
      if (eqs?.length && eqs.at(-1).length < 260) {
        more += `<span class="formulaSample">${reading(eqs.at(-1))}</span>`
      }
    }
  }
  return (
    row('finding', t('成果', 'Result'), n.result) +
    row('nextAction', t('下一步', 'Next'), n.next) +
    source +
    more
  )
}
export function card(n, picked, pos, w, h) {
  const sub =
    n.summary ||
    n.result ||
    n.next ||
    brief(n.body) ||
    (n.data.trim()
      ? t('放大查看数据', 'Zoom in to see data')
      : t('点此查看详情或补充记录', 'Open details to add notes'))
  const fallback = n.summary ? '' : n.result ? 'fromResult' : n.next ? 'fromNext' : ''
  return `<button type="button" class="node ${picked ? 'picked' : ''} ${fallback}" data-act="pick" data-id="${esc(n.id)}" aria-pressed="${picked}" aria-label="${esc(n.title + ' · ' + titleStatus(n.status) + ' · ' + n.group)}" title="${esc(n.title)}" style="left:${pos.x}px;top:${pos.y}px;width:${w}px;height:${h}px"><span class="row">${glyph(n.kind)}<strong class="clamp">${esc(n.title)}</strong>${n.fav ? icon('star', 14, 'warn') : ''}</span><span class="sub clamp">${excerpt(sub)}</span><span class="moreFields"></span><span class="spread meta">${dot(n.status)}<span class="cut">${esc(n.group)}</span></span></button>`
}
