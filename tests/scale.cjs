// Large synthetic maps, a narrow window and automatic vs manual placement.
const { chromium } = require('playwright')
const { pathToFileURL } = require('node:url')
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const main = async () => {
  const { init, project, step, dag, portable, restore } = await import(
    pathToFileURL(path.resolve('ui/core.js'))
  )
  const browser = await chromium.launch({
    headless: true,
    channel: 'chrome',
    args: ['--disable-background-networking', '--no-first-run']
  })
  try {
    const pg = await browser.newPage({ locale: 'zh-CN', viewport: { width: 1380, height: 880 } })
    pg.setDefaultTimeout(15000)
    const base = path.resolve('ui'),
      issues = []
    pg.on('pageerror', e => issues.push(e.message))
    await pg.route('**/*', r => {
      const u = new URL(r.request().url()),
        file = path.resolve(base, '.' + u.pathname)
      if (u.hostname !== 'routes.local' || !file.startsWith(base + path.sep) || !fs.existsSync(file))
        return r.abort()
      return r.fulfill({ path: file })
    })
    const s = init('zh'),
      p = project('合成测试 · 传感器记录', '', 'A')
    p.groups = ['A', 'B', 'C', 'D']
    for (let i = 0; i < 2000; i++) {
      const parent = i >= 4 ? [p.nodes[i - 4].id] : []
      if (i === 90) parent.push(p.nodes[89].id)
      p.nodes.push(
        step('第 ' + (i + 1) + ' 次观测与核对', p.groups[i % 4], {
          parents: parent,
          summary: '对照参考值，核对采样时间并记录变化。',
          status: i === 91 ? 'doing' : 'planned',
          refs: i > 101 && i % 20 === 1 ? [p.nodes[i - 101].id] : []
        })
      )
    }
    assert(dag(p.nodes))
    assert.equal(restore(portable(p)).nodes.length, 2000)
    p.view.node = p.nodes[91].id
    p.view.group = 'D'
    s.projects = [p]
    s.current = p.id
    s.page = 'map'
    await pg.addInitScript(s => localStorage.setItem('rr-preview-only-v1', JSON.stringify(s)), s)
    await pg.goto('http://routes.local/index.html')
    await pg.waitForSelector('body[data-ready=true]')
    const act = (a, id) =>
      pg
        .locator('button[data-act="' + a + '"]' + (id ? '[data-id="' + id + '"]' : ''))
        .first()
        .click()
    const count = () => pg.locator('.node').count()
    const settle = () =>
      pg.evaluate(
        () =>
          new Promise(r =>
            requestAnimationFrame(() => requestAnimationFrame(() => r(performance.now())))
          )
      )
    const load = await settle()
    assert.equal(await count(), 2000)
    assert.equal(await pg.locator('.world>svg>path:not([stroke-dasharray])').count(), 1997)
    assert.equal(await pg.locator('.world>svg>path[stroke-dasharray]').count(), 94)
    assert.equal(await pg.locator('.inspector h2').textContent(), p.nodes[91].title)
    await act('fit')
    assert.notEqual(await pg.locator('.pct').textContent(), '0%')
    await act('locate')
    await act('scope', 'branch')
    assert.equal(await count(), 500)
    await act('scope', 'direction')
    assert.equal(await count(), 500)
    await act('scope', 'project')
    await act('filter')
    await act('onlyStatus', 'doing')
    assert.equal(await count(), 1)
    await act('unfilter')
    assert.equal(await count(), 2000)
    await pg.setViewportSize({ width: 860, height: 600 })
    await settle()
    assert.equal(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true)
    const wide = await pg.evaluate(async () => {
      const { layout } = await import('./graph.js')
      const rows = Array.from({ length: 25 }, (_, i) => ({ id: 'k' + i, parents: [], refs: [] }))
      const l = layout(rows, 14, { k0: { x: 330, y: 36 } })
      const points = [...l.positions.values()]
      return points.some((a, i) =>
        points.slice(i + 1).some(b => Math.abs(a.x - b.x) < l.w && Math.abs(a.y - b.y) < l.h)
      )
    })
    assert(!wide)
    assert.deepEqual(issues, [])
    console.log(
      'Scale OK · 2,000 steps · 1,997 dependencies · 94 references · 500-step branch · 860×600 · first view ' +
        Math.round(load) +
        ' ms'
    )
  } finally {
    await browser.close()
  }
}
main().catch(e => {
  console.error(e)
  process.exitCode = 1
})
