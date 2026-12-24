window.__ModuleLoader__.load({
  id: 'dsh-opencode-task-agents',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'task-agents'

    // Light and dark variants: one mid tone cannot reach AA contrast on both a
    // white and a near-black surface, and DSH themes switch independently of
    // the OS, so the card picks the variant from the active color scheme.
    const PALETTE = {
      dark: ['#ff8a80', '#ffb86b', '#f2d16b', '#7ed49b', '#6fd8c8', '#8ab4ff', '#b39dff', '#f08fd0', '#c39bf0', '#c9a88f'],
      light: ['#b3261e', '#8a4b00', '#7a5b00', '#1d6b3a', '#00695c', '#1f5fbf', '#5b3fa8', '#a12d8f', '#6b3fa8', '#6d4c41'],
    }

    // OpenCode gives each agent its own theme token (agent-build-solid,
    // agent-explore-solid, ...) with separate light and dark values. DSH has no
    // per-agent token role, so the same hues live here, tuned per scheme.
    const AGENT_COLORS = {
      dark: { general: '#e8c15a', explore: '#e8c15a', build: '#8ab4ff', plan: '#e58fd6', review: '#7ed49b', writer: '#c39bf0' },
      light: { general: '#8a5a00', explore: '#8a5a00', build: '#1f5fbf', plan: '#a12d8f', review: '#1d6b3a', writer: '#6b3fa8' },
    }

    const FALLBACK = {
      ru: {
        delegating: 'делегирует…', running: 'работает', done: 'готово', failed: 'ошибка',
        stopped: 'остановлен', started: 'запущен', task: 'Задача', prompt: 'Промпт', message: 'Сообщение',
        result: 'Результат', error: 'Ошибка', model: 'Модель', session: 'Сессия субагента',
        open: 'Открыть', details: 'Подробности',
      },
      en: {
        delegating: 'delegating…', running: 'working', done: 'finished', failed: 'failed',
        stopped: 'stopped', started: 'started', task: 'Task', prompt: 'Prompt', message: 'Message',
        result: 'Result', error: 'Error', model: 'Model', session: 'Subagent session',
        open: 'Open', details: 'Details',
      },
    }

    const RU = FALLBACK.ru
    const EN = FALLBACK.en

    /**
     * Stable per-name color: the same agent name always gets the same hue.
     * @param {string} name - agent name.
     * @param {boolean} dark - whether the active theme is dark.
     * @returns {string} CSS color.
     */
    function colorFor(name, dark) {
      const key = String(name ?? '').toLowerCase()
      const scheme = dark ? 'dark' : 'light'
      const known = AGENT_COLORS[scheme][key]
      if (known !== undefined) return known
      let hash = 0
      for (let index = 0; index < key.length; index++) hash = (hash * 31 + key.charCodeAt(index)) | 0
      const palette = PALETTE[scheme]
      return palette[Math.abs(hash) % palette.length]
    }

    /**
     * Read one argument field from the lazy argument view.
     * @param {unknown} args - the ToolArgs view.
     * @param {string} key - argument name.
     * @returns {string | undefined} trimmed value.
     */
    function textArg(args, key) {
      if (!args || typeof args.text !== 'function') return undefined
      const value = args.text(key)
      return typeof value === 'string' && value.trim() ? value.trim() : undefined
    }

    /** @param {string} value @returns {string} first non-empty line. */
    function firstLine(value) {
      return (value ?? '').split(/\r?\n/u).map(line => line.trim()).find(Boolean) ?? ''
    }

    /**
     * The child name the Host recorded in the call result metadata.
     * @param {unknown} block - tool call block.
     * @returns {string | undefined} activation name.
     */
    function metaName(block) {
      const meta = block && block.meta
      return meta && typeof meta === 'object' && typeof meta.name === 'string' ? meta.name : undefined
    }

    /**
     * Read one string field from the call result metadata.
     * @param {unknown} block - tool call block.
     * @param {string} key - metadata field name.
     * @returns {string | undefined} recorded value.
     */
    function metaText(block, key) {
      const meta = block && block.meta
      const value = meta && typeof meta === 'object' ? meta[key] : undefined
      return typeof value === 'string' && value.trim() ? value.trim() : undefined
    }

    /**
     * Concatenate the text blocks of a recorded result.
     * @param {unknown} content - result content blocks.
     * @returns {string} joined text.
     */
    function contentText(content) {
      if (!Array.isArray(content)) return ''
      return content
        .map(part => part && typeof part === 'object' && part.type === 'text' && typeof part.text === 'string' ? part.text : '')
        .filter(Boolean)
        .join('\n')
    }

    /**
     * OpenCode-style elapsed time: "12s", "1m 05s", "1h 02m".
     * @param {number} ms - elapsed milliseconds.
     * @returns {string} compact duration.
     */
    function formatElapsed(ms) {
      const total = Math.floor(Math.max(0, ms) / 1000)
      if (total < 60) return `${total}s`
      const minutes = Math.floor(total / 60)
      if (minutes < 60) return `${minutes}m ${String(total % 60).padStart(2, '0')}s`
      return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`
    }

    /**
     * Re-render once per second while a run is live.
     * @param {boolean} active - whether the timer must tick.
     * @returns {number} current epoch ms.
     */
    function useNow(active) {
      const [now, setNow] = React.useState(() => Date.now())
      React.useEffect(() => {
        if (!active) return undefined
        setNow(Date.now())
        const timer = setInterval(() => setNow(Date.now()), 1000)
        return () => clearInterval(timer)
      }, [active])
      return now
    }

    /**
     * Subscribe to the Client session list, which carries the subagent catalog
     * and each child's timing projection.
     * @param {object} ctx - Client plugin context.
     * @returns {object | undefined} the current list snapshot.
     */
    function useSessionsList(ctx) {
      const store = ctx.sessions && ctx.sessions.list
      return React.useSyncExternalStore(
        store ? listener => store.subscribe(listener) : () => () => {},
        store ? () => store.getSnapshot() : () => undefined,
        store ? () => store.getSnapshot() : () => undefined,
      )
    }

    /** @param {string} name @returns {object} dotted agent glyph. */
    function agentGlyph(name) {
      const dots = []
      for (let y = 0; y < 3; y++) {
        for (let x = 0; x < 3; x++) {
          dots.push(h('circle', { key: `${x}-${y}`, cx: 2 + x * 5, cy: 2 + y * 5, r: 1.4, fill: 'currentColor' }))
        }
      }
      return h('svg', {
        width: 14, height: 14, viewBox: '0 0 14 14', 'aria-hidden': true, focusable: false,
      }, dots)
    }

    /** @param {string} state @returns {object} status mark. */
    function statusMark(state) {
      if (state === 'running') return h('span', { className: 'dsc-spin', 'aria-hidden': true })
      if (state === 'failed') return h('span', { className: 'dsc-mark dsc-mark-failed', 'aria-hidden': true }, '\u2715')
      if (state === 'stopped') return h('span', { className: 'dsc-mark', 'aria-hidden': true }, '\u25a0')
      if (state === 'done') return h('span', { className: 'dsc-mark dsc-mark-done', 'aria-hidden': true }, '\u2713')
      return h('span', { className: 'dsc-mark', 'aria-hidden': true }, '\u2192')
    }

    const STYLE = `
.dsc-card {
  display: flex;
  flex-direction: column;
  width: fit-content;
  max-width: 100%;
  align-self: flex-start;
  margin: 4px 0;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 6px;
  background: var(--dsw-alias-bg-layer-1);
  overflow: hidden;
  font-size: 13px;
  line-height: 1.4;
}
.dsc-card.dsc-running { border-color: var(--dsw-alias-border-l2); }
.dsc-head {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 34px;
  padding: 0 8px 0 12px;
  user-select: none;
}
.dsc-head:hover { background: var(--dsw-alias-bg-layer-2); }
.dsc-main {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 0 1 auto;
  min-width: 0;
  padding: 7px 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.dsc-main:focus-visible, .dsc-chevron:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: -2px;
  border-radius: 4px;
}
.dsc-avatar { flex: none; display: inline-flex; align-items: center; }
.dsc-name { flex: none; font-weight: 600; font-size: 13px; letter-spacing: -0.01em; }
.dsc-task {
  flex: 0 1 auto;
  min-width: 0;
  color: var(--dsw-alias-label-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dsc-state {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.dsc-time { color: var(--dsw-alias-label-secondary); }
.dsc-mark { display: inline-flex; width: 11px; justify-content: center; font-size: 10px; }
.dsc-mark-done { color: var(--dsw-alias-state-success-primary); }
.dsc-mark-failed { color: var(--dsw-alias-state-error-primary); }
.dsc-spin {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  border: 1.25px solid currentColor;
  border-top-color: transparent;
  animation: dsc-rotate 0.9s linear infinite;
}
.dsc-chevron { flex: none; padding: 4px 6px; border: 0; border-radius: 4px; background: none; color: var(--dsw-alias-label-secondary); opacity: 0; font: inherit; font-size: 14px; line-height: 1; cursor: pointer; transition: transform 120ms ease, opacity 120ms ease; }
.dsc-head:hover .dsc-chevron, .dsc-head:focus-within .dsc-chevron, .dsc-chevron.dsc-open { opacity: 0.8; }
.dsc-chevron:focus-visible { opacity: 1; }
.dsc-chevron:hover { opacity: 1; }
.dsc-chevron.dsc-open { transform: rotate(90deg); }
.dsc-body {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 8px 10px 9px;
  border-top: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-base);
  font-size: 12px;
}
.dsc-row { display: flex; gap: 8px; align-items: baseline; min-width: 0; }
.dsc-label { flex: none; width: 82px; color: var(--dsw-alias-label-secondary); }
.dsc-value { min-width: 0; overflow-wrap: anywhere; }
.dsc-pre {
  margin: 0;
  padding: 6px 8px;
  max-width: 100%;
  max-height: 220px;
  overflow: auto;
  border-radius: 4px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  font-family: var(--dsw-font-family-mono, ui-monospace, SFMono-Regular, Consolas, monospace);
  font-size: 11.5px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.dsc-id { font-family: var(--dsw-font-family-mono, ui-monospace, Consolas, monospace); font-size: 11.5px; }
.dsc-open-btn {
  margin-left: 6px;
  padding: 1px 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 4px;
  background: transparent;
  color: var(--dsw-alias-brand-primary);
  font: inherit;
  cursor: pointer;
}
.dsc-open-btn:hover { background: var(--dsw-alias-bg-overlay); }
@keyframes dsc-rotate { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
  .dsc-spin { animation: none; border-top-color: currentColor; opacity: 0.6; }
  .dsc-chevron { transition: none; }
}
`

    /**
     * Build the card component against one plugin context and translator.
     * @param {object} ctx - Client plugin context.
     * @param {function} t - locale translator for the plugin namespace.
     * @returns {function} React component for the keyed tool view slot.
     */
    function makeCard(ctx, t) {
      const fallback = () => (String(document.documentElement.lang ?? '').toLowerCase().startsWith('ru') ? RU : EN)
      const tr = key => (typeof t === 'function' ? t(key) : (fallback()[key] ?? key))

      return function SubagentCard(props) {
        const { toolName, block, sessionId, useDisclosure, t: slotT, useTheme } = props
        const translate = typeof slotT === 'function' ? slotT : tr
        const disclosure = useDisclosure()
        // Hooks must run unconditionally; the fallback keeps a composition
        // without a theme service renderable.
        const useColorScheme = useTheme ?? (() => undefined)
        const colorScheme = useColorScheme(snapshot => snapshot?.active?.colorScheme)
        const list = useSessionsList(ctx)
        const args = block && block.args
        const argName = textArg(args, 'name')
        // A ping continues an existing agent instead of spawning a new one.
        const pinging = toolName === 'send_message' || toolName === 'session_send_message'
        const targetAgent = pinging ? textArg(args, 'agent') : undefined
        const preset = textArg(args, 'agent_preset') ?? textArg(args, 'subagent_type')
        const prompt = textArg(args, 'prompt') ?? textArg(args, 'message') ?? ''
        const description = textArg(args, 'description') ?? firstLine(prompt)
        // `task` resolves its route in the Host (the global Default Subagent
        // model setting or parent inheritance) and reports it in result meta;
        // built-in calls carry the requested route in their arguments.
        const provider = textArg(args, 'provider') ?? metaText(block, 'provider')
        const model = textArg(args, 'model') ?? metaText(block, 'model')
        const route = [provider, model].filter(Boolean).join(' / ')
        const catalog = list && sessionId && list.projectionsBySession
          ? (list.projectionsBySession[sessionId]?.values?.subagentCatalog ?? [])
          : []
        const resultName = metaName(block)
        // The Host names a child by its full path from the root, while the
        // parent catalog stores only the sibling-local segment. The result
        // metadata is authoritative: an argument name can be stale when a
        // name is reused or uniquified.
        const rawName = pinging ? targetAgent : resultName ?? argName
        const named = typeof rawName === 'string' ? rawName.split('/').pop() : rawName
        const callTime = block && typeof block.time === 'number' ? block.time : undefined
        // A name can be reused across runs, so several catalog entries may
        // share it: bind to the entry created nearest to this call, not the last.
        const nearestToCall = (items) => items.reduce((best, item) => {
          if (best === undefined) return item
          const distance = Math.abs((item.createdAt ?? 0) - (callTime ?? 0))
          const bestDistance = Math.abs((best.createdAt ?? 0) - (callTime ?? 0))
          return distance < bestDistance ? item : best
        }, undefined)
        // Name is the only stable join: child names are unique among siblings,
        // and the single-entry fallback could bind an unrelated child.
        const byName = named !== undefined ? catalog.filter(item => item.name === named) : []
        // Older catalog entries (v0-v2) carry no name; their creation label is
        // the task description, and only an unambiguous match is trusted.
        const byLabel = description !== undefined ? catalog.filter(item => item.label === description) : []
        const entry = byName.length > 0
          ? nearestToCall(byName)
          : byLabel.length === 1
            ? byLabel[0]
            : undefined
        // The agent type is the identity worth coloring and naming; a call that
        // names no type is a general-purpose agent, not the child instance name.
        const agentName = preset
          ?? targetAgent
          ?? (toolName === 'subagent_fork' ? 'Fork' : 'General')
        const color = colorFor(agentName, colorScheme !== 'light')
        const child = entry && list && list.byId ? list.byId[entry.id] : undefined
        const timing = child && child.projectionValues ? child.projectionValues.subagentTiming : undefined
        // The child's own liveness outlives the tool call, which returns as
        // soon as the subagent starts; the session row (or its live timing)
        // is what says whether it still works.
        const childRunning = entry !== undefined
          && ((child && child.running === true) || Boolean(timing && timing.active))
        const failed = Boolean(block && block.kind === 'tool-result' && block.isError)
        const callRunning = !block || block.kind !== 'tool-result'
        // A re-ping starts a new child turn after a spawn call settled: that
        // activity belongs to the ping's own card, so the spawn card stays done.
        const laterRun = !pinging && childRunning
          && block !== undefined && block.kind === 'tool-result'
          && timing !== undefined && timing.active !== undefined && timing.active.since > block.time
        // A call in flight is running whatever the catalog says: a stale join
        // must never make a pending call look finished.
        // A failed call wins over a stale active timing: the row must not spin forever.
        const running = !failed && (callRunning || (childRunning && !laterRun))
        const now = useNow(running)
        const elapsed = laterRun
          ? (block.callTime != null ? Math.max(0, block.time - block.callTime) : 0)
          : callRunning && !childRunning
            ? Math.max(0, now - (block ? block.time : now))
            : timing !== undefined
              ? childRunning && timing.active
                ? timing.settledMs + Math.max(0, now - timing.active.since)
                : timing.settledMs
              : entry !== undefined && childRunning
                ? Math.max(0, now - (entry.createdAt ?? now))
                : block && block.kind === 'tool-result'
                  ? (block.callTime != null ? Math.max(0, block.time - block.callTime) : 0)
                  : Math.max(0, now - (block ? block.time : now))
        const shownElapsed = Number.isFinite(elapsed) ? elapsed : 0
        const stopped = Boolean(timing && !childRunning && timing.lastTurnCompleted === false)
        // A child that is idle between turns is not running: it renders as
        // done instead of a frozen spinner, and only a live call may spin.
        const state = failed
          ? 'failed'
          : running
            ? 'running'
            : stopped
              ? 'stopped'
              : entry !== undefined || timing !== undefined
                ? 'done'
                : callRunning
                  ? 'running'
                  : 'started'
        const word = state === 'running'
          ? (block && block.kind === 'preparing' ? translate('delegating') : translate('running'))
          : translate(state)
        const showTime = shownElapsed >= 1000 || timing !== undefined
        const resultText = block && block.kind === 'tool-result' ? contentText(block.content) : ''
        const errorText = block && block.kind === 'tool-result' && block.error
          ? (block.error.reason || block.error.message || block.error.code || '')
          : ''
        const canOpen = Boolean(entry && entry.mode !== 'external' && ctx.uiWorkspace && typeof ctx.uiWorkspace.openSession === 'function')
        const openChild = () => {
          if (!canOpen) return
          ctx.uiWorkspace.openSession({
            parentSessionId: sessionId,
            childSessionId: entry.id,
            mode: entry.mode,
          })
        }
        // The card behaves like the panel row: a click opens the child session.
        // The chevron keeps the inline details reachable.
        const activate = () => {
          if (canOpen) openChild()
          else disclosure.toggle()
        }
        const details = []
        if (description) {
          details.push(h('div', { className: 'dsc-row', key: 'task' },
            h('span', { className: 'dsc-label' }, translate(pinging ? 'message' : 'task')),
            h('span', { className: 'dsc-value' }, description),
          ))
        }
        if (route) {
          details.push(h('div', { className: 'dsc-row', key: 'model' },
            h('span', { className: 'dsc-label' }, translate('model')),
            h('span', { className: 'dsc-value' }, route),
          ))
        }
        if (prompt) {
          details.push(h('div', { className: 'dsc-row', key: 'prompt' },
            h('span', { className: 'dsc-label' }, translate('prompt')),
            h('pre', { className: 'dsc-pre dsc-value' }, prompt),
          ))
        }
        if (errorText) {
          details.push(h('div', { className: 'dsc-row', key: 'error' },
            h('span', { className: 'dsc-label' }, translate('error')),
            h('pre', { className: 'dsc-pre dsc-value' }, errorText),
          ))
        }
        if (resultText) {
          details.push(h('div', { className: 'dsc-row', key: 'result' },
            h('span', { className: 'dsc-label' }, translate('result')),
            h('pre', { className: 'dsc-pre dsc-value' }, resultText),
          ))
        }
        if (entry) {
          details.push(h('div', { className: 'dsc-row', key: 'session' },
            h('span', { className: 'dsc-label' }, translate('session')),
            h('span', { className: 'dsc-value' },
              h('span', { className: 'dsc-id' }, entry.id),
              canOpen
                ? h('button', { type: 'button', className: 'dsc-open-btn', onClick: openChild }, translate('open'))
                : null,
            ),
          ))
        }
        return h('div', { className: `dsc-card dsc-${state}` },
          h('div', { className: 'dsc-head' },
            h('button', {
              type: 'button',
              className: 'dsc-main',
              'aria-expanded': canOpen ? undefined : disclosure.expanded,
              'aria-label': [agentName, description, word, showTime ? formatElapsed(shownElapsed) : ''].filter(Boolean).join(', '),
              onClick: activate,
            },
              h('span', { className: 'dsc-avatar', style: { color } }, agentGlyph(agentName)),
              h('span', { className: 'dsc-name', style: { color } }, agentName),
              description ? h('span', { className: 'dsc-task', title: description }, description) : null,
            ),
            h('span', { className: 'dsc-state', title: word },
              statusMark(state),
              showTime ? h('span', { className: 'dsc-time' }, formatElapsed(shownElapsed)) : null,
            ),
            h('button', {
              type: 'button',
              className: `dsc-chevron${disclosure.expanded ? ' dsc-open' : ''}`,
              'aria-label': translate('details'),
              'aria-expanded': disclosure.expanded,
              title: translate('details'),
              onClick: () => disclosure.toggle(),
            }, '\u203a'),
          ),
          disclosure.expanded ? h('div', { className: 'dsc-body' }, details) : null,
        )
      }
    }

    return {
      inject: ['slots', 'locale', 'sessions', 'uiWorkspace'],
      apply(ctx) {
        const disposeEn = ctx.locale.register(NS, 'en', EN)
        const disposeRu = ctx.locale.register(NS, 'ru', RU)
        ctx.effect(() => () => {
          disposeEn()
          disposeRu()
        })
        const style = document.createElement('style')
        style.dataset.dshPlugin = 'dsh-opencode-task-agents'
        style.textContent = STYLE
        document.head.append(style)
        ctx.effect(() => () => style.remove())
        const Card = makeCard(ctx, ctx.locale.bind(NS))
        ctx.slots.inject('tool.call.toolview', () => ctx.slots.register({
          name: 'tool.call.toolview',
          key: 'subagent',
          // Lower rank shadows the shipped details row (it registers at 0).
          priority: -1,
          locale: NS,
        }, Card))
        ctx.slots.inject('tool.call.toolview', () => ctx.slots.register({
          name: 'tool.call.toolview',
          key: 'subagent_fork',
          priority: -1,
          locale: NS,
        }, Card))
        // A ping to an existing agent gets its own card, so continued work is
        // visible at the bottom of the chat instead of only on the spawn card.
        ctx.slots.inject('tool.call.toolview', () => ctx.slots.register({
          name: 'tool.call.toolview',
          key: 'send_message',
          priority: -1,
          locale: NS,
        }, Card))
        // This package's host half registers an OpenCode-style `task` delegation
        // tool; it carries the agent in `subagent_type` instead of a preset.
        ctx.slots.inject('tool.call.toolview', () => ctx.slots.register({
          name: 'tool.call.toolview',
          key: 'task',
          priority: -1,
          locale: NS,
        }, Card))
      },
    }
  },
})
