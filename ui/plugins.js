import {
  $,
  $$,
  t,
  esc,
  ib,
  btn,
  icon,
  when,
  page,
  empty,
  field,
  select,
  check,
  tip,
  translatedError,
  toast,
  reading
} from './common.js'
import {
  pluginTypes,
  lookup,
  record,
  toMap,
  unlink,
  takeSnapshot,
  unique,
  checkCapacity
} from './core.js'
import { invoke, flushed, desktop } from './bridge.js'
import { table } from './inspect.js'
import { dialog, ask, opened, close } from './dialog.js'

let ctx,
  timer,
  selectSource = '',
  query = '',
  picked = new Set(),
  lastProject = '',
  pendingRefresh = false
const syncing = new Set()
export function setup(api) {
  ctx = api
}
export const syncInProgress = p => p.sources.some(s => syncing.has(s.id))
const letters = kind =>
  ({
    github: [
      'GitHub',
      'github',
      t(
        '按仓库和分支读取提交。可连接公开或私有仓库。',
        'Read commits from a specific public or private branch.'
      )
    ],
    obsidian: [
      'Obsidian',
      'layers',
      t(
        '选择本地笔记库，读取 Markdown 笔记和双链。',
        'Choose a local vault to read Markdown files and wiki links.'
      )
    ],
    git: [
      t('本地 Git', 'Local Git'),
      'git-branch',
      t(
        '读取本地仓库的当前分支、提交说明和父提交。',
        'Read the current branch, commit messages and parents.'
      )
    ],
    notion: [
      'Notion',
      'notebook-text',
      t(
        '连接已授权的页面，读取正文、子页面和待办。',
        'Read a shared page, its content, subpages and tasks.'
      )
    ],
    feed: [
      t('自定义插件', 'Custom plugin'),
      'file-json',
      t('读取第三方工具生成的本地 JSON 文件。', 'Read a local JSON feed produced by another tool.')
    ]
  })[kind]
function tile(k, small = false) {
  return `<span class="tile ${k} ${small ? 'small' : ''}">${icon(letters(k)[1], small ? 16 : 21)}</span>`
}
const available = k => !(ctx.state().prefs.disabledPlugins || []).includes(k)
const active = s => s.enabled && available(s.kind)
function choosePlugins() {
  const prefs = ctx.state().prefs
  const total = k =>
    ctx.state().projects.reduce((sum, p) => sum + p.sources.filter(s => s.kind === k).length, 0)
  dialog({
    title: t('选择插件', 'Choose plugins'),
    submit: t('保存', 'Save'),
    content: `<div class="stack">
 <p>${t('只保留你想用的插件。关闭某类插件会暂停它在这台电脑上所有项目中的读取，已保存的资料仍可查看。', 'Choose which plugins to use. Turning one off stops reads across all local projects and keeps previously saved items available.')}</p>
 <div>${pluginTypes
   .map(k => {
     const [title, , desc] = letters(k)
     return `<label class="lineitem providerSwitch">${tile(k)}<span class="copy"><strong>${title}</strong><small>${desc}${total(k) ? ' · ' + total(k) + t(' 个连接', ' connections') : ''}</small></span>
 <input type="checkbox" name="provider" value="${k}" ${available(k) ? 'checked' : ''} aria-label="${title}"></label>`
   })
   .join('')}</div>
 ${tip(t('新连接需要你选择文件或授权。重新开启后，已有的连接会按原设置同步。断开连接可移除凭据。', 'New sources need your permission. Re-enabling resumes existing schedules. Disconnect a source to remove its credentials.'), 'shield-check')}</div>`,
    apply: data => {
      const selected = new Set(data.getAll('provider'))
      prefs.disabledPlugins = pluginTypes.filter(k => !selected.has(k))
      ctx.repaint({ scroll: true })
      schedule()
    }
  })
}
export function pluginCards(start = false) {
  const choices = pluginTypes.filter(available).slice(0, start ? 4 : pluginTypes.length)
  if (!choices.length)
    return `<div class="box spread"><p>${t('所有插件都已关闭。你仍可以使用本机项目。', 'All plugins are off. Local projects are still available.')}</p>${btn('managePlugins', 'puzzle', t('选择插件', 'Choose plugins'), 'border')}</div>`
  return `<div class="cards plug">${choices
    .map(k => {
      const [name, , desc] = letters(k)
      return `<button class="box" data-act="connect" data-id="${k}"><header class="spread"><span class="plugTitle">${tile(k)}${name}</span>${icon(start ? 'chevron-right' : 'plus', 18, 'dim')}</header><p>${desc}</p></button>`
    })
    .join('')}</div>`
}
export function syncLabel(p) {
  if (!p.sources.some(active)) return ''
  const running = p.sources.some(s => syncing.has(s.id)),
    bad = p.sources.filter(s => active(s) && s.error).length
  return `<button class="syncText ${bad ? 'warn' : ''}" data-act="syncAll" title="${t('同步本项目', 'Sync project')}" ${running ? 'disabled' : ''}>${icon(running ? 'refresh-cw' : bad ? 'circle-alert' : 'refresh-cw', 15, running ? 'spin' : '')}<span>${running ? t('同步中', 'Syncing') : bad ? t('重试同步', 'Retry') : t('同步', 'Sync')}</span></button>`
}
function summary(s) {
  const c = s.change
  return [
    s.group,
    `${s.items.length} ${t('条', 'items')}`,
    s.last ? when(s.last) : '',
    c ? `${t('新增', 'Added')} ${c.add} · ${t('更新', 'Updated')} ${c.edit}` : '',
    c?.missing ? `${c.missing} ${t('条移出范围', 'outside range')}` : ''
  ]
    .filter(Boolean)
    .map(esc)
    .join(' · ')
}
function sourceCard(s) {
  const run = syncing.has(s.id),
    off = !available(s.kind)
  return `<article class="box stack">
 <header class="spread"><div class="row grow">${tile(s.kind)}<div class="stack s grow"><strong class="cut" title="${esc(s.label)}">${esc(s.label)}</strong><small class="cut">${letters(s.kind)[0]} · ${s.mirror ? t('自动加入路线', 'Auto-add to map') : t('只入资料库', 'Sources only')}</small></div></div>
 <span class="tag ${active(s) ? (s.error ? 'warn' : 'good') : ''}">${off ? t('插件已关闭', 'Plugin off') : run ? t('同步中', 'Syncing') : !s.enabled ? t('已暂停', 'Paused') : s.error ? t('需处理', 'Check') : t('已连接', 'Connected')}</span></header>
 <div><p>${summary(s)}</p>${s.info ? `<small class="selectable">${esc(s.info)}</small>` : ''}</div>
 ${!off && s.error ? tip(translatedError(s.error), 'circle-alert', 'error') : ''}
 ${s.mapWarning ? tip(s.mapWarning === 'cycle' ? t('这些资料含循环依赖。已保留资料，跳过本批前置连线。', 'Cyclic links were skipped. Source data is still available.') : t('已暂停自动加入路线。请从资料中分批选择，或新建一个项目。', 'Auto-add is paused. Pick fewer items or start a new project.'), 'circle-alert', 'error') : ''}${s.partial ? tip(t('仅显示能读取的最近一批资料。部分项目被跳过或超出读取上限。', 'Some items were skipped or outside the size and count limits.'), 'circle-alert') : ''}
 <div class="row wrap">
 ${btn('sourceItems', 'library', t('查看资料', 'View items'), 'border small', s.id)}
 ${btn('sync', 'refresh-cw', t('立即同步', 'Sync'), 'border small', s.id, run || !active(s) ? 'disabled' : '')}
 ${btn('pause', s.enabled ? 'pause' : 'play', s.enabled ? t('暂停', 'Pause') : t('启用', 'Resume'), 'small', s.id, run || off ? 'disabled' : '')}
 ${btn('configure', 'sliders-horizontal', t('选项', 'Options'), 'small', s.id, run || off ? 'disabled' : '')}
 ${['notion', 'github'].includes(s.kind) ? btn('auth', 'key-round', t('重新授权', 'Authorize'), 'small', s.id, run || off ? 'disabled' : '') : ''}
 <span class="grow"></span>${btn('disconnect', 'unlink', t('断开', 'Disconnect'), 'small red', s.id, run ? 'disabled' : '')}</div></article>`
}
export function pageFor(p) {
  return page(
    t('插件', 'Plugins'),
    p
      ? t(
          '插件只对当前项目生效。你可以连接多个来源，分别暂停或断开。',
          'Connections belong to this project only. Pause or remove them independently.'
        )
      : t('选择一个来源，先为它创建项目。', 'Choose a source and create its first project.'),
    `${p?.sources.length ? `<div class="stack">${p.sources.map(sourceCard).join('')}</div>` : ''}
 <div class="spread sectionHead"><h3>${t('添加来源', 'Add a source')}</h3>${btn('pluginHelp', 'code', t('插件接口', 'Plugin API'), 'link')}</div>
 ${pluginCards()}<div style="margin-top:20px">${tip(t('只读访问，不向仓库、页面或笔记库回写。不会自动查找你的账号。', 'Read-only. No changes to repositories, pages or vaults. No automatic account discovery.'), 'shield-check')}</div>`,
    btn('managePlugins', 'sliders-horizontal', t('选择插件', 'Choose plugins'), 'border')
  )
}
const mode = (yes = false) =>
  check('mirror', t('同步时将新资料自动加入路线图', 'Automatically add new items to the map'), yes)
const authFields =
  k => `${field('secret', k === 'github' ? t('访问令牌 · 公开仓库可以留空', 'Access token · optional for public repositories') : t('Notion 内部集成令牌', 'Notion connection token'), '', (k === 'notion' ? 'required ' : '') + 'autocomplete="new-password" maxlength="512" spellcheck="false"', 'password')}
 ${check('remember', t('用系统凭据库记住令牌', 'Remember token in system credential storage'))}
 ${tip(t('默认仅本次打开有效。令牌不会写入项目或导出文件。', 'By default tokens live only for this session. They are never saved to project or export files.'), 'lock-keyhole')}`
function connect(k) {
  if (!available(k)) return
  const p = ctx.project()
  if (!p) return ctx.newProject(() => connect(k))
  const cloud = k === 'github' || k === 'notion'
  const extra =
    k === 'github'
      ? `${field('target', t('仓库地址或 所有者/仓库', 'Repository URL or owner/repo'), '', 'required autofocus maxlength="360" placeholder="owner/repository"')}
 ${field('branch', t('分支名 · 留空读取默认分支', 'Branch · leave blank for default'), '', 'maxlength="200" placeholder="main"')}
 ${tip(t('读取最近 100 次提交及真实父提交。私有仓库请使用仅授权目标仓库、Contents 只读的细粒度令牌。', 'Reads the last 100 commits and their parents. For private repositories, use a fine-grained token with read-only Contents access to this repository.'), 'github')}`
      : k === 'notion'
        ? `${field('target', t('页面链接或页面 ID', 'Page URL or ID'), '', 'required autofocus maxlength="1600" placeholder="https://www.notion.so/…"')}
 ${tip(t('在 Notion 创建只读内部连接，在需要读取的页面菜单中添加该连接。这里只读页面和首层内容，不遍历整个工作区。', 'Create a read-only internal connection and add it in the page menu. Reads this page and its first-level blocks only.'), 'notebook-text')}`
        : tip(
            k === 'obsidian'
              ? t(
                  '选择含 .md 文件的笔记库。读取最多 500 篇笔记的标题和正文摘要。跳过隐藏目录、附件和符号链接。双链作为引用处理。',
                  'Choose a vault with .md notes. Reads up to 500 titles and excerpts. Skips hidden folders, attachments and symlinks. Wiki links are references.'
                )
              : k === 'git'
                ? t(
                    '请选择包含 .git 的仓库根目录。需安装 Git。只读取 HEAD 所在历史的最近 100 次提交。不会执行拉取或推送。',
                    'Select a root with .git. Git must be installed. Reads up to 100 commits from HEAD without pulling or pushing.'
                  )
                : t(
                    '选择符合 research-routes.feed/v1 的 JSON 文件。只读数据，不执行脚本。可在「插件接口」下载示例。',
                    'Select a research-routes.feed/v1 JSON file. Only data is read. See Plugin API for a sample.'
                  ),
            'folder-open'
          )
  dialog({
    title: t('连接 ', 'Connect ') + letters(k)[0],
    content: `<div class="fields">${extra}${cloud ? authFields(k) : ''}
 ${select(
   'group',
   t('所属方向', 'Direction'),
   p.groups.map(g => [g, g]),
   p.view.group
 )}${mode()}
 <small>${t('默认只同步到资料库，之后可以选择哪些记录进入路线图。', 'By default, select which items become steps after the first sync.')}</small></div>`,
    submit: cloud
      ? t('连接并读取', 'Connect')
      : k === 'feed'
        ? t('选择文件', 'Choose file')
        : t('选择文件夹', 'Choose folder'),
    apply: async (data, form) => {
      const request = {
        kind: k,
        target: (data.get('target') || '').trim(),
        branch: (data.get('branch') || '').trim(),
        secret: (data.get('secret') || '').trim(),
        remember: data.has('remember')
      }
      let reply
      try {
        reply = await invoke('connect', { request })
      } finally {
        request.secret = ''
        if (form.elements.secret) form.elements.secret.value = ''
      }
      if (!reply) return false
      const { id, label, batch } = reply
      const s = {
        id,
        label: k === 'notion' ? batch.info : label,
        kind: k,
        group: data.get('group'),
        enabled: true,
        mirror: data.has('mirror'),
        last: '',
        items: []
      }
      const before = { nodes: p.nodes, groups: p.groups, sources: p.sources, events: [...p.events] }
      try {
        applyBatch(p, s, batch, true)
        record(p, '已连接 · ' + s.label, 'Connected · ' + s.label)
        await ctx.persist()
        await flushed()
      } catch (e) {
        Object.assign(p, before)
        await invoke('disconnect', { id })
        ctx.persist()
        throw e
      }
      resetSelection(p, id)
      ctx.go('library')
      toast(t('已读取 ', 'Loaded ') + s.items.length + t(' 条资料', ' items'))
    }
  })
}
function config(p, s) {
  dialog({
    title: t('插件选项', 'Plugin options'),
    content: `<div class="fields">${field('label', t('显示名称', 'Display name'), s.label, 'required maxlength="250"')}
 ${select(
   'group',
   t('新步骤的方向', 'Direction for new steps'),
   p.groups.map(g => [g, g]),
   s.group
 )}
 ${mode(s.mirror)}${tip(t('启用后，当前资料及以后新增的资料会加入路线。修改过的步骤不会被覆盖。', 'Enabling this adds current and future items. Edited steps are preserved.'))}</div>`,
    submit: t('保存', 'Save'),
    apply: f => {
      const name = f.get('label').trim()
      if (!name) throw Error('required')
      const group = f.get('group')
      let mapWarning = ''
      if (f.has('mirror')) {
        const proposal = { ...p, nodes: p.nodes.map(n => ({ ...n })), groups: [...p.groups] }
        if (
          toMap(
            proposal,
            { ...s, group },
            s.items.map(i => i.key),
            true,
            true
          ).cycles
        )
          mapWarning = 'cycle'
        checkCapacity(ctx.state(), p, proposal)
        p.nodes = proposal.nodes
        p.groups = proposal.groups
      }
      Object.assign(s, { label: name, group, mirror: f.has('mirror'), mapWarning })
      ctx.repaint({ scroll: true })
    }
  })
}
function authorize(p, s) {
  dialog({
    title: t('重新授权', 'Reauthorize') + ' · ' + s.label,
    content: `<div class="fields">${authFields(s.kind)}</div>`,
    submit: t('验证并保存', 'Verify'),
    apply: async (data, form) => {
      let batch
      try {
        batch = await invoke('authorize', {
          id: s.id,
          secret: data.get('secret').trim(),
          remember: data.has('remember')
        })
      } finally {
        form.elements.secret.value = ''
      }
      s.enabled = true
      applyBatch(p, s, batch, true)
      ctx.repaint({ scroll: true })
      toast(t('重新授权成功', 'Reauthorized'))
    }
  })
}
function applyBatch(p, s, batch, manual = false) {
  const staged = { ...s }
  const c = takeSnapshot(staged, batch)
  const known = p.sources.includes(s)
  const proposal = {
    ...p,
    sources: known ? p.sources.map(x => (x === s ? staged : x)) : [...p.sources, staged]
  }
  if (staged.mirror)
    try {
      proposal.nodes = p.nodes.map(n => ({ ...n }))
      proposal.groups = [...p.groups]
      const r = toMap(
        proposal,
        staged,
        staged.items.map(i => i.key),
        true,
        true
      )
      staged.mapWarning = r.cycles ? 'cycle' : ''
    } catch (e) {
      staged.mirror = false
      staged.mapWarning = 'limit'
      toast(translatedError(e), true)
    }
  checkCapacity(ctx.state(), p, proposal)
  Object.assign(s, staged)
  if (!known) p.sources = [...p.sources, s]
  p.nodes = proposal.nodes
  p.groups = proposal.groups
  if (manual || c.add || c.edit || c.missing)
    record(
      p,
      `${s.label} · 新增 ${c.add}，更新 ${c.edit}，移出范围 ${c.missing}`,
      `${s.label} · ${c.add} added, ${c.edit} updated, ${c.missing} outside range`
    )
}
function redraw(p) {
  if (ctx.project() !== p) return
  if (opened() || $('input:focus,textarea:focus,select:focus')) {
    pendingRefresh = true
    return
  }
  pendingRefresh = false
  ctx.render({ keep: true, scroll: true })
}
export async function detach(p, s) {
  if (syncing.has(s.id))
    throw { userText: t('正在同步，请稍后再试。', 'A sync is running. Please try again shortly.') }
  await invoke('disconnect', { id: s.id })
  unlink(p, s.id)
  record(p, '已断开 · ' + s.label, 'Disconnected · ' + s.label)
  if (selectSource === s.id) resetSelection(p)
  await ctx.persist()
  await flushed()
}
async function refresh(p, s, manual = false) {
  if (!active(s) || syncing.has(s.id) || !p.sources.includes(s)) return
  syncing.add(s.id)
  if (manual) redraw(p)
  try {
    const batch = await invoke('sync_source', { id: s.id })
    if (active(s) && p.sources.includes(s)) {
      applyBatch(p, s, batch, manual)
      if (manual) toast(s.label + t(' · 同步完成', ' · Synced'))
    }
  } catch (e) {
    const msg = String(e?.message || e)
    s.error = [
      'auth',
      'missing',
      'network',
      'git',
      'folder',
      'rate',
      'feed',
      'size',
      'keychain',
      'disconnected',
      'offline',
      'address'
    ].includes(msg)
      ? msg
      : 'network'
    if (manual) toast(translatedError(s.error), true)
  } finally {
    syncing.delete(s.id)
    ctx.persist()
    redraw(p)
  }
}
async function refreshMany(p, manual) {
  for (const s of [...p.sources])
    if (active(s) && (manual || ctx.state().prefs.auto)) await refresh(p, s, manual)
}
export function schedule(start = false) {
  clearTimeout(timer)
  if (!desktop || !ctx.state().prefs.auto) return
  const run = async () => {
    if (!ctx.state().prefs.auto) return
    for (const p of [...ctx.state().projects]) {
      if (!ctx.state().prefs.auto) break
      if (p.sources.some(active)) await refreshMany(p, false)
    }
    schedule()
  }
  timer = setTimeout(run, start ? 1600 : ctx.state().prefs.minutes * 60000)
}
document.addEventListener('focusout', () => {
  if (pendingRefresh)
    setTimeout(() => {
      if (!opened()) redraw(ctx.project())
    }, 80)
})
function resetSelection(p, id = '') {
  query = ''
  selectSource = id
  picked.clear()
  lastProject = p.id
}
function matches(p) {
  const term = query.trim().toLowerCase()
  return [...lookup(p)].filter(
    ([, r]) =>
      (!selectSource || selectSource === r.source.id) &&
      (!term ||
        [r.item.key, r.item.title, r.item.text, r.source.label, ...Object.values(r.item.details || {})]
          .join(' ')
          .toLowerCase()
          .includes(term))
  )
}
export function itemRow(k, { item: i, source: s }, attach = false, included = false) {
  return `<button class="lineitem" data-act="${attach ? 'attach' : 'item'}" data-id="${esc(k)}">
 ${tile(s.kind, true)}<span class="copy"><strong class="cut">${esc(i.title)}</strong>
 <small class="cut">${esc(s.label)} · ${when(i.date)}${i.kind === 'commit' ? ' · ' + esc(i.key.slice(0, 8)) : ''}</small></span>${icon(attach ? (included ? 'unlink' : 'link-2') : 'chevron-right', 16)}</button>`
}
function libraryList(p) {
  const rows = matches(p)
  const existing = new Set(p.nodes.flatMap(n => n.sources))
  return `<div class="spread sectionHead"><small>${rows.length} ${t('条资料', 'items')}</small><div class="tools">${btn('pickMany', 'list-checks', t('全选当前结果', 'Select results'), 'small')}${btn('clearPick', 'x', t('清空', 'Clear'), 'small')}${btn('mapPick', 'workflow', t('加入路线', 'Add to map') + ' (' + picked.size + ')', 'primary', '', picked.size ? '' : 'disabled')}</div></div>
 ${rows.length ? rows.map(([k, r]) => `<div class="row sourceRow"><input type="checkbox" data-source-pick="${esc(k)}" aria-label="${esc(r.item.title)}" ${picked.has(k) ? 'checked' : ''}>${itemRow(k, r)}${existing.has(k) ? icon('circle-check', 16, 'ok') : ''}</div>`).join('') : empty('folder-open', t('当前没有匹配的资料', 'No matching items'), t('可以清除筛选，或在插件页查看同步情况。', 'Clear the filter or check sync on the Plugins page.'))}`
}
export function library(p) {
  if (lastProject !== p.id) resetSelection(p)
  if (selectSource && !p.sources.some(s => s.id === selectSource)) resetSelection(p)
  const all = lookup(p)
  picked = new Set([...picked].filter(k => all.has(k)))
  const go = btn('go', 'puzzle', t('管理插件', 'Manage plugins'), 'border', 'plugins')
  const body = p.sources.length
    ? `<div class="row"><select id="sourceFilter" class="compact" aria-label="${t('来源', 'Source')}"><option value="">${t('所有来源', 'All sources')}</option>${p.sources.map(s => `<option value="${s.id}" ${s.id === selectSource ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}</select>
 <input id="libSearch" class="grow" type="search" value="${esc(query)}" placeholder="${t('搜索笔记、提交与正文', 'Search notes and commits')}"></div>
 ${p.sources.some(s => active(s) && s.error) ? tip(t('部分来源读取失败，这里保留了上次成功读取的内容。', 'Some sources could not refresh. The last successful snapshot is shown.'), 'circle-alert') : ''}
 <div id="libRows">${libraryList(p)}</div>`
    : empty(
        'library',
        t('先连接一个来源', 'Connect your first source'),
        t(
          '把笔记或提交选入路线，或将它们保留在资料库中。',
          'Add selected notes and commits to your map or leave them in Sources.'
        ),
        btn('go', 'puzzle', t('选择插件', 'Choose plugins'), 'primary', 'plugins')
      )
  return page(
    t('项目资料', 'Sources'),
    p.name +
      ' · ' +
      t(
        '勾选资料加入路线，也可以在插件中开启自动添加。',
        'Pick source items here, or turn on auto-add in Plugins.'
      ),
    body,
    go
  )
}
function updateRows() {
  if ($('#libRows')) $('#libRows').innerHTML = libraryList(ctx.project())
}
document.addEventListener('input', e => {
  if (e.target.id === 'libSearch') {
    query = e.target.value
    updateRows()
  }
})
document.addEventListener('change', e => {
  if (e.target.id === 'sourceFilter') {
    selectSource = e.target.value
    picked.clear()
    updateRows()
  }
  if (e.target.dataset.sourcePick) {
    const id = e.target.dataset.sourcePick
    if (e.target.checked) picked.add(id)
    else picked.delete(id)
    const b = $('[data-act="mapPick"]')
    b.disabled = !picked.size
    $('span', b).textContent = t('加入路线', 'Add to map') + ' (' + picked.size + ')'
  }
})
function itemDialog(p, id) {
  const dict = lookup(p),
    entry = dict.get(id)
  if (!entry) return
  const { source, item } = entry,
    existing = p.nodes.find(x => x.origin === id) || p.nodes.find(x => x.sources.includes(id))
  const detail = item.details || {}
  const extras = [
    ['result', t('当前成果', 'Results')],
    ['next', t('下一步', 'Next step')],
    ['data', t('数据', 'Data')],
    ['body', t('记录与推导', 'Notes and derivations')]
  ]
    .filter(([key]) => detail[key])
    .map(
      ([key, title]) =>
        `<section><h3>${title}</h3>${key === 'data' ? table(detail[key]) : reading(detail[key])}</section>`
    )
    .join('')
  const links = (keys, type) =>
    keys
      .map(k => {
        const other = dict.get(source.id + '/' + k)
        return other
          ? btn(
              'item',
              'link-2',
              type + ' · ' + other.item.title,
              'link small',
              source.id + '/' + k,
              'style="max-width:100%"'
            )
          : ''
      })
      .join('')
  dialog({
    wide: true,
    title: source.label,
    content: `<div class="stack selectable"><h2>${esc(item.title)}</h2><small>${when(item.date)} · ${esc(item.key)}</small>${item.text ? reading(item.text) : ''}${extras}<div>${links(item.parents, t('上游', 'Parent'))}${links(item.refs, t('引用', 'Reference'))}</div></div>`,
    left: !available(source.kind)
      ? ''
      : source.kind === 'obsidian'
        ? btn('openLink', 'external-link', t('在 Obsidian 打开', 'Open in Obsidian'), 'link', id)
        : item.url
          ? btn('openLink', 'external-link', t('查看原文', 'Open original'), 'link', id)
          : '',
    submit: existing ? t('查看步骤', 'Show step') : t('加入路线', 'Add to map'),
    apply: () => {
      if (existing) {
        ctx.jump(existing.id)
        return
      }
      addRows(p, new Set([id]))
    }
  })
}
function addRows(p, keys) {
  let first = '',
    count = 0,
    cycles = false
  const items = lookup(p),
    already = new Set(p.nodes.flatMap(x => x.sources))
  if ([...keys].filter(k => items.has(k) && !already.has(k)).length + p.nodes.length > 2000)
    throw Error('limit')
  for (const s of p.sources) {
    const ids = s.items.filter(x => keys.has(s.id + '/' + x.key)).map(x => x.key)
    if (!ids.length) continue
    const r = toMap(p, s, ids)
    first = first || r.first
    count += r.count
    cycles = cycles || r.cycles
  }
  record(p, '从资料创建 ' + count + ' 个步骤', count + ' steps created from sources', first)
  picked.clear()
  if (first) {
    p.view.scope = 'project'
    ctx.jump(first)
  } else ctx.repaint()
  toast(
    cycles
      ? t('跳过了会形成循环的依赖。', 'Skipped cycles.')
      : count + t(' 个新步骤，重复资料已跳过。', ' steps added. Existing items skipped.')
  )
}
function help() {
  const ex = {
    format: 'research-routes.feed/v1',
    name: 'Lab notebook',
    items: [
      { id: 's1', title: 'Calibration', text: 'Read two reference values.' },
      {
        id: 's2',
        title: 'Measurement',
        text: 'Record three readings.',
        parents: ['s1'],
        details: {
          kind: 'experiment',
          data: 'A = 20 °C\nB = 22 °C\nC = 21 °C',
          body: '$$T_{mean} = (20+22+21)/3$$',
          result: 'Mean 21 °C',
          next: 'Repeat the measurement.'
        }
      }
    ]
  }
  dialog({
    wide: true,
    title: t('插件接口', 'Plugin API'),
    content: `<div class="stack"><p>${t('其他工具只要写出这个格式的 JSON 文件，就能通过「自定义插件」接入。选择同一个文件后，更新内容即可同步。', 'Write a local JSON file in this format. Select it with Custom plugin, then update the same file for future syncs.')}</p><pre class="detailtext box">${esc(JSON.stringify(ex, null, 2))}</pre>
 <p>${t('每条记录必须有稳定且唯一的 id 和标题 title。parents 表示前置步骤，refs 仅引用，date 可用 ISO 8601。每次至多 500 条。', 'Use unique stable IDs and titles. parents declares predecessors, refs are citations, and date uses ISO 8601. Limit 500 items.')}</p>
 <p>${t('可选的 details 里可以写 data 数据、body 推导、result 成果和 next 下一步。首次加入时状态为待整理。', 'Optional details can include data, body, result and next. Imported steps start in the inbox.')}</p>
 ${tip(t('只读取文件。不执行第三方脚本，不向插件提供令牌。', 'Data only. No third-party scripts or access to tokens.'), 'shield-check')}</div>`,
    submit: t('下载示例', 'Save example'),
    apply: async () => {
      const { exportFile } = await import('./bridge.js')
      await exportFile('example.feed.json', JSON.stringify(ex, null, 2))
    }
  })
}
export async function action(a, id, el) {
  const p = ctx.project(),
    s = p?.sources.find(x => x.id === id)
  switch (a) {
    case 'connect':
      connect(id)
      break
    case 'managePlugins':
      choosePlugins()
      break
    case 'pluginHelp':
      help()
      break
    case 'disconnect':
      ask(
        t('断开插件？', 'Disconnect plugin?'),
        t(
          '删除连接、令牌和缓存。你已添加到路线的步骤及其中的文字会保留。',
          'Remove the connection, token and cache. Text already added to steps will stay.'
        ),
        t('断开', 'Disconnect'),
        async () => {
          await detach(p, s)
          ctx.repaint()
        },
        true
      )
      break
    case 'syncAll':
      await refreshMany(p, true)
      break
    case 'sync':
      await refresh(p, s, true)
      break
    case 'pause':
      s.enabled = !s.enabled
      ctx.repaint({ scroll: true })
      break
    case 'configure':
      config(p, s)
      break
    case 'auth':
      authorize(p, s)
      break
    case 'sourceItems':
      resetSelection(p, id)
      ctx.go('library')
      break
    case 'pickMany':
      picked = new Set(matches(p).map(([k]) => k))
      updateRows()
      break
    case 'clearPick':
      picked.clear()
      updateRows()
      break
    case 'item':
      itemDialog(p, id)
      break
    case 'openLink': {
      const entry = lookup(p).get(id)
      if (entry && available(entry.source.kind))
        await invoke('open_original', {
          id: entry.source.id,
          url: entry.source.kind === 'obsidian' ? entry.item.key : entry.item.url
        })
      break
    }
    case 'mapPick':
      ask(
        t('添加到路线图？', 'Add to map?'),
        picked.size +
          t(
            ' 条资料。只连接同一来源中有明确前置关系的步骤，普通引用显示为虚线。',
            ' items. Only explicit parents become dependencies. References are dashed.'
          ),
        t('加入路线', 'Add to map'),
        () => addRows(p, picked)
      )
      break
  }
}
