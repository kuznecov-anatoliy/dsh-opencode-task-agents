# Changelog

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
