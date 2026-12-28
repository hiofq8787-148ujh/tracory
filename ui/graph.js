import { $, t, icon, btn, ib, clamp, opt } from './common.js'
import { scales, levelName, scaleIndex, card, details } from './card.js'
import { slice } from './core.js'

export function scopeBar(p, pref, filtered) {
  const v = p.view
  return `<div class="mapbar row"><nav class="seg">${[
    ['branch', t('分支', 'Branch')],
    ['direction', t('方向全图', 'Direction')],
    ['project', t('项目总图', 'Project')]
  ]
    .map(([k, name]) =>
      btn('scope', '', name, v.scope === k ? 'active' : '', k, `aria-pressed="${v.scope === k}"`)
    )
    .join('')}</nav>
 <span class="grow"></span>${filtered ? btn('unfilter', 'x', t('清除筛选', 'Clear'), 'small on') : ''}
 <select title="${t('选择方向', 'Choose direction')}" aria-label="${t('选择方向', 'Choose direction')}" class="compact" data-act="group">${opt([['', t('全部方向', 'All directions')], ...p.groups.map(g => [g, g])], v.scope === 'project' ? '' : v.group)}</select>
 ${ib('filter', 'list-filter', t('筛选', 'Filter'), ' ', filtered ? 'on' : '')}
 ${ib('mapMore', 'ellipsis', t('画布选项', 'Map options'))}</div>`
}
export function controls(prefs, showMini) {
  return `<div class="mapControls row"><div class="zoomBox row">${ib('zoomOut', 'minus', t('缩小', 'Zoom out'))}${btn('zoomReset', '', '100%', 'pct')}${ib('zoomIn', 'plus', t('放大', 'Zoom in'))}</div>
 <button type="button" data-act="zoomLevels" class="layerControl" title="${t('选择卡片显示的内容', 'Choose card details')}" aria-haspopup="true"><span></span>${icon('chevron-down', 14)}</button>
 ${btn('fit', 'scan', t('看全图', 'Fit'), '', '', 'title="' + t('适应全部步骤', 'Fit all steps') + '"')}${btn('locate', 'locate-fixed', t('定位', 'Locate'), '', '', 'title="' + t('定位当前步骤', 'Center selection') + '"')}</div>
 ${showMini && prefs.mini ? `<div class="mini" title="${t('点击移动到此处', 'Click to navigate')}"></div>` : ''}`
}
export function shown(p, filter) {
  const v = p.view
  return slice(p, v.node, v.scope, v.group).filter(n => !filter || n.status === filter)
}
export function layout(nodes, font, manual = {}) {
  const w = Math.round((244 * font) / 14),
    h = Math.round((144 * font) / 14),
    positions = new Map(),
    all = new Map(nodes.map(x => [x.id, x]))
  const edges = [],
    pad = 36
  for (const n of nodes)
    for (const [r, links] of [
      [false, n.parents],
      [true, n.refs]
    ])
      for (const id of links) {
        if (!all.has(id) || id === n.id) continue
        edges.push({ a: id, b: n.id, ref: r, via: [] })
      }
  if (nodes.length <= 160 && edges.length < 480) {
    const g = new window.dagre.graphlib.Graph()
    g.setGraph({
      rankdir: 'TB',
      nodesep: 50,
      edgesep: 24,
      ranksep: 76,
      marginx: pad,
      marginy: pad,
      ranker: 'longest-path'
    })
    g.setDefaultEdgeLabel(() => ({}))
    for (const n of nodes) g.setNode(n.id, { width: w, height: h })
    for (const e of edges) if (!e.ref) g.setEdge(e.a, e.b)
    window.dagre.layout(g)
    for (const n of nodes) {
      const { x, y } = g.node(n.id)
      positions.set(n.id, { x: x - w / 2, y: y - h / 2 })
    }
    for (const e of edges) if (!e.ref) e.via = g.edge(e.a, e.b)?.points || []
  } else {
    // Linear topological ranking avoids unbounded layout work for long histories.
    const ranks = new Map(),
      counts = new Map(),
      kids = new Map(nodes.map(n => [n.id, []])),
      indegree = new Map(nodes.map(n => [n.id, 0]))
    for (const e of edges)
      if (!e.ref) {
        kids.get(e.a).push(e.b)
        indegree.set(e.b, indegree.get(e.b) + 1)
      }
    const q = nodes.map(x => x.id).filter(x => indegree.get(x) === 0)
    for (const id of q) {
      const rank = ranks.get(id) || 0,
        col = counts.get(rank) || 0
      positions.set(id, { x: pad + (w + 48) * (col % 6), y: pad + rank * (h + 65) })
      counts.set(rank, col + 1)
      for (const other of kids.get(id)) {
        ranks.set(other, Math.max(ranks.get(other) || 0, rank + 1))
        indegree.set(other, indegree.get(other) - 1)
        if (!indegree.get(other)) q.push(other)
      }
    }
    let rows = 0
    const starts = new Map()
    for (const k of [...counts.keys()].sort((a, b) => a - b)) {
      starts.set(k, rows)
      rows += Math.ceil(counts.get(k) / 6)
    }
    const next = new Map()
    for (const [id, pos] of positions) {
      const k = ranks.get(id) || 0
      const index = next.get(k) || 0
      next.set(k, index + 1)
      pos.y = pad + (starts.get(k) + Math.floor(index / 6)) * (h + 60)
    }
  }
  // Disconnected drafts have no inherent ordering. Wrap them without inventing arrows.
  if (!edges.some(e => !e.ref)) {
    const cols = Math.min(6, Math.ceil(Math.sqrt(nodes.length)))
    nodes.forEach((n, i) =>
      positions.set(n.id, { x: pad + (i % cols) * (w + 50), y: pad + Math.floor(i / cols) * (h + 50) })
    )
  }
  for (const [k, pos] of positions)
    if (manual[k])
      Object.assign(pos, { x: (manual[k].x * font) / 14, y: (manual[k].y * font) / 14, manual: true })
  // Respect deliberate positions and move only auto-placed cards clear of them.
  const fixed = [...positions.values()].filter(p => p.manual)
  if (fixed.length) {
    const occupied = fixed.slice()
    for (const pos of positions.values()) {
      if (pos.manual) continue
      const column = occupied.filter(a => Math.abs(a.x - pos.x) < w + 16).sort((a, b) => a.y - b.y)
      for (const a of column)
        if (Math.abs(a.y - pos.y) < h + 16) {
          pos.y = a.y + h + 52
          pos.manual = true
        }
      occupied.push(pos)
    }
  }
  return { w, h, positions, edges, nodes }
}
export function bounds(L) {
  const a = [...L.positions.values()]
  return {
    width: Math.max(0, ...a.map(p => p.x)) + L.w + 36,
    height: Math.max(0, ...a.map(p => p.y)) + L.h + 36
  }
}
export function pathFor(L, e) {
  const { w, h } = L,
    s = L.positions.get(e.a),
    d = L.positions.get(e.b)
  let x1 = s.x + w / 2,
    x2 = d.x + w / 2,
    y1 = s.y + h,
    y2 = d.y
  if (Math.abs(x1 - x2) < 0.01 && d.y < s.y) return `M${x1} ${s.y} L${x2} ${d.y + h}`
  if (e.ref || y2 <= y1) {
    const right = d.x > s.x + w,
      left = s.x > d.x + w,
      from = s.x + (left ? 0 : w),
      to = d.x + (right ? 0 : w)
    const delta = right || left ? (to - from) * 0.6 : Math.max(42, Math.abs(y2 - y1) * 0.065)
    const a = s.y + h / 2,
      b = d.y + h / 2
    return `M${from},${a} C${from + delta},${a} ${to + (right || left ? -delta : delta)},${b} ${to},${b}`
  }
  if (e.via.length > 3 && !s.manual && !d.manual) {
    const queue = e.via.slice(1, -1),
      point = e.via[0],
      end = e.via.at(-1)
    let r = `M${point.x} ${point.y}`
    for (let i = 0; i < queue.length; i++) {
      const u = queue[i],
        v = queue[i + 1] || end
      r += ` Q${u.x} ${u.y} ${(v.x + u.x) / 2} ${(v.y + u.y) / 2}`
    }
    return r + ` L${end.x} ${end.y}`
  }
  const mid = (y1 + y2) / 2
  return `M${x1} ${y1} C${x1} ${mid} ${x2} ${mid} ${x2} ${y2}`
}
export function mountGraph(p, nodes, prefs, camera, savePosition) {
  const paper = $('.paper'),
    world = $('.world'),
    mini = $('.mini')
  if (!paper || !world || !nodes.length) return null
  const id = p.view.node
  const manual = p.view.scope === 'project' ? p.view.positions : {}
  const L = layout(nodes, prefs.font, manual)
  let { width, height } = bounds(L)
  let x = 0,
    y = 0,
    z = 1,
    drag = null,
    skip = false
  const color = 'var(--accent)',
    line = 'color-mix(in srgb,var(--muted) 42%,var(--line))'
  function lines() {
    const arrows = [line, color]
      .map(
        (c, i) =>
          `<marker id="tip${i}" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0L7 3.5L0 7z" fill="${c}"/></marker>`
      )
      .join('')
    const paths = L.edges
      .filter(e => !e.ref || prefs.refs)
      .map(e => {
        const near = e.b === id || e.a === id
        return `<path d="${pathFor(L, e)}" fill="none" vector-effect="non-scaling-stroke" stroke="${e.ref ? 'var(--light)' : near ? color : line}" stroke-width="${Number(prefs.stroke) + (near ? 0.45 : 0)}" ${e.ref ? 'stroke-dasharray="5 6" opacity=".85"' : prefs.arrows ? `marker-end="url(#tip${near ? 1 : 0})"` : ''}/>`
      })
      .join('')
    world.firstElementChild.innerHTML = `<defs>${arrows}</defs>${paths}`
  }
  world.innerHTML =
    '<svg width="1" height="1"></svg>' +
    nodes.map(n => card(n, n.id === id, L.positions.get(n.id), L.w, L.h)).join('')
  const pending = new Map(nodes.map((n, i) => [n, world.children[i + 1]]))
  const levelTitle = $('.layerControl span', paper.parentElement),
    pct = $('.pct', paper.parentElement)
  let previous = -1
  const extended = new Set()
  // Large projects get data previews only near the current viewport.
  function showDetails(W, H, changed) {
    const fresh = []
    for (const [n, el] of pending) {
      const pos = L.positions.get(n.id)
      if (
        nodes.length > 160 &&
        ((pos.x - L.w) * z + x > W ||
          (pos.x + L.w * 2) * z + x < 0 ||
          (pos.y - L.h) * z + y > H ||
          (pos.y + L.h * 2) * z + y < 0)
      )
        continue
      $('.moreFields', el).innerHTML = details(n, n.id === id)
      extended.add(el)
      fresh.push(el)
      pending.delete(n)
    }
    // Try comfortable spacing first. Only tighten cards that would hide
    // their status. Batch layout reads so pan operations stay inexpensive.
    const cards = changed ? [...extended] : fresh
    if (!cards.length) return
    for (const el of cards) el.classList.remove('crowded', 'useMath')
    const selected = cards.find(el => el.classList.contains('picked'))
    if (selected && paper.dataset.tier === '4') {
      const formula = $('.formulaSample .katex-display', selected)
      if (formula) {
        selected.classList.add('useMath')
        if (
          formula.scrollWidth > formula.clientWidth + 1 ||
          selected.scrollHeight > selected.clientHeight + 1
        )
          selected.classList.remove('useMath')
      }
    }
    const tight = cards.filter(el => el.scrollHeight > el.clientHeight)
    for (const el of tight) el.classList.add('crowded')
  }
  lines()
  function refreshMini() {
    if (mini)
      mini.innerHTML = `<svg viewBox="0 0 ${width} ${height}"><g stroke="#aab6c8" stroke-width="3" fill="none">${L.edges
        .filter(e => !e.ref)
        .map(e => `<path d="${pathFor(L, e)}"/>`)
        .join('')}</g>${nodes
        .map(n => {
          const pos = L.positions.get(n.id)
          return `<rect x="${pos.x}" y="${pos.y}" width="${L.w}" height="${L.h}" rx="13" fill="${id === n.id ? color : 'var(--sel)'}" stroke="${color}" stroke-width="2"/>`
        })
        .join(
          ''
        )}<rect class="window" fill="${color}" fill-opacity=".06" stroke="${color}" stroke-width="1.2" vector-effect="non-scaling-stroke"/></svg>`
  }
  refreshMini()
  function apply() {
    const W = paper.clientWidth,
      H = paper.clientHeight,
      percent = Math.round(z * 100)
    world.style.transform = `translate(${x}px,${y}px) scale(${z})`
    const changed = previous !== percent
    if (changed) {
      const tier = scaleIndex(percent)
      paper.dataset.tier = String(tier)
      paper.classList.toggle('far', percent < 50)
      paper.classList.toggle('compactCard', percent < 92)
      paper.classList.toggle('denseCard', percent < 134)
      // Keep text legible at overview scale. Additional physical space is
      // spent on content as zoom rises. The layout itself never jumps.
      const quantized = nodes.length > 160 ? Math.floor(percent / 5) * 5 : percent
      world.style.setProperty('--read', Math.pow(Math.max(0.48, quantized / 100), -0.77).toFixed(4))
      levelTitle.textContent = levelName(scales[tier])
      pct.textContent = percent < 1 ? '<1%' : percent + '%'
      previous = percent
    }
    if (percent >= 120 && (pending.size || changed)) showDetails(W, H, changed)
    const rect = mini && $('.window', mini)
    if (rect)
      for (const [k, v] of Object.entries({ x: -x / z, y: -y / z, width: W / z, height: H / z }))
        rect.setAttribute(k, v)
  }
  function setZoom(value, a, b) {
    const next = clamp(value, 0.001, 2.5)
    x = a - ((a - x) * next) / z
    y = b - ((b - y) * next) / z
    z = next
    apply()
  }
  function place(target, focus = false) {
    const W = paper.clientWidth,
      H = paper.clientHeight - 60,
      active = L.positions.get(target) || L.positions.get(nodes[0].id)
    x = (W - width * z) / 2
    y = (H - height * z) / 2
    if (active) {
      if (width * z > W) {
        const px = W / 2 - (active.x + L.w / 2) * z
        x = focus ? px : clamp(px, W - width * z, 0)
      }
      if (height * z > H) {
        const py = H / 2 - (active.y + L.h / 2) * z
        y = focus ? py : clamp(py, H - height * z, 0)
      }
    }
    apply()
  }
  function center(fit = false, target = id, readable = false) {
    const fitZoom = Math.min(paper.clientWidth / width, (paper.clientHeight - 60) / height, 1.12)
    z = fit ? fitZoom : readable ? 1 : clamp(fitZoom, 0.86, 1.03)
    place(target)
  }
  function preset(index) {
    if (!scales[index]) return
    z = scales[index][1] / 100
    place(id, true)
  }
  function zoom(f) {
    if (!f) return preset(1)
    const pos = L.positions.get(id)
    const W = paper.clientWidth,
      H = paper.clientHeight - 60
    if (
      !pos ||
      pos.x * z + x > W ||
      (pos.x + L.w) * z + x < 0 ||
      pos.y * z + y > H ||
      (pos.y + L.h) * z + y < 0
    )
      return setZoom(z * f, W / 2, H / 2)
    z = clamp(z * f, 0.001, 2.5)
    place(id, true)
  }
  mini?.addEventListener('pointerdown', e => {
    const svg = $('svg', mini),
      pt = svg.createSVGPoint()
    pt.x = e.clientX
    pt.y = e.clientY
    const target = pt.matrixTransform(svg.getScreenCTM().inverse())
    x = paper.clientWidth / 2 - target.x * z
    y = paper.clientHeight / 2 - target.y * z
    apply()
  })
  paper.addEventListener(
    'wheel',
    e => {
      e.preventDefault()
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.deltaMode ||
        (Math.abs(e.deltaY) > 45 && !e.deltaX && Number.isInteger(e.deltaY))
      ) {
        const r = paper.getBoundingClientRect()
        setZoom(
          z * Math.exp(-clamp(e.deltaY, -100, 100) * (e.ctrlKey ? 0.012 : 0.0025)),
          e.clientX - r.left,
          e.clientY - r.top
        )
      } else {
        x -= e.deltaX
        y -= e.deltaY
        apply()
      }
    },
    { passive: false }
  )
  paper.addEventListener('pointerdown', e => {
    if (e.button !== 0 && e.button !== 1) return
    const node = e.button === 0 ? e.target.closest('.node') : null
    drag = {
      x,
      y,
      a: e.clientX,
      b: e.clientY,
      el: node,
      key: node?.dataset.id,
      origin: { ...L.positions.get(node?.dataset.id) },
      moved: false
    }
  })
  paper.addEventListener('pointermove', e => {
    if (!drag) return
    const dx = e.clientX - drag.a,
      dy = e.clientY - drag.b
    if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 6) return
    if (!drag.moved) {
      paper.setPointerCapture(e.pointerId)
      paper.classList.add('drag')
      drag.moved = true
    }
    if (drag.el && p.view.scope === 'project') {
      const pos = L.positions.get(drag.key)
      pos.x = clamp(drag.origin.x + dx / z, 8, 1000000)
      pos.y = clamp(drag.origin.y + dy / z, 8, 1000000)
      pos.manual = true
      drag.el.classList.add('moving')
      drag.el.style.left = pos.x + 'px'
      drag.el.style.top = pos.y + 'px'
      lines()
    } else {
      x = drag.x + dx
      y = drag.y + dy
      apply()
    }
  })
  function finish() {
    if (drag?.moved) {
      skip = true
      setTimeout(() => (skip = false), 50)
      if (drag.el && p.view.scope === 'project') {
        drag.el.classList.remove('moving')
        const pos = L.positions.get(drag.key)
        savePosition(drag.key, { x: (pos.x * 14) / prefs.font, y: (pos.y * 14) / prefs.font })
        ;({ width, height } = bounds(L))
        refreshMini()
        apply()
      }
    }
    drag = null
    paper.classList.remove('drag')
  }
  paper.addEventListener('pointerup', finish)
  paper.addEventListener('pointercancel', finish)
  paper.addEventListener('pointerleave', () => {
    if (!drag?.moved) drag = null
  })
  paper.addEventListener(
    'click',
    e => {
      if (skip) e.stopPropagation()
    },
    true
  )
  if (camera) {
    ;({ x, y, z } = camera)
    const active = L.positions.get(id)
    if (
      active &&
      (active.x * z + x < -12 ||
        active.y * z + y < -12 ||
        (active.x + L.w) * z + x > paper.clientWidth + 12 ||
        (active.y + L.h) * z + y > paper.clientHeight - 18)
    )
      place(id, true)
    else apply()
  } else center()
  return { L, center, apply, zoom, preset, camera: () => ({ x, y, z }) }
}
