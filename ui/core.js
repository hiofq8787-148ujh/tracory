// Project-local graph. Only explicit dependencies participate in the DAG.
export const VERSION = '1.0.1'
export const states = ['inbox', 'planned', 'doing', 'check', 'done', 'hold']
export const kinds = ['step', 'experiment', 'code', 'note', 'result', 'proof']
export const pluginTypes = ['github', 'obsidian', 'git', 'notion', 'feed']
export const unique = a => [...new Set(a)]
export const uid = () =>
  crypto.randomUUID?.() ??
  Array.from(crypto.getRandomValues(new Uint8Array(16)), a => a.toString(16).padStart(2, '0')).join('')
export const now = () => new Date().toISOString()
export const defaults = (lang = 'zh') => ({
  lang,
  theme: 'system',
  accent: '#2265ec',
  font: 14,
  stroke: 1.6,
  grid: true,
  arrows: true,
  mini: true,
  refs: true,
  auto: true,
  minutes: 30,
  disabledPlugins: [],
  hide: [],
  sidebar: true,
  details: true,
  order: ['home', 'map', 'library', 'tasks', 'stars', 'history', 'plugins']
})
export function init(lang = 'zh') {
  return { schema: 1, prefs: defaults(lang), projects: [], current: '', page: 'home' }
}
export function project(name, goal = '', group = '主线') {
  return {
    id: uid(),
    name,
    goal,
    groups: [group],
    nodes: [],
    sources: [],
    tasks: [],
    events: [],
    created: now(),
    view: { group, scope: 'project', node: '', positions: {} },
    demo: false
  }
}
export function step(title, group, props = {}) {
  return {
    id: uid(),
    title,
    group,
    status: 'planned',
    kind: 'step',
    summary: '',
    body: '',
    result: '',
    next: '',
    data: '',
    parents: [],
    refs: [],
    sources: [],
    fav: false,
    updated: now(),
    ...props
  }
}
export function record(p, zh, en = zh, node = '') {
  p.events.unshift({ at: now(), zh, en, node })
  if (p.events.length > 250) p.events.length = 250
}
export function dag(nodes) {
  const kids = new Map(),
    indegree = new Map()
  for (const n of nodes) {
    if (kids.has(n.id)) return false
    kids.set(n.id, [])
    indegree.set(n.id, n.parents.length)
  }
  for (const n of nodes)
    for (const key of n.parents) {
      if (!kids.has(key)) return false
      kids.get(key).push(n.id)
    }
  const q = [...indegree.keys()].filter(id => !indegree.get(id))
  for (let i = 0; i < q.length; i++) {
    for (const k of kids.get(q[i])) {
      const v = indegree.get(k) - 1
      indegree.set(k, v)
      if (!v) q.push(k)
    }
  }
  return q.length === nodes.length
}
export function upsert(p, n) {
  if (!n.title.trim() || !n.group.trim()) throw Error('required')
  const next = p.nodes.filter(x => x.id !== n.id).concat(n)
  if (next.length > 2000) throw Error('limit')
  if (!dag(next)) throw Error('cycle')
  if (!p.groups.includes(n.group)) p.groups.push(n.group)
  const prev = p.nodes.find(x => x.id === n.id)
  if (prev) Object.assign(prev, n)
  else p.nodes.push(n)
}
export function removeStep(p, id) {
  const node = p.nodes.find(n => n.id === id)
  if (node?.origin) {
    const s = p.sources.find(a => node.origin.startsWith(a.id + '/'))
    if (s) s.excluded = unique([...(s.excluded || []), node.origin.slice(s.id.length + 1)])
  }
  p.nodes = p.nodes.filter(x => x.id !== id)
  for (const n of p.nodes) {
    n.parents = n.parents.filter(x => x !== id)
    n.refs = n.refs.filter(x => x !== id)
  }
  for (const x of p.tasks) if (x.node === id) x.node = ''
  delete p.view.positions[id]
  if (p.view.node === id) p.view.node = ''
}
export function slice(p, focus, scope, group) {
  const root = p.nodes.find(x => x.id === focus)
  if (scope === 'project') return p.nodes
  if (scope === 'direction' || !root) return p.nodes.filter(n => n.group === group)
  const all = new Map(p.nodes.map(n => [n.id, n])),
    children = new Map(p.nodes.map(n => [n.id, []]))
  for (const n of p.nodes) for (const k of n.parents) children.get(k)?.push(n.id)
  const walk = next => {
    const reached = new Set([focus])
    for (const id of reached) for (const k of next(id)) reached.add(k)
    return reached
  }
  const up = walk(id => all.get(id)?.parents || []),
    down = walk(id => children.get(id) || [])
  return p.nodes.filter(n => up.has(n.id) || down.has(n.id))
}
export function lookup(p) {
  const map = new Map()
  for (const s of p.sources) for (const i of s.items) map.set(s.id + '/' + i.key, { source: s, item: i })
  return map
}
export function diff(old, rows) {
  const before = new Map(old.map(i => [i.key, i])),
    out = { add: 0, edit: 0, missing: 0 }
  for (const r of rows) {
    const prev = before.get(r.key)
    if (!prev) out.add++
    else if (JSON.stringify(r) !== JSON.stringify(prev)) out.edit++
    before.delete(r.key)
  }
  out.missing = before.size
  return out
}
export function takeSnapshot(src, batch) {
  const change = diff(src.items, batch.items)
  src.items = batch.items
  src.info = batch.info
  src.partial = batch.partial
  src.last = now()
  src.change = change
  src.error = ''
  return change
}
// Cut only between Unicode characters. An unpaired UTF-16 surrogate cannot round-trip via Rust.
const excerpt = (s, len) => s.slice(0, len).replace(/[\uD800-\uDBFF]$/, '')
function sourceFields(i) {
  const d = i.details || {}
  return {
    kind: kinds.includes(d.kind) ? d.kind : i.kind === 'commit' ? 'code' : 'note',
    title: excerpt(i.title || i.key, 200),
    summary: excerpt(i.text, 380),
    body: d.body || '',
    data: d.data || '',
    result: d.result || '',
    next: d.next || ''
  }
}
// A stale snapshot never removes completed work or rewrites human annotations.
export function toMap(p, s, keys, link = true, automatic = false) {
  const place = new Map(),
    origins = new Map()
  for (const n of p.nodes) {
    for (const ref of n.sources) if (!place.has(ref)) place.set(ref, n.id)
    if (n.origin && n.sources.includes(n.origin)) {
      origins.set(n.origin, n.id)
      place.set(n.origin, n.id)
    }
  }
  const idOf = k => s.id + '/' + k
  const selected = new Set(keys),
    excluded = new Set(s.excluded || [])
  const pick = s.items.filter(i => selected.has(i.key) && !(automatic && excluded.has(i.key)))
  const fresh = pick.filter(i => !place.has(idOf(i.key)))
  if (p.nodes.length + fresh.length > 2000) throw Error('limit')
  const add = fresh.map(i => {
    const fields = sourceFields(i)
    const n = step(fields.title, s.group, {
      ...fields,
      status: 'inbox',
      sources: [idOf(i.key)],
      origin: idOf(i.key),
      auto: true
    })
    place.set(n.origin, n.id)
    origins.set(n.origin, n.id)
    return n
  })
  const first = pick.length ? place.get(idOf(pick[0].key)) : null
  if (!p.groups.includes(s.group)) p.groups.push(s.group)
  let cycles = false
  const update = new Map(),
    byID = new Map(p.nodes.concat(add).map(n => [n.id, n]))
  const known = new Set(s.items.map(i => idOf(i.key)))
  // Revisit previous imports when their parent arrives later. An attachment
  // is supporting material only, and never establishes an edge.
  for (const i of s.items) {
    const n = byID.get(origins.get(idOf(i.key)))
    if (!n?.auto) continue
    const resolve = refs => unique(refs.map(k => origins.get(idOf(k))).filter(k => k && k !== n.id))
    const change = selected.has(i.key) ? sourceFields(i) : {}
    if (link) {
      change.parents = resolve(i.parents)
      change.refs = resolve(i.refs)
      // A capped snapshot may omit a target, so absence alone is inconclusive.
      if (s.partial) {
        const absent = id => {
          const origin = byID.get(id)?.origin
          return origin && !known.has(origin)
        }
        change.refs = unique(change.refs.concat(n.refs.filter(absent)))
        change.parents = unique(change.parents.concat(n.parents.filter(absent)))
      }
    }
    if (Object.keys(change).some(k => JSON.stringify(n[k]) !== JSON.stringify(change[k])))
      update.set(n.id, { ...change, updated: now() })
  }
  if (!dag([...byID.values()].map(n => ({ ...n, ...update.get(n.id) })))) {
    for (const v of update.values()) delete v.parents
    cycles = true
  }
  for (const [id, v] of update) Object.assign(byID.get(id), v)
  if (!automatic && s.excluded) s.excluded = s.excluded.filter(k => !selected.has(k))
  p.nodes.push(...add)
  return { first, count: add.length, cycles }
}
export function unlink(p, sid) {
  const left = refs => refs.filter(r => !r.startsWith(sid + '/'))
  for (const n of p.nodes) {
    const keep = left(n.sources)
    if (n.sources.length !== keep.length) {
      if (n.origin && !keep.includes(n.origin)) {
        n.auto = false
        delete n.origin
      }
      n.sources = keep
    }
  }
  p.sources = p.sources.filter(s => s.id !== sid)
}
// Shareable files intentionally contain no connections, tokens, paths or sync caches.
const shareFields = [
  'id',
  'title',
  'group',
  'kind',
  'status',
  'summary',
  'result',
  'body',
  'data',
  'next',
  'parents',
  'refs',
  'fav',
  'updated'
]
export function portable(p) {
  const positions = p.nodes
    .filter(n => p.view.positions[n.id])
    .map(n => {
      const { x, y } = p.view.positions[n.id]
      return [n.id, x, y]
    })
  return {
    format: 'research-routes/1',
    name: p.name,
    goal: p.goal,
    groups: p.groups,
    positions,
    nodes: p.nodes.map(n => Object.fromEntries(shareFields.map(k => [k, n[k]]))),
    tasks: p.tasks.map(({ title, node, done, due }) => ({ title, node, done, due }))
  }
}
export function restore(obj) {
  const check = x => {
    if (!x) throw Error('invalid')
  }
  const text = (x, max = 24000) => {
    check(typeof x === 'string' && x.length <= max)
    return x
  }
  check(obj?.format === 'research-routes/1' && Array.isArray(obj.nodes) && obj.nodes.length <= 2000)
  check(Array.isArray(obj.groups) && obj.groups.length > 0 && obj.groups.length <= 2000)
  const groups = unique(obj.groups.map(g => text(g, 120).trim()))
  check(groups.every(Boolean))
  const out = project(text(obj.name, 100).trim(), text(obj.goal), groups[0])
  check(out.name)
  out.groups = groups
  const ids = new Map(obj.nodes.map(n => [text(n.id, 160), uid()]))
  check(ids.size === obj.nodes.length && !ids.has(''))
  if (obj.positions !== undefined) {
    check(Array.isArray(obj.positions) && obj.positions.length <= ids.size)
    for (const pos of obj.positions) {
      check(
        Array.isArray(pos) &&
          pos.length === 3 &&
          ids.has(pos[0]) &&
          pos.slice(1).every(v => Number.isFinite(v) && v >= 0 && v <= 1100000)
      )
      check(!out.view.positions[ids.get(pos[0])])
      out.view.positions[ids.get(pos[0])] = { x: pos[1], y: pos[2] }
    }
  }
  let edgeCount = 0
  const remap = a => {
    check(Array.isArray(a) && a.length <= 2000 && a.every(k => ids.has(k)))
    edgeCount += a.length
    check(edgeCount <= 64000)
    return unique(a.map(k => ids.get(k)))
  }
  for (const n of obj.nodes) {
    check(kinds.includes(n.kind) && states.includes(n.status) && groups.includes(n.group))
    const x = step(text(n.title, 200).trim(), n.group, {
      id: ids.get(n.id),
      kind: n.kind,
      status: n.status,
      parents: remap(n.parents),
      refs: remap(n.refs),
      fav: n.fav === true
    })
    check(x.title)
    if (
      typeof n.updated === 'string' &&
      n.updated.length <= 40 &&
      Number.isFinite(Date.parse(n.updated))
    )
      x.updated = new Date(n.updated).toISOString()
    for (const k of ['summary', 'result', 'body', 'data', 'next']) x[k] = text(n[k] ?? '', 60000)
    out.nodes.push(x)
  }
  check(dag(out.nodes))
  check(Array.isArray(obj.tasks) && obj.tasks.length <= 10000)
  out.tasks = obj.tasks.map(a => ({
    id: uid(),
    title: text(a.title, 800),
    node: ids.get(a.node) || '',
    done: !!a.done,
    due: text(a.due || '', 10)
  }))
  out.view.node = out.nodes[0]?.id || ''
  out.view.group = out.nodes[0]?.group || groups[0]
  return out
}
// Keep headroom below the native atomic store's 48 MiB bound. Reject
// overlarge snapshots before mutating live state or replacing a good cache.
export function checkCapacity(state, current, proposed, limit = 47 * 1024 * 1024) {
  const projects = current
    ? state.projects.map(x => (x === current ? proposed : x))
    : [...state.projects, proposed]
  const bytes = new TextEncoder().encode(JSON.stringify({ ...state, projects })).length
  if (bytes > limit) throw Error('size')
  return bytes
}
export function tidy(p) {
  const V = p.view
  if (!p.groups.includes(V.group)) V.group = p.groups[0]
  if (!p.nodes.some(n => n.id === V.node))
    V.node = p.nodes.find(n => n.group === V.group)?.id || p.nodes[0]?.id || ''
  if (V.scope === 'direction' && !p.nodes.some(n => n.id === V.node && n.group === V.group))
    V.node = p.nodes.find(n => n.group === V.group)?.id || ''
}
