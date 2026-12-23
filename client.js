/* global window, fetch */
/**
 * 人在模式 · dsh-presence-mode — browser half.
 *
 * One entry in `conversation.input.dock` (directly above the composer). The
 * slim bar carries the per-chat switch; when the model calls in_person_ask,
 * the same entry shows the question card. All text comes from the locale
 * service and all colors come from the live DSH theme tokens.
 */
window.__ModuleLoader__.load({
  id: 'dsh-presence-mode',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'dsh-presence-mode'
    const API = '/dsh-presence-mode'
    const DRAFT_PREFIX = 'dsh-presence-mode:draft:'
    const MAX_ANSWER = 4000
    const DRAFT_MAX_AGE_MS = 35 * 60 * 1000

    const DICTIONARIES = {
      en: {
        'mode.label': 'In-person mode',
        'mode.hintOff': 'Turns on for this chat only — AI pauses at key ambiguities',
        'mode.hintOn': 'On for this chat · AI pauses to ask when a decision matters',
        'mode.hintPending': 'AI is waiting for your answer',
        'mode.loading': 'Checking mode…',
        'mode.offline': 'Can’t reach the plugin — retrying…',
        'mode.toggleFailed': 'Couldn’t change the mode. Please try again.',
        'mode.switchAria': 'Toggle in-person mode',
        'card.ariaLabel': 'AI question for you',
        'card.eyebrow': 'AI wants your input',
        'card.waiting': 'Waiting for you',
        'card.optionsGroup': 'Suggested answers',
        'card.optionsCaption': 'Options are editable — adjust one, then send your answer',
        'card.optionRadio': 'Select option {n}',
        'card.optionInput': 'Option {n} — editable',
        'card.customLabel': 'Other — write your own answer',
        'card.customPlaceholder': 'Write your own answer…',
        'card.skipLabel': 'Skip — let AI decide',
        'card.skipDesc': 'Leave this one to AI; it will state its assumption and continue',
        'card.skipReadyHint': 'Once sent, AI will decide and state its assumption',
        'card.chooseHint': 'Choose 1–5, or edit an option and send it',
        'card.readyHint': 'AI will continue with exactly what you send',
        'card.emptyAnswer': 'Answer can’t be empty — choose 5 to skip',
        'card.tooLong': 'Answers can’t exceed 4,000 characters — shorten it and try again.',
        'card.send': 'Send answer',
        'card.sending': 'Sending…',
        'card.sentOption': 'Answer sent — AI is continuing…',
        'card.sentSkip': 'Skipped — AI will decide and continue.',
        'card.sendFailed': 'Couldn’t send your answer. Please try again.',
        'card.stale': 'This question has already ended.',
        'card.endedElsewhere': 'This question has ended — no answer is needed.',
        'card.turnOffNotice': 'Mode turned off — AI will decide this one itself.',
        'a11y.questionReady': 'AI is waiting for your answer: {question}',
      },
      zh: {
        'mode.label': '人在模式',
        'mode.hintOff': '仅为本会话开启：AI 会在关键歧义处先停下来问你',
        'mode.hintOn': '本会话已开启 · 有疑问会先停下来问你',
        'mode.hintPending': 'AI 正在等你回答',
        'mode.loading': '正在读取状态…',
        'mode.offline': '暂时连不上插件，正在重试…',
        'mode.toggleFailed': '切换失败，请重试。',
        'mode.switchAria': '切换人在模式',
        'card.ariaLabel': 'AI 提问',
        'card.eyebrow': 'AI 想听听你的意见',
        'card.waiting': '等待你的回答',
        'card.optionsGroup': '候选回答',
        'card.optionsCaption': '选项可直接修改，改好后点「发送回答」',
        'card.optionRadio': '选择选项 {n}',
        'card.optionInput': '选项 {n}（可直接编辑）',
        'card.customLabel': '其他（自己写）',
        'card.customPlaceholder': '写下你的回答…',
        'card.skipLabel': '跳过，让 AI 自己决定',
        'card.skipDesc': '不回答这一题，AI 会说明假设后继续',
        'card.skipReadyHint': '发送后，AI 会自行决定并说明其假设',
        'card.chooseHint': '先选择 1–5，或改好选项后发送',
        'card.readyHint': '发送后，AI 会严格按你最终发送的文字继续',
        'card.emptyAnswer': '答案不能为空，或选择 5 跳过',
        'card.tooLong': '回答最多 4000 个字符，请缩短后再发送。',
        'card.send': '发送回答',
        'card.sending': '发送中…',
        'card.sentOption': '回答已发送，AI 正在继续…',
        'card.sentSkip': '已跳过，让 AI 自己决定。',
        'card.sendFailed': '发送失败，请重试。',
        'card.stale': '这个问题已经结束。',
        'card.endedElsewhere': '这个问题已经结束，无需再回答。',
        'card.turnOffNotice': '已关闭，这个问题交给 AI 自己决定。',
        'a11y.questionReady': 'AI 正在等你回答：{question}',
      },
    }

    const CSS = `
.dsh-pm-dock{width:100%;max-width:var(--dsh-composer-card-max-width,var(--dsh-chat-content-width,760px));margin:0 auto;box-sizing:border-box;display:flex;flex-direction:column;gap:8px;color:var(--dsw-alias-label-primary);font:inherit;text-align:left}
.dsh-pm-dock *,.dsh-pm-dock *::before,.dsh-pm-dock *::after{box-sizing:border-box}
.dsh-pm-bar{display:flex;align-items:center;gap:9px;min-height:36px;padding:6px 8px 6px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary)}
.dsh-pm-bar.is-on{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 40%,var(--dsw-alias-border-l1))}
.dsh-pm-dot{width:7px;height:7px;border-radius:50%;flex:0 0 auto;background:var(--dsw-alias-state-idle-primary);transition:background .15s ease,box-shadow .15s ease}
.dsh-pm-bar.is-on .dsh-pm-dot{background:var(--dsw-alias-brand-primary);box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-brand-primary) 16%,transparent)}
.dsh-pm-label{flex:0 0 auto;font-size:13px;line-height:20px;font-weight:600;white-space:nowrap}
.dsh-pm-status{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.dsh-pm-status.is-waiting{color:var(--dsw-alias-brand-primary);font-weight:500}
.dsh-pm-switch{position:relative;flex:0 0 auto;width:38px;height:22px;padding:0;border:0;border-radius:999px;background:var(--dsw-alias-state-idle-primary);cursor:pointer;transition:background .15s ease}
.dsh-pm-switch[aria-checked="true"]{background:var(--dsw-alias-brand-primary)}
.dsh-pm-switch:disabled{opacity:.55;cursor:default}
.dsh-pm-switch:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.dsh-pm-knob{position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:50%;background:var(--dsw-alias-bg-base);box-shadow:0 1px 2px rgba(0,0,0,.3);transition:transform .15s ease}
.dsh-pm-switch[aria-checked="true"] .dsh-pm-knob{transform:translateX(16px)}
.dsh-pm-card{display:flex;flex-direction:column;gap:10px;max-height:min(72dvh,640px);overflow-y:auto;overscroll-behavior:contain;scrollbar-gutter:stable;padding:14px 16px 13px;border:1px solid var(--dsw-alias-border-l2);border-radius:16px;background:var(--dsw-alias-bg-layer-1);box-shadow:0 8px 24px rgba(0,0,0,.14);color:var(--dsw-alias-label-primary);animation:dsh-pm-rise .18s ease both}
@keyframes dsh-pm-rise{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:translateY(0)}}
.dsh-pm-head{display:flex;align-items:center;justify-content:space-between;gap:10px;min-width:0}
.dsh-pm-eyebrow{display:inline-flex;align-items:center;gap:6px;min-width:0;font-size:11px;line-height:16px;font-weight:600;letter-spacing:.035em;color:var(--dsw-alias-brand-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dsh-pm-eyebrow-mark{width:6px;height:6px;border-radius:50%;flex:0 0 auto;background:var(--dsw-alias-brand-primary);box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-brand-primary) 15%,transparent)}
.dsh-pm-wait-chip{flex:0 0 auto;display:inline-flex;align-items:center;height:22px;padding:0 8px;border-radius:999px;font-size:11px;line-height:16px;font-weight:500;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1)}
.dsh-pm-question{margin:0;font-size:16px;line-height:24px;font-weight:600;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}
.dsh-pm-context{margin:0;font-size:13px;line-height:20px;color:var(--dsw-alias-label-secondary);white-space:pre-wrap;overflow-wrap:anywhere}
.dsh-pm-options-caption{margin-top:1px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.dsh-pm-options{display:flex;flex-direction:column;gap:6px}
.dsh-pm-option{display:flex;align-items:flex-start;gap:8px;width:100%;min-width:0;padding:6px 8px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-2);transition:border-color .12s ease,background .12s ease,box-shadow .12s ease}
.dsh-pm-option:hover{border-color:var(--dsw-alias-border-l2)}
.dsh-pm-option.is-selected{border-color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 7%,var(--dsw-alias-bg-layer-2))}
.dsh-pm-option:focus-within{border-color:var(--dsw-alias-brand-primary);box-shadow:0 0 0 2px color-mix(in srgb,var(--dsw-alias-brand-primary) 16%,transparent)}
.dsh-pm-radio{display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;width:20px;height:20px;margin:1px 0 0;padding:0;border:1.5px solid var(--dsw-alias-border-l2);border-radius:50%;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:1;font-weight:600;cursor:pointer;transition:border-color .12s ease,background .12s ease,color .12s ease}
.dsh-pm-radio:hover{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary)}
.dsh-pm-radio:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.dsh-pm-radio:disabled{opacity:.55;cursor:default}
.dsh-pm-option.is-selected>.dsh-pm-radio,.dsh-pm-skip.is-selected>.dsh-pm-radio{border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-base)}
.dsh-pm-option:has(.dsh-pm-radio[aria-checked="true"]){border-color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 7%,var(--dsw-alias-bg-layer-2))}
.dsh-pm-option-input{flex:1 1 auto;width:100%;min-width:0;max-height:132px;margin:0;padding:1px 2px;border:0;outline:0;border-radius:0;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:14px;line-height:22px;resize:none;field-sizing:content;overflow-y:auto}
.dsh-pm-option-input::placeholder{color:var(--dsw-alias-label-secondary);opacity:.8}
.dsh-pm-option-input:disabled{opacity:.65;cursor:default}
.dsh-pm-textarea{display:block;min-height:44px;max-height:160px;overflow-y:auto}
.dsh-pm-skip{display:flex;align-items:flex-start;gap:8px;width:100%;min-width:0;padding:6px 8px;border:1px dashed var(--dsw-alias-border-l2);border-radius:10px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;text-align:left;cursor:pointer;transition:border-color .12s ease,background .12s ease}
.dsh-pm-skip:hover{border-color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 4%,transparent)}
.dsh-pm-skip.is-selected{border-style:solid;border-color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 7%,var(--dsw-alias-bg-layer-2))}
.dsh-pm-skip:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.dsh-pm-skip:disabled{opacity:.65;cursor:default}
.dsh-pm-skip-text{display:flex;flex:1 1 auto;flex-direction:column;gap:1px;min-width:0}
.dsh-pm-skip-title{font-size:14px;line-height:22px;font-weight:500}
.dsh-pm-skip-desc{font-size:12px;line-height:17px;color:var(--dsw-alias-label-secondary)}
.dsh-pm-foot{display:flex;align-items:center;justify-content:space-between;gap:8px 12px;flex-wrap:wrap;padding-top:1px}
.dsh-pm-foot-hint{flex:1 1 170px;min-width:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.dsh-pm-foot-hint.is-invalid{color:var(--dsw-alias-label-primary);font-weight:500}
.dsh-pm-foot-hint.is-invalid::before{content:'';display:inline-block;width:6px;height:6px;margin-right:6px;border-radius:50%;background:var(--dsw-alias-state-warn-primary);vertical-align:middle}
.dsh-pm-send{flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;height:34px;margin-left:auto;padding:0 16px;border:0;border-radius:9px;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-base);font:inherit;font-size:13px;line-height:18px;font-weight:600;white-space:nowrap;cursor:pointer;transition:filter .12s ease,opacity .12s ease}
.dsh-pm-send:hover:not(:disabled){filter:brightness(1.06)}
.dsh-pm-send:disabled{opacity:.42;cursor:default}
.dsh-pm-send:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.dsh-pm-notice{display:flex;align-items:flex-start;gap:6px;font-size:12px;line-height:18px;padding:0 2px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.dsh-pm-notice::before{content:'';flex:0 0 auto;width:6px;height:6px;margin-top:6px;border-radius:50%;background:var(--dsw-alias-state-idle-primary)}
.dsh-pm-notice.is-success::before{background:var(--dsw-alias-state-success-primary)}
.dsh-pm-notice.is-error{color:var(--dsw-alias-label-primary);font-weight:500}
.dsh-pm-notice.is-error::before{background:var(--dsw-alias-state-error-primary)}
.dsh-pm-sr{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
@media (max-width:560px){
  .dsh-pm-card{padding:12px 12px 11px;gap:9px}
  .dsh-pm-question{font-size:15px;line-height:23px}
  .dsh-pm-foot-hint{flex-basis:100%}
  .dsh-pm-send{width:100%;margin-left:0}
}
@media (prefers-reduced-motion:reduce){
  .dsh-pm-card{animation:none}
  .dsh-pm-dot,.dsh-pm-switch,.dsh-pm-knob,.dsh-pm-option,.dsh-pm-radio,.dsh-pm-skip{transition:none}
}
`

    function stopKey(event) {
      event.stopPropagation()
    }

    function draftKey(id) {
      return DRAFT_PREFIX + id
    }

    function readDraft(id) {
      try {
        const raw = window.localStorage.getItem(draftKey(id))
        if (!raw) return undefined
        const value = JSON.parse(raw)
        return value && typeof value === 'object' ? value : undefined
      } catch {
        return undefined
      }
    }

    function writeDraft(id, value) {
      try {
        window.localStorage.setItem(draftKey(id), JSON.stringify({ ...value, savedAt: Date.now() }))
      } catch {}
    }

    function clearDraft(id) {
      try {
        window.localStorage.removeItem(draftKey(id))
      } catch {}
    }

    function listDraftKeys() {
      const keys = []
      try {
        for (let index = 0; index < window.localStorage.length; index += 1) {
          const key = window.localStorage.key(index)
          if (typeof key === 'string' && key.indexOf(DRAFT_PREFIX) === 0) keys.push(key)
        }
      } catch {}
      return keys
    }

    // A draft for a question that has ended while this chat was unmounted can
    // still be removed when the chat is opened again: every draft records its
    // sessionId. Anything never revisited is swept by age on the next mount.
    function pruneSessionDrafts(sessionId, keepId) {
      for (const key of listDraftKeys()) {
        const id = key.slice(DRAFT_PREFIX.length)
        if (id === keepId) continue
        try {
          const raw = window.localStorage.getItem(key)
          if (!raw) continue
          const value = JSON.parse(raw)
          if (value && value.sessionId === sessionId) window.localStorage.removeItem(key)
        } catch {
          try { window.localStorage.removeItem(key) } catch {}
        }
      }
    }

    function pruneStaleDrafts() {
      const now = Date.now()
      for (const key of listDraftKeys()) {
        try {
          const raw = window.localStorage.getItem(key)
          if (!raw) continue
          const value = JSON.parse(raw)
          const savedAt = Number(value && value.savedAt)
          if (!Number.isFinite(savedAt) || now - savedAt > DRAFT_MAX_AGE_MS) window.localStorage.removeItem(key)
        } catch {
          try { window.localStorage.removeItem(key) } catch {}
        }
      }
    }

    function selectionAllowed(value, optionCount) {
      if (value === '' || value === 'custom' || value === 'skip') return true
      const match = /^option:(\d+)$/.exec(value)
      if (!match) return false
      const index = Number(match[1])
      return Number.isInteger(index) && index >= 1 && index <= optionCount
    }

    function pendingEqual(a, b) {
      if (a === b) return true
      if (!a || !b) return false
      if (a.id !== b.id || a.question !== b.question || a.context !== b.context) return false
      if (a.createdAt !== b.createdAt || a.expiresAt !== b.expiresAt) return false
      if (!Array.isArray(a.options) || !Array.isArray(b.options) || a.options.length !== b.options.length) return false
      for (let index = 0; index < a.options.length; index += 1) {
        if (a.options[index] !== b.options[index]) return false
      }
      return true
    }

    async function postJson(path, body) {
      const response = await fetch(API + path, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(body),
      })
      let data
      try {
        data = await response.json()
      } catch {
        data = undefined
      }
      return { response, data }
    }

    const TRIGGER_CSS = `
.dsh-pm-trigger{display:inline-flex;align-items:center;gap:4px;min-width:0;max-width:220px;height:28px;padding:0 4px 0 12px;border:none;border-radius:var(--dsw-radius-sm,8px);outline:none;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;line-height:20px;font-weight:500;cursor:pointer}
@media (hover:hover){.dsh-pm-trigger:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,var(--dsw-alias-label-secondary) 12%,transparent))}}
.dsh-pm-trigger:focus-visible{box-shadow:0 0 0 2px var(--dsw-focus-ring-color,var(--dsw-alias-brand-primary))}
.dsh-pm-trigger:disabled{color:var(--dsw-alias-label-dimmed,var(--dsw-alias-label-secondary));cursor:default}
.dsh-pm-trigger.is-on{color:var(--dsw-alias-label-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 8%,transparent)}
@media (hover:hover){.dsh-pm-trigger.is-on:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,var(--dsw-alias-brand-primary) 12%,transparent))}}
.dsh-pm-trigger-icon{display:inline-flex;flex:0 0 auto}
.dsh-pm-trigger-icon svg{display:block;width:16px;height:16px}
.dsh-pm-trigger-label{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-pm-trigger-state{display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;width:16px;height:16px}
.dsh-pm-trigger-dot{box-sizing:border-box;width:7px;height:7px;border-radius:50%;border:1.5px solid var(--dsw-alias-label-caption,var(--dsw-alias-label-secondary));background:transparent}
.dsh-pm-trigger.is-on .dsh-pm-trigger-dot{border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-brand-primary);box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-brand-primary) 16%,transparent)}
.dsh-pm-trigger:disabled .dsh-pm-trigger-dot{opacity:.55}
.dsh-pm-trigger.is-waiting .dsh-pm-trigger-dot{animation:dsh-pm-pulse 1.5s ease-in-out infinite}
@keyframes dsh-pm-pulse{0%,100%{box-shadow:0 0 0 2px color-mix(in srgb,var(--dsw-alias-brand-primary) 16%,transparent)}50%{box-shadow:0 0 0 4px color-mix(in srgb,var(--dsw-alias-brand-primary) 8%,transparent)}}
@container (max-width:460px){.dsh-pm-trigger-icon~.dsh-pm-trigger-label{display:none}}
@media (prefers-reduced-motion:reduce){.dsh-pm-trigger.is-waiting .dsh-pm-trigger-dot{animation:none}}
`

    const sessionStores = new Map()

    function initialState() {
      return {
        loaded: false,
        offline: false,
        active: false,
        pending: null,
        sending: false,
        toggling: false,
        notice: null,
      }
    }

    function createPresenceStore(sessionId) {
      let state = initialState()
      let retained = 0
      let polling = false
      let generation = 0
      let pollTimer
      let noticeTimer
      let pollMs = 1400
      let mutationSeq = 0
      let focusTarget = null
      const subscribers = new Set()

      const notify = () => {
        for (const listener of [...subscribers]) {
          try { listener() } catch {}
        }
      }

      const update = (patch) => {
        state = { ...state, ...patch }
        notify()
      }

      const clearNoticeTimer = () => {
        if (noticeTimer !== undefined) clearTimeout(noticeTimer)
        noticeTimer = undefined
      }

      const setNotice = (notice) => {
        clearNoticeTimer()
        state = { ...state, notice }
        if (notice && notice.kind !== 'error') {
          const current = notice
          noticeTimer = setTimeout(() => {
            noticeTimer = undefined
            if (state.notice === current) update({ notice: null })
          }, 5500)
        }
        notify()
      }

      const applySnapshot = (data) => {
        const nextActive = data.active === true
        const nextPending = data.pending && typeof data.pending === 'object' ? data.pending : null
        const previous = state.pending
        const previousId = previous && previous.id ? previous.id : ''
        const nextId = nextPending && nextPending.id ? nextPending.id : ''
        if (previousId && previousId !== nextId) clearDraft(previousId)
        pruneSessionDrafts(sessionId, nextId)
        pollMs = nextActive || nextPending ? 550 : 1400
        const pendingUnchanged = pendingEqual(previous, nextPending)
        const patch = {
          loaded: true,
          offline: false,
          active: nextActive,
          pending: pendingUnchanged ? previous : nextPending,
        }
        if (nextPending && !pendingUnchanged) patch.notice = null
        update(patch)
        if (previousId && !nextId) setNotice({ kind: 'info', key: 'card.endedElsewhere' })
      }

      const startPolling = () => {
        if (polling) return
        polling = true
        const currentGen = ++generation
        clearNoticeTimer()
        mutationSeq += 1
        pollMs = 1400
        state = initialState()
        notify()
        pruneStaleDrafts()

        const tick = async () => {
          if (!polling || currentGen !== generation) return
          const seq = mutationSeq
          let succeeded = false
          try {
            const response = await fetch(API + '/state?sessionId=' + encodeURIComponent(sessionId), {
              cache: 'no-store',
              headers: { accept: 'application/json' },
            })
            if (!polling || currentGen !== generation) return
            if (response.ok) {
              const data = await response.json()
              if (!polling || currentGen !== generation) return
              if (data && data.ok === true) {
                succeeded = true
                if (seq === mutationSeq) applySnapshot(data)
              }
            }
          } catch {}
          if (!polling || currentGen !== generation) return
          if (!succeeded) update({ offline: true })
          pollTimer = setTimeout(tick, pollMs)
        }
        tick()
      }

      const stopPolling = () => {
        if (!polling) return
        polling = false
        generation += 1
        if (pollTimer !== undefined) clearTimeout(pollTimer)
        pollTimer = undefined
        clearNoticeTimer()
        state = initialState()
        notify()
      }

      const retain = () => {
        retained += 1
        if (retained === 1) startPolling()
        let released = false
        return () => {
          if (released) return
          released = true
          retained = Math.max(0, retained - 1)
          if (retained === 0) stopPolling()
        }
      }

      // The trigger and the card are two slots of one client plugin. This store
      // is their single source of truth, so an answer/off click updates both
      // immediately instead of waiting for another poll.
      const toggle = async () => {
        if (!state.loaded || state.toggling || state.sending) return
        const currentGen = generation
        const nextActive = !state.active
        const hadPending = Boolean(state.pending && state.pending.id)
        mutationSeq += 1
        update({ toggling: true, notice: null })
        let data
        try {
          const result = await postJson('/mode', { sessionId, active: nextActive })
          if (result.response.ok && result.data && result.data.ok === true) data = result.data
        } catch {}
        if (!polling || currentGen !== generation) return
        mutationSeq += 1
        if (data) {
          const enabled = data.active === true
          pollMs = enabled ? 550 : 1400
          if (enabled) {
            update({ toggling: false, offline: false, active: true })
          } else {
            if (state.pending && state.pending.id) clearDraft(state.pending.id)
            update({ toggling: false, offline: false, active: false, pending: null })
            if (hadPending) setNotice({ kind: 'success', key: 'card.turnOffNotice' })
            if (typeof focusTarget === 'function') {
              try { focusTarget() } catch {}
            }
          }
        } else {
          update({ toggling: false })
          setNotice({ kind: 'error', key: 'mode.toggleFailed' })
        }
      }

      const sendAnswer = async (body, skipped) => {
        if (!state.pending || state.sending || state.toggling) return
        const currentGen = generation
        const pendingAtSend = state.pending
        mutationSeq += 1
        update({ sending: true, notice: null })
        let result = { kind: 'error', key: 'card.sendFailed' }
        try {
          const { response, data } = await postJson('/answer', body)
          if (response.ok && data && data.ok === true) result = { kind: 'success', key: skipped ? 'card.sentSkip' : 'card.sentOption' }
          else if (response.status === 409) result = { kind: 'stale' }
          else if (response.status === 400 && data && data.code === 'ANSWER_TOO_LONG') result = { kind: 'error', key: 'card.tooLong' }
          else if (response.status === 400 && data && data.code === 'ANSWER_EMPTY') result = { kind: 'error', key: 'card.emptyAnswer' }
        } catch {}
        if (!polling || currentGen !== generation) return
        mutationSeq += 1
        if (result.kind === 'success') {
          clearDraft(pendingAtSend.id)
          pollMs = 550
          const stillSame = state.pending && state.pending.id === pendingAtSend.id
          update(stillSame ? { sending: false, pending: null } : { sending: false })
          setNotice({ kind: 'success', key: result.key })
          if (typeof focusTarget === 'function') {
            try { focusTarget() } catch {}
          }
        } else if (result.kind === 'stale') {
          clearDraft(pendingAtSend.id)
          pollMs = 550
          const stillSame = state.pending && state.pending.id === pendingAtSend.id
          update(stillSame ? { sending: false, pending: null } : { sending: false })
          setNotice({ kind: 'error', key: 'card.stale' })
          if (typeof focusTarget === 'function') {
            try { focusTarget() } catch {}
          }
        } else {
          update({ sending: false })
          setNotice({ kind: 'error', key: result.key })
        }
      }

      const setFocusTarget = (fn) => {
        focusTarget = fn
        return () => {
          if (focusTarget === fn) focusTarget = null
        }
      }

      return {
        sessionId,
        subscribe(listener) {
          subscribers.add(listener)
          return () => { subscribers.delete(listener) }
        },
        getSnapshot() {
          return state
        },
        retain,
        toggle,
        sendAnswer,
        setNotice,
        setFocusTarget,
      }
    }

    function getPresenceStore(sessionId) {
      let store = sessionStores.get(sessionId)
      if (!store) {
        store = createPresenceStore(sessionId)
        sessionStores.set(sessionId, store)
      }
      return store
    }

    function usePresence(sessionId) {
      const store = React.useMemo(() => getPresenceStore(sessionId), [sessionId])
      const snapshot = React.useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
      React.useEffect(() => store.retain(), [store])
      return { store, snapshot }
    }

    function presenceGlyph() {
      return h(
        'svg',
        {
          viewBox: '0 0 16 16',
          width: 16,
          height: 16,
          fill: 'none',
          xmlns: 'http://www.w3.org/2000/svg',
          'aria-hidden': 'true',
          focusable: 'false',
        },
        h('path', {
          d: 'M4.3 2.2h7.4c1.55 0 2.8 1.25 2.8 2.8v4.5c0 1.55-1.25 2.8-2.8 2.8H8.2l-3.05 1.95.46-1.95H4.3a2.8 2.8 0 0 1-2.8-2.8V5c0-1.55 1.25-2.8 2.8-2.8Z',
          stroke: 'currentColor',
          strokeWidth: 1.4,
          strokeLinejoin: 'round',
        }),
        h('circle', { cx: 8, cy: 7.1, r: 1.65, fill: 'currentColor' }),
      )
    }

    function PresenceTrigger(props) {
      const t = typeof props.t === 'function' ? props.t : (typeof props.fallbackT === 'function' ? props.fallbackT : (key) => key)
      const sessionId = props.sessionId ? String(props.sessionId) : ''
      const { store, snapshot: state } = usePresence(sessionId)
      const buttonRef = React.useRef(null)

      React.useEffect(() => store.setFocusTarget(() => {
        const node = buttonRef.current
        if (!node || typeof node.focus !== 'function') return
        try {
          node.focus({ preventScroll: true })
        } catch {
          try { node.focus() } catch {}
        }
      }), [store])

      if (!sessionId) return null

      const active = state.active === true
      const hasPending = Boolean(state.pending && state.pending.id)
      const busy = state.toggling || state.sending
      const disabled = !state.loaded || busy
      const hint = !state.loaded
        ? t(state.offline ? 'mode.offline' : 'mode.loading')
        : !state.active
          ? t('mode.hintOff')
          : hasPending
            ? t('mode.hintPending')
            : t('mode.hintOn')
      const className = 'dsh-pm-trigger' + (active ? ' is-on' : '') + (active && hasPending ? ' is-waiting' : '')

      return h(
        React.Fragment,
        null,
        h('style', null, CSS + TRIGGER_CSS),
        h(
          'button',
          {
            ref: buttonRef,
            type: 'button',
            role: 'switch',
            className,
            'aria-checked': active ? 'true' : 'false',
            'aria-label': t('mode.label'),
            'aria-busy': busy ? 'true' : undefined,
            title: hint,
            disabled,
            onClick: () => { void store.toggle() },
            onKeyDown: stopKey,
            'data-dsh-presence-mode': 'trigger',
            'data-active': active ? 'true' : 'false',
          },
          h('span', { className: 'dsh-pm-trigger-icon' }, presenceGlyph()),
          h('span', { className: 'dsh-pm-trigger-label' }, t('mode.label')),
          h('span', { className: 'dsh-pm-trigger-state', 'aria-hidden': 'true' }, h('span', { className: 'dsh-pm-trigger-dot' })),
        ),
      )
    }

    function PresenceDock(props) {
      const t = typeof props.t === 'function' ? props.t : (typeof props.fallbackT === 'function' ? props.fallbackT : (key) => key)
      const sessionId = props.sessionId ? String(props.sessionId) : ''
      const { store, snapshot: state } = usePresence(sessionId)
      const pending = state.pending
      const sending = state.sending
      const notice = state.notice
      const busy = state.sending || state.toggling

      const [optionTexts, setOptionTexts] = React.useState([])
      const [selected, setSelected] = React.useState('')
      const [customText, setCustomText] = React.useState('')
      const pendingId = pending && pending.id ? pending.id : ''

      // Initialize the editor for each new question, restoring a same-browser
      // draft left by a reload. The store clears drafts when questions end.
      React.useEffect(() => {
        if (!pendingId) {
          setOptionTexts([])
          setSelected('')
          setCustomText('')
          return
        }
        const baseOptions = pending && Array.isArray(pending.options) ? pending.options.slice() : []
        const saved = readDraft(pendingId)
        let texts = baseOptions
        let nextSelected = ''
        let nextCustom = ''
        if (saved) {
          if (Array.isArray(saved.optionTexts) && saved.optionTexts.length === baseOptions.length
            && saved.optionTexts.every((value) => typeof value === 'string')) {
            texts = saved.optionTexts.slice().map((value) => value.slice(0, MAX_ANSWER))
          }
          if (typeof saved.customText === 'string') nextCustom = saved.customText.slice(0, MAX_ANSWER)
          if (typeof saved.selected === 'string' && selectionAllowed(saved.selected, baseOptions.length)) {
            nextSelected = saved.selected
          }
        }
        setOptionTexts(texts)
        setSelected(nextSelected)
        setCustomText(nextCustom)
      }, [pendingId])

      const saveDraft = (patch) => {
        if (!pendingId) return
        writeDraft(pendingId, {
          sessionId,
          optionTexts: patch.optionTexts !== undefined ? patch.optionTexts : optionTexts,
          selected: patch.selected !== undefined ? patch.selected : selected,
          customText: patch.customText !== undefined ? patch.customText : customText,
        })
      }

      const choose = (value) => {
        if (!pendingId || busy) return
        setSelected(value)
        store.setNotice(null)
        saveDraft({ selected: value })
      }

      const editOption = (index, value) => {
        if (!pendingId || busy) return
        const nextTexts = optionTexts.slice()
        nextTexts[index] = value.slice(0, MAX_ANSWER)
        const valueKey = 'option:' + String(index + 1)
        setOptionTexts(nextTexts)
        setSelected(valueKey)
        store.setNotice(null)
        saveDraft({ optionTexts: nextTexts, selected: valueKey })
      }

      const editCustom = (value) => {
        if (!pendingId || busy) return
        const limited = value.slice(0, MAX_ANSWER)
        setCustomText(limited)
        setSelected('custom')
        store.setNotice(null)
        saveDraft({ selected: 'custom', customText: limited })
      }

      const options = pending && Array.isArray(pending.options) ? pending.options : []
      let selectedText = ''
      if (selected === 'custom') {
        selectedText = customText
      } else if (selected.indexOf('option:') === 0) {
        const index = Number(selected.slice('option:'.length))
        selectedText = optionTexts[index - 1] !== undefined ? optionTexts[index - 1] : ''
      }
      const trimmedSelected = selectedText.trim()
      const canSend = Boolean(pendingId) && !busy && (
        selected === 'skip'
        || ((selected === 'custom' || selected.indexOf('option:') === 0) && trimmedSelected !== '')
      )

      let hintKey = 'card.chooseHint'
      let hintInvalid = false
      if (selected === 'skip') {
        hintKey = 'card.skipReadyHint'
      } else if (selected === 'custom' || selected.indexOf('option:') === 0) {
        if (trimmedSelected === '') {
          hintKey = 'card.emptyAnswer'
          hintInvalid = true
        } else {
          hintKey = 'card.readyHint'
        }
      }

      const handleSend = async () => {
        if (!pending || !pendingId || busy) return
        if (selected === '') {
          store.setNotice({ kind: 'error', key: 'card.chooseHint' })
          return
        }
        let body
        if (selected === 'skip') {
          body = { sessionId, id: pendingId, choice: 'skip' }
        } else if (selected === 'custom') {
          if (trimmedSelected === '') {
            store.setNotice({ kind: 'error', key: 'card.emptyAnswer' })
            return
          }
          body = { sessionId, id: pendingId, choice: 'custom', text: trimmedSelected }
        } else {
          const index = Number(selected.slice('option:'.length))
          const text = selectedText.trim()
          if (!Number.isInteger(index) || index < 1 || index > options.length || text === '') {
            store.setNotice({ kind: 'error', key: 'card.emptyAnswer' })
            return
          }
          body = { sessionId, id: pendingId, choice: 'option', optionIndex: index, text }
        }
        await store.sendAnswer(body, selected === 'skip')
      }

      const hasPending = Boolean(pendingId)
      if (!sessionId || (!hasPending && !notice)) return null

      let card = null
      if (hasPending) {
        const rows = []
        options.forEach((original, index) => {
          const valueKey = 'option:' + String(index + 1)
          const isSelected = selected === valueKey
          const text = optionTexts[index] !== undefined ? optionTexts[index] : original
          rows.push(h(
            'div',
            {
              key: valueKey,
              className: 'dsh-pm-option' + (isSelected ? ' is-selected' : ''),
              'data-choice': valueKey,
            },
            h('button', {
              type: 'button',
              role: 'radio',
              className: 'dsh-pm-radio',
              'aria-checked': isSelected ? 'true' : 'false',
              'aria-label': t('card.optionRadio', { n: index + 1 }),
              disabled: busy,
              onClick: () => choose(valueKey),
              onKeyDown: stopKey,
            }, String(index + 1)),
            h('textarea', {
              rows: 1,
              className: 'dsh-pm-option-input',
              value: text,
              'aria-label': t('card.optionInput', { n: index + 1 }),
              spellCheck: false,
              maxLength: MAX_ANSWER,
              disabled: busy,
              onClick: () => choose(valueKey),
              onChange: (event) => editOption(index, event.target.value),
              onKeyDown: (event) => {
                event.stopPropagation()
                const composing = event.nativeEvent && event.nativeEvent.isComposing === true
                if (event.key === 'Enter' && !event.shiftKey && !composing) {
                  event.preventDefault()
                  if (canSend) handleSend()
                }
              },
            }),
          ))
        })

        const customSelected = selected === 'custom'
        rows.push(h(
          'div',
          {
            key: 'custom',
            className: 'dsh-pm-option is-custom' + (customSelected ? ' is-selected' : ''),
            'data-choice': 'custom',
          },
          h('button', {
            type: 'button',
            role: 'radio',
            className: 'dsh-pm-radio',
            'aria-checked': customSelected ? 'true' : 'false',
            'aria-label': t('card.customLabel'),
            disabled: busy,
            onClick: () => choose('custom'),
            onKeyDown: stopKey,
          }, '4'),
          h('textarea', {
            className: 'dsh-pm-option-input dsh-pm-textarea dsh-pm-custom-input',
            rows: 2,
            value: customText,
            'aria-label': t('card.customLabel'),
            placeholder: t('card.customPlaceholder'),
            spellCheck: false,
            maxLength: MAX_ANSWER,
            disabled: busy,
            onClick: () => choose('custom'),
            onChange: (event) => editCustom(event.target.value),
            onKeyDown: (event) => {
              event.stopPropagation()
              const composing = event.nativeEvent && event.nativeEvent.isComposing === true
              if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !composing) {
                event.preventDefault()
                if (canSend) handleSend()
              }
            },
          }),
        ))

        const skipSelected = selected === 'skip'
        rows.push(h(
          'button',
          {
            key: 'skip',
            type: 'button',
            role: 'radio',
            className: 'dsh-pm-skip' + (skipSelected ? ' is-selected' : ''),
            'aria-checked': skipSelected ? 'true' : 'false',
            'data-choice': 'skip',
            disabled: busy,
            onClick: () => choose('skip'),
            onKeyDown: stopKey,
          },
          h('span', { className: 'dsh-pm-radio', 'aria-hidden': 'true' }, '5'),
          h('span', { className: 'dsh-pm-skip-text' },
            h('span', { className: 'dsh-pm-skip-title' }, t('card.skipLabel')),
            h('span', { className: 'dsh-pm-skip-desc' }, t('card.skipDesc')),
          ),
        ))

        card = h(
          'section',
          {
            key: pendingId,
            className: 'dsh-pm-card',
            'data-dsh-presence-question': pendingId,
            'aria-label': t('card.ariaLabel'),
          },
          h('div', { className: 'dsh-pm-head' },
            h('span', { className: 'dsh-pm-eyebrow' },
              h('span', { className: 'dsh-pm-eyebrow-mark', 'aria-hidden': 'true' }),
              t('card.eyebrow'),
            ),
            h('span', { className: 'dsh-pm-wait-chip' }, t('card.waiting')),
          ),
          h('h3', { className: 'dsh-pm-question' }, String(pending.question || '')),
          pending.context ? h('p', { className: 'dsh-pm-context' }, String(pending.context)) : null,
          h('div', { className: 'dsh-pm-options-caption' }, t('card.optionsCaption')),
          h('div', { className: 'dsh-pm-options', role: 'radiogroup', 'aria-label': t('card.optionsGroup') }, rows),
          h('div', { className: 'dsh-pm-foot' },
            h('div', { className: 'dsh-pm-foot-hint' + (hintInvalid ? ' is-invalid' : '') }, t(hintKey)),
            h('button', {
              type: 'button',
              className: 'dsh-pm-send',
              disabled: !canSend,
              onClick: handleSend,
              onKeyDown: stopKey,
            }, sending ? t('card.sending') : t('card.send')),
          ),
        )
      }

      const noticeNode = notice
        ? h('div', {
          className: 'dsh-pm-notice is-' + notice.kind,
          role: notice.kind === 'error' ? 'alert' : 'status',
        }, t(notice.key))
        : null

      return h(
        'div',
        { className: 'dsh-pm-dock', 'data-dsh-presence-mode': 'dock' },
        h('style', null, CSS + TRIGGER_CSS),
        h('span', {
          className: 'dsh-pm-sr',
          role: 'status',
          'aria-live': 'polite',
          'aria-atomic': 'true',
        }, hasPending ? t('a11y.questionReady', { question: String(pending.question || '') }) : ''),
        card,
        noticeNode,
      )
    }

    return {
      __test: { getPresenceStore },
      inject: ['slots', 'locale'],
      apply(ctx) {
        const t = ctx.locale.bind(NS)
        ctx.effect(() => ctx.locale.register(NS, DICTIONARIES), 'dsh-presence-mode: locale dictionaries')
        ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
          name: 'conversation.input.left',
          id: 'dsh-presence-mode-trigger',
          order: -10,
          label: () => t('mode.label'),
          locale: NS,
          inject: () => ({ fallbackT: t }),
        }, PresenceTrigger))
        ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({
          name: 'conversation.input.dock',
          id: 'dsh-presence-mode',
          order: 30,
          label: () => t('mode.label'),
          locale: NS,
          inject: () => ({ fallbackT: t }),
        }, PresenceDock))
      },
    }
  },
})
