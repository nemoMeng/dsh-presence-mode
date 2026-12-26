/**
 * 人在模式 · dsh-presence-mode — Host half.
 *
 * One per-session switch, one per-agent tool, one prompt section and a tiny
 * loopback HTTP bridge for the composer UI. Nothing is registered globally
 * in the model's tool or prompt surface: when a chat is off, that agent sees
 * the exact same tools and prompt it would see without this plugin.
 */
import { randomUUID } from 'node:crypto'

export const name = 'dsh-presence-mode'
export const inject = ['agents', 'webServer']

export const ROUTE_PREFIX = '/dsh-presence-mode'
export const TOOL_NAME = 'in_person_ask'
export const PROMPT_SECTION = 'presence-mode:instructions'
export const DEFAULT_WAIT_MS = 30 * 60 * 1000

export const LIMITS = Object.freeze({
  question: 600,
  context: 1600,
  option: 800,
  answer: 4000,
  bodyBytes: 64 * 1024,
  sessionId: 200,
})

export const OUTCOMES = Object.freeze(['option', 'custom', 'skip', 'mode_off', 'timeout'])

export const PRESENCE_PROMPT = [
  '「人在模式」已开启：屏幕前的操作者此刻在线，愿意在你思考与执行的过程中回答真正需要他拍板的问题。但提问是例外，不是默认流程；是否提问完全由你根据问题本身的价值自主判断，没有提问次数目标，也没有按步数提问的节奏。',
  '',
  '默认自己推进。只有当一个选择同时满足下面所有条件时，才值得调用 `in_person_ask`：',
  '1. 它会实质改变交付方向、范围、优先级或验收结果，而不只是局部细节；',
  '2. 这是操作者的个人偏好、授权或只有他掌握的信息，无法从文件、上下文、网络或已有回答中确定；',
  '3. 如果你不问、按自己的判断猜错，会造成明显返工、较大浪费或难以撤回的后果；',
  '4. 确实存在几个都合理、但后续做法很不一样的方向，而不是可以边做边调整的小选择。',
  '',
  '以下情况即使开着人在模式也不要问，直接自行决定并执行：',
  '- 工作量小、影响小、容易撤回的细节：局部样式或布局、图标、配色微调、措辞/文案/命名、台词语气、数值微调、小范围重构、占位设定、实现细节等。先做一版，操作者不满意再改即可。',
  '- 任务目标、范围或风格已经明确，你只需要按它执行：不要问“要不要开始”“要不要继续”“接下来做哪一步”“这样可以吗”来确认计划或汇报进度。',
  '- 答案能自己查证，或几个选择差别不大、试错成本很低：选一个最稳妥、最符合上下文的默认方案，做完在回复里简要说明即可。',
  '- 你已经有足够信息可以合理决定：不要为了使用这个工具而提问，也不要为了让操作者参与而提问。',
  '',
  '真正值得问的例子：必须由操作者提供的授权、账号或缺失素材；互不兼容的重大方案/范围/预算取舍；操作者要求前后矛盾，不确认就无法继续；一旦选错会大范围返工或造成难以恢复的后果。',
  '',
  '决定要问时：',
  '- 只问当前最关键的一个问题，问题要短、具体；为什么问、卡在哪里，写在 `context` 里。',
  '- 给出 1–3 个具体、互斥、能直接作为回答发送的选项；把最推荐的放第一个，不要用空洞的“都可以”“按你的来”。',
  '- 如果选择依赖图片或文件，把关键差异直接写进选项与 `context`（必要时注明文件名）。',
  '- 操作者可以直接修改选项文字、自己写回答，或选择跳过。你收到的最终文字为准；已经确认过的同一件事不要重复问。',
  '- 真正需要操作者拍板的问题现在就问，不要拖到最终回复里；不需要问的问题就自己决定并推进。',
  '- 如果操作者明确说了“你直接决定”“不用问我”，就自行推进；如果操作者选择跳过、关闭人在模式或等待超时，就采用最合理的方案继续并简要说明假设。',
].join('\n')

const TOOL_DESCRIPTION = [
  '向屏幕前的操作者提问一个关键问题，并等待其回答。仅当「人在模式」已开启时可用。',
  '只有当你确实需要操作者拍板，且猜错会造成明显返工或难以撤回的后果时才使用：例如缺少只有操作者能提供的授权或素材、重大方案/范围/预算取舍、要求相互矛盾。工作量小、影响小、容易撤回的细节（文案、命名、局部样式、小布局、小数值、实现细节等）一律自行决定并继续；目标已明确时不要请示是否开始、是否继续或确认计划。不要按次数或步数提问，能自己查证的不要问，没有必要时不要调用。操作者会看到 1–3 个可编辑的候选回答、自定义入口，以及「跳过，让 AI 自己决定」。每次只问最关键的一个问题。',
].join('\n')

const PARAMETERS = {
  type: 'object',
  additionalProperties: false,
  properties: {
    question: {
      type: 'string',
      description: '要问操作者的具体问题，简短明确，直接点明真正需要他拍板的事；不要问低风险、易撤回的细节。',
    },
    context: {
      type: 'string',
      description: '可选背景：为什么不能自行决定、不同选择会带来什么返工或后果；如果依赖图片或文件，写清关键差异和文件名。不要复述整段任务。',
    },
    options: {
      type: 'array',
      items: { type: 'string' },
      description: '1–3 个互斥、具体、能直接作为回答发送的选项。把最推荐的放第一个。每个选项写成一句可以直接执行的话，而不是标签；如果选择依赖视觉结果，把关键差异写清楚。',
    },
  },
  required: ['question', 'options'],
}

const OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    outcome: { type: 'string', enum: [...OUTCOMES] },
    answer: { type: 'string' },
    selectedIndex: { type: 'integer' },
  },
  required: ['outcome', 'answer'],
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Validate and normalize the model's tool arguments.
 * Raw ToolDefinition parameters are not validated by defineTool, so this is
 * the authoritative argument check for in_person_ask.
 */
export function normalizeAskArgs(args) {
  if (!isRecord(args)) throw new Error('in_person_ask: arguments must be an object')
  if (typeof args.question !== 'string' || args.question.trim() === '') {
    throw new Error('in_person_ask: "question" must be a non-empty string')
  }
  const question = args.question.trim()
  if (question.length > LIMITS.question) {
    throw new Error(`in_person_ask: "question" must be at most ${LIMITS.question} characters`)
  }

  let context
  if (args.context !== undefined && args.context !== null) {
    if (typeof args.context !== 'string') throw new Error('in_person_ask: "context" must be a string when provided')
    const trimmed = args.context.trim()
    if (trimmed.length > LIMITS.context) {
      throw new Error(`in_person_ask: "context" must be at most ${LIMITS.context} characters`)
    }
    if (trimmed !== '') context = trimmed
  }

  if (!Array.isArray(args.options) || args.options.length === 0) {
    throw new Error('in_person_ask: "options" must contain 1–3 candidate answers')
  }
  if (args.options.length > 3) {
    throw new Error('in_person_ask: "options" accepts at most 3 candidate answers')
  }
  const options = []
  for (let index = 0; index < args.options.length; index += 1) {
    const raw = args.options[index]
    if (typeof raw !== 'string' || raw.trim() === '') {
      throw new Error(`in_person_ask: option ${index + 1} must be a non-empty string`)
    }
    const text = raw.trim()
    if (text.length > LIMITS.option) {
      throw new Error(`in_person_ask: option ${index + 1} must be at most ${LIMITS.option} characters`)
    }
    options.push(text)
  }

  return {
    question,
    ...(context === undefined ? {} : { context }),
    options,
  }
}

/** Model-facing text for one settled tool outcome. */
export function renderAskResult(result) {
  const safe = isRecord(result) ? result : {}
  switch (safe.outcome) {
    case 'option':
      return [
        `操作者回答了这个问题（来自选项 ${String(safe.selectedIndex ?? '?')}，已按操作者最终发送的文字为准）：`,
        String(safe.answer ?? ''),
        '',
        '请以这个回答为准继续任务。',
      ].join('\n')
    case 'custom':
      return [
        '操作者自己写下了这个回答：',
        String(safe.answer ?? ''),
        '',
        '请以这个回答为准继续任务。',
      ].join('\n')
    case 'skip':
      return '操作者选择跳过这个问题，让你自行决定。请采用最合理的方案继续，并在回复中简要说明你的假设，不要重复追问同一件事。'
    case 'mode_off':
      return '操作者关闭了「人在模式」，把决定交给你。请自行判断并继续，并在需要时说明你的假设。'
    case 'timeout':
      return '操作者没有在等待时限内回答，等待已经结束。请采用最合理的默认方案继续，并在回复中说明关键假设。'
    default:
      return '操作者没有给出可用的回答。请自行判断并继续。'
  }
}

function createAskTool(runtime) {
  return {
    name: TOOL_NAME,
    description: TOOL_DESCRIPTION,
    host: 'independent',
    parameters: PARAMETERS,
    output: {
      schema: OUTPUT_SCHEMA,
      render(_args, value) {
        return [{ type: 'text', text: renderAskResult(value) }]
      },
    },
    async execute(args, exec) {
      return runtime.ask(args, exec)
    },
  }
}

function idOf(agent) {
  return String(agent?.id ?? agent?.session?.id ?? '')
}

function safeDispose(dispose) {
  if (typeof dispose !== 'function') return
  try {
    dispose()
  } catch {}
}

function abortError(reason) {
  if (reason instanceof Error) return reason
  const error = new Error(reason === undefined ? 'in_person_ask aborted' : `in_person_ask aborted: ${String(reason)}`)
  error.name = 'AbortError'
  return error
}

function errorText(error) {
  return error instanceof Error ? error.message : String(error)
}

function validateSessionId(value) {
  if (typeof value !== 'string') return undefined
  const sessionId = value.trim()
  if (sessionId === '' || sessionId.length > LIMITS.sessionId) return undefined
  return sessionId
}

/**
 * The host-side state machine. It intentionally owns no global tool or prompt
 * registration: enabling one chat only adds registrations to that agent's ctx.
 */
export class PresenceRuntime {
  constructor(ctx, options = {}) {
    this.ctx = ctx
    this.waitMs = Number.isFinite(options.waitMs) && options.waitMs > 0 ? options.waitMs : DEFAULT_WAIT_MS
    this.active = new Set()
    this.agents = new Map()
    this.pending = new Map()
    this.installed = false
    this.disposed = false
    this.tool = createAskTool(this)
    this.handleHttp = this.handleHttp.bind(this)
  }

  /** Wire Host lifecycle listeners. Returns one idempotent disposer. */
  install() {
    if (this.installed) throw new Error('dsh-presence-mode: runtime is already installed')
    this.installed = true
    this.disposed = false
    const offCreated = this.ctx.on('agent/created', (payload) => {
      const agent = payload?.agent
      if (!agent || !this.active.has(idOf(agent))) return
      try {
        this.syncAgent(agent)
      } catch (error) {
        // Fail closed: an ON chat must never look active when its scoped
        // tool and guidance could not actually be installed.
        this.active.delete(idOf(agent))
        this.detachAgent(idOf(agent))
        try { this.ctx.logger?.warn?.(`dsh-presence-mode: could not enable late agent ${idOf(agent)}: ${errorText(error)}`) } catch {}
      }
    })
    const offDisposed = this.ctx.on('agent/disposed', (payload) => {
      const agent = payload?.agent
      if (!agent) return
      const sessionId = idOf(agent)
      if (this.agents.get(sessionId)?.agent === agent) this.detachAgent(sessionId)
      const pending = this.pending.get(sessionId)
      if (pending?.agent === agent) {
        this.rejectPending(pending, new Error('The session ended before the operator answered in_person_ask.'))
      }
    })
    try {
      for (const agent of this.ctx.agents.list() ?? []) {
        if (!this.active.has(idOf(agent))) continue
        try {
          this.syncAgent(agent)
        } catch (error) {
          this.active.delete(idOf(agent))
          this.detachAgent(idOf(agent))
          try { this.ctx.logger?.warn?.(`dsh-presence-mode: could not restore session ${idOf(agent)}: ${errorText(error)}`) } catch {}
        }
      }
    } catch (error) {
      try { this.ctx.logger?.warn?.(`dsh-presence-mode: could not scan agents: ${errorText(error)}`) } catch {}
    }

    let cleaned = false
    return () => {
      if (cleaned) return
      cleaned = true
      safeDispose(offCreated)
      safeDispose(offDisposed)
      this.disposed = true
      this.installed = false
      for (const pending of [...this.pending.values()]) {
        this.rejectPending(pending, new Error('dsh-presence-mode was unloaded before the operator answered.'))
      }
      for (const sessionId of [...this.agents.keys()]) this.detachAgent(sessionId)
      this.active.clear()
    }
  }

  /** Register the tool and the prompt section only on this agent's scoped ctx. */
  syncAgent(agent) {
    const sessionId = idOf(agent)
    if (sessionId === '') return
    if (!this.active.has(sessionId)) {
      this.detachAgent(sessionId)
      return
    }
    const existing = this.agents.get(sessionId)
    if (existing?.agent === agent) return
    if (existing) this.detachAgent(sessionId)
    let toolDispose
    let promptDispose
    try {
      toolDispose = agent.ctx.tools.register(this.tool)
      promptDispose = agent.ctx.systemPrompt.section({
        name: PROMPT_SECTION,
        order: 700,
        text: PRESENCE_PROMPT,
        interpolate: false,
        retirement: '「人在模式」已关闭：不再主动使用 `in_person_ask`，请按正常方式继续任务。',
      })
    } catch (error) {
      safeDispose(toolDispose)
      safeDispose(promptDispose)
      throw new Error(`in_person_ask could not be enabled for this session: ${errorText(error)}`, { cause: error })
    }
    this.agents.set(sessionId, { agent, toolDispose, promptDispose })
    return true
  }

  detachAgent(sessionId) {
    const entry = this.agents.get(sessionId)
    if (!entry) return
    this.agents.delete(sessionId)
    safeDispose(entry.promptDispose)
    safeDispose(entry.toolDispose)
  }

  /** Turn one chat's mode on/off. Off settles a waiting question as "let AI decide". */
  setMode(sessionId, active) {
    if (active === true) {
      const agent = this.ctx.agents.get(sessionId)
      this.active.add(sessionId)
      if (agent) {
        try {
          this.syncAgent(agent)
        } catch (error) {
          this.active.delete(sessionId)
          this.detachAgent(sessionId)
          throw error
        }
      }
    } else {
      this.active.delete(sessionId)
      const pending = this.pending.get(sessionId)
      if (pending) this.settlePending(pending, { outcome: 'mode_off', answer: '' })
      this.detachAgent(sessionId)
    }
    return this.active.has(sessionId)
  }

  async ask(args, exec) {
    const agent = exec?.agent
    const sessionId = idOf(agent)
    if (sessionId === '') throw new Error('in_person_ask requires the live session agent')
    if (!this.active.has(sessionId)) return { outcome: 'mode_off', answer: '' }
    const live = this.ctx.agents.get(sessionId)
    if (!live || live !== agent) throw new Error('in_person_ask requires the live session agent')
    if (this.pending.has(sessionId)) {
      throw new Error('Another in_person_ask question is already waiting for the operator in this session. Wait for its answer before asking again.')
    }
    const input = normalizeAskArgs(args)
    const signal = exec?.signal
    const id = randomUUID()
    const createdAt = Date.now()
    const expiresAt = createdAt + this.waitMs

    let pending
    const result = await new Promise((resolvePromise, rejectPromise) => {
      let settled = false
      let timer
      const cleanup = () => {
        if (timer !== undefined) clearTimeout(timer)
        timer = undefined
        if (signal && typeof signal.removeEventListener === 'function') onAbort && signal.removeEventListener('abort', onAbort)
      }
      const settle = (fn, value) => {
        if (settled) return
        settled = true
        cleanup()
        if (this.pending.get(sessionId) === pending) this.pending.delete(sessionId)
        fn(value)
      }
      const onAbort = () => settle(rejectPromise, abortError(signal?.reason))
      pending = {
        id,
        sessionId,
        agent,
        question: input.question,
        ...(input.context === undefined ? {} : { context: input.context }),
        options: input.options,
        createdAt,
        expiresAt,
        resolve: (value) => settle(resolvePromise, value),
        reject: (error) => settle(rejectPromise, error),
      }
      this.pending.set(sessionId, pending)
      if (signal?.aborted) {
        onAbort()
        return
      }
      if (signal && typeof signal.addEventListener === 'function') {
        signal.addEventListener('abort', onAbort, { once: true })
      }
      timer = setTimeout(() => {
        this.settlePending(pending, { outcome: 'timeout', answer: '' })
      }, this.waitMs)
      timer.unref?.()
    })
    return result
  }

  settlePending(pending, result) {
    if (this.pending.get(pending.sessionId) !== pending) return false
    this.pending.delete(pending.sessionId)
    pending.resolve(result)
    return true
  }

  rejectPending(pending, error) {
    if (this.pending.get(pending.sessionId) !== pending) return false
    this.pending.delete(pending.sessionId)
    pending.reject(error)
    return true
  }

  pendingView(pending) {
    return {
      id: pending.id,
      question: pending.question,
      ...(pending.context === undefined ? {} : { context: pending.context }),
      options: [...pending.options],
      createdAt: pending.createdAt,
      expiresAt: pending.expiresAt,
    }
  }

  snapshot(sessionId) {
    const pending = this.pending.get(sessionId)
    return {
      active: this.active.has(sessionId),
      pending: pending ? this.pendingView(pending) : null,
    }
  }

  /** Loopback HTTP bridge used by the composer UI. */
  async handleHttp(req, res) {
    try {
      if (!isLoopback(req)) {
        sendJson(res, 403, { ok: false, error: 'loopback only' })
        return
      }
      const url = new URL(req.url ?? '/', 'http://localhost')
      let path = url.pathname
      if (path.startsWith(ROUTE_PREFIX)) path = path.slice(ROUTE_PREFIX.length) || '/'

      if (req.method === 'GET' && path === '/state') {
        const sessionId = validateSessionId(url.searchParams.get('sessionId'))
        if (!sessionId) {
          sendJson(res, 400, { ok: false, error: 'sessionId is required' })
          return
        }
        sendJson(res, 200, { ok: true, ...this.snapshot(sessionId) })
        return
      }

      if (req.method === 'POST' && path === '/mode') {
        const body = await readJsonBody(req)
        const sessionId = validateSessionId(body?.sessionId)
        if (!sessionId) {
          sendJson(res, 400, { ok: false, error: 'sessionId is required' })
          return
        }
        if (typeof body?.active !== 'boolean') {
          sendJson(res, 400, { ok: false, error: 'active must be a boolean' })
          return
        }
        const active = this.setMode(sessionId, body.active)
        sendJson(res, 200, { ok: true, active, pending: this.snapshot(sessionId).pending })
        return
      }

      if (req.method === 'POST' && path === '/answer') {
        const body = await readJsonBody(req)
        const sessionId = validateSessionId(body?.sessionId)
        if (!sessionId) {
          sendJson(res, 400, { ok: false, error: 'sessionId is required' })
          return
        }
        const pending = this.pending.get(sessionId)
        if (!pending || typeof body?.id !== 'string' || pending.id !== body.id) {
          sendJson(res, 409, { ok: false, code: 'STALE_QUESTION', error: 'This question has already ended.' })
          return
        }
        const choice = body?.choice
        let settled
        if (choice === 'skip') {
          settled = { outcome: 'skip', answer: '' }
        } else if (choice === 'option') {
          const optionIndex = body?.optionIndex
          if (!Number.isInteger(optionIndex) || optionIndex < 1 || optionIndex > pending.options.length) {
            sendJson(res, 400, { ok: false, error: 'optionIndex is out of range' })
            return
          }
          const text = validateAnswerText(body?.text)
          if (!text) {
            sendAnswerTextError(res, body?.text)
            return
          }
          settled = { outcome: 'option', answer: text, selectedIndex: optionIndex }
        } else if (choice === 'custom') {
          const text = validateAnswerText(body?.text)
          if (!text) {
            sendAnswerTextError(res, body?.text)
            return
          }
          settled = { outcome: 'custom', answer: text }
        } else {
          sendJson(res, 400, { ok: false, error: 'choice must be option, custom or skip' })
          return
        }
        if (!this.settlePending(pending, settled)) {
          sendJson(res, 409, { ok: false, code: 'STALE_QUESTION', error: 'This question has already ended.' })
          return
        }
        sendJson(res, 200, { ok: true, outcome: settled.outcome })
        return
      }

      sendJson(res, 404, { ok: false, error: 'not found' })
    } catch (error) {
      const status = Number.isInteger(error?.statusCode) ? error.statusCode : 500
      sendJson(res, status, { ok: false, error: errorText(error) })
    }
  }
}

function validateAnswerText(value) {
  if (typeof value !== 'string') return undefined
  const text = value.trim()
  if (text === '' || text.length > LIMITS.answer) return undefined
  return text
}

function sendAnswerTextError(res, rawText) {
  const tooLong = typeof rawText === 'string' && rawText.trim().length > LIMITS.answer
  sendJson(res, 400, {
    ok: false,
    code: tooLong ? 'ANSWER_TOO_LONG' : 'ANSWER_EMPTY',
    error: tooLong ? `text must be at most ${LIMITS.answer} characters` : 'text must be a non-empty string',
  })
}

function isLoopback(req) {
  const address = req?.socket?.remoteAddress
  return address === undefined || address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1'
}

function httpError(statusCode, message) {
  const error = new Error(message)
  error.statusCode = statusCode
  return error
}

function readJsonBody(req, limit = LIMITS.bodyBytes) {
  return new Promise((resolvePromise, rejectPromise) => {
    const chunks = []
    let size = 0
    let settled = false
    req.on('data', (chunk) => {
      if (settled) return
      size += chunk.length
      if (size > limit) {
        settled = true
        rejectPromise(httpError(413, 'request body too large'))
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (settled) return
      settled = true
      try {
        const text = Buffer.concat(chunks).toString('utf8').trim()
        const value = text === '' ? {} : JSON.parse(text)
        if (!isRecord(value)) {
          rejectPromise(httpError(400, 'request body must be a JSON object'))
          return
        }
        resolvePromise(value)
      } catch {
        rejectPromise(httpError(400, 'request body must be valid JSON'))
      }
    })
    req.on('error', (error) => {
      if (settled) return
      settled = true
      rejectPromise(error)
    })
    req.on('aborted', () => {
      if (settled) return
      settled = true
      rejectPromise(httpError(400, 'request aborted'))
    })
  })
}

function sendJson(res, status, value) {
  if (res.writableEnded) return
  try {
    const body = JSON.stringify(value)
    res.writeHead(status, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'content-length': Buffer.byteLength(body),
    })
    res.end(body)
  } catch {
    try { res.destroy() } catch {}
  }
}

/** Cordis entry: install the lifecycle state machine and its loopback UI route. */
export function apply(ctx) {
  const runtime = new PresenceRuntime(ctx)
  ctx.effect(() => runtime.install(), 'dsh-presence-mode: per-agent presence lifecycle')
  ctx.effect(
    () => ctx.webServer.register({ kind: 'prefix', path: ROUTE_PREFIX, handler: runtime.handleHttp }),
    'dsh-presence-mode: composer bridge route',
  )
}
