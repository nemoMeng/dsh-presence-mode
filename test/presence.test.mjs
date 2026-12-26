import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import {
  DEFAULT_WAIT_MS,
  LIMITS,
  OUTCOMES,
  PRESENCE_PROMPT,
  PROMPT_SECTION,
  ROUTE_PREFIX,
  TOOL_NAME,
  PresenceRuntime,
  normalizeAskArgs,
  renderAskResult,
} from '../index.js'

function makeAgent(id) {
  const tools = []
  const sections = []
  const agent = {
    id,
    ctx: {
      tools: {
        register(tool) {
          const entry = { tool, active: true }
          tools.push(entry)
          return () => {
            entry.active = false
          }
        },
      },
      systemPrompt: {
        section(section) {
          const entry = { section, active: true }
          sections.push(entry)
          return () => {
            entry.active = false
          }
        },
      },
    },
    registrations: {
      tools,
      sections,
      activeTools: () => tools.filter((entry) => entry.active).map((entry) => entry.tool),
      activeSections: () => sections.filter((entry) => entry.active).map((entry) => entry.section),
    },
  }
  return agent
}

function makeCtx() {
  const agentsMap = new Map()
  const listeners = new Map()
  return {
    agentsMap,
    logger: { warn() {} },
    agents: {
      get(id) {
        return agentsMap.get(id)
      },
      list() {
        return [...agentsMap.values()]
      },
    },
    on(event, listener) {
      const list = listeners.get(event) ?? []
      list.push(listener)
      listeners.set(event, list)
      return () => {
        const current = listeners.get(event) ?? []
        const index = current.indexOf(listener)
        if (index >= 0) current.splice(index, 1)
      }
    },
    emit(event, payload) {
      for (const listener of [...(listeners.get(event) ?? [])]) listener(payload)
    },
  }
}

function setup(options = {}) {
  const ctx = makeCtx()
  const agent = makeAgent('session-a')
  const other = makeAgent('session-b')
  ctx.agentsMap.set(agent.id, agent)
  ctx.agentsMap.set(other.id, other)
  const runtime = new PresenceRuntime(ctx, options)
  const uninstall = runtime.install()
  return { ctx, agent, other, runtime, uninstall }
}

async function withHttp(runtime, run) {
  const server = http.createServer((req, res) => runtime.handleHttp(req, res))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  const base = `http://127.0.0.1:${address.port}${ROUTE_PREFIX}`
  try {
    await run(base)
  } finally {
    server.closeAllConnections?.()
    await new Promise((resolve) => server.close(resolve))
  }
}

async function post(base, path, body) {
  const response = await fetch(base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await response.json()
  return { response, data }
}

async function getState(base, sessionId) {
  const response = await fetch(base + '/state?sessionId=' + encodeURIComponent(sessionId))
  return { response, data: await response.json() }
}

test('normalizeAskArgs trims valid input and omits a blank context', () => {
  assert.deepEqual(
    normalizeAskArgs({ question: '  走哪条路？ ', context: '   ', options: [' 方案 A ', '方案 B', '方案 C'] }),
    { question: '走哪条路？', options: ['方案 A', '方案 B', '方案 C'] },
  )
  assert.deepEqual(
    normalizeAskArgs({ question: '选一个', context: '  背景说明  ', options: ['只有一项'] }),
    { question: '选一个', context: '背景说明', options: ['只有一项'] },
  )
})

test('normalizeAskArgs rejects malformed or oversized input', () => {
  const bad = [
    null,
    [],
    {},
    { question: '', options: ['a'] },
    { question: 'x'.repeat(LIMITS.question + 1), options: ['a'] },
    { question: 'q', options: [] },
    { question: 'q', options: ['a', 'b', 'c', 'd'] },
    { question: 'q', options: ['a', ''] },
    { question: 'q', options: ['a', 2] },
    { question: 'q', options: ['x'.repeat(LIMITS.option + 1)] },
    { question: 'q', context: 12, options: ['a'] },
    { question: 'q', context: 'x'.repeat(LIMITS.context + 1), options: ['a'] },
  ]
  for (const input of bad) assert.throws(() => normalizeAskArgs(input), /in_person_ask/)
})

test('renderAskResult gives the model the final edited answer and fallback guidance', () => {
  const option = renderAskResult({ outcome: 'option', answer: '用户改过的方案 B', selectedIndex: 2 })
  assert.match(option, /选项 2/)
  assert.match(option, /用户改过的方案 B/)
  assert.match(option, /为准/)
  assert.match(renderAskResult({ outcome: 'custom', answer: '我的回答' }), /我的回答/)
  assert.match(renderAskResult({ outcome: 'skip', answer: '' }), /自行决定/)
  assert.match(renderAskResult({ outcome: 'mode_off', answer: '' }), /关闭了/)
  assert.match(renderAskResult({ outcome: 'timeout', answer: '' }), /等待时限/)
  assert.match(renderAskResult({ outcome: 'unknown' }), /自行判断/)
  assert.deepEqual(OUTCOMES, ['option', 'custom', 'skip', 'mode_off', 'timeout'])
  assert.equal(DEFAULT_WAIT_MS, 30 * 60 * 1000)
})

test('only the toggled chat gets the tool and prompt, and removing mode removes both', () => {
  const { other, runtime, uninstall } = setup()
  const agent = runtime.ctx.agents.get('session-a')

  runtime.setMode('session-a', true)
  assert.equal(agent.registrations.activeTools().length, 1)
  assert.equal(agent.registrations.activeTools()[0].name, TOOL_NAME)
  assert.equal(agent.registrations.activeSections().length, 1)
  assert.equal(agent.registrations.activeSections()[0].name, PROMPT_SECTION)
  assert.equal(agent.registrations.activeTools()[0].host, 'independent')
  assert.equal(agent.registrations.activeTools()[0].output.schema.type, 'object')
  assert.match(agent.registrations.activeSections()[0].text, /in_person_ask/)
  assert.equal(other.registrations.activeTools().length, 0)
  assert.equal(other.registrations.activeSections().length, 0)

  runtime.setMode('session-a', false)
  assert.equal(agent.registrations.activeTools().length, 0)
  assert.equal(agent.registrations.activeSections().length, 0)
  assert.equal(other.registrations.activeTools().length, 0)
  assert.equal(other.registrations.activeSections().length, 0)
  uninstall()
})

test('registration failure rolls back the switch instead of claiming mode is on', () => {
  const { agent, runtime, uninstall } = setup()
  const registerTool = agent.ctx.tools.register
  const registerSection = agent.ctx.systemPrompt.section

  agent.ctx.tools.register = () => {
    throw new Error('tool registry unavailable')
  }
  assert.throws(() => runtime.setMode(agent.id, true), /could not be enabled/)
  assert.equal(runtime.active.has(agent.id), false)
  assert.equal(agent.registrations.activeTools().length, 0)
  assert.equal(agent.registrations.activeSections().length, 0)

  // If the tool registration succeeds but the prompt registration fails, the
  // tool must be disposed too and the mode must remain off.
  agent.ctx.tools.register = registerTool
  agent.ctx.systemPrompt.section = () => {
    throw new Error('prompt registry unavailable')
  }
  assert.throws(() => runtime.setMode(agent.id, true), /could not be enabled/)
  assert.equal(runtime.active.has(agent.id), false)
  assert.equal(agent.registrations.activeTools().length, 0)
  assert.equal(agent.registrations.activeSections().length, 0)

  agent.ctx.systemPrompt.section = registerSection
  runtime.setMode(agent.id, true)
  assert.equal(agent.registrations.activeTools().length, 1)
  assert.equal(agent.registrations.activeSections().length, 1)
  uninstall()
})

test('mode set before the agent exists activates on agent/created', () => {
  const { ctx, runtime, uninstall } = setup()
  const late = makeAgent('session-late')

  runtime.setMode('session-late', true)
  assert.equal(late.registrations.activeTools().length, 0)
  ctx.agentsMap.set(late.id, late)
  ctx.emit('agent/created', { agent: late })
  assert.equal(late.registrations.activeTools().length, 1)
  assert.equal(late.registrations.activeSections().length, 1)
  uninstall()
})

test('prompt and tool description default to autonomous judgment and reject low-impact questions', () => {
  const { runtime, uninstall } = setup()
  const prompt = PRESENCE_PROMPT
  assert.match(prompt, /提问是例外，不是默认流程/)
  assert.match(prompt, /没有提问次数目标/)
  assert.match(prompt, /默认自己推进/)
  assert.match(prompt, /工作量小、影响小、容易撤回/)
  assert.match(prompt, /直接自行决定并执行/)
  assert.match(prompt, /不要问“要不要开始”/)
  assert.match(prompt, /不要为了使用这个工具而提问/)
  assert.match(prompt, /真正需要操作者拍板的问题现在就问/)
  assert.doesNotMatch(prompt, /1–3 次|自查|每连续 14 步/)
  assert.match(runtime.tool.description, /工作量小、影响小、容易撤回/)
  assert.match(runtime.tool.description, /不要按次数或步数提问/)
  assert.doesNotMatch(runtime.tool.description, /主动先问|复杂任务/)
  uninstall()
})

test('turning mode off settles a pending question as mode_off and removes registrations', async () => {
  const { agent, runtime, uninstall } = setup()
  runtime.setMode(agent.id, true)
  const waiting = runtime.ask(
    { question: '确认方向？', options: ['方案 A', '方案 B', '方案 C'] },
    { agent, signal: new AbortController().signal },
  )
  assert.equal(runtime.pending.size, 1)
  assert.equal(runtime.settlePending(runtime.pending.get(agent.id), { outcome: 'mode_off', answer: '' }), true)
  assert.deepEqual(await waiting, { outcome: 'mode_off', answer: '' })
  assert.equal(runtime.pending.size, 0)

  const another = runtime.ask(
    { question: '再来一次？', options: ['是', '否'] },
    { agent, signal: new AbortController().signal },
  )
  runtime.setMode(agent.id, false)
  assert.deepEqual(await another, { outcome: 'mode_off', answer: '' })
  assert.equal(agent.registrations.activeTools().length, 0)
  assert.equal(agent.registrations.activeSections().length, 0)
  uninstall()
})

test('a second question is rejected while one is waiting; timeout returns control to the model', async () => {
  const { agent, runtime, uninstall } = setup({ waitMs: 35 })
  runtime.setMode(agent.id, true)
  const waiting = runtime.ask(
    { question: '第一个问题', options: ['是', '否'] },
    { agent, signal: new AbortController().signal },
  )
  await assert.rejects(
    runtime.ask({ question: '第二个问题', options: ['A'] }, { agent }),
    /already waiting/,
  )
  assert.deepEqual(await waiting, { outcome: 'timeout', answer: '' })
  assert.equal(runtime.pending.size, 0)
  uninstall()
})

test('aborting a tool wait rejects with AbortError and leaves no pending question', async () => {
  const { agent, runtime, uninstall } = setup()
  runtime.setMode(agent.id, true)
  const controller = new AbortController()
  const waiting = runtime.ask(
    { question: '要中止吗？', options: ['是', '否'] },
    { agent, signal: controller.signal },
  )
  controller.abort()
  await assert.rejects(waiting, (error) => error.name === 'AbortError')
  assert.equal(runtime.pending.size, 0)
  uninstall()
})

test('agent disposal rejects its waiting question; plugin unload rejects remaining waits and cleans up', async () => {
  const { ctx, agent, other, runtime, uninstall } = setup()
  runtime.setMode(agent.id, true)
  runtime.setMode(other.id, true)
  const waiting = runtime.ask({ question: '还在吗？', options: ['在', '不在'] }, { agent })
  const ended = assert.rejects(waiting, /session ended/)
  ctx.agentsMap.delete(agent.id)
  ctx.emit('agent/disposed', { agent })
  await ended
  assert.equal(runtime.pending.size, 0)
  assert.equal(agent.registrations.activeTools().length, 0)
  assert.equal(agent.registrations.activeSections().length, 0)
  assert.equal(other.registrations.activeTools().length, 1)

  const waitingOther = runtime.ask({ question: '卸载时还在等？', options: ['是', '否'] }, { agent: other })
  const unloaded = assert.rejects(waitingOther, /unloaded/)
  uninstall()
  await unloaded
  assert.equal(other.registrations.activeTools().length, 0)
  assert.equal(other.registrations.activeSections().length, 0)
  assert.equal(runtime.active.size, 0)
})

test('HTTP bridge serves state, validates answers, supports edited options/custom/skip', async () => {
  const { agent, runtime, uninstall } = setup()
  await withHttp(runtime, async (base) => {
    let { response, data } = await getState(base, agent.id)
    assert.equal(response.status, 200)
    assert.deepEqual(data, { ok: true, active: false, pending: null })

    const enabled = await post(base, '/mode', { sessionId: agent.id, active: true })
    assert.equal(enabled.response.status, 200)
    assert.equal(enabled.data.active, true)
    assert.equal(agent.registrations.activeTools().length, 1)

    // Option: select the second suggestion, edit it, send the edit.
    let waiting = runtime.ask(
      { question: '把首页改成哪种风格？', context: '会影响首屏和后续所有页面。', options: ['明亮简洁', '深色专业', '两者都做'] },
      { agent, signal: new AbortController().signal },
    )
    let state = await getState(base, agent.id)
    const first = state.data.pending
    assert.equal(state.data.active, true)
    assert.equal(first.question, '把首页改成哪种风格？')
    assert.equal(first.context, '会影响首屏和后续所有页面。')
    assert.deepEqual(first.options, ['明亮简洁', '深色专业', '两者都做'])
    assert.equal(typeof first.id, 'string')
    assert.equal(first.expiresAt - first.createdAt, DEFAULT_WAIT_MS)

    const stale = await post(base, '/answer', { sessionId: agent.id, id: 'wrong-id', choice: 'skip' })
    assert.equal(stale.response.status, 409)
    assert.equal(stale.data.code, 'STALE_QUESTION')
    const outOfRange = await post(base, '/answer', { sessionId: agent.id, id: first.id, choice: 'option', optionIndex: 4, text: '越界' })
    assert.equal(outOfRange.response.status, 400)
    const emptyText = await post(base, '/answer', { sessionId: agent.id, id: first.id, choice: 'option', optionIndex: 2, text: '   ' })
    assert.equal(emptyText.response.status, 400)
    assert.equal(emptyText.data.code, 'ANSWER_EMPTY')
    const tooLong = await post(base, '/answer', {
      sessionId: agent.id,
      id: first.id,
      choice: 'custom',
      text: 'x'.repeat(LIMITS.answer + 1),
    })
    assert.equal(tooLong.response.status, 400)
    assert.equal(tooLong.data.code, 'ANSWER_TOO_LONG')
    const tooLongOption = await post(base, '/answer', {
      sessionId: agent.id,
      id: first.id,
      choice: 'option',
      optionIndex: 2,
      text: 'x'.repeat(LIMITS.answer + 1),
    })
    assert.equal(tooLongOption.response.status, 400)
    assert.equal(tooLongOption.data.code, 'ANSWER_TOO_LONG')
    assert.equal(runtime.pending.size, 1)

    const answered = await post(base, '/answer', {
      sessionId: agent.id,
      id: first.id,
      choice: 'option',
      optionIndex: 2,
      text: '  深色专业，但首屏保留浅色卡片  ',
    })
    assert.equal(answered.response.status, 200)
    assert.deepEqual(answered.data, { ok: true, outcome: 'option' })
    assert.deepEqual(await waiting, {
      outcome: 'option',
      answer: '深色专业，但首屏保留浅色卡片',
      selectedIndex: 2,
    })
    const duplicate = await post(base, '/answer', { sessionId: agent.id, id: first.id, choice: 'skip' })
    assert.equal(duplicate.response.status, 409)
    state = await getState(base, agent.id)
    assert.equal(state.data.pending, null)
    assert.equal(state.data.active, true)

    // Custom answer.
    waiting = runtime.ask({ question: '预算上限？', options: ['1 万', '3 万', '不设上限'] }, { agent })
    state = await getState(base, agent.id)
    const second = state.data.pending
    const custom = await post(base, '/answer', { sessionId: agent.id, id: second.id, choice: 'custom', text: '  2 万左右  ' })
    assert.equal(custom.response.status, 200)
    assert.deepEqual(await waiting, { outcome: 'custom', answer: '2 万左右' })

    // Skip lets the model decide.
    waiting = runtime.ask({ question: '要不要加动效？', options: ['要', '不要'] }, { agent })
    state = await getState(base, agent.id)
    const third = state.data.pending
    const skipped = await post(base, '/answer', { sessionId: agent.id, id: third.id, choice: 'skip' })
    assert.equal(skipped.response.status, 200)
    assert.deepEqual(await waiting, { outcome: 'skip', answer: '' })

    // Turning mode off settles a waiting question immediately.
    waiting = runtime.ask({ question: '最后一个问题？', options: ['A', 'B'] }, { agent })
    state = await getState(base, agent.id)
    assert.ok(state.data.pending)
    const disabled = await post(base, '/mode', { sessionId: agent.id, active: false })
    assert.equal(disabled.response.status, 200)
    assert.equal(disabled.data.active, false)
    assert.equal(disabled.data.pending, null)
    assert.deepEqual(await waiting, { outcome: 'mode_off', answer: '' })
    assert.equal(agent.registrations.activeTools().length, 0)
    assert.equal(agent.registrations.activeSections().length, 0)
  })
  uninstall()
})

test('HTTP bridge rejects malformed requests and never lets another chat answer this question', async () => {
  const { agent, other, runtime, uninstall } = setup()
  runtime.setMode(agent.id, true)
  await withHttp(runtime, async (base) => {
    assert.equal((await getState(base, '')).response.status, 400)
    assert.equal((await post(base, '/mode', { sessionId: agent.id, active: 'yes' })).response.status, 400)
    assert.equal((await post(base, '/answer', { sessionId: other.id, id: 'x', choice: 'skip' })).response.status, 409)

    const waiting = runtime.ask({ question: '只有当前聊天能回答', options: ['好'] }, { agent })
    const state = await getState(base, agent.id)
    const wrongSession = await post(base, '/answer', {
      sessionId: other.id,
      id: state.data.pending.id,
      choice: 'skip',
    })
    assert.equal(wrongSession.response.status, 409)
    const wrongChoice = await post(base, '/answer', {
      sessionId: agent.id,
      id: state.data.pending.id,
      choice: 'invalid',
    })
    assert.equal(wrongChoice.response.status, 400)
    assert.equal(runtime.pending.size, 1)
    await post(base, '/answer', { sessionId: agent.id, id: state.data.pending.id, choice: 'skip' })
    assert.deepEqual(await waiting, { outcome: 'skip', answer: '' })
    assert.equal((await fetch(base + '/nope')).status, 404)
  })
  uninstall()
})

test('mode_off is returned when a stale tool call runs after the switch is turned off', async () => {
  const { agent, runtime, uninstall } = setup()
  runtime.setMode(agent.id, true)
  runtime.setMode(agent.id, false)
  const result = await runtime.ask({ question: '过期调用', options: ['A'] }, { agent })
  assert.deepEqual(result, { outcome: 'mode_off', answer: '' })
  await assert.rejects(runtime.ask({ question: '无会话', options: ['A'] }, {}), /live session agent/)
  uninstall()
})
