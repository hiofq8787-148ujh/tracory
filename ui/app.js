import {
  project,
  step,
  upsert,
  restore,
  removeStep,
  defaults,
  states,
  kinds,
  now,
  uid,
  record,
  lookup,
  unique,
  tidy,
  portable,
  VERSION,
  toMap,
  checkCapacity
} from './core.js'
import {
  $,
  $$,
  esc,
  t,
  language,
  lang,
  translatedError,
  names,
  icon,
  pageName,
  titleKind,
  titleStatus,
  ib,
  btn,
  when,
  empty,
  field,
  area,
  select,
  check,
  tip,
  toast,
  glyph,
  dot
} from './common.js'
import { ask, dialog, close, popup, opened, busy } from './dialog.js'
import { load, save, flushed, importProject, exportFile, invoke, desktop, checkMode } from './bridge.js'
import { overview, welcome, settings, lists } from './pages.js'
import { shown, scopeBar, controls, mountGraph } from './graph.js'
import { sample } from './demo.js'
import { scales, levelName, scaleIndex } from './card.js'
import { inspector, nodeRow } from './inspect.js'
import { offerExports, encodeMap } from './exports.js'
import * as plugs from './plugins.js'

let checkStage = 'load',
  S,
  p,
  graph = null,
  tab = 'summary',
  filter = '',
  back = [],
  forward = [],
  resizeTimer
const active = () => p?.nodes.find(n => n.id === p.view.node)
const nav = () => ({
  id: S.current,
  page: S.page,
  node: p?.view.node,
  scope: p?.view.scope,
  group: p?.view.group
})
const persist = () => save(S)
const repaint = (opts = {}) => {
  render(opts)
  persist()
}
function remember() {
  const u = nav()
  if (JSON.stringify(u) !== JSON.stringify(back.at(-1))) back.push(u)
  if (back.length > 60) back.shift()
  forward = []
}
function restoreNav(from, to) {
  while (from.length) {
    const a = from.pop()
    if (!S.projects.some(x => x.id === a.id)) continue
    to.push(nav())
    S.current = a.id
    S.page = a.page
    p = S.projects.find(x => x.id === a.id)
    Object.assign(p.view, { node: a.node, scope: a.scope, group: a.group })
    filter = ''
    tab = 'summary'
    repaint()
    break
  }
}
function focusProject(pr, page = 'map') {
  remember()
  p = pr
  S.current = p.id
  S.page = page
  filter = ''
  tab = 'summary'
  repaint()
}
function create(pr, page = 'map') {
  checkCapacity(S, null, pr)
  S.projects.push(pr)
  focusProject(pr, page)
}
function jump(id, stay = false) {
  const node = p.nodes.find(x => x.id === id)
  if (!node) return
  if (p.view.node !== id || S.page !== 'map') remember()
  if (!stay && p.view.scope === 'direction' && p.view.group !== node.group) p.view.scope = 'project'
  p.view.node = id
  p.view.group = node.group
  S.page = 'map'
  tab = 'summary'
  if (filter && node.status !== filter) filter = ''
  S.prefs.details = true
  repaint({ keep: stay })
}
function go(key) {
  if (S.page !== key) remember()
  S.page = key
  filter = ''
  repaint()
}
function theme() {
  const a = S.prefs
  const dark =
    a.theme === 'dark' || (a.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
  const el = document.documentElement
  el.classList.toggle('dark', dark)
  el.style.setProperty('--accent', a.accent)
  el.style.setProperty('--font', a.font + 'px')
  language(a.lang)
}
function shell(content) {
  const pref = S.prefs,
    key = S.page
  const side = k =>
    `<button title="${pageName(k)}" type="button" class="navbtn ${key === k ? 'selected' : ''}" data-act="go" data-id="${k}">${icon(names[k][0], 20)}<span class="label">${pageName(k)}</span>${k === 'tasks' && p?.tasks.some(a => !a.done) ? `<span class="counter">${p.tasks.filter(x => !x.done).length}</span>` : ''}</button>`
  const crumb = p
    ? `<button data-act="projects">${icon('folder', 19)}<span class="cut">${esc(p.name)}</span>${icon('chevron-down', 14)}</button><span class="sep">/</span>
 ${key === 'map' ? `<button data-act="directions"><span class="cut">${esc(p.view.scope === 'project' ? t('全部方向', 'All directions') : p.view.group)}</span>${icon('chevron-down', 14)}</button>` : `<strong class="cut">${pageName(key)}</strong>`}${p.demo ? `<span class="tag optional">${t('示例', 'Sample')}</span>` : ''}`
    : `<strong>Research Routes</strong>`
  const sideKeys = p ? pref.order.filter(k => !pref.hide.includes(k)) : ['home', 'plugins']
  const sidebar = `<nav class="sidebar"><div class="brand ${lang === 'en' ? 'alt' : ''}"><img alt="" src="./mark.svg"><span>${t('研究路线', 'Research Routes')}</span></div>
 ${sideKeys.map(side).join('')}
 <div class="navend">${side('settings')}</div></nav>`
  return `<header class="top">${ib('sidebar', 'panel-left', t('切换侧栏', 'Toggle sidebar'))}
 ${ib('back', 'chevron-left', t('后退', 'Back'), '', '', back.length ? '' : 'disabled')}${ib('forward', 'chevron-right', t('前进', 'Forward'), '', '', forward.length ? '' : 'disabled')}
 <span class="divider"></span><div class="crumb">${crumb}</div>
 <div class="tools">${p ? `${p.sources.length ? plugs.syncLabel(p) : ''}${ib('search', 'search', t('搜索项目 · ⌘ / Ctrl K', 'Search · ⌘ / Ctrl K'))}${key === 'map' ? ib('detail', 'panel-right', t('节点详情', 'Step details')) : ''}${ib('add', 'plus', t('新建', 'New'))}${ib('more', 'ellipsis', t('项目菜单', 'Project menu'))}` : `${btn('lang', 'languages', t('English', '简体中文'), 'small')}${ib('help', 'circle-help', t('帮助', 'Help'))}`}</div></header>
 <div class="shell">${pref.sidebar ? sidebar : ''}<main class="workspace">${content}</main></div>`
}
function render({ keep = false, scroll = false } = {}) {
  const oldCam = keep ? graph?.camera() : null,
    top = scroll ? $('.page')?.scrollTop : 0,
    inner = scroll ? $('.inspector .inner')?.scrollTop : 0
  graph = null
  theme()
  p = S.projects.find(x => x.id === S.current) || S.projects[0]
  S.current = p?.id || ''
  if (!p && !['home', 'plugins', 'settings'].includes(S.page)) S.page = 'home'
  if (p) tidy(p)
  let html = '',
    nodes = []
  if (S.page === 'settings') html = settings(S)
  else if (S.page === 'plugins') html = plugs.pageFor(p)
  else if (!p) html = welcome()
  else if (S.page === 'home') html = overview(S, p)
  else if (S.page === 'map') {
    nodes = shown(p, filter)
    const n = active()
    const blank = filter
      ? empty(
          'list-filter',
          t('没有匹配的步骤', 'No matching steps'),
          '',
          btn('unfilter', 'x', t('清除筛选', 'Clear filter'), 'border')
        )
      : empty(
          'workflow',
          t('添加第一个步骤', 'Add your first step'),
          t(
            '可以从一个研究问题开始，也可以把已连接的笔记或提交添加到这里。',
            'Start with a question, or turn notes and commits into steps.'
          ),
          btn('newStep', 'plus', t('新建步骤', 'New step'), 'primary') +
            btn('go', 'puzzle', t('连接插件', 'Connect'), 'border', 'plugins') +
            (p.sources.length ? btn('go', 'library', pageName('library'), 'border', 'library') : '')
        )
    html = `<div class="mapBody">${scopeBar(p, S.prefs, filter)}
  <div class="paper ${S.prefs.grid ? 'grid' : ''}" tabindex="0" aria-label="${t('研究路线画布', 'Research map')}">${nodes.length ? '<div class="world"></div>' : blank}</div>
  ${nodes.length ? controls(S.prefs, nodes.length > 1) : ''}</div>${n && S.prefs.details ? inspector(p, n, tab) : ''}`
  } else if (S.page === 'library') html = plugs.library(p)
  else html = lists(S.page, p)
  $('#app').innerHTML = shell(html)
  if (S.page === 'map' && nodes.length)
    graph = mountGraph(p, nodes, S.prefs, oldCam, (id, pos) => {
      p.view.positions[id] = pos
      persist()
    })
  if (top && $('.page')) $('.page').scrollTop = top
  if (inner && $('.inspector .inner')) $('.inspector .inner').scrollTop = inner
}
function projectDialog(pr = null, after) {
  dialog({
    title: pr ? t('编辑项目', 'Edit project') : t('新建项目', 'New project'),
    submit: pr ? t('保存', 'Save') : t('创建项目', 'Create'),
    content: `<div class="fields">${field('name', t('项目名称', 'Project name'), pr?.name, 'autofocus required maxlength="100"')}
 ${area('goal', t('想解决什么问题？', 'What question will you answer?'), pr?.goal, 3, t('可选，写一句话即可', 'Optional, one sentence is enough'))}
 ${!pr ? field('group', t('第一个研究方向', 'First direction'), t('主线', 'Main'), 'required maxlength="120"') : ''}</div>`,
    apply: data => {
      const name = data.get('name').trim(),
        goal = data.get('goal').trim(),
        group = data.get('group')?.trim()
      if (!name || (!pr && !group)) throw Error('required')
      if (pr) {
        Object.assign(pr, { name, goal })
        record(pr, '修改项目设置', 'Updated project')
        repaint({ keep: true })
        return
      }
      const x = project(name, goal, group)
      record(x, '创建项目', 'Created project')
      create(x, after ? 'plugins' : 'map')
      return after
    }
  })
}
function askDelete(pr) {
  ask(
    t('删除本机项目？', 'Delete this local project?'),
    t('将删除项目 “', 'Remove “') +
      pr.name +
      t(
        '” 的步骤、待办、缓存和插件授权。外部原件不受影响。需要留存时请先导出项目。',
        '”, its steps, tasks, cached items and connections. Source files stay intact. Export first to keep a copy.'
      ),
    t('删除项目', 'Delete'),
    async () => {
      if (plugs.syncInProgress(pr))
        throw { userText: t('项目正在同步，请稍后再试。', 'Wait until sync finishes.') }
      for (const source of pr.sources.slice()) await plugs.detach(pr, source)
      S.projects = S.projects.filter(x => x !== pr)
      if (p === pr) S.current = S.projects[0]?.id || ''
      S.page = 'home'
      back = []
      forward = []
      filter = ''
      repaint()
    },
    true
  )
}
function direction(pr, old) {
  dialog({
    title: old ? t('修改方向名称', 'Rename direction') : t('添加研究方向', 'New direction'),
    content: field('name', t('方向名称', 'Direction name'), old, 'autofocus required maxlength="120"'),
    submit: t('保存', 'Save'),
    apply: data => {
      const name = data.get('name').trim()
      if (!name) throw Error('required')
      if (pr.groups.includes(name) && name !== old)
        throw { userText: t('该方向已存在。', 'This direction already exists.') }
      if (old) {
        pr.groups = pr.groups.map(g => (g === old ? name : g))
        for (const x of [...pr.nodes, ...pr.sources]) if (x.group === old) x.group = name
      } else pr.groups.push(name)
      record(pr, t('研究方向', 'Direction') + ' · ' + name, 'Direction · ' + name)
      setGroup(name)
    }
  })
}
function setGroup(name) {
  remember()
  filter = ''
  tab = 'summary'
  S.page = 'map'
  p.view.scope = name ? 'direction' : 'project'
  if (name) {
    p.view.group = name
    p.view.node = p.nodes.find(x => x.group === name)?.id || ''
  }
  repaint()
}
function stepDialog(original, parent) {
  const n = original || step('', parent?.group || p.view.group, { parents: parent ? [parent.id] : [] })
  const list = p.nodes.filter(x => x !== original)
  const links = (type, title) =>
    list.length
      ? `<details class="fold" ${type === 'parents' && parent ? 'open' : ''}><summary>${title} · ${n[type].length}</summary><div class="picklist">${list.map(x => check(type, x.title + ' · ' + x.group, n[type].includes(x.id), x.id)).join('')}</div></details>`
      : ''
  dialog({
    wide: true,
    title: original
      ? t('编辑步骤', 'Edit step')
      : parent
        ? t('添加后续步骤', 'Add next step')
        : t('新建步骤', 'New step'),
    submit: t('保存步骤', 'Save step'),
    content: `<div class="fields">
 ${field('title', t('这个步骤做什么？', 'What does this step do?'), n.title, 'required autofocus maxlength="200"')}
 <div class="twocol">${field('group', t('方向 · 也可以输入新名称', 'Direction or new name'), n.group, 'required list="groups" maxlength="120"')}<datalist id="groups">${p.groups.map(g => `<option value="${esc(g)}"></option>`).join('')}</datalist>
 ${select(
   'status',
   t('当前进度', 'Status'),
   states.map(k => [k, titleStatus(k)]),
   n.status
 )}${select(
   'kind',
   t('类型', 'Type'),
   kinds.map(k => [k, titleKind(k)]),
   n.kind
 )}</div>
 ${area('summary', t('卡片摘要', 'Card summary'), n.summary, 2, t('一句话说明方法或目的', 'What is the method or goal?'), 700)}
 ${links('parents', t('前置步骤 · 可多选', 'Depends on · select one or more'))}
 ${links('refs', t('相关引用 · 不表示先后', 'References · no implied order'))}
 <div class="twocol">${area('result', t('当前成果', 'Results'), n.result, 3)}${area('next', t('下一步', 'Next step'), n.next, 3)}</div>
 ${area('data', t('数据 · 每行写「名称 = 数值 单位」', 'Data · label = value unit, one per line'), n.data, 3, t('第 1 天 = 23 °C\n第 2 天 = 24 °C', 'Day 1 = 23 °C\nDay 2 = 24 °C'))}
 ${area('body', t('记录与证明 · 支持 $公式$ 和 $$独立公式$$', 'Notes & proofs · use $inline$ and $$display$$ math'), n.body, 5, '', 60000)}
 ${original?.auto ? tip(t('保存后保留你编辑的标题、摘要和连线，原始资料继续同步。', 'After saving, your title, summary and links stay editable. Source data still refreshes.')) : ''}</div>`,
    apply: data => {
      const next = { ...n, updated: now(), auto: false }
      for (const k of ['title', 'group', 'status', 'kind', 'summary', 'result', 'next', 'data', 'body'])
        next[k] = data.get(k).trim()
      for (const k of ['parents', 'refs']) next[k] = data.getAll(k)
      upsert(p, next)
      record(
        p,
        (original ? '编辑' : '新增') + '步骤 · ' + next.title,
        (original ? 'Edited' : 'Added') + ' · ' + next.title,
        n.id
      )
      jump(n.id)
    }
  })
}
function taskEditor(task, node) {
  dialog({
    title: task ? t('编辑待办', 'Edit task') : t('添加待办', 'New task'),
    submit: t('保存', 'Save'),
    left: task ? ib('taskDelete', 'trash-2', t('删除待办', 'Delete task'), task.id, 'red') : '',
    content: `<div class="fields">${field('title', t('任务', 'Task'), task?.title, 'maxlength="800" autofocus required')}
 ${select('node', t('关联步骤', 'Linked step'), [['', t('无', 'None')], ...p.nodes.map(n => [n.id, n.title])], task?.node || node)}
 ${field('due', t('到期日 · 可选', 'Due date · optional'), task?.due, '', 'date')}</div>`,
    apply: data => {
      const a = {
        ...(task || { id: uid(), done: false }),
        title: data.get('title').trim(),
        node: data.get('node'),
        due: data.get('due')
      }
      if (!a.title) throw Error('required')
      if (task) Object.assign(task, a)
      else p.tasks.push(a)
      record(p, '待办 · ' + a.title, 'Task · ' + a.title, a.node)
      repaint({ keep: true, scroll: true })
    }
  })
}
function search(attach = false) {
  const sources = [...lookup(p)],
    node = active()
  dialog({
    wide: true,
    title: attach ? t('关联项目资料', 'Attach source') : t('搜索当前项目', 'Search this project'),
    content: `<input type="search" name="query" autofocus placeholder="${t('搜索标题、数据、证明、笔记或提交…', 'Search steps, data, proofs, notes or commits…')}"><div id="results"></div>`,
    init: form => {
      const query = $('input', form)
      const show = () => {
        const s = query.value.trim().toLowerCase()
        const match = (...fields) => fields.join(' ').toLowerCase().includes(s)
        const nodes = attach
          ? []
          : p.nodes
              .filter(n => match(n.title, n.group, n.body, n.summary, n.result, n.data, n.next))
              .slice(0, 30)
        const found = sources
          .filter(([, r]) =>
            match(
              r.item.title,
              r.item.text,
              r.item.key,
              r.source.label,
              ...Object.values(r.item.details || {})
            )
          )
          .slice(0, 50)
        $('#results').innerHTML =
          nodes.map(n => nodeRow(n, true)).join('') +
            found
              .map(([key, r]) => plugs.itemRow(key, r, attach, node?.sources.includes(key)))
              .join('') ||
          empty(
            'search',
            t('没有找到资料', 'Nothing found'),
            attach ? t('请先连接插件。', 'Connect a plugin first.') : ''
          )
      }
      query.oninput = show
      show()
    }
  })
}
function prefsChange(key, value) {
  const a = S.prefs
  a[key] = typeof a[key] === 'number' ? Number(value) : value
  repaint({ keep: true, scroll: true })
  plugs.schedule()
}
function help() {
  dialog({
    wide: true,
    title: t('使用说明', 'Getting started'),
    content: `<div class="stack l">
 ${[
   [
     t('1  项目和方向', '1  Projects and directions'),
     t(
       '新建项目后，用左上角的方向菜单添加方向。每个项目有独立的全图，项目之间不会混排。',
       'Create a project, then add directions from the top menu. A project map never mixes projects.'
     )
   ],
   [
     t('2  添加步骤', '2  Add steps'),
     t(
       '点击右上角加号新建步骤。编辑时可选择多个前置步骤。实线表示依赖，虚线只表示引用。',
       'Use + to add steps. Pick one or more predecessors. Solid lines mean dependencies, dashed lines mean references.'
     )
   ],
   [
     t('3  连接自己的资料', '3  Bring your own sources'),
     t(
       '在插件页连接来源。在资料页筛选记录，把选中内容添加为步骤。也可以在节点详情中关联资料。',
       'Connect plugins, select source items and add them to the map, or attach them from step details.'
     )
   ],
   [
     t('4  浏览和分享', '4  Explore and share'),
     t(
       '拖动画布平移，双指捏合或 Ctrl/⌘ 加滚轮缩放。放大后逐步显示摘要、成果、下一步和数据。点百分比旁的菜单可直接选一档。在项目总图上拖动步骤可调整布局。⌘/Ctrl K 搜索，⌘/Ctrl 0 看全图。右上角菜单可导出项目。',
       'Drag to pan. Pinch or Ctrl/⌘ + wheel to zoom. Zoom in to reveal results, next steps and readings. Pick a level beside the zoom percentage. Drag cards on the project map to arrange them. ⌘/Ctrl K searches, ⌘/Ctrl 0 fits. Export from the top menu.'
     )
   ]
 ]
   .map(([title, desc]) => `<div><h3>${title}</h3><p>${desc}</p></div>`)
   .join('')}
 <small>Research Routes · ${VERSION}</small></div>`
  })
}
async function action(a, id, el) {
  if (busy()) return
  if (a === 'close') {
    close()
    return
  }
  if (el?.closest('.popup')) close()
  if (
    el?.closest('.dialog') &&
    ['jump', 'item', 'attach', 'taskDelete', 'openLink', 'via', 'help'].includes(a)
  )
    close()
  const n = active(),
    pr = S.projects.find(x => x.id === id) || p
  const moreItem = (k, i, label, v = '', cl = '') => btn(k, i, label, cl, v)
  switch (a) {
    case 'go':
      go(id)
      break
    case 'lang':
      prefsChange('lang', lang === 'zh' ? 'en' : 'zh')
      break
    case 'sidebar':
      prefsChange('sidebar', !S.prefs.sidebar)
      break
    case 'detail':
      prefsChange('details', !S.prefs.details)
      break
    case 'back':
      restoreNav(back, forward)
      break
    case 'forward':
      restoreNav(forward, back)
      break
    case 'demo': {
      const example = S.projects.find(x => x.demo)
      if (example) focusProject(example)
      else create(sample(t))
      break
    }
    case 'newProject':
      projectDialog()
      break
    case 'editProject':
      projectDialog(pr)
      break
    case 'deleteProject':
      askDelete(pr)
      break
    case 'switch':
      focusProject(pr)
      break
    case 'projects':
      popup(
        el,
        S.projects.map(x => btn('switch', x === p ? 'check' : 'folder', x.name, '', x.id)).join('') +
          '<hr>' +
          newButton() +
          btn('import', 'file-up', t('导入项目', 'Import project')) +
          btn('demo', 'workflow', t('示例项目', 'Example project'))
      )
      break
    case 'directions':
      popup(
        el,
        btn('chooseGroup', 'layers', t('项目总图', 'Project map')) +
          p.groups
            .map(g => btn('chooseGroup', p.view.group === g ? 'check' : 'git-branch', g, '', g))
            .join('') +
          '<hr>' +
          btn('newGroup', 'plus', t('添加方向', 'Add direction')) +
          btn('renameGroup', 'pencil', t('改名', 'Rename') + ' · ' + p.view.group)
      )
      break
    case 'chooseGroup':
      setGroup(id)
      break
    case 'newGroup':
      direction(p)
      break
    case 'renameGroup':
      direction(p, p.view.group)
      break
    case 'add':
      popup(
        el,
        btn('newStep', 'box', t('新建步骤', 'New step')) +
          btn('newGroup', 'git-branch', t('添加方向', 'Add direction')) +
          btn('taskNew', 'square-check', t('添加待办', 'New task')) +
          btn('go', 'puzzle', t('连接插件', 'Connect plugin'), '', 'plugins') +
          '<hr>' +
          newButton()
      )
      break
    case 'more':
    case 'projectMenu':
      popup(
        el,
        btn('editProject', 'pencil', t('编辑项目', 'Edit project'), '', pr.id) +
          btn('share', 'file-down', t('导出项目文件', 'Export project'), '', pr.id) +
          (a === 'more'
            ? btn('export', 'image', t('导出路线图', 'Export map')) +
              btn('import', 'file-up', t('导入项目', 'Import project')) +
              '<hr>' +
              Object.keys(names)
                .map(k => btn('go', names[k][0], pageName(k), '', k))
                .join('') +
              btn('help', 'circle-help', t('帮助', 'Help'))
            : '') +
          '<hr>' +
          moreItem('deleteProject', 'trash-2', t('删除项目', 'Delete project'), pr.id, 'red')
      )
      break
    case 'scope':
      remember()
      if (id === 'direction' && n) p.view.group = n.group
      p.view.scope = id
      filter = ''
      repaint()
      break
    case 'mapMore':
      popup(
        el,
        btn('newStep', 'plus', t('新建步骤', 'New step')) +
          btn('resetLayout', 'workflow', t('自动排列', 'Auto layout')) +
          btn('export', 'image', t('导出路线图', 'Export map')) +
          btn('help', 'circle-help', t('画布操作', 'Help'))
      )
      break
    case 'resetLayout':
      p.view.positions = {}
      repaint()
      break
    case 'filter':
      popup(
        el,
        btn('unfilter', 'layers', t('全部状态', 'All statuses')) +
          states
            .map(
              k =>
                `<button data-act="onlyStatus" data-id="${k}">${dot(k)} ${filter === k ? icon('check', 15) : ''}</button>`
            )
            .join('')
      )
      break
    case 'unfilter':
    case 'onlyStatus': {
      filter = a === 'onlyStatus' ? id : ''
      const list = shown(p, filter)
      if (filter && list.length && !list.includes(n)) {
        p.view.node = list[0].id
        p.view.group = list[0].group
      }
      repaint()
      break
    }
    case 'pick':
      jump(id, true)
      break
    case 'jump':
      jump(id)
      break
    case 'zoomLevels': {
      const selected = scaleIndex(Math.round(graph.camera().z * 100))
      popup(
        el,
        scales
          .map((s, i) =>
            btn(
              'zoomPreset',
              selected === i ? 'check' : '',
              s[1] + '%　' + levelName(s),
              selected === i ? 'on' : '',
              String(i)
            )
          )
          .join('')
      )
      break
    }
    case 'zoomPreset':
      graph?.preset(Number(id))
      break
    case 'zoomReset':
      graph?.zoom(0)
      break
    case 'zoomIn':
      graph?.zoom(1.18)
      break
    case 'zoomOut':
      graph?.zoom(1 / 1.18)
      break
    case 'fit':
      graph?.center(true)
      break
    case 'locate':
      graph?.center(false, undefined, true)
      break
    case 'tab':
      tab = id
      render({ keep: true })
      break
    case 'newStep':
      stepDialog()
      break
    case 'editStep':
      stepDialog(n)
      break
    case 'nextStep':
      stepDialog(null, n)
      break
    case 'deleteStep':
      ask(
        t('删除此步骤？', 'Delete this step?'),
        t(
          '相连的线会一并移除，其他步骤、原始资料和待办仍然保留。',
          'Links to this step will disappear. Sources, tasks and other steps remain.'
        ),
        t('删除', 'Delete'),
        () => {
          record(p, '删除步骤 · ' + n.title, 'Deleted · ' + n.title)
          removeStep(p, n.id)
          repaint()
        },
        true
      )
      break
    case 'star':
      n.fav = !n.fav
      repaint({ keep: true, scroll: true })
      break
    case 'status':
      popup(
        el,
        states
          .map(
            k =>
              `<button data-act="mark" data-id="${k}">${dot(k)} ${n.status === k ? icon('check', 15) : ''}</button>`
          )
          .join('')
      )
      break
    case 'mark':
      n.status = id
      n.updated = now()
      record(p, n.title + ' · ' + titleStatus(id), n.title + ' · ' + titleStatus(id), n.id)
      filter = ''
      repaint({ keep: true })
      break
    case 'taskNew':
      taskEditor(null, id)
      break
    case 'taskEdit':
      taskEditor(p.tasks.find(x => x.id === id))
      break
    case 'taskDelete':
      ask(
        t('移除这项待办？', 'Remove this task?'),
        '',
        t('移除', 'Remove'),
        () => {
          p.tasks = p.tasks.filter(x => x.id !== id)
          repaint({ keep: true })
        },
        true
      )
      break
    case 'search':
      search()
      break
    case 'linkSource':
      search(true)
      break
    case 'attach': {
      const had = n.sources.includes(id)
      n.sources = had ? n.sources.filter(x => x !== id) : unique([...n.sources, id])
      if (had && n.origin === id) {
        n.auto = false
        delete n.origin
      }
      record(
        p,
        (had ? '取消关联' : '关联资料') + ' · ' + n.title,
        (had ? 'Detached' : 'Attached') + ' · ' + n.title,
        n.id
      )
      tab = 'evidence'
      repaint({ keep: true })
      break
    }
    case 'share':
      ask(
        t('导出项目副本', 'Export project copy'),
        t(
          '将包含步骤正文、成果、数据、待办和连线。不会包含插件授权、资料缓存或令牌。分享前请核对你写入的内容。',
          'Includes your step text, results, data, tasks and links. Excludes plugin connections, caches and tokens. Check your own content before sharing.'
        ),
        t('导出 JSON', 'Export JSON'),
        async () => {
          if (await exportFile('Research-Routes.json', JSON.stringify(portable(pr), null, 2)))
            toast(t('已导出', 'Exported'))
        }
      )
      break
    case 'import': {
      const raw = await importProject()
      if (!raw) break
      let item
      try {
        item = restore(JSON.parse(raw))
      } catch {
        throw Error('invalid')
      }
      ask(
        t('导入为新项目？', 'Import as a new project?'),
        item.name +
          ' · ' +
          item.nodes.length +
          t(' 个步骤。不会覆盖已有项目。', ' steps. Existing projects will stay intact.'),
        t('导入', 'Import'),
        () => {
          record(item, '从文件导入项目', 'Imported a project')
          create(item)
        }
      )
      break
    }
    case 'export':
      offerExports(p, graph?.L, S.prefs)
      break
    case 'up':
    case 'down': {
      const order = S.prefs.order,
        k = order.indexOf(id),
        j = k + (a === 'up' ? -1 : 1)
      if (j >= 0 && j < order.length) {
        ;[order[k], order[j]] = [order[j], order[k]]
        repaint({ scroll: true })
      }
      break
    }
    case 'resetPrefs':
      ask(
        t('恢复偏好设置？', 'Reset preferences?'),
        t(
          '保留项目、插件开关和自动同步开关。',
          'Keep projects, plugin switches and automatic sync on/off.'
        ),
        t('恢复', 'Reset'),
        () => {
          S.prefs = {
            ...defaults(lang),
            disabledPlugins: S.prefs.disabledPlugins || [],
            auto: S.prefs.auto
          }
          repaint()
          plugs.schedule()
        }
      )
      break
    case 'help':
      help()
      break
    default:
      await plugs.action(a, id, el)
  }
}
function newButton() {
  return btn('newProject', 'folder-plus', t('新建项目', 'New project'))
}
const doAction = (a, id = '', el = null) =>
  action(a, id, el).catch(e => {
    if (!desktop) console.error(e)
    if (String(e) !== 'cancelled') toast(translatedError(e), true)
  })
function events() {
  document.addEventListener('click', e => {
    const el = e.target.closest('button[data-act]')
    if (el && !el.disabled) doAction(el.dataset.act, el.dataset.id || '', el)
  })
  document.addEventListener('change', e => {
    const el = e.target
    if (el.dataset.act === 'group') setGroup(el.value)
    else if (el.dataset.task) {
      const a = p.tasks.find(x => x.id === el.dataset.task)
      if (a) {
        a.done = el.checked
        record(
          p,
          (a.done ? '完成待办' : '重开待办') + ' · ' + a.title,
          (a.done ? 'Completed' : 'Reopened') + ' · ' + a.title,
          a.node
        )
        repaint({ keep: true, scroll: true })
      }
    } else if (el.dataset.pref)
      prefsChange(el.dataset.pref, el.type === 'checkbox' ? el.checked : el.value)
    else if (el.dataset.show) {
      const k = el.dataset.show
      S.prefs.hide = S.prefs.hide.filter(x => x !== k)
      if (!el.checked) S.prefs.hide.push(k)
      repaint({ scroll: true })
    }
  })
  document.addEventListener('keydown', e => {
    if (opened() || e.target.matches('input,textarea,select')) return
    const key = e.key.toLowerCase()
    if (e.metaKey || e.ctrlKey) {
      const a = {
        k: 'search',
        0: 'fit',
        '=': 'zoomIn',
        '+': 'zoomIn',
        '-': 'zoomOut',
        b: 'sidebar',
        n: p ? 'newStep' : 'newProject',
        ',': 'settings',
        s: 'share',
        d: 'star'
      }[key]
      if (a) {
        e.preventDefault()
        if (a === 'settings') go('settings')
        else if (a === 'sidebar' || a === 'newProject' || (p && (a !== 'star' || active()))) doAction(a)
      }
    }
  })
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', theme)
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer)
    resizeTimer = setTimeout(() => graph?.apply(), 80)
  })
}
try {
  S = await load()
  plugs.setup({
    state: () => S,
    project: () => p,
    persist,
    repaint,
    render,
    go,
    jump,
    newProject: after => projectDialog(null, after)
  })
  events()
  render()
  plugs.schedule(true)
  document.body.dataset.ready = 'true'
  if (desktop) {
    let closing = false
    await window.__TAURI__.event.listen('rr-close', async () => {
      if (closing) return
      if (busy()) {
        toast(t('请等当前操作完成再退出。', 'Wait for the current operation to finish.'))
        return
      }
      if (opened()) {
        toast(t('请先保存或关闭当前对话框。', 'Save or dismiss the open dialog first.'))
        return
      }
      closing = true
      try {
        try {
          await flushed()
        } catch {
          await persist()
          await flushed()
        }
        await invoke('finish_close')
      } catch {
        closing = false
        ask(
          t('还有内容未保存', 'Unsaved changes'),
          t(
            '保存失败。取消可返回检查磁盘、导出项目副本或稍后重试。强制退出会丢失未保存的改动。',
            'Saving failed. Cancel to export a project or retry. Quitting now discards unsaved changes.'
          ),
          t('放弃改动并退出', 'Discard and quit'),
          () => invoke('finish_close'),
          true
        )
      }
    })
    if (checkMode) {
      checkStage = 'editor'
      const item = sample(t)
      create(item)
      await flushed()
      if ($$('.node').length !== 7 || !$('.inspector') || !$('.world path')) throw Error('invalid')
      checkStage = 'zoom'
      for (const [i, selector] of [
        'strong',
        '.sub',
        '.finding',
        '.nextAction',
        '.samplePair:nth-child(6)'
      ].entries()) {
        graph.preset(i)
        const el = $('.picked ' + selector)
        if (
          !el ||
          !el.getBoundingClientRect().width ||
          $('.picked').scrollHeight > $('.picked').clientHeight + 1
        )
          throw Error('invalid')
      }
      graph.preset(1)
      const round = await invoke('load_workspace')
      if (JSON.parse(round.data).projects[0].nodes.length !== 7) throw Error('storage')
      tab = 'evidence'
      render()
      if (!$('.katex')) throw Error('invalid')
      for (const format of ['svg', 'png', 'pdf', 'pptx']) {
        checkStage = format
        const output = await encodeMap(item, graph.L, S.prefs, format)
        if (typeof output !== 'string' || output.length < 300) throw Error('invalid')
      }
      checkStage = 'sources'
      const [feed, vault] = await invoke('check_sources')
      if (
        feed.items.length !== 4 ||
        vault.items.length !== 2 ||
        !vault.items.some(x => x.refs.includes('Method.md'))
      )
        throw Error('invalid')
      const work = project('Self check')
      toMap(
        work,
        { id: 'fixture', group: work.groups[0], items: feed.items },
        feed.items.map(x => x.key)
      )
      if (work.nodes.length !== 4 || work.nodes.at(-1).parents.length !== 2 || !work.nodes.at(-1).body)
        throw Error('invalid')
      const copy = restore(JSON.parse(JSON.stringify(portable(work))))
      if (copy.sources.length || copy.nodes.at(-1).data !== work.nodes.at(-1).data)
        throw Error('invalid')
      await invoke('check_complete', { success: true, stage: 'done' })
    } else await invoke('native_ready', { listen: true })
  }
} catch (e) {
  $('#app').innerHTML = empty(
    'circle-alert',
    t('无法打开工作区', 'Unable to open workspace'),
    translatedError(e)
  )
  if (!desktop) console.error(e)
  else if (checkMode) invoke('check_complete', { success: false, stage: checkStage })
  else invoke('native_ready', { listen: false })
}
