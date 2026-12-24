# Changelog

## 0.2.3 - 2026-12-24

- `task` children now follow DSH's global **Default Subagent model** setting
  (**Plugins -> Subagent** in Settings): with no saved route they inherit the
  parent's provider and model, and another saved route is applied to the next
  `task` launch. The route is read from the Host's `subagentModelSelection`
  service on every call and preflighted through the live LLM runtime, matching
  the built-in `subagent` tool. An explicit default route clears the parent's
  reasoning effort so the selected model resolves its own default.

## 0.2.2 - 2026-12-21

- A ping to an existing agent (`send_message`) gets its own card at the bottom
  of the chat: the target agent's name, the message, and a live state while
  that agent works, instead of only the spawn card above.
- A spawn card stops tracking the child once its own call settled: later turns
  started by a ping belong to the ping's card and no longer make the old card
  spin.

## 0.2.1 - 2026-12-21

- Repeated runs of the same agent keep their own card. The card now binds to the
  catalog entry created nearest to its call instead of the last entry with that
  name, and the result metadata outranks the argument name once a call settles.
- A call in flight always reads as running with a live timer, even when its
  catalog join is stale or missing, so a pending subagent is never shown as
  finished.

## 0.2.0 - 2026-12-21

First public release.

- Host half: a `task` tool that lists markdown agents from the opencode config
  directories by name and description, prepends the agent body to the task
  prompt, starts a DSH subagent and waits for it (and optionally its subtree)
  before the parent continues.
- Uniform wait for plain `subagent` calls too, so every delegation level blocks
  the same way.
- Client half: OpenCode-style inline cards for `subagent`, `subagent_fork` and
  `task` runs - colored agent name, live state and timer, click to open the
  child session, expandable details. A call that names no agent type reads as
  `General`.
