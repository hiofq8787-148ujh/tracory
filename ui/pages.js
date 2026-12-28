import {
  t,
  esc,
  icon,
  ib,
  btn,
  when,
  page,
  empty,
  tip,
  dot,
  names,
  pageName,
  field,
  area,
  select,
  check,
  lang
} from './common.js'
import { VERSION } from './core.js'
import { nodeRow } from './inspect.js'
import { pluginCards } from './plugins.js'

const count = (label, n) =>
  `<div class="stack s grow"><small>${label}</small><span class="metric">${n}</span></div>`
const section = (title, action = '') =>
  `<div class="spread sectionHead"><h3>${title}</h3>${action}</div>`
const all = page => btn('go', 'chevron-right', t('全部', 'View all'), 'link small', page)
const newProject = () => btn('newProject', 'plus', t('新建项目', 'New project'), 'primary')
const demo = () => btn('demo', 'workflow', t('打开示例', 'Try example'), 'border')
const openImport = () => btn('import', 'file-up', t('导入项目', 'Import project'), 'border')
export function welcome() {
  const cells = [
    [13, 86, 116, t('提出问题', 'Question'), '#3577ef'],
    [179, 28, 133, t('收集数据', 'Collect data'), '#129e79'],
    [179, 144, 133, t('整理文献', 'Read papers'), '#9061da'],
    [365, 86, 120, t('验证结果', 'Evaluate'), '#ca8107']
  ]
  const graph = `<svg viewBox="0 0 500 222" aria-hidden="true">
 <path d="M129 111C156 111 154 53 179 53 M129 111C156 111 154 169 179 169 M312 53C339 53 339 111 365 111 M312 169C339 169 339 111 365 111" stroke="var(--muted)" opacity=".65" stroke-width="1.6" fill="none"/>
 ${cells.map(([x, y, w, label, c], i) => `<g transform="translate(${x} ${y})"><rect width="${w}" height="50" rx="7" stroke="${i ? 'var(--light)' : 'var(--accent)'}" stroke-width="${i ? 1 : 1.8}" fill="var(--bg)"/><rect x="10" y="13" width="24" height="24" rx="6" fill="${c}" opacity=".13"/><g stroke="${c}" transform="translate(14 17)" color="${c}">${icon(['circle-help', 'chart-column', 'book-open', 'circle-check'][i], 16)}</g><text x="42" y="30" font-size="14" font-weight="550" fill="var(--h)">${label}</text></g>`).join('')}</svg>`
  return `<div class="page scroll"><div class="greeting">
 <section class="hero"><div><h1>${t('从一个研究问题开始', 'Start with a question')}</h1>
 <p>${t('把笔记、代码和实验结果放到一张路线图里。按项目整理，沿着每一步回看依据与结论。', 'Connect notes, commits and results. Trace each project from its first question to the evidence behind it.')}</p>
 <div class="tools">${newProject()}${demo()}</div></div>
 <div class="heroGraph">${graph}</div></section>
 ${section(t('或从已有资料开始', 'Or start with a source'), btn('import', 'file-up', t('导入项目文件', 'Import project'), 'link'))}
 ${pluginCards(true)}
 <div class="row muted sm" style="margin-top:24px">${icon('shield-check', 17)}${t('项目保存在本机。只有你选择并授权的来源才会被读取。', 'Stored on this device. Only sources you connect can be read.')}</div>
 </div></div>`
}
function projectSummary(p) {
  const n = p.nodes.length,
    done = p.nodes.filter(x => x.status === 'done').length
  return `<div class="box stack"><header class="spread"><div class="row grow">${icon('folder', 20)}<strong class="cut">${esc(p.name)}</strong>${p.demo ? `<span class="tag">${t('示例', 'Example')}</span>` : ''}</div>${ib('projectMenu', 'ellipsis', t('管理项目', 'Manage'), p.id, 'small')}</header>
 <p class="clamp">${esc(p.goal || t('还没有填写研究目标', 'No objective yet'))}</p>
 <div class="progress"><i style="width:${n ? (done / n) * 100 : 0}%"></i></div><div class="spread"><small>${done} / ${n} ${t('步骤已完成', 'steps done')}</small>${btn('switch', 'arrow-right', t('查看路线', 'Open'), 'link small', p.id)}</div></div>`
}
export function overview(s, p) {
  const todo = p.tasks.filter(a => !a.done),
    work = p.nodes.filter(n => n.status === 'doing' || n.status === 'check')
  return page(
    t('项目总览', 'Projects'),
    t('每个项目有自己的路线图、资料和插件。', 'Projects keep their own maps, sources and plugins.'),
    `<div class="cards">${s.projects.map(projectSummary).join('')}</div>
 ${section(esc(p.name), btn('go', 'workflow', t('项目路线', 'Project map'), 'border small', 'map'))}
 <div class="box row wrap between">${count(t('研究方向', 'Directions'), p.groups.length)}${count(t('进行中', 'In progress'), work.filter(x => x.status === 'doing').length)}${count(t('待核对', 'In review'), work.filter(x => x.status === 'check').length)}${count(t('未完成待办', 'Open tasks'), todo.length)}${count(
   t('关联资料', 'Source items'),
   p.sources.reduce((a, b) => a + b.items.length, 0)
 )}</div>
 <div class="twocol"><div>${section(t('当前进展', 'In progress'), all('map'))}${
   work
     .slice(0, 8)
     .map(n => nodeRow(n, true))
     .join('') ||
   `<p class="quiet">${t('暂无进行中或待核对的步骤。', 'No steps in progress or review.')}</p>`
 }</div>
 <div>${section(t('待办', 'Tasks'), all('tasks'))}${
   todo
     .slice(0, 8)
     .map(a => taskRow(a, p))
     .join('') || btn('taskNew', 'plus', t('添加待办', 'Add task'), 'border')
 }</div></div>
 ${section(t('最新动态', 'Recent activity'), all('history'))}${events(p, 5)}`,
    openImport() + newProject()
  )
}
function taskRow(a, p) {
  const n = p.nodes.find(n => n.id === a.node)
  return `<div class="lineitem"><input type="checkbox" aria-label="${t('完成待办', 'Mark task complete')}" data-task="${a.id}" ${a.done ? 'checked' : ''}><div class="copy"><span class="selectable" style="${a.done ? 'color:var(--muted);text-decoration:line-through' : ''}overflow-wrap:anywhere">${esc(a.title)}</span>${a.due ? `<small class="${!a.done && new Date(a.due + 'T23:59:59') < new Date() ? 'error' : ''}">${esc(a.due)}</small>` : ''}${n ? btn('jump', 'link-2', n.title, 'link small', n.id, 'style="max-width:100%;align-self:flex-start"') : ''}</div>${ib('taskEdit', 'pencil', t('编辑', 'Edit'), a.id, 'small')}</div>`
}
function events(p, limit = 250) {
  return (
    p.events
      .slice(0, limit)
      .map(
        e =>
          `<div class="lineitem">${icon('clock-3', 16, 'dim')}<div class="copy"><small>${when(e.at)}</small><span class="selectable">${esc(t(e.zh, e.en))}</span></div>${e.node && p.nodes.some(n => n.id === e.node) ? ib('jump', 'arrow-right', t('查看', 'View'), e.node) : ''}</div>`
      )
      .join('') || `<p class="quiet">${t('暂无动态', 'No activity yet.')}</p>`
  )
}
export function lists(key, p) {
  if (key === 'history')
    return page(
      pageName(key),
      p.name + ' · ' + t('最近 250 条项目记录', 'Last 250 project events'),
      events(p)
    )
  if (key === 'stars')
    return page(
      pageName(key),
      p.name,
      p.nodes
        .filter(x => x.fav)
        .map(n => nodeRow(n, true))
        .join('') ||
        empty(
          'star',
          t('收藏常用步骤', 'Keep steps handy'),
          t(
            '点击节点详情旁的星标，即可在此快速查看。',
            'Click the star in step details to pin a step here.'
          ),
          btn('go', 'workflow', pageName('map'), 'primary', 'map')
        )
    )
  if (key === 'tasks') {
    const tasks = p.tasks
      .slice()
      .sort((a, b) => +a.done - +b.done || (a.due || 'z').localeCompare(b.due || 'z'))
    return page(
      pageName(key),
      p.name + ' · ' + tasks.filter(x => !x.done).length + ' ' + t('项未完成', 'open'),
      tasks.length
        ? tasks.map(x => taskRow(x, p)).join('')
        : empty(
            'square-check',
            t('还没有待办', 'No tasks yet'),
            t(
              '把下一步要做的事写下来，还可以关联到某一个步骤。',
              'Add your next action and link it to a step.'
            )
          ),
      btn('taskNew', 'plus', t('添加待办', 'New task'), 'primary')
    )
  }
}
export function settings(s) {
  const a = s.prefs
  const pref = (label, ctl, sub = '') =>
    `<div class="lineitem"><span class="copy"><span>${label}</span>${sub ? `<small>${sub}</small>` : ''}</span>${ctl}</div>`
  const toggle = (key, txt) =>
    pref(
      txt,
      `<input aria-label="${txt}" data-pref="${key}" type="checkbox" ${a[key] ? 'checked' : ''}>`
    )
  const sel = (key, opts) =>
    `<select class="compact" aria-label="${key}" data-pref="${key}">${opts.map(([k, l]) => `<option value="${k}" ${k === a[key] ? 'selected' : ''}>${l}</option>`).join('')}</select>`
  return page(
    t('偏好设置', 'Settings'),
    t('所有更改仅作用于本机。', 'Changes apply only on this device.'),
    `<div class="twocol"><div><h3>${t('外观和画布', 'Appearance & canvas')}</h3>
 ${pref(
   t('语言', 'Language'),
   sel('lang', [
     ['zh', '简体中文'],
     ['en', 'English']
   ])
 )}
 ${pref(
   t('主题', 'Theme'),
   sel('theme', [
     ['system', t('跟随系统', 'System')],
     ['light', t('浅色', 'Light')],
     ['dark', t('深色', 'Dark')]
   ])
 )}
 ${pref(t('强调色', 'Accent'), `<input type="color" aria-label="Accent" data-pref="accent" value="${a.accent}">`)}
 ${pref(
   t('文字大小', 'Text size'),
   sel(
     'font',
     [13, 14, 15, 16, 17, 18].map(n => [n, n + ' px'])
   )
 )}
 ${pref(
   t('连线粗细', 'Line width'),
   sel(
     'stroke',
     [1, 1.6, 2, 2.5, 3, 4].map(n => [n, n + ' px'])
   )
 )}
 ${toggle('arrows', t('连接箭头', 'Arrows'))}${toggle('grid', t('点阵背景', 'Dot grid'))}${toggle('mini', t('缩略图', 'Mini map'))}${toggle('refs', t('用虚线显示引用', 'Dashed references'))}</div>
 <div><h3>${t('自定义侧栏', 'Customize sidebar')}</h3>
 ${a.order.map((key, i) => pref(`<span class="row">${icon(names[key][0], 16)}${pageName(key)}</span>`, `<span class="row tight">${ib('up', 'arrow-up', t('上移', 'Move up'), key, 'small', i === 0 ? 'disabled' : '')}${ib('down', 'arrow-down', t('下移', 'Move down'), key, 'small', i === a.order.length - 1 ? 'disabled' : '')}<input type="checkbox" aria-label="${pageName(key)}" data-show="${key}" ${a.hide.includes(key) ? '' : 'checked'}></span>`)).join('')}
 ${section(t('插件与同步', 'Plugins & sync'))}${btn('managePlugins', 'puzzle', t('选择插件', 'Choose plugins'), 'border')}${toggle('auto', t('打开应用时自动同步', 'Automatic sync while open'))}
 ${pref(
   t('同步间隔', 'Interval'),
   sel(
     'minutes',
     [5, 15, 30, 60, 120].map(n => [n, n + t(' 分钟', ' min')])
   )
 )}
 <p class="quiet">${t('只读取已启用的插件。休眠或关闭后不会常驻扫描。', 'Only enabled plugins are read. No background service runs after quit.')}</p></div></div>
 ${section(t('本地文件与隐私', 'Local data & privacy'))}
 ${tip(t('资料摘要、步骤和项目设置保存在当前系统账号的应用数据目录。断开插件会清除它的资料缓存，已添加到路线的副本会保留。项目文件不含连接和令牌。', 'Notes, steps and settings stay in your local app data. Disconnecting removes cached items but keeps steps you added. Project files exclude connections and credentials.'), 'shield-check')}
 <div class="spread wrap sectionHead"><small>Research Routes · ${VERSION}</small><div class="row">${btn('help', 'circle-help', t('使用说明', 'Help'), 'border')}${btn('resetPrefs', 'rotate-ccw', t('恢复默认偏好', 'Reset preferences'), 'border')}</div></div>`
  )
}
