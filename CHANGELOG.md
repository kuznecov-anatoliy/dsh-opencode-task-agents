# Changelog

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
