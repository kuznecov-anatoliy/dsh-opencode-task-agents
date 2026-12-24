/**
 * opencode-style subagent organization for DSH:
 * - agent definitions stay ordinary markdown files in a configured directory;
 * - one `task` tool names every agent with its description in the tool schema;
 * - the parent waits for the started child (and optionally its descendants)
 *   before continuing, like opencode's task tool;
 * - plain `subagent` calls are wrapped by the same wait, so every delegation
 *   level behaves the same way.
 *
 * The agent body is prepended to the task prompt: DSH subagents inherit the
 * parent's preset, so the definition shapes the instruction rather than a
 * separate system prompt.
 *
 * A child inherits the parent's LLM route unless the Host's "Default Subagent
 * model" setting names another one. That setting is owned by DSH's
 * `subagentModelSelection` service and is shared with the built-in subagent
 * tools, so choosing it in Settings applies to `task` agents too.
 */
import { readFileSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import z from '@deepseek-ai/schemastery'
import { defineTool } from '@deepseek-ai/dsh-tools'

export const name = 'task-agents'
export const inject = ['tools', 'subagents', 'agents']

export const Config = z.object({
  agentsDirs: z.array(z.string()),
  toolName: z.string().default('task'),
  wait: z.boolean().default(true),
  maxWaitMs: z.number().default(0),
  waitForDescendants: z.boolean().default(true),
  descriptionLimit: z.number().default(240),
  waitSubagent: z.boolean().default(true),
  subagentToolName: z.string().default('subagent'),
})

/**
 * Read one markdown agent definition.
 * @param path - absolute file path.
 * @returns Its display name, description, mode and body.
 */
function readAgent(path) {
  const raw = readFileSync(path, 'utf8')
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/)
  const frontmatter = match === null ? '' : match[1]
  const body = (match === null ? raw : raw.slice(match[0].length)).trim()
  const lines = frontmatter.split(/\r?\n/)
  const field = (key) => {
    const index = lines.findIndex(line => line.startsWith(`${key}:`))
    if (index === -1) return ''
    let value = lines[index].slice(key.length + 1).trim()
    // Fold a YAML block scalar (description: >- / |) from its indented lines.
    if (/^[>|][-+]?$/.test(value)) {
      const collected = []
      for (let next = index + 1; next < lines.length; next++) {
        if (lines[next].trim() === '') { collected.push(''); continue }
        if (!/^\s+/.test(lines[next])) break
        collected.push(lines[next].trim())
      }
      value = collected.join(' ').trim()
    }
    return value.replace(/^["']|["']$/g, '')
  }
  const file = path.replace(/\\/g, '/').split('/').pop()
  return {
    name: file.replace(/\.md$/i, ''),
    description: field('description'),
    mode: field('mode'),
    body,
  }
}

/**
 * Load every markdown agent from the configured directories. Earlier
 * directories win on a name collision; backup files are ignored.
 * @param dirs - directories to scan.
 * @returns Agents sorted by name.
 */
function loadAgents(dirs) {
  const byName = new Map()
  for (const dir of dirs) {
    let entries
    try {
      entries = readdirSync(dir)
    } catch {
      continue
    }
    for (const entry of entries) {
      if (!entry.toLowerCase().endsWith('.md') || entry.includes('.bak')) continue
      const agent = readAgent(join(dir, entry))
      if (!byName.has(agent.name)) byName.set(agent.name, agent)
    }
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name))
}

/**
 * Own one deadline that aborts on the wait budget or caller cancellation.
 * @param signal - caller cancellation.
 * @param maxWaitMs - wait budget in milliseconds; `0` means no budget.
 * @returns The deadline signal and a disposer.
 */
function createDeadline(signal, maxWaitMs) {
  const controller = new AbortController()
  const onAbort = () => controller.abort(signal.reason)
  const timer = maxWaitMs > 0
    ? setTimeout(() => controller.abort(new Error('task-agents: wait budget expired')), maxWaitMs)
    : undefined
  if (signal.aborted) controller.abort(signal.reason)
  else signal.addEventListener('abort', onAbort, { once: true })
  return {
    signal: controller.signal,
    dispose() {
      if (timer !== undefined) clearTimeout(timer)
      signal.removeEventListener('abort', onAbort)
    },
  }
}

/**
 * Join `promise` until it settles or `signal` aborts.
 * @param promise - work to join; its rejection is swallowed.
 * @param signal - deadline or caller cancellation.
 * @returns `settled`, `failed` or `aborted`.
 */
function joinUntil(promise, signal) {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve('aborted')
    let done = false
    const finish = (outcome) => {
      if (done) return
      done = true
      signal.removeEventListener('abort', onAbort)
      resolve(outcome)
    }
    const onAbort = () => finish('aborted')
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(() => finish('settled'), () => finish('failed'))
  })
}

/**
 * Join one started child, then its running descendants, until the deadline.
 * Failures and cancellation leave the original activation result untouched.
 * @param ctx - Context with the subagent and agent services.
 * @param name - Child name returned by the activation.
 * @param exec - The dispatching tool execution (caller agent and signal).
 * @param maxWaitMs - Wait budget; `0` means no budget.
 * @param waitForDescendants - Whether to observe the child's subtree too.
 */
async function settleChild(ctx, name, exec, maxWaitMs, waitForDescendants) {
  if (exec.agent === undefined) return
  const deadline = createDeadline(exec.signal, maxWaitMs)
  try {
    const childId = await ctx.subagents.resolveName(exec.agent, name, deadline.signal)
    const child = ctx.agents.get(childId)
    // External children have no local Agent to join.
    if (child === undefined) return
    await joinUntil(child.whenIdle(), deadline.signal)
    // waitForTreeWork() expects an idle root, so descendants are observed instead of joined.
    // Two consecutive clean reads avoid stopping between a descendant's finish and a new start.
    let clean = 0
    while (waitForDescendants && !deadline.signal.aborted && clean < 2) {
      let rows
      try {
        rows = await ctx.subagents.listDescendants(child.id, deadline.signal)
      } catch {
        ctx.logger.warn(`task-agents: cannot list descendants of ${name}; continuing without descendant wait`)
        return
      }
      clean = rows.some(row => row.kind === 'child' && row.activity === 'running') ? 0 : clean + 1
      if (clean < 2) await joinUntil(new Promise(resolve => setTimeout(resolve, 1000)), deadline.signal)
    }
  } catch {
    // Cancellation or an unresolvable name: keep the original result.
  } finally {
    deadline.dispose()
  }
}

/**
 * Install the task tool and the uniform wait wrapper.
 * @param ctx - Context that owns the registrations.
 * @param config - Agent directories and wait policy.
 */
export function apply(ctx, config) {
  const dirs = config.agentsDirs !== undefined && config.agentsDirs.length > 0
    ? config.agentsDirs
    : [join(homedir(), '.config', 'opencode', 'agents'), join(homedir(), '.config', 'opencode', 'agent')]
  const toolName = config.toolName ?? 'task'
  const wait = config.wait ?? true
  const maxWaitMs = config.maxWaitMs ?? 0
  const waitForDescendants = config.waitForDescendants ?? true
  const descriptionLimit = config.descriptionLimit ?? 240
  const waitSubagent = config.waitSubagent ?? true
  const subagentToolName = config.subagentToolName ?? 'subagent'
  if (!Number.isFinite(maxWaitMs) || maxWaitMs < 0) throw new Error(`task-agents: maxWaitMs must be a non-negative number, got ${maxWaitMs}`)
  const agents = loadAgents(dirs)
  if (agents.length === 0) ctx.logger.warn(`task-agents: no agent markdown found in ${dirs.join(', ')}`)

  const clipped = (text) => (text.length > descriptionLimit ? `${text.slice(0, descriptionLimit - 3)}...` : text)
  const subagentType = agents.length >= 2
    ? {
        oneOf: agents.map(agent => ({
          type: 'string',
          const: agent.name,
          title: agent.name,
          description: clipped(agent.description || agent.mode || 'agent'),
        })),
        required: true,
        description: 'The agent to run this task.',
      }
    : agents.length === 1
      ? {
          type: 'string',
          enum: agents.map(agent => agent.name),
          required: true,
          description: 'The agent to run this task.',
        }
      : {
          type: 'string',
          required: true,
          description: 'The agent to run this task. No agent definitions were found in the configured directories.',
        }

  const definition = defineTool({
    name: toolName,
    host: 'independent',
    description: 'Delegate a task to one of the configured agents by name (opencode-style). Starts a subagent and returns its name; with wait enabled the parent continues only after the child finishes.',
    parameters: {
      description: { type: 'string', required: true, description: 'A short (3-5 word) description of the delegated task, for display.' },
      subagent_type: subagentType,
      prompt: { type: 'string', required: true, description: 'The task for the agent. The agent definition is prepended to it, and the child does not share this conversation, so include everything it needs.' },
      name: { type: 'string', description: 'Optional short name for the child, unique among the subagents you create.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          kind: { type: 'string', const: 'activation', required: true },
          agent: { type: 'string', required: true },
          name: { type: 'string', required: true },
          provider: { type: 'string' },
          model: { type: 'string' },
        },
      },
      render: (_args, value) => [{ type: 'text', text: `started agent ${value.name} (${value.agent})` }],
      presentationMeta: (_args, value) => value,
    },
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      const parent = exec.agent
      if (parent === undefined) throw new Error(`${toolName} requires a calling agent`)
      const query = args.subagent_type.trim().toLowerCase()
      const agent = agents.find(entry => entry.name.toLowerCase() === query)
      if (agent === undefined) {
        throw new Error(`unknown agent "${args.subagent_type}". Available agents: ${agents.map(entry => entry.name).join(', ')}`)
      }
      // The Host setting "Default Subagent model": undefined means inherit the
      // parent route. Read it per call so a Settings edit applies immediately.
      const modelRoute = ctx.get('subagentModelSelection')?.defaultRoute()
      if (modelRoute !== undefined) {
        const llm = ctx.get('llm')
        if (llm === undefined) throw new Error(`${toolName}: cannot resolve the subagent model route because the llm service is unavailable`)
        await llm.resolveCallConfig({ provider: modelRoute.provider, model: modelRoute.model }, exec.signal)
        exec.signal.throwIfAborted()
      }
      // Report the effective route so the chat card can show which LLM the
      // child uses, including the inherited parent route when no default is set.
      const parentRoute = modelRoute ?? parent.model?.current?.() ?? parent.options ?? {}
      const routeFields = {
        ...(typeof parentRoute.provider === 'string' && parentRoute.provider ? { provider: parentRoute.provider } : {}),
        ...(typeof parentRoute.model === 'string' && parentRoute.model ? { model: parentRoute.model } : {}),
      }
      const started = await ctx.subagents.startActivation({
        provider: 'spawn',
        label: args.description,
        ...(args.name === undefined ? {} : { name: args.name }),
        prompt: [{ type: 'text', text: `${agent.body}\n\n---\n\n## TASK\n\n${args.prompt}` }],
        parent,
        // Like DSH's own delegation tools, an explicit default model drops the
        // parent's reasoning effort so the selected model uses its own default.
        ...(modelRoute === undefined ? {} : {
          agentOptions: {
            provider: modelRoute.provider,
            model: modelRoute.model,
            reasoningEffort: undefined,
          },
        }),
        signal: exec.signal,
        delivery: 'parent',
      })
      if (wait) await settleChild(ctx, started.name, exec, maxWaitMs, waitForDescendants)
      return { kind: 'activation', agent: agent.name, name: started.name, ...routeFields }
    },
  })
  ctx.effect(() => ctx.tools.register(definition))

  // Uniform behavior for every delegation level: a plain `subagent` call also
  // holds its caller until the child (and optionally its subtree) settles.
  ctx.on('tools/execute', async (exec, next) => {
    const result = await next()
    if (!waitSubagent || exec.name !== subagentToolName || result.isError) return result
    const value = result.value
    if (value === null || typeof value !== 'object' || value.kind !== 'activation' || typeof value.name !== 'string') return result
    await settleChild(ctx, value.name, exec, maxWaitMs, waitForDescendants)
    return result
  })
}
