import { init } from './core.js'
import { t, toast, translatedError } from './common.js'
const api = window.__TAURI__?.core
export const desktop = !!api
export let checkMode = false
export const invoke = (cmd, args = {}) => (desktop ? api.invoke(cmd, args) : Promise.reject('offline'))
const webKey = 'rr-preview-only-v1'
export async function load() {
  const result = desktop
    ? await invoke('load_workspace')
    : { data: localStorage.getItem(webKey), restored: false }
  checkMode = !!result.check
  if (result.restored)
    toast(t('已从上次有效的本机备份恢复。', 'Recovered a previous local snapshot.'), true)
  const s = result.data
    ? JSON.parse(result.data)
    : init(navigator.language?.startsWith('zh') ? 'zh' : 'en')
  if (s.schema !== 1 || !Array.isArray(s.projects) || !s.prefs) throw Error('invalid')
  return s
}
let changed = null,
  job = null,
  failed = false
async function drain() {
  while (changed) {
    const data = JSON.stringify(changed)
    changed = null
    try {
      if (desktop) await invoke('save_workspace', { data })
      else localStorage.setItem(webKey, data)
      failed = false
    } catch (e) {
      failed = true
      toast(translatedError(e === 'size' ? e : 'storage'), true)
    }
  }
}
export function save(s) {
  changed = s
  if (!job)
    job = drain().finally(() => {
      job = null
      if (changed) save(changed)
    })
  return job
}
export async function flushed() {
  while (job) await job
  if (failed) throw Error('storage')
}
export async function exportFile(filename, payload, base64 = false) {
  if (desktop) return invoke('export_file', { filename, payload, base64 })
  const blob = base64
    ? await fetch('data:application/octet-stream;base64,' + payload).then(x => x.blob())
    : new Blob([payload])
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 3000)
  return true
}
export async function importProject() {
  if (desktop) return invoke('import_project')
  return new Promise((resolve, reject) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.json'
    input.onchange = () => {
      const f = input.files[0]
      if (!f || f.size > 16 * 1024 * 1024) reject('size')
      else f.text().then(resolve, reject)
    }
    input.oncancel = () => resolve('')
    input.click()
  })
}
