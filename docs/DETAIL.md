# Subagent cards

Replaces the compact tool row of `subagent`, `subagent_fork` and `task` calls
with an OpenCode-style card in the conversation:

- the agent name, colored deterministically from the name (the same name always
  gets the same color); a call that names no agent type reads as `General`,
- the task description,
- a live state: a spinner and a ticking timer while the child session runs, a
  check mark and the settled duration once it finishes, a stop mark when the
  last turn did not complete, and an error mark when the call failed,
- a click (or Enter/Space) that opens the child session, like the row in the
  subagent panel; an external child without a local session keeps the inline
  expansion instead,
- a chevron that expands the body with the full task, the prompt, the model
  route, the result or error, and the child session id. For built-in calls the
  route comes from the call arguments; for `task` it comes from the result
  metadata, so it shows the effective model even when the child inherited the
  parent route or took the saved Default Subagent model.

The card reads the parent session's `subagentCatalog` projection to match the
call to its child session, and the child's `subagentTiming` projection for the
live duration. When those projections are not loaded yet, it falls back to the
tool call's own phase.

## Limitations

- Only `subagent`, `subagent_fork` and `task` rows are replaced; other
  delegation tools keep their shipped rows.
- Per-agent colors use a small built-in palette rather than theme tokens,
  because the theme exposes no per-agent color role.
