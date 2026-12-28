const { chromium } = require('playwright')
const fs = require('fs'),
  assert = require('node:assert/strict'),
  path = require('path')
const issues = [],
  out = process.env.RR_SCREEN
async function run() {
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--disable-background-networking', '--no-first-run']
  })
  try {
    const pg = await browser.newPage({
      locale: 'zh-CN',
      viewport: { width: 1410, height: 866 },
      deviceScaleFactor: 1
    })
    pg.setDefaultTimeout(4500)
    pg.on('pageerror', e => {
      issues.push(e.message)
      console.error(e)
    })
    pg.on('console', m => {
      if (['warning', 'error'].includes(m.type())) {
        issues.push(m.text())
        console.warn(m.text().slice(0, 250))
      }
    })
    const base = path.resolve('ui')
    await pg.route('**/*', r => {
      const u = new URL(r.request().url())
      if (u.hostname !== 'routes.local') return r.abort()
      const file = path.resolve(base, '.' + u.pathname)
      if (!file.startsWith(base + path.sep) || !fs.existsSync(file))
        return r.fulfill({ status: 404, body: '' })
      return r.fulfill({ path: file })
    })
    const btn = (a, id) =>
      pg.locator('[data-act="' + a + '"]' + (id != null ? '[data-id="' + id + '"]' : '')).first()
    const click = (...args) => btn(...args).click()
    const snap = async n => {
      if (out) {
        await pg.evaluate(() => document.fonts.ready)
        await pg.screenshot({ path: path.join(out, n + '.png') })
      }
    }
    const check = async () => {
      assert.equal(await pg.locator('#app').evaluate(e => e.scrollWidth <= innerWidth + 1), true)
      assert.equal(
        await pg
          .locator('.node')
          .evaluateAll(list =>
            list.some(x => x.scrollHeight > x.clientHeight + 1 || x.scrollWidth > x.clientWidth + 1)
          ),
        false
      )
    }
    await pg.goto('http://routes.local/index.html')
    await pg.waitForSelector('body[data-ready=true]')
    await snap('welcome')
    await click('demo')
    await snap('map')
    await check()
    assert.equal(await pg.locator('.node').count(), 7)
    await click('fit')
    await snap('fit')
    for (const f of ['svg', 'png', 'pdf', 'pptx']) {
      await click('mapMore')
      await click('export')
      await pg.selectOption('[name="format"]', f)
      const wait = pg.waitForEvent('download', { timeout: 9000 })
      await pg.click('.dialog [type=submit]')
      const dl = await wait
      const bytes = fs.readFileSync(await dl.path())
      assert.equal(
        bytes.subarray(0, 2).toString('hex'),
        { svg: '3c73', png: '8950', pptx: '504b', pdf: '2550' }[f]
      )
      if (out) fs.writeFileSync(path.join(out, 'export.' + f), bytes)
      console.log('Export', f, bytes.length)
    }
    await pg.waitForFunction(() => !document.querySelector('#toast').textContent)
    await click('tab', 'evidence')
    await snap('evidence')
    assert(await pg.locator('.katex').count())
    await click('go', 'plugins')
    await snap('plugins')
    await click('managePlugins')
    await pg.uncheck('input[name="provider"][value="notion"]')
    await snap('choose-plugins')
    await pg.click('.dialog [type=submit]')
    assert.equal(await pg.locator('[data-act="connect"][data-id="notion"]').count(), 0)
    await click('managePlugins')
    await pg.check('input[name="provider"][value="notion"]')
    await pg.click('.dialog [type=submit]')
    assert.equal(await pg.locator('[data-act="connect"][data-id="notion"]').count(), 1)
    await click('go', 'home')
    await snap('home')
    await click('go', 'map')
    await click('scope', 'direction')
    assert.equal(await pg.locator('.node').count(), 2)
    await click('scope', 'project')
    await click('nextStep')
    await pg.fill('[name=title]', '检查新一步 <i> & 数据')
    await pg.click('.dialog [type=submit]')
    assert.equal(await pg.locator('.node').count(), 8)
    assert.equal(await pg.locator('.inspector h2').textContent(), '检查新一步 <i> & 数据')
    await click('editStep')
    await pg.fill('[name=summary]', '补充证据')
    await pg.click('.dialog [type=submit]')
    await click('go', 'tasks')
    await click('taskNew')
    await pg.fill('[name=title]', '离线测试')
    await pg.click('.dialog [type=submit]')
    assert.equal(await pg.locator('[data-task]').count(), 2)
    await click('go', 'settings')
    await pg.selectOption('[data-pref=lang]', 'en')
    await pg.selectOption('[data-pref=theme]', 'dark')
    await click('go', 'map')
    await check()
    await pg.setViewportSize({ width: 920, height: 636 })
    await snap('compact')
    await pg.reload()
    await pg.waitForSelector('body[data-ready=true]')
    assert.equal(await pg.locator('.node').count(), 8)
    console.log('UI OK', issues.length, 'issues')
    assert.equal(issues.length, 0)
  } finally {
    await browser.close()
  }
}
run().catch(e => {
  console.error(e)
  process.exitCode = 1
})
