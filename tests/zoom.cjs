// Exercise real app controls and local template imports, then sweep long-card layouts.
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')
const { chromium } = require('playwright')
const ui = path.resolve('ui'),
  templates = path.resolve('examples/templates')
async function run() {
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--disable-background-networking', '--no-first-run']
  })
  try {
    const page = await browser.newPage({ locale: 'zh-CN', viewport: { width: 1440, height: 900 } })
    const issues = []
    page.setDefaultTimeout(8000)
    page.on('pageerror', e => issues.push(e.message))
    await page.route('**/*', r => {
      const u = new URL(r.request().url()),
        file = path.resolve(ui, '.' + u.pathname)
      if (u.hostname !== 'routes.local' || !file.startsWith(ui + path.sep) || !fs.existsSync(file))
        return r.abort()
      return r.fulfill({ path: file })
    })
    const action = (a, k) =>
      page
        .locator('[data-act="' + a + '"]' + (k === undefined ? '' : '[data-id="' + k + '"]'))
        .first()
        .click()
    const preset = async i => {
      await action('zoomLevels')
      await action('zoomPreset', i)
    }
    await page.goto('http://routes.local/index.html')
    await page.waitForSelector('body[data-ready=true]')
    await action('demo')
    const selected = () => page.locator('.node.picked')
    const selection = await selected().getAttribute('data-id')
    const levels = [72, 100, 139, 194, 229]
    for (const i of [0, 1, 2, 3, 4, 2, 1, 0]) {
      await preset(i)
      assert.equal(await page.locator('.pct').innerText(), levels[i] + '%')
      assert.equal(await selected().getAttribute('data-id'), selection)
      assert.equal(await selected().locator('.sub:visible').count(), Number(i >= 1))
      assert.equal(await selected().locator('.finding:visible').count(), Number(i >= 2))
      assert.equal(await selected().locator('.nextAction:visible').count(), Number(i >= 3))
      assert.equal(await selected().locator('.samplePair:visible').count(), [0, 0, 0, 2, 6][i])
      if (i === 4) {
        const readings = await selected().locator('.samplePair b').allInnerTexts()
        assert.deepEqual(readings, ['5.0 °C', '5.5 °C', '5.9 °C', '6.1 °C', '6.2 °C', '6.5 °C'])
        await action('tab', 'evidence')
        assert.equal(await page.locator('.pct').innerText(), '229%')
        assert.equal(await page.locator('.inspector .dataTable tr').count(), 6)
        assert.equal(await page.locator('.inspector .spark circle').count(), 6)
        assert.equal(await page.locator('.inspector .katex-display').count(), 1)
      }
    }
    await action('zoomReset')
    for (let i = 0; i < 6; i++) await action('zoomIn')
    assert.equal(await page.locator('.pct').innerText(), '250%')
    await page.locator('.paper').evaluate(el =>
      el.dispatchEvent(
        new WheelEvent('wheel', {
          ctrlKey: true,
          clientX: 475,
          clientY: 325,
          deltaY: 30,
          bubbles: true,
          cancelable: true
        })
      )
    )
    assert.equal(await page.locator('.paper').getAttribute('data-tier'), '3')
    await action('zoomOut')
    assert(+(await page.locator('.pct').innerText()).slice(0, -1) < 175)
    console.log(
      'Five presets and reverse, zoom controls, wheel, tab continuity, six readings and graph labels OK'
    )
    const files = fs
      .readdirSync(templates)
      .filter(s => s.endsWith('.json'))
      .sort()
    for (const name of files) {
      const file = path.join(templates, name),
        obj = JSON.parse(fs.readFileSync(file, 'utf8'))
      await action('projects')
      const choose = page.waitForEvent('filechooser')
      await action('import')
      await (await choose).setFiles(file)
      await page.locator('.dialog [type=submit]').click()
      assert.equal(await page.locator('.node').count(), obj.nodes.length)
      assert.equal(
        await page.locator('.world>svg>path:not([stroke-dasharray])').count(),
        obj.nodes.reduce((v, n) => v + n.parents.length, 0)
      )
      assert.equal(await page.locator('.inspector h2').innerText(), obj.nodes[0].title)
      for (const i of [0, 1, 2, 3, 4]) {
        await preset(i)
        const bad = await page
          .locator('.node')
          .evaluateAll(xs =>
            xs
              .filter(el => el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)
              .map(e => e.title)
          )
        assert.deepEqual(bad, [], name + ' tier ' + i)
      }
      if (name === 'least-squares-proof.json') {
        await action('tab', 'evidence')
        assert.equal(await page.locator('.inspector .katex-display').count(), 4)
        await page.evaluate(() => document.fonts.ready)
        assert.equal(await page.locator('.picked .formulaSample .katex-display:visible').count(), 1)
        assert(
          await page
            .locator('.inspector .katex-display')
            .evaluateAll(xs => xs.every(x => x.scrollWidth <= x.clientWidth + 1))
        )
      }
      if (name === 'paired-experiment.json') {
        const get = id =>
          obj.nodes
            .find(n => n.id === id)
            .data.split('\n')
            .map(line => parseFloat(line.split('=')[1]))
        const d = get('delta'),
          sun = get('sun'),
          shade = get('shade')
        assert.equal(d.length, 6)
        d.forEach((x, i) => assert(Math.abs(x - (sun[i] - shade[i])) < 1e-9))
        assert.equal((d.reduce((v, x) => v + x, 0) / d.length).toFixed(2), '5.87')
        assert(obj.nodes[0].result.includes('5.87'))
      }
      await action('scope', 'branch')
      await action('scope', 'direction')
      assert.equal(await page.locator('[data-act="group"]').inputValue(), obj.nodes[0].group)
      assert.equal(await page.locator('.inspector h2').innerText(), obj.nodes[0].title)
      assert.equal(
        await page.locator('.node').count(),
        obj.nodes.filter(n => n.group === obj.nodes[0].group).length
      )
      await action('scope', 'project')
      console.log('Imported', name, obj.nodes.length, 'steps · branch → direction kept selection')
    }
    const report = await page.evaluate(async () => {
      const { mountGraph } = await import('./graph.js'),
        { step, project, init } = await import('./core.js'),
        { language } = await import('./common.js')
      const bar = document.querySelector('.mapBody'),
        html = bar.innerHTML
      let cases = 0,
        checks = 0,
        failures = []
      for (const lang of ['zh', 'en']) {
        language(lang)
        for (const font of [13, 14, 15, 16, 17, 18]) {
          document.documentElement.style.setProperty('--font', font + 'px')
          const p = project('Long'),
            prefs = { ...init(lang).prefs, font }
          const n = step(
            (lang === 'zh' ? '严谨表达与四舍五入' : 'Clarity and precision ').repeat(6),
            '超长方向名称'.repeat(10),
            {
              kind: 'proof',
              fav: true,
              status: 'doing',
              summary: '试验和对照'.repeat(45),
              result: '长摘要 abc '.repeat(23),
              next: '长原文'.repeat(66),
              body: '内容'.repeat(45),
              data: Array(8).fill('超长单位与变量名称列 = 33 次合并测量超长单位').join('\n')
            }
          )
          const rows = [
            n,
            { ...n, id: 'b', data: '' },
            { ...n, id: 'c', data: '', title: 'A', summary: '短摘要' },
            { ...n, id: 'd', next: '', result: '' }
          ]
          rows.forEach((n, i) => (p.view.positions[n.id] = { x: i * 272, y: 10 }))
          p.nodes = rows
          p.view.node = n.id
          bar.innerHTML = html
          const graph = mountGraph(p, rows, prefs, null, () => {})
          for (let percent = 50; percent <= 250; percent++) {
            graph.zoom(percent / (100 * graph.camera().z))
            const elements = [...bar.querySelectorAll('.node')]
            cases++
            for (const el of elements) {
              checks++
              if (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)
                failures.push([lang, font, percent, el.dataset.id])
            }
          }
        }
      }
      return { cases, checks, failed: failures.length, example: failures.slice(0, 8) }
    })
    console.log('Layout · 2 languages × 6 fonts × 201 zooms × 4 stress cards', JSON.stringify(report))
    assert.equal(report.cases, 2412)
    assert.equal(report.checks, 9648)
    assert.equal(report.failed, 0)
    assert.deepEqual(issues, [])
  } finally {
    await browser.close()
  }
}
run().catch(e => {
  console.error(e)
  process.exitCode = 1
})
