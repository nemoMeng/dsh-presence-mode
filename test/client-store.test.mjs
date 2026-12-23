import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const sleep = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms))
let importSequence = 0

async function until(predicate, label) {
  const deadline = Date.now() + 2000
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${label}`)
    await sleep(10)
  }
}

function createStorage() {
  const map = new Map()
  return {
    get length() { return map.size },
    key(index) { return [...map.keys()][index] ?? null },
    getItem(key) { return map.has(key) ? map.get(key) : null },
    setItem(key, value) { map.set(String(key), String(value)) },
    removeItem(key) { map.delete(key) },
  }
}

function jsonResponse(data, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => data }
}

async function loadClient() {
  const storage = createStorage()
  let captured
  const previousWindow = globalThis.window
  globalThis.window = {
    __ModuleLoader__: {
      load(definition) { captured = definition },
    },
    localStorage: storage,
  }
  const file = path.resolve(import.meta.dirname, '..', 'client.js')
  await import(pathToFileURL(file).href + '?client-store-test=' + String(importSequence += 1))
  const ReactStub = {
    createElement() { return null },
    useMemo(factory) { return factory() },
    useSyncExternalStore() {},
    useEffect() {},
    useRef() { return { current: null } },
    useState() { return [undefined, () => {}] },
  }
  const module = captured.factory((name) => {
    if (name === 'react') return ReactStub
    throw new Error(`unexpected client require: ${name}`)
  })
  return {
    module,
    storage,
    restore() {
      if (previousWindow === undefined) delete globalThis.window
      else globalThis.window = previousWindow
    },
  }
}

function createHost() {
  const host = {
    active: false,
    pending: null,
    requests: [],
  }
  globalThis.fetch = async (url, options = {}) => {
    const parsed = new URL(url, 'http://localhost')
    const method = options.method ?? 'GET'
    host.requests.push({ method, path: parsed.pathname })
    if (parsed.pathname === '/dsh-presence-mode/state' && method === 'GET') {
      return jsonResponse({ ok: true, active: host.active, pending: host.pending })
    }
    if (parsed.pathname === '/dsh-presence-mode/mode' && method === 'POST') {
      const body = JSON.parse(options.body)
      host.active = body.active === true
      if (!host.active) host.pending = null
      return jsonResponse({ ok: true, active: host.active, pending: host.pending })
    }
    if (parsed.pathname === '/dsh-presence-mode/answer' && method === 'POST') {
      const body = JSON.parse(options.body)
      if (!host.pending || host.pending.id !== body.id) {
        return jsonResponse({ ok: false, code: 'STALE_QUESTION' }, 409)
      }
      if (typeof body.text === 'string' && body.text.length > 4000) {
        return jsonResponse({ ok: false, code: 'ANSWER_TOO_LONG' }, 400)
      }
      if (body.choice !== 'skip' && (typeof body.text !== 'string' || body.text.trim() === '')) {
        return jsonResponse({ ok: false, code: 'ANSWER_EMPTY' }, 400)
      }
      host.pending = null
      return jsonResponse({ ok: true, outcome: body.choice })
    }
    return jsonResponse({ ok: false }, 404)
  }
  return host
}

function question(id, label = '问题') {
  return {
    id,
    question: label,
    options: ['方案 A', '方案 B', '方案 C'],
    createdAt: Date.now(),
    expiresAt: Date.now() + 30 * 60 * 1000,
  }
}

test('client store: one poll, shared toggle, answer outcomes, notices, focus return, and draft pruning', async () => {
  const previousFetch = globalThis.fetch
  const { module, storage, restore } = await loadClient()
  const host = createHost()
  try {
    const store = module.__test.getPresenceStore('session-test')
    assert.equal(typeof module.apply, 'function')

    storage.setItem('dsh-presence-mode:draft:old-question', JSON.stringify({ sessionId: 'session-test', savedAt: Date.now() }))
    storage.setItem('dsh-presence-mode:draft:other-session', JSON.stringify({ sessionId: 'session-other', savedAt: Date.now() }))

    let focused = 0
    const releaseFocus = store.setFocusTarget(() => { focused += 1 })
    const release = store.retain()
    await until(() => store.getSnapshot().loaded, 'initial state')
    assert.equal(store.getSnapshot().active, false)
    await until(() => storage.getItem('dsh-presence-mode:draft:old-question') === null, 'old draft pruning')
    assert.ok(storage.getItem('dsh-presence-mode:draft:other-session'))

    await store.toggle()
    assert.equal(store.getSnapshot().active, true)
    assert.equal(host.active, true)
    assert.equal(store.getSnapshot().toggling, false)

    host.pending = question('q1', '选哪个方案？')
    await until(() => store.getSnapshot().pending && store.getSnapshot().pending.id === 'q1', 'first pending question')

    await store.sendAnswer({ sessionId: 'session-test', id: 'q1', choice: 'option', optionIndex: 2, text: '改过的方案 B' }, false)
    assert.equal(host.pending, null)
    assert.equal(store.getSnapshot().pending, null)
    assert.equal(store.getSnapshot().sending, false)
    assert.deepEqual(store.getSnapshot().notice, { kind: 'success', key: 'card.sentOption' })
    assert.equal(focused, 1)

    host.pending = question('q2', '还有补充吗？')
    await until(() => store.getSnapshot().pending && store.getSnapshot().pending.id === 'q2', 'second pending question')
    assert.equal(store.getSnapshot().notice, null, 'a new question clears the previous notice')

    await store.sendAnswer({ sessionId: 'session-test', id: 'q2', choice: 'custom', text: 'x'.repeat(4001) }, false)
    assert.equal(store.getSnapshot().pending.id, 'q2')
    assert.equal(store.getSnapshot().sending, false)
    assert.deepEqual(store.getSnapshot().notice, { kind: 'error', key: 'card.tooLong' })
    assert.equal(focused, 1)

    await store.toggle()
    assert.equal(store.getSnapshot().active, false)
    assert.equal(store.getSnapshot().pending, null)
    assert.equal(host.pending, null)
    assert.deepEqual(store.getSnapshot().notice, { kind: 'success', key: 'card.turnOffNotice' })
    assert.equal(focused, 2)

    const countBeforeRelease = host.requests.length
    release()
    release()
    await sleep(80)
    assert.equal(host.requests.length, countBeforeRelease, 'polling stops when the last subscriber releases')
    assert.equal(store.getSnapshot().loaded, false)
    releaseFocus()
  } finally {
    globalThis.fetch = previousFetch
    restore()
  }
})

test('client store: external question end clears its draft and shows an informative notice', async () => {
  const previousFetch = globalThis.fetch
  const { module, storage, restore } = await loadClient()
  const host = createHost()
  try {
    const store = module.__test.getPresenceStore('session-ext')
    const release = store.retain()
    await until(() => store.getSnapshot().loaded, 'initial state')
    await store.toggle()

    host.pending = question('q-ext', '外部结束的问题')
    storage.setItem('dsh-presence-mode:draft:q-ext', JSON.stringify({ sessionId: 'session-ext', savedAt: Date.now() }))
    await until(() => store.getSnapshot().pending && store.getSnapshot().pending.id === 'q-ext', 'pending question')

    host.pending = null
    await until(() => store.getSnapshot().pending === null, 'external answer')
    assert.equal(storage.getItem('dsh-presence-mode:draft:q-ext'), null)
    assert.deepEqual(store.getSnapshot().notice, { kind: 'info', key: 'card.endedElsewhere' })
    assert.equal(store.getSnapshot().active, true)
    release()
  } finally {
    globalThis.fetch = previousFetch
    restore()
  }
})
