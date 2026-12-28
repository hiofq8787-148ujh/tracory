import { states, kinds } from './core.js'
export const $ = (s, p = document) => p.querySelector(s)
export const $$ = (s, p = document) => [...p.querySelectorAll(s)]
export const esc = x =>
  String(x ?? '').replace(
    /[&<>"']/g,
    s => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[s]
  )
export let lang = 'zh'
export function language(l) {
  lang = l
  document.documentElement.lang = l === 'en' ? 'en' : 'zh-CN'
}
export const t = (zh, en) => (lang === 'en' ? en : zh)
export const names = {
  home: ['layout-grid', '总览', 'Overview'],
  map: ['workflow', '路线', 'Map'],
  library: ['library', '资料', 'Sources'],
  tasks: ['square-check', '待办', 'Tasks'],
  stars: ['star', '收藏', 'Starred'],
  history: ['history', '动态', 'Activity'],
  plugins: ['puzzle', '插件', 'Plugins'],
  settings: ['settings', '设置', 'Settings']
}
export const pageName = k => t(...names[k].slice(1))
export const titleStatus = k =>
  t(
    ...([
      ['待整理', 'Inbox'],
      ['计划中', 'Planned'],
      ['进行中', 'In progress'],
      ['待核对', 'Review'],
      ['已完成', 'Done'],
      ['已暂停', 'Paused']
    ][states.indexOf(k)] || ['未知', 'Unknown'])
  )
export const titleKind = k =>
  t(
    ...([
      ['步骤', 'Step'],
      ['实验', 'Experiment'],
      ['代码', 'Code'],
      ['记录', 'Note'],
      ['结果', 'Result'],
      ['推导', 'Proof']
    ][kinds.indexOf(k)] || ['其他', 'Other'])
  )
export const symbols = ['box', 'flask-conical', 'code', 'file-text', 'chart-line', 'sigma']
export function icon(k, size = 18, cl = '') {
  if (!window.icons[k]) console.warn('Missing icon', k)
  return `<svg class="i ${cl}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${window.icons[k] || window.icons.circle}</svg>`
}
export const dot = k => `<span class="state ${k}"><i></i>${titleStatus(k)}</span>`
export const glyph = k =>
  `<span class="kind ${k}">${icon(symbols[kinds.indexOf(k)] || 'box', 16)}</span>`
export function btn(act, i, txt, cl = '', id = '', extra = '') {
  return `<button type="button" data-act="${act}" data-id="${esc(id)}" class="${cl}" ${extra}>${i ? icon(i, cl.includes('small') ? 15 : 17) : ''}${txt ? `<span class="cut">${esc(txt)}</span>` : ''}</button>`
}
export function ib(act, i, title, id = '', cl = '', extra = '') {
  return `<button type="button" data-act="${act}" data-id="${esc(id)}" aria-label="${esc(title)}" title="${esc(title)}" class="icon ${cl}" ${extra}>${icon(i, cl.includes('small') ? 16 : 18)}</button>`
}
export function when(v, clock = true) {
  if (!v) return '—'
  const date = new Date(v)
  if (!Number.isFinite(date.getTime())) return '—'
  const iso = date.toLocaleDateString(lang === 'zh' ? 'zh-CN' : 'en-GB', {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric'
  })
  return (
    iso + (clock ? ' ' + date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '')
  )
}
export function opt(labels, current) {
  return labels
    .map(
      ([key, val]) =>
        `<option value="${esc(key)}" ${key === current ? 'selected' : ''}>${esc(val)}</option>`
    )
    .join('')
}
export const field = (name, label, val = '', extra = '', type = 'text') =>
  `<label class="field"><span class="fieldName">${esc(label)}</span><input name="${name}" type="${type}" value="${esc(val)}" ${extra}></label>`
export const area = (name, label, val = '', rows = 3, ph = '', max = 24000) =>
  `<label class="field"><span class="fieldName">${esc(label)}</span><textarea rows="${rows}" maxlength="${max}" placeholder="${esc(ph)}" name="${name}">${esc(val)}</textarea></label>`
export const select = (name, label, options, current, extra = '') =>
  `<label class="field"><span class="fieldName">${esc(label)}</span><select name="${name}" ${extra}>${opt(options, current)}</select></label>`
export const check = (name, text, yes = false, val = 'on') =>
  `<label class="opt"><input type="checkbox" name="${name}" value="${esc(val)}" ${yes ? 'checked' : ''}><span>${esc(text)}</span></label>`
export const tip = (desc, i = 'info', cl = '') =>
  `<div class="tip ${cl}">${icon(i, 17)}<span>${esc(desc)}</span></div>`
export const empty = (i, title, desc, actions = '') =>
  `<div class="empty">${icon(i, 33)}<h2>${esc(title)}</h2><p>${esc(desc)}</p><div class="row wrap">${actions}</div></div>`
export const page = (title, sub, content, actions = '') =>
  `<div class="page scroll"><div class="content"><div class="spread headline"><div><h1>${esc(title)}</h1>${sub ? `<p>${esc(sub)}</p>` : ''}</div><div class="tools wrap">${actions}</div></div>${content}</div></div>`
export const clamp = (x, min, max) => Math.min(max, Math.max(min, x))
export const clip = (text, n = 160) => (text.length > n ? text.slice(0, n - 1) + '…' : text)
let timer
export function toast(msg, error = false) {
  const el = $('#toast')
  el.textContent = msg
  el.className = error ? 'error' : ''
  clearTimeout(timer)
  timer = setTimeout(
    () => {
      el.textContent = ''
    },
    error ? 7200 : 3300
  )
}
export const translatedError = m =>
  ({
    required: t('请补全名称和方向。', 'Enter a name and direction.'),
    limit: t(
      '一个项目最多容纳 2,000 个步骤。请选择较少的资料。',
      'Up to 2,000 steps per project. Choose fewer items.'
    ),
    invalid: t(
      '文件内容不符合项目格式，原项目没有变化。',
      'Invalid project. Existing work was left intact.'
    ),
    cycle: t(
      '这些前置步骤会形成循环。要表达互相关联，请改用引用。',
      'These dependencies form a loop. Use references for mutual links.'
    ),
    locked: t('另一个窗口正在使用这个工作区。', 'Another window is using this workspace.'),
    cancelled: t('已取消', 'Cancelled'),
    network: t(
      '无法连接到服务，请检查网络。旧资料仍然保留。',
      'Could not connect. Previous data is preserved.'
    ),
    auth: t(
      '需要重新授权。请检查访问令牌或共享权限。',
      'Check the token or sharing permissions and reauthorize.'
    ),
    missing: t(
      '找不到来源，或没有读取权限。请核对地址和授权。',
      'Source not found or access denied. Check the address and permissions.'
    ),
    rate: t(
      '达到服务的访问频率限制，请稍后重试。',
      'The service has limited requests. Try again later.'
    ),
    git: t(
      '未找到可用的 Git 或仓库。请选择含 .git 的目录并检查 Git 安装。',
      'Select a repository containing .git and check your Git installation.'
    ),
    folder: t(
      '无法读取所选目录。请检查访问权限，避免选择整个磁盘或主目录。',
      'Choose a readable project folder, not a drive or home directory.'
    ),
    address: t(
      '请输入有效的仓库、分支或 Notion 页面地址。',
      'Check the repository, branch or Notion page address.'
    ),
    keychain: t(
      '无法使用系统凭据库。取消勾选「记住令牌」后可在本次会话使用。',
      'Secure storage is unavailable. Uncheck Remember token for session access.'
    ),
    disconnected: t(
      '没有本机授权，请断开后重新连接。',
      'No local permission. Disconnect and reconnect.'
    ),
    size: t('数据超过安全大小，请缩小范围。', 'Data is too large. Choose a smaller source.'),
    storage: t('无法保存，请检查磁盘空间与权限。', 'Save failed. Check disk space and permissions.'),
    offline: t('请使用桌面应用连接本地文件或网络服务。', 'Use the desktop app to connect sources.'),
    feed: t(
      '插件文件格式不正确。请核对版本、唯一 ID 和必填字段。',
      'Check the feed version, unique IDs and required fields.'
    ),
    obsidian: t(
      '未能打开 Obsidian。请确认已安装，并已在 Obsidian 中打开该库。',
      'Unable to open Obsidian. Make sure the app is installed and the vault is registered.'
    ),
    blocked: t('此链接不在允许的来源范围内。', 'This link is outside the allowed origins.')
  })[String(m?.message || m)] ||
  t(
    '操作未完成，请检查输入和来源权限。',
    'Could not complete the action. Check your input and permissions.'
  )
export function reading(text) {
  const math = (source, displayMode) => {
    if (source.length > 2400 || !window.katex) return esc(source)
    try {
      return window.katex.renderToString(source, {
        displayMode,
        throwOnError: true,
        trust: false,
        strict: 'error',
        maxExpand: 200,
        maxSize: 8
      })
    } catch {
      return esc(source)
    }
  }
  const body = String(text || '')
    .slice(0, 60000)
    .split(/(\$\$[\s\S]*?\$\$)/g)
    .map((s, i) => {
      if (i % 2) return math(s.slice(2, -2), true)
      return s
        .split('\n')
        .map(line => {
          const inner = line
            .split(/(\$[^\n$]+\$)/g)
            .map((item, k) =>
              k % 2
                ? math(item.slice(1, -1), false)
                : esc(item).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
            )
            .join('')
          return /^#{1,4} /.test(line) ? '<h3>' + inner.replace(/^#+ /, '') + '</h3>' : inner
        })
        .join('<br>')
    })
    .join('')
  return `<div class="reading">${body}</div>`
}
