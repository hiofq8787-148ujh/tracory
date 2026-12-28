// The IPC mock exercises real DOM actions. Remote parsing and disk grants are covered in Rust.
const { chromium } = require('playwright')
const fs = require('fs'),
  assert = require('node:assert/strict'),
  path = require('path')
async function run() {
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--disable-background-networking', '--no-first-run']
  })
  try {
    const pg = await browser.newPage({ locale: 'zh-CN', viewport: { width: 1380, height: 850 } })
    const issues = []
    pg.setDefaultTimeout(5000)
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
      const u = new URL(r.request().url()),
        file = path.resolve(base, '.' + u.pathname)
      if (u.hostname !== 'routes.local' || !file.startsWith(base + path.sep) || !fs.existsSync(file))
        return r.abort()
      return r.fulfill({ path: file })
    })
    await pg.addInitScript(() => {
      let counter = 0
      function batch() {
        return {
          info: 'main',
          partial: false,
          items: ['A', 'B'].map((x, i) => ({
            title: x + ' <test> ',
            date: '2026-05-20T12:30:00Z',
            key: x,
            kind: 'note',
            text: 'Sample ' + (i ? window.revision || 'v1' : 'v1') + ' <script>alert(1)</script>',
            parents: i ? ['A'] : [],
            refs: [],
            url: ''
          }))
        }
      }
      window.__TAURI__ = {
        event: {
          listen: async (key, cb) => {
            if (key === 'rr-close') window.tryToClose = cb
          }
        },
        core: {
          invoke: async (key, args = {}) => {
            switch (key) {
              case 'load_workspace':
                return { data: localStorage.getItem('workspace') }
              case 'save_workspace':
                if (window.noSpace) throw 'storage'
                localStorage.setItem('workspace', args.data)
                return
              case 'finish_close':
                window.didClose = true
                return
              case 'native_ready':
                return
              case 'disconnect':
                ;(window.revoked ||= []).push(args.id)
                return
              case 'connect':
                return { id: 'source-' + ++counter, label: args.request.kind, batch: batch() }
              case 'sync_source':
              case 'authorize':
                ;(window.refreshIds ||= []).push(args.id)
                if (window.fail) throw 'auth'
                return batch()
              case 'export_file':
                window.exported = args.payload
                return true
              case 'import_project':
                return window.exported
              default:
                throw Error('Unexpected call ' + key)
            }
          }
        }
      }
    })
    const btn = (a, id) =>
      pg.locator('button[data-act="' + a + '"]' + (id != null ? '[data-id="' + id + '"]' : '')).first()
    const click = (...args) => btn(...args).click()
    const submit = () => pg.locator('form button[type=submit]').click()
    const snapshot = () => pg.evaluate(() => JSON.parse(localStorage.workspace))
    const pr = async () => (await snapshot()).projects[0]
    await pg.goto('http://routes.local/index.html')
    await click('connect', 'github')
    await pg.fill('input[name=name]', 'First test')
    await submit()
    await pg.fill('[name=target]', 'owner/repository')
    await pg.fill('[name=secret]', 'mock-secret-test')
    await submit()
    await pg.waitForSelector('.sourceRow')
    assert.equal((await pr()).nodes.length, 0)
    assert(!JSON.stringify(await snapshot()).includes('mock-secret-test'))
    await click('pickMany')
    await click('mapPick')
    await submit()
    assert.equal((await pr()).nodes.length, 2)
    assert.equal(await pg.locator('.node').count(), 2)
    await click('editStep')
    await pg.fill('[name=title]', 'Custom')
    await submit()
    await click('go', 'plugins')
    await click('configure')
    await pg.check('input[name=mirror]')
    await submit()
    await pg.evaluate(() => (window.revision = 'v2'))
    await click('sync')
    assert.equal((await pr()).nodes[0].title, 'Custom')
    assert.match((await pr()).nodes[1].summary, /v2/)
    await pg.evaluate(() => (window.fail = true))
    await click('sync')
    await pg.waitForSelector('.tip.error')
    assert.equal((await pr()).sources[0].error, 'auth')
    assert.match((await pr()).sources[0].items[1].text, /v2/)
    await pg.evaluate(() => (window.fail = false))
    await click('auth')
    await submit()
    await click('pause')
    assert(!(await pr()).sources[0].enabled)
    await click('pause')
    assert((await pr()).sources[0].enabled)
    await click('sourceItems')
    await click('item')
    assert.equal(await pg.locator('.reading script').count(), 0)
    await click('close')
    for (const k of ['obsidian', 'notion', 'git', 'feed']) {
      await click('go', 'plugins')
      await click('connect', k)
      if (k === 'notion') {
        await pg.fill('[name=target]', 'a'.repeat(32))
        await pg.fill('[name=secret]', 'sample-secret')
      }
      await submit()
      await pg.waitForSelector('#libSearch')
    }
    const sources = await pr()
    assert.equal(sources.sources.length, 5)
    assert(!JSON.stringify(sources).includes('sample-secret'))
    await click('go', 'plugins')
    await click('managePlugins')
    await pg.uncheck('[name=provider][value=github]')
    await submit()
    assert.deepEqual((await snapshot()).prefs.disabledPlugins, ['github'])
    assert.equal(await btn('sync', 'source-1').isDisabled(), true)
    assert.equal(await btn('connect', 'github').count(), 0)
    await pg.evaluate(() => (window.refreshIds = []))
    await click('syncAll')
    await pg.waitForFunction(() => window.refreshIds.length >= 4)
    assert.deepEqual(await pg.evaluate(() => window.refreshIds), [
      'source-2',
      'source-3',
      'source-4',
      'source-5'
    ])
    assert.equal((await pr()).sources[0].items.length, 2)
    await click('disconnect', 'source-1')
    await submit()
    assert.equal((await pr()).sources.length, 4)
    assert.equal((await pr()).nodes.length, 2)
    assert(!(await pr()).nodes[0].sources.length)
    await click('more')
    await click('share')
    await submit()
    const data = await pg.evaluate(() => window.exported)
    assert(!data.includes('source-') && !data.includes('sample-secret'))
    await click('more')
    await click('import')
    await submit()
    assert.equal((await snapshot()).projects.length, 2)
    assert.equal((await snapshot()).projects[1].sources.length, 0)
    await click('go', 'plugins')
    await click('pluginHelp')
    await submit()
    await pg.waitForSelector('form[role=dialog]', { state: 'detached' })
    assert.equal(JSON.parse(await pg.evaluate(() => window.exported)).format, 'research-routes.feed/v1')
    assert.equal(
      JSON.parse(await pg.evaluate(() => window.exported)).items[1].details.kind,
      'experiment'
    )
    await pg.evaluate(() => (window.noSpace = true))
    await click('connect', 'feed')
    await submit()
    await pg.waitForFunction(() => window.revoked.includes('source-6'))
    assert.equal((await snapshot()).projects[1].sources.length, 0)
    await pg.keyboard.press('Escape')
    await click('go', 'map')
    await pg.evaluate(() => window.tryToClose())
    await pg.waitForSelector('form[role=dialog]')
    assert.equal(await pg.evaluate(() => !!window.didClose), false)
    assert.match(await pg.textContent('#dialogTitle'), /未保存/)
    await pg.keyboard.press('Escape')
    await click('more')
    await click('share')
    await submit()
    await pg.waitForSelector('form[role=dialog]', { state: 'detached' })
    assert.equal(JSON.parse(await pg.evaluate(() => window.exported)).format, 'research-routes/1')
    await pg.evaluate(() => (window.noSpace = false))
    await pg.evaluate(() => window.tryToClose())
    assert.equal(await pg.evaluate(() => window.didClose), true)
    assert.equal(issues.length, 0)
    console.log(
      'Plugin flow OK: 5 kinds, sync, pause, error, reauthorize, unlink, export, isolation and safe exit after save failure.'
    )
  } finally {
    await browser.close()
  }
}
run().catch(e => {
  console.error(e)
  process.exitCode = 1
})
