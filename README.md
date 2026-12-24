# dsh-opencode-task-agents

opencode-style subagent organization for DeepSeek Harness, in one plugin. It
owns both halves of the experience: the delegation logic on the Host and the
inline cards that show a run in the chat.

The agent definitions stay ordinary markdown files - the ones opencode already
uses - so the same agents work in both tools.

## What it does

**Host half** (`index.js`)

- Reads markdown agent definitions from `agentsDirs` (default:
  `~/.config/opencode/agents` then `~/.config/opencode/agent`).
- Registers one `task` tool whose `subagent_type` parameter lists every agent
  with its name and description.
- Prepends the agent body to the task prompt and starts a DSH subagent.
- Uses the model chosen in DSH Settings (**Plugins -> Subagent -> Default
  Subagent model**) for the child. With the default choice ("Same as parent
  agent") the child inherits the parent's model; picking another route in
  Settings applies to every `task` child from the next call on.
- Waits for the child (and optionally its descendants) before the parent
  continues, like opencode's `task` tool.
- Wraps plain `subagent` calls with the same wait, so every delegation level
  behaves uniformly.

**Client half** (`client.js`)

- Replaces the compact tool row of `subagent`, `subagent_fork` and `task` with
  an OpenCode-style inline card: colored agent name, the task, a live state and
  timer, a click that opens the child session, and expandable details.
- A call that names no agent type reads as `General`; a `task` call shows the
  agent name from `subagent_type`.
- See [`docs/DETAIL.md`](docs/DETAIL.md) for the card behavior and limits.

## Why one plugin

The `task` tool's argument schema and the card that renders it are one
contract: the card reads `subagent_type`, the activation result metadata and the
child timing projection. Shipping them together keeps the two from drifting
apart, and one install covers both the logic and the look.

## Installation

Install it as a bundle in your DSH profile.

From npm:

```json
"dependencies": {
  "dsh-opencode-task-agents": "^0.2.3"
}
```

From GitHub:

```json
"dependencies": {
  "dsh-opencode-task-agents": "git+https://github.com/kuznecov-anatoliy/dsh-opencode-task-agents.git#v0.2.3"
}
```

and add `dsh-opencode-task-agents` to `dsh.profile.bundles`.

From a local checkout:

```json
"dependencies": {
  "dsh-opencode-task-agents": "link:C:/path/to/dsh-opencode-task-agents"
}
```

then add `dsh-opencode-task-agents` to `dsh.profile.bundles` and restart DSH.

## Model selection

The child's LLM is a DSH setting, not part of the agent markdown file. Open
DSH Settings and go to **Plugins -> Subagent -> Default Subagent model**:

- **Same as parent agent** (the default, i.e. no saved route) - every child
  inherits the parent's provider and model;
- any other model from the list - `task` children started from now on use that
  provider and model. The value is read on every call, so a saved change
  applies immediately, without restarting DSH.

`reasoning_effort` follows the same rule as DSH's built-in `subagent`: when the
saved default model differs from the parent route, the parent's effort is
cleared and the selected model's default effort is used. The plugin does not
restrict the list of models; DSH's own Subagent settings page decides which
routes are offered. If the Host service `subagentModelSelection` is not
mounted, inheritance from the parent is used.

The effective route is recorded in the `task` result metadata and shown in the
card's expanded details (`Model`), both when it was inherited from the parent
and when it came from the saved Default Subagent model setting.

## Agent discovery

Every `*.md` file in an agent directory is an agent; `*.bak*` files are ignored;
the file name is the agent name. Frontmatter `description` and `mode` are read,
everything else in frontmatter is ignored. The catalog is read at plugin
activation, so adding or renaming an agent needs a profile recomposition.

## Configuration

| Option | Default | Meaning |
|---|---|---|
| `agentsDirs` | opencode `agents` + `agent` dirs | Directories to scan for `*.md` agents. Earlier directories win on a name collision. |
| `toolName` | `task` | Name of the delegation tool. |
| `wait` | `true` | Wait for the started child before the tool returns. |
| `maxWaitMs` | `0` | Wait budget in milliseconds; `0` means no budget. |
| `waitForDescendants` | `true` | Also observe the child's running subtree. |
| `descriptionLimit` | `240` | Cap for each agent description in the tool schema. |
| `waitSubagent` | `true` | Apply the same wait to plain `subagent` calls. |
| `subagentToolName` | `subagent` | Tool name the uniform wait wraps. |

## Compatibility

Built and tested against DSH `0.3.0-rc.4`. The client half hooks internal client
slots and projections (`tool.call.toolview`, `subagentCatalog`,
`subagentTiming`), so a DSH UI update can break individual pieces. The `engines`
range allows the 0.3.x line; check the card after a DSH update.

## License

MIT
