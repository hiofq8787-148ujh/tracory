import test from 'node:test'
import assert from 'node:assert/strict'
import {
  project,
  step,
  restore,
  portable,
  slice,
  upsert,
  removeStep,
  toMap,
  unlink,
  takeSnapshot,
  dag,
  tidy,
  checkCapacity
} from '../ui/core.js'
import { sample } from '../ui/demo.js'
for (const l of [0, 1])
  test('Portable round-trip across namespaces: ' + l, () => {
    const p = sample((...args) => args[l]),
      s = { id: 'private', label: 'DO_NOT_SHARE', token: 'DO_NOT_COPY', items: [] }
    p.sources.push(s)
    p.nodes[0].sources.push('private/DO_NOT_SHARE')
    const raw = JSON.stringify(portable(p))
    assert(!/DO_NOT|private/.test(raw))
    const b = restore(JSON.parse(raw))
    assert.notEqual(b.id, p.id)
    assert.deepEqual(
      b.nodes.map(n => [n.title, n.result, n.body, n.summary, n.group, n.data, n.next, n.status, n.fav]),
      p.nodes.map(n => [n.title, n.result, n.body, n.summary, n.group, n.data, n.next, n.status, n.fav])
    )
    for (const [i, n] of b.nodes.entries())
      for (const field of ['parents', 'refs']) {
        assert.deepEqual(
          n[field].map(k => b.nodes.findIndex(x => x.id === k)),
          p.nodes[i][field].map(k => p.nodes.findIndex(x => x.id === k))
        )
      }
    assert.equal(
      b.nodes.find(n => n.id === b.tasks[0].node).title,
      p.nodes.find(n => n.id === p.tasks[0].node).title
    )
    assert.equal(b.sources.length, 0)
    assert(dag(b.nodes))
  })
test('A branch includes ancestors and descendants but no sibling route', () => {
  const p = sample(x => x)
  assert.equal(slice(p, p.nodes[1].id, 'branch').length, 6)
  assert.equal(slice(p, p.view.node, 'direction', p.view.group).length, 2)
  assert.equal(slice(p, p.view.node, 'project').length, 7)
  const n = p.nodes[0]
  assert.throws(() => upsert(p, { ...n, parents: [p.nodes.at(-1).id] }), /cycle/)
  assert.equal(n.parents.length, 0)
  assert.throws(() => upsert(p, { ...n, parents: ['bogus'] }), /cycle/)
  removeStep(p, p.tasks[0].node)
  tidy(p)
  assert(dag(p.nodes))
  assert(!p.tasks[0].node)
})
test('Malformed import cannot substitute preferences, authorizations or references', () => {
  const orig = portable(sample(x => x))
  assert.throws(() => restore({ ...orig, format: 'other' }))
  const obj = {
    ...orig,
    prefs: { launch: true },
    sources: [{ kind: 'attack' }],
    __proto__: { unexpected: 1 }
  }
  assert(!restore(obj).prefs)
  assert.equal(restore(obj).sources.length, 0)
  orig.nodes[0].parents = [orig.nodes.at(-1).id]
  assert.throws(() => restore(orig))
})
test('Read-only snapshots, exact directed edges and untrusted refs', () => {
  const p = project('A'),
    s = { id: 'repo', group: 'A', items: [] }
  p.sources = [s]
  const rows = [
    { key: 'b', title: 'New', text: 'b', parents: ['a'], refs: [] },
    { key: 'a', title: 'Old', text: 'a', parents: [], refs: ['b'] }
  ]
  const batch = { items: rows }
  assert.equal(takeSnapshot(s, batch).add, 2)
  assert.equal(toMap(p, s, ['b', 'a']).count, 2)
  assert.deepEqual(p.nodes[0].parents, [p.nodes[1].id])
  assert.deepEqual(p.nodes[1].refs, [p.nodes[0].id])
  assert.equal(toMap(p, s, ['b', 'a']).count, 0)
  assert.equal(takeSnapshot(s, batch).edit, 0)
  p.nodes[0].auto = false
  p.nodes[0].title = 'User title'
  assert.equal(takeSnapshot(s, { items: [{ ...rows[0], title: 'Remote title' }] }).missing, 1)
  toMap(p, s, ['b'])
  assert.equal(p.nodes[0].title, 'User title')
  assert.equal(p.nodes.length, 2)
  unlink(p, s.id)
  assert.equal(p.nodes[0].sources.length, 0)
})
test('A circular plugin feed never builds a cyclic graph', () => {
  const items = ['a', 'b'].map((k, i) => ({
    key: k,
    title: k,
    text: '',
    parents: [i ? 'a' : 'b'],
    refs: []
  }))
  const p = project('P'),
    s = { id: '1', group: 'Main', items }
  assert(toMap(p, s, ['a', 'b']).cycles)
  assert(dag(p.nodes))
})

test('Late parent is resolved, an attachment never becomes a false dependency', () => {
  const p = project('P'),
    s = {
      id: 'vault',
      group: 'Main',
      items: ['child', 'parent', 'attachment'].map((key, i) => ({
        key,
        title: key,
        text: '',
        parents: i ? [] : ['parent', 'attachment'],
        refs: i ? [] : ['parent']
      }))
    }
  p.sources.push(s)
  const manual = step('A human decision', 'Main', { sources: ['vault/attachment'] })
  upsert(p, manual)
  toMap(p, s, ['child'])
  const child = p.nodes[1]
  assert.deepEqual(child.parents, [])
  toMap(p, s, ['parent'])
  const parent = p.nodes[2]
  assert.deepEqual(child.parents, [parent.id])
  assert.deepEqual(child.refs, [parent.id])
  s.items[0].refs = []
  toMap(p, s, ['child', 'parent'])
  assert.deepEqual(child.refs, [])
  child.auto = false
  s.items[0].parents = []
  toMap(p, s, ['child'])
  assert.deepEqual(child.parents, [parent.id])
})
test('A manual deletion sticks across automatic sync and an explicit selection restores it', () => {
  const p = project('P'),
    s = { id: 'src', group: 'Main', items: [{ key: 'a', title: 'a', text: '', parents: [], refs: [] }] }
  p.sources = [s]
  toMap(p, s, ['a'], true, true)
  removeStep(p, p.nodes[0].id)
  assert.equal(toMap(p, s, ['a'], true, true).count, 0)
  assert.equal(toMap(p, s, ['a']).count, 1)
  assert.deepEqual(s.excluded, [])
  unlink(p, s.id)
  assert(!JSON.stringify(p).includes('src/a'))
})
test('Project copy retains deliberate card placement and rejects invalid imported coordinates', () => {
  const p = sample(x => x)
  p.view.positions[p.nodes[0].id] = { x: 91, y: 42, irrelevant: 'secret-marker' }
  const data = portable(p)
  assert(!JSON.stringify(data).includes('secret-marker'))
  const copy = restore(data)
  assert.deepEqual(copy.view.positions[copy.nodes[0].id], { x: 91, y: 42 })
  assert.equal(p.nodes[0].updated, copy.nodes[0].updated)
  assert.throws(() => restore({ ...data, positions: [[p.nodes[0].id, Infinity, 1]] }))
  assert.throws(() => restore({ ...data, positions: [['__proto__', 1, 2]] }))
  assert.doesNotThrow(() => restore({ ...data, positions: undefined }))
})
test('Structured feed fields belong to the user after editing', () => {
  const p = project('P'),
    s = {
      id: 'feed',
      group: 'Main',
      items: [
        {
          key: 'k',
          title: 'x'.repeat(199) + '🌿',
          text: 'x'.repeat(379) + '🌿',
          parents: [],
          refs: [],
          details: { kind: 'proof', body: '$$x+y$$', data: 'a = 1', next: 'Run', result: 'Three' }
        }
      ]
    }
  toMap(p, s, ['k'])
  const n = p.nodes[0]
  assert.equal(n.kind, 'proof')
  assert.equal(n.status, 'inbox')
  assert.equal(n.body, '$$x+y$$')
  assert.equal(n.result, 'Three')
  assert.equal(n.data, 'a = 1')
  assert.equal(n.next, 'Run')
  assert(!/[\uD800-\uDFFF]/.test(n.title + n.summary))
  s.items[0].details.result = 'Four'
  toMap(p, s, ['k'])
  assert.equal(n.result, 'Four')
  n.auto = false
  n.result = 'Edited by owner'
  toMap(p, s, ['k'])
  assert.equal(n.result, 'Edited by owner')
})
test('Capacity guard measures UTF-8 and never mutates a live project', () => {
  const p = project('A'),
    s = { projects: [p] },
    changed = { ...p, name: '小'.repeat(12) }
  const bytes = checkCapacity(s, p, changed)
  assert.equal(bytes, Buffer.byteLength(JSON.stringify({ projects: [changed] })))
  assert.throws(() => checkCapacity(s, p, changed, bytes - 1), /size/)
  assert.throws(() => checkCapacity(s, null, changed, bytes), /size/)
  assert.equal(s.projects[0].name, 'A')
})
