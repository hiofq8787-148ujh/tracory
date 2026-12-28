import { $, $$, t, esc, ib, btn, translatedError, toast } from './common.js'
export const opened = () => !!$('#layers').children.length
let waiting = false,
  last = null
export function close(force = false) {
  if (waiting && !force) return false
  $('#layers').replaceChildren()
  if (last?.isConnected) last.focus({ preventScroll: true })
  last = null
  return true
}
export function dialog({
  title,
  content,
  submit,
  apply,
  wide = false,
  red = false,
  left = '',
  after = '',
  init,
  canCancel = true
}) {
  if (waiting) return
  if (!opened()) last = document.activeElement
  const layer = $('#layers')
  layer.innerHTML = `<div class="shade"><form role="dialog" aria-modal="true" aria-labelledby="dialogTitle" class="dialog ${wide ? 'wide' : ''}" autocomplete="off"><header class="spread"><h2 id="dialogTitle">${esc(title)}</h2>${ib('close', 'x', t('关闭', 'Close'))}</header><div class="inside scroll">${content}</div>${submit || after || left ? `<footer>${left}<span class="formerr" role="alert"></span>${after || `${canCancel ? btn('close', '', t('取消', 'Cancel'), 'border') : ''}<button type="submit" class="${red ? 'danger' : 'primary'}">${esc(submit)}</button>`}</footer>` : ''}</form></div>`
  const form = $('form', layer)
  form.onsubmit = async e => {
    e.preventDefault()
    if (!apply || waiting) return
    const body = new FormData(form),
      ok = $('[type=submit]', form),
      orig = ok.innerHTML
    ok.disabled = true
    ok.textContent = t('处理中…', 'Working…')
    const err = $('.formerr', form)
    if (err) err.textContent = ''
    waiting = true
    form.setAttribute('aria-busy', 'true')
    try {
      const next = await apply(body, form)
      waiting = false
      if (next !== false) close()
      if (typeof next === 'function') next()
    } catch (e) {
      if (String(e) !== 'cancelled') {
        const msg = typeof e === 'object' && e?.userText ? e.userText : translatedError(e)
        if (err) err.textContent = msg
        else toast(msg, true)
      }
    } finally {
      waiting = false
      ok.disabled = false
      ok.innerHTML = orig
      form.removeAttribute('aria-busy')
    }
  }
  init?.(form)
  queueMicrotask(() =>
    (
      $('[autofocus]', form) ||
      $('input:not([type=hidden]),textarea,select', form) ||
      $('button', form)
    )?.focus({ preventScroll: true })
  )
}
export function ask(title, text, submit, apply, red = false) {
  dialog({ title, content: `<p class="detailtext">${esc(text)}</p>`, submit, red, apply })
}
export function popup(el, html) {
  close()
  last = el
  const r = el.getBoundingClientRect()
  $('#layers').innerHTML = `<div class="poplayer"><div class="popup">${html}</div></div>`
  const box = $('.popup'),
    rect = box.getBoundingClientRect()
  box.style.left = Math.max(9, Math.min(innerWidth - rect.width - 9, r.left)) + 'px'
  box.style.top =
    (r.bottom + rect.height + 10 < innerHeight ? r.bottom + 5 : Math.max(6, r.top - rect.height - 5)) +
    'px'
  $('button:not([disabled])', box)?.focus()
}
export function busy() {
  return waiting
}
document.addEventListener('pointerdown', e => {
  if ($('.popup') && !e.target.closest('.popup')) close()
})
document.addEventListener('keydown', e => {
  if (!opened()) return
  if (e.key === 'Escape') {
    e.preventDefault()
    close()
  }
  if (e.key === 'Tab') {
    const a = $$(
      'button:enabled,input:enabled,textarea:enabled,summary,select:enabled,[tabindex="0"]',
      $('#layers')
    ).filter(x => x.getClientRects().length)
    if (!a.length) return
    if (e.shiftKey && a[0] === document.activeElement) {
      e.preventDefault()
      a.at(-1).focus()
    }
    if (!e.shiftKey && a.at(-1) === document.activeElement) {
      e.preventDefault()
      a[0].focus()
    }
  }
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && $('.dialog button[type=submit]')) {
    e.preventDefault()
    $('.dialog').requestSubmit()
  }
})
