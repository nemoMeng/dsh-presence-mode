# In-person mode · dsh-presence-mode

[简体中文](README.md)

Repository: [github.com/nemoMeng/dsh-presence-mode](https://github.com/nemoMeng/dsh-presence-mode)

A per-chat switch for DeepSeek Harness (DSH). **When it is on, the AI can pause complex or vague work to ask you one key question at a time. When it is off, the chat gets no extra prompt or tool and behaves normally.**

It is built for the case where the operator is at the computer and can answer while the agent is still thinking. The question card offers suggested answers that are editable in place — change a few words, then send the final version.

## What it does

In the bottom toolbar below the composer, immediately to the right of the permission button, there is now an **In-person mode** button with the same chrome as the permission button: the same height, radius, font size, icon slot, padding, and hover highlight. It shows a bubble icon, the label, and a small state dot. Off is secondary-colored with a hollow dot; on switches to primary text, a subtle tinted pill, and a filled dot; while the AI waits for an answer the dot breathes gently. It sits in the toolbar beside Permission instead of taking a separate row above the composer.

1. Click **In-person mode** to the right of the permission button. Only this chat's agent then receives the `in_person_ask` tool and its guidance section.
2. Send your task as usual — complex, vague, exploratory.
3. When the agent reaches a decision that genuinely needs you, it asks one question. A card appears above the composer:
   - **1–3 editable suggestions**: each full answer is an input field; select a number or just type in it to select and edit it.
   - **4 Other**: write your own answer.
   - **5 Skip — let AI decide**: hand the decision back to the agent.
4. Press **Send answer**. The model receives exactly the final text you sent, even if you changed it from the suggestion.
5. Turn the switch off whenever you like. A waiting question is immediately settled as `mode_off` so the agent can decide; no tool or prompt text remains for later turns.

One wait lasts at most 30 minutes; after that the model is told to continue with a stated assumption. You can also stop the turn or turn the mode off to release it earlier.

When the mode is off, the **In-person mode** button stays in the toolbar beside Permission. The agent's tool list and system prompt then contain nothing from this plugin; only a chat that previously saw the guidance receives a short retirement note on the next system-prompt update.

### Autonomous judgment (0.3)

In-person mode no longer pushes the model to ask: **whether to ask is the model's own judgment based on the value of the question. There is no question quota and no automatic step-based reminder.** The prompt and tool description say:

- **Proceed on your own by default.** Use `in_person_ask` only when all of these hold: the answer would materially change the direction, scope, priority, or acceptance result; it is the operator's preference, authorization, or private information that cannot be obtained from files, context, or the web; guessing wrong would cause significant rework, waste, or hard-to-reverse consequences; and several reasonable choices lead to very different follow-up work.
- **Even with the mode on, do not ask about the following** — decide and execute: small, low-impact, easily reversible details (local styling/layout, icons, wording, copy, naming, dialogue tone, small numeric tweaks, small refactors, placeholder settings, implementation details); whether to start, continue, or confirm a plan when the goal is already clear; facts you can verify yourself or cheap-to-try choices; anything you already have enough information to decide reasonably.
- When the operator truly must decide, ask only one most important question and put the reason in `context`. When no question is needed, choose the sound default and continue, briefly stating key assumptions or what can be adjusted in the final reply. Do not use `in_person_ask` as a progress check or plan-confirmation button.
- When the operator explicitly says “you decide” or “don't ask me”, do not ask; if the operator skips, switches the mode off, or the wait times out, continue with the best judgment and state assumptions.

DSH's built-in `ask_user_question` and its card are untouched. This plugin's card is separate and only appears while a `in_person_ask` call is waiting.

## Model surface

When a chat is on, registrations go **only to that agent's scoped context**:

- tool `in_person_ask` (`host: independent`)
- prompt section `presence-mode:instructions` (with a retirement notice when switched off)

Tool arguments:

| Field | Required | Meaning |
|---|---|---|
| `question` | yes | One concise decision question, ≤ 600 characters |
| `context` | no | Why it matters / where you are stuck / tradeoffs, ≤ 1600 characters |
| `options` | yes | 1–3 concrete candidate answers, each ≤ 800 characters; put the recommended one first. |

Outcomes returned to the model:

| `outcome` | What happened |
|---|---|
| `option` | Operator selected a numbered answer and possibly edited its text; model receives the exact sent text and the source index |
| `custom` | Operator wrote an answer; model receives the exact text |
| `skip` | Operator chose 5; model is told to decide, state its assumption, and continue |
| `mode_off` | Operator switched the mode off while waiting; model decides and continues |
| `timeout` | Nobody answered within 30 minutes; model continues with a stated assumption |

Only one question may wait per chat. A parallel second call fails and asks the model to wait for the first answer. Abort, agent disposal, and plugin unload settle a pending wait instead of leaving it hanging.

## Scope, state, and privacy

- **Per chat**: only the toggled session gets the tool and prompt. Other sessions and subagent sessions are unaffected. A blank new chat can be switched on before its agent exists; it activates on `agent/created`.
- **Zero global surface when off**: registrations live on the selected agent's `ctx`, not globally. Off removes both and sends a retirement notice for the guidance section.
- **In-memory mode and waits**: state lives in the running DSH process. A DSH restart resets every chat to off; refreshing the page or switching sessions keeps the switch, the pending question, and the browser-local draft.
- **Editable drafts**: kept in this browser's `localStorage` under the pending question id together with the session id. They are cleared when that question ends; if it ended while you were away, opening that chat again removes its old draft, and drafts for chats never reopened are swept by a 35-minute age limit on the next plugin-UI mount. Drafts are never synced to other browsers or devices.
- **No extra model calls or internet access**: the plugin adds no LLM requests and no external network calls. The client only calls the loopback-only bridge at `/dsh-presence-mode/*` under DSH's normal authentication.
- **No model/reasoning changes**: it never selects models or reasoning effort and never replaces other system-prompt sections.

## Install

Standard DSH bundle (Host + Web Client). Engine range: `^0.3.0-rc.4`; installed and activated on DSH `0.3.0-rc.4` Desktop.

From a local checkout, add this directory as a bundle in DSH's **Plugins → Add plugin** flow (or with a DSH CLI that accepts local bundle directories). There is no build step and there are no runtime npm dependencies. After installation, refresh the page or open a chat; **In-person mode** appears in the bottom toolbar immediately to the right of the permission button. If the page still shows the older layout, one refresh replaces it with the toolbar button.

## Develop and test

Node.js 22+ (developed with Node 24.22.3), no third-party runtime dependencies.

```bash
node --check index.js
node --check client.js
node --test test/*.test.mjs
```

The suite covers argument normalization, final-answer rendering, per-chat isolation, dynamic scoped registration/removal, rollback on registration failure, single-wait enforcement, mode-off settlement, abort/dispose/unload, timeout, HTTP state/answer validation, edited options, custom answers, skip, stale answers, empty/over-4000-character answers, and cross-session rejection. It also asserts the autonomy prompt's high bar and no-quota rules: small, low-impact, reversible details and clear-goal confirmations must be decided autonomously, with no fixed count or step-based nudges. Two additional store tests load the real client module with a fake browser shell and in-memory host to verify the shared toolbar/card state: one poll loop, toggle and answer outcomes, error notices, focus return, draft pruning, stopping polling on release, and external question end. All 16 tests pass.

Live installation on DSH `0.3.0-rc.4` reported `application: applied` and `warnings: []`; the live plugin row `include:dsh-presence-mode` is `enabled: true` with `fiberPhase: active`; live Slot inspection lists `dsh-presence-mode` (card and notices, order 30) as an active entry in `conversation.input.dock` and `dsh-presence-mode-trigger` (toolbar button, order -10) as an active entry in `conversation.input.left`. Per the installed `InputBar.tsx` layout, `input.left` renders immediately after `.modes` (Permission and Plan), and order -10 puts the trigger before the sidechat menu and agent preset, so it is the first element to the right of Permission. The current chat's live `Tool.listTools` contains no `in_person_ask` while its switch is off. A live switch transition was also observed: after enabling, the session received the `presence-mode:instructions` system section and `in_person_ask` appeared in live `Tool.listTools`; after the final plugin reload reset the switch, the session received the "mode closed" retirement notice and the tool disappeared from the list. The tool's input and all outcome schemas were checked with the installed `@deepseek-ai/dsh-tools` validators (`projectToolSchema`, `validateJsonSchemaValue`), and per-agent Cordis scope binding was confirmed with a real Cordis probe. Packing includes all required runtime, locale, icon and documentation files.

**Verification limit:** desktop UI access was not granted during this session, so there is no real screenshot or click-through end-to-end run yet. The exact toolbar placement, button likeness, light/dark themes, narrow layouts, and keyboard/screen-reader behavior still need a human pass in the signed-in GUI. The trigger CSS follows the installed `PermissionSelect.module.css` `.trigger` rules for size, padding, type, radius, hover, focus, and the 460px container label collapse, using the same host variables; whether it *looks* identical remains a visual check. An independent UI/UX code review was completed; its high- and medium-priority, source-substantiated findings (dark-theme switch contrast, draft cleanup, dock width, tall-card scrolling, long-answer handling, screen-reader announcement, focus return, failure rollback, and copy) were addressed. The autonomy rules in the prompt and tool description are covered by tests; whether the real question frequency feels right still needs use and tuning. The plugin has not been published to npm.

## License

[MIT](LICENSE)
