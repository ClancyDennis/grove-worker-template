# TurtleBoss

A recursive, skill-native agent kernel. A skill is an agent definition; invoking a skill starts another run of the same loop — turtles all the way down. See [DESIGN.md](DESIGN.md) for the full design; this package is version one.

Zero runtime dependencies. Node ≥ 20.

## What's implemented (v0.1)

Phase 1 (kernel) plus the essential slice of Phase 2 (references and context):

| Primitive | Where | Notes |
|---|---|---|
| Event store | `src/events.js` | Append-only JSONL per run, `read`/`subscribe`/`children`, plus a mutable `meta.json` sidecar (not part of the trace) for cheap lookups |
| Ref resolver | `src/refs.js` | `context://run/<id>`, `artifact://run/<id>/<name>`, `skill://<name>`; `describe`/`read`/`search` (lexical; artifacts outrank raw trace lines on ties) |
| Skill runner | `src/runner.js` | The one loop: materialize → model → tools/skills → repeat. Recursive `invoke_skill` with allowed-skill scoping, depth limits, downward-flowing token budgets, turn limits, tool timeouts, cancellation, structured failure results |
| Tools | `src/tools.js` | `read`, `search`, `patch`, `exec`, `write_artifact`, `read_ref`, `search_refs`, `list_skills` (+ kernel-backed `invoke_skill`) |
| Hooks | `src/hooks.js` | All eleven boundaries from the design; hooks can transform context entries, reject/transform tool calls, and never fail the foreground run |
| Context | `src/context.js` | Mechanical materializer over ordered entries; fresh at every skill boundary; emits a manifest event per model call |
| Model | `src/model.js` | `AnthropicProvider` (plain fetch, Messages API) and `ScriptedProvider` (deterministic, offline — used by tests and the demo) |
| CLI | `src/cli.js` | `run`, `trace`, `runs`, `skills` |

Starter skills in `skills/`: `system/router`, `system/ask-context`, `general`. Reflector, compactor, curator, creator, and validation skills are Phases 3–5 — per the design, they're SKILL.md files plus hooks, not kernel changes.

## Layout

```
turtleboss/
  src/            kernel (~1k lines total)
  skills/         starter skill directories (manifest.json + SKILL.md)
  test/           offline end-to-end tests (node --test, ScriptedProvider)
  demo/           scripted router→general episode, no API key needed
```

Runs are stored under the workspace at `.turtleboss/runs/<run-id>/{events.jsonl, meta.json, artifacts/}`.

## Try it

```bash
cd turtleboss
npm test        # 9 offline end-to-end tests
npm run demo    # scripted episode: routing, recursion, tools, artifacts, trace search
```

With a real model:

```bash
export ANTHROPIC_API_KEY=...
node src/cli.js run general "List the files in this workspace and summarize what the project is" --workspace /path/to/project
node src/cli.js runs --workspace /path/to/project
node src/cli.js trace <run-id> --workspace /path/to/project
```

Continuation is just the convention from the design: run again with `--ref context://run/<previous-run-id>`.

## Adding a skill

Create `skills/<name>/manifest.json` + `SKILL.md` in your workspace (workspace skills take precedence over the bundled ones):

```json
{
  "name": "my-skill",
  "description": "One-line routing description the router will see.",
  "tools": ["read", "search", "exec"],
  "allowedSkills": ["general"],
  "maxDepth": 3,
  "tokenBudget": 100000
}
```

Only these fields have runtime meaning; everything else is convention.

## Adding a hook

```js
kernel.hooks.add({
  name: "no-destructive-exec",
  event: "before_tool",
  run: ({ tool, input }) =>
    tool === "exec" && /rm -rf/.test(input.command)
      ? { action: "reject", reason: "destructive command" }
      : undefined,
})
```

A compaction trigger is the same shape on `before_context`: measure the `events` entry, invoke `skill://system/compactor` via `ctx`, and splice a `{ kind: "ref" }` episode entry in place of older events. The kernel never learns what an "episode" is.

## Deliberate v1 simplifications

Honest deviations from the design doc, all replaceable without changing model-facing URIs or the kernel surface:

- **Hot tail = full message history.** Context is rebuilt each turn from entries, but the `events` entry currently carries the whole conversation. Trimming it is the compaction hook's job (Phase 3).
- **No SQLite.** Ref search scans JSONL and artifact files. Fine at v1 scale; `refs.sqlite` is a drop-in upgrade behind the same `RefResolver` interface.
- **No skill versioning.** `skill://<name>` resolves to the single directory; immutable versions arrive with the curator (Phase 5).
- **Token accounting** uses provider-reported usage (estimated for the scripted provider); budgets are enforced between turns, not mid-turn.
- **`meta.json` is mutable** by design — it is an index, not the record. The trace stays append-only.
