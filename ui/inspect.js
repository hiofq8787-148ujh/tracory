import { t, esc, icon, ib, btn, reading, when, titleKind, glyph, dot, tip } from './common.js'
import { lookup } from './core.js'
export function nodeRow(n, full = false) {
  return `<button class="lineitem" data-act="jump" data-id="${n.id}">${glyph(n.kind)}<span class="copy"><strong class="clamp">${esc(n.title)}</strong>${full ? `<small class="cut">${esc(n.group)} · ${esc(n.summary || n.next)}</small>` : ''}</span>${full ? dot(n.status) : ''}${icon('chevron-right', 15, 'dim')}</button>`
}
export function table(data) {
  if (!data?.trim()) return ''
  const pairs = data
    .split('\n')
    .map(s => s.trim())
    .filter(Boolean)
    .map(s => {
      const i = s.search(/[=＝]/)
      return i < 0 ? ['', s] : [s.slice(0, i).trim(), s.slice(i + 1).trim()]
    })
  const vals = pairs.map(([a, b]) => b.match(/^([-+]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\s*(.*)$/))
  let chart = ''
  if (
    vals.length > 1 &&
    vals.length <= 80 &&
    vals.every(m => m && m[2] === vals[0][2] && Number.isFinite(+m[1]))
  ) {
    const nums = vals.map(m => Number(m[1])),
      min = Math.min(...nums),
      max = Math.max(...nums)
    const span = max - min
    const tick = v => {
      const s = String(Number(v.toPrecision(6)))
      return s.length <= 7 ? s : v.toExponential(1)
    }
    const marks =
      max === min
        ? [[69, min]]
        : [
            [28, max],
            [110, min]
          ]
    const range = Number.isFinite(span) ? span : max / 2 - min / 2
    const points = nums.map((v, i) => [
      55 + (i * 201) / (nums.length - 1),
      max === min ? 69 : 110 - (82 * (Number.isFinite(span) ? v - min : v / 2 - min / 2)) / range
    ])
    const axis = marks
      .map(
        ([y, value]) =>
          `<path d="M52 ${y}H257" stroke="var(--line)" stroke-dasharray="3 4"/><text text-anchor="end" x="46" y="${y + 4}" font-size="${tick(value).length > 5 ? 9.5 : 11.5}" fill="var(--muted)">${tick(value)}</text>`
      )
      .join('')
    const short = (s, limit) => esc(s.length > limit ? s.slice(0, limit - 1) + '…' : s)
    chart = `<svg class="spark" viewBox="0 0 280 138" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(t('按记录顺序绘制，完整数值见下表', 'Values in recorded order, listed below'))}">
  ${axis}
  <path d="M55 116 L${points.map(a => a.join(' ')).join(' L')} L256 116Z" fill="var(--tint)"/>
  <polyline points="${points.map(a => a.join(',')).join(' ')}" fill="none" stroke="var(--accent)" stroke-width="2.1" stroke-linejoin="round"/>
  ${points.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="3.2" fill="var(--accent)" stroke="var(--bg)" stroke-width="1"><title>${esc(pairs[i].join(' · '))}</title></circle>`).join('')}
  <g font-size="11.5" fill="var(--muted)"><text x="42" y="133">${short(pairs[0][0], 9)}</text><text x="270" text-anchor="end" y="133">${short(pairs.at(-1)[0], 9)}</text><text x="46" text-anchor="end" y="11">${short(vals[0][2], 4)}</text></g></svg>`
  }
  return (
    chart +
    `<table class="dataTable selectable"><tbody>${pairs.map(([a, b]) => (a ? `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>` : `<tr><td colspan="2">${esc(b)}</td></tr>`)).join('')}</tbody></table>`
  )
}
export function inspector(p, n, tab) {
  const head = `<header class="spread"><h3>${t('节点详情', 'Step details')}</h3>${ib('detail', 'x', t('收起', 'Close'))}</header>`
  if (!n)
    return `<aside class="inspector">${head}<div class="inner">${tip(t('选择或新建一个步骤。', 'Select or create a step.'))}</div></aside>`
  const section = (title, inside) =>
    inside ? `<div class="section"><h3>${esc(title)}</h3>${inside}</div>` : ''
  const text = s => (s ? `<div class="bodytext detailtext">${esc(s)}</div>` : '')
  const deps = p.nodes.filter(x => n.parents.includes(x.id)),
    kids = p.nodes.filter(x => x.parents.includes(n.id)),
    refs = p.nodes.filter(x => n.refs.includes(x.id) || x.refs.includes(n.id))
  const lines = xs => xs.map(x => nodeRow(x)).join('')
  const dict = lookup(p)
  const src = n.sources
    .map(key => {
      const row = dict.get(key)
      if (!row)
        return tip(
          t('关联资料已移出最近同步范围。', 'The linked source is outside the current sync window.'),
          'file-clock'
        )
      return `<button class="lineitem" data-act="item" data-id="${esc(key)}">${icon('file-text', 16)}<span class="copy"><strong class="clamp">${esc(row.item.title)}</strong><small class="cut">${esc(row.source.label)} · ${when(row.item.date, false)}</small></span>${icon('chevron-right', 15)}</button>`
    })
    .join('')
  const tasks = p.tasks.filter(x => x.node === n.id)
  let body = ''
  if (tab === 'summary') {
    body = `<div class="section stack s"><div class="spread"><button class="small" data-act="status">${dot(n.status)}${icon('chevron-down', 13)}</button><small>${titleKind(n.kind)}</small></div>${text(n.summary)}</div>`
    body += section(t('当前成果', 'Result'), text(n.result))
    body += section(t('下一步', 'Next step'), text(n.next))
    body += section(t('数据', 'Data'), table(n.data))
    body +=
      section(t('前置步骤', 'Depends on'), lines(deps)) +
      section(t('后续步骤', 'Leads to'), lines(kids)) +
      section(t('相关引用', 'Related references'), lines(refs))
    body += section(t('关联资料', 'Attached sources'), src)
    if (
      !n.summary &&
      !n.result &&
      !n.data &&
      !n.next &&
      !deps.length &&
      !kids.length &&
      !refs.length &&
      !src
    )
      body += tip(
        t('编辑这个步骤，补充目标、结果或数据。', 'Edit this step to add a goal, findings or data.')
      )
  } else if (tab === 'evidence') {
    body = section(t('原始记录与推导', 'Notes and derivations'), n.body ? reading(n.body) : '')
    body += section(t('数据', 'Data'), table(n.data))
    body += section(t('关联资料', 'Attached sources'), src)
    body += btn('linkSource', 'link-2', t('关联已有资料', 'Attach a source'), 'border')
    if (!n.body && !n.data && !src)
      body += `<p class="quiet">${t('可以在编辑中填写数据、证明步骤和 LaTeX 公式。', 'Edit to add data, proofs and LaTeX formulas.')}</p>`
  } else {
    body = section(
      t('关联待办', 'Tasks'),
      tasks
        .map(
          a =>
            `<label class="opt"><input type="checkbox" data-task="${a.id}" ${a.done ? 'checked' : ''}><span>${esc(a.title)}</span></label>`
        )
        .join('') + btn('taskNew', 'plus', t('添加待办', 'New task'), 'link small', n.id)
    )
    body += section(
      t('最近记录', 'Recent activity'),
      p.events
        .filter(e => e.node === n.id)
        .slice(0, 35)
        .map(
          e =>
            `<div class="lineitem"><div class="copy"><small>${when(e.at)}</small>${text(t(e.zh, e.en))}</div></div>`
        )
        .join('') || text(when(n.updated))
    )
  }
  return `<aside class="inspector">${head}<div class="inner scroll">
 <div class="row"><h2 class="grow selectable">${esc(n.title)}</h2>${ib('star', 'star', t('收藏', 'Star'), n.id, n.fav ? 'starred' : '')}</div>
 <div class="subtitle cut">${esc(n.group)} · ${esc(p.name)}</div>
 <nav class="tabs">${[
   ['summary', t('概览', 'Overview')],
   ['evidence', t('数据与证明', 'Evidence')],
   ['events', t('记录', 'Activity')]
 ]
   .map(([k, label]) => btn('tab', '', label, tab === k ? 'active' : '', k))
   .join('')}</nav>
 ${body}</div><footer class="row">${btn('editStep', 'pencil', t('编辑', 'Edit'), 'border', n.id)}${btn('nextStep', 'plus', t('添加后续步骤', 'Add next step'), 'primary grow', n.id)}${ib('deleteStep', 'trash-2', t('删除步骤', 'Delete step'), n.id, 'small')}</footer></aside>`
}
