# TurtleBoss

A Recursive, Skill-Native Agent Kernel

Status: Simplified initial design
Purpose: Define a minimal agent kernel in which routing, reflection, compaction, continuation, and skill evolution are implemented as ordinary skills.

## 1. Summary

TurtleBoss is a small recursive agent harness. A skill is an agent definition; invoking a skill creates another run of the same loop. Every skill agent may invoke its own permitted skill agents—turtles all the way down.

The kernel understands only five primitives:

1. Event store — an append-only trace of what happened.
2. Reference resolver — resolves stable URIs to content and searchable indexes.
3. Skill runner — materializes context, calls the model, executes tools or skills, and repeats.
4. Tool — an executable operation exposed to a skill.
5. Hook — code that observes or intervenes at stable runner boundaries.

Everything else is convention implemented by skills and artifacts:

- Routing is a skill.
- Reflection is a skill invoked by hooks.
- Compaction is a skill invoked by hooks.
- Skill creation and curation are skills.
- Asking questions about prior work is a skill.
- Continuing prior work is an ordinary skill invocation supplied with the previous work reference.

The kernel does not understand reflection records, episode summaries, refinement proposals, handoffs, example taxonomies, or provenance schemas. Skills write these as ordinary files or artifacts and return references to them. If a convention repeatedly proves too unreliable, it can later be promoted into kernel code with evidence.

## 2. Core idea

```text
Skill definition + objective + context references
                     ↓
                 skill runner
                     ↓
       model → tool/skill calls → results → model
                     ↓
             summary + work reference
```

Invoking a skill recursively starts another instance of this same process:

```mermaid
flowchart TD
    A[Root router skill] --> B[Specialist skill]
    B --> C[Focused child skill]
    C --> D[Deeper child skill]
    D --> E[Tools or further skills]
```

There is no separate subagent runtime. The root router is an ordinary skill with broad skill visibility. A specialist is an ordinary skill with a narrower skill directory. Each run has isolated active context, receives explicit references, and returns a compact result plus a reference to its complete work.

## 3. Goals

TurtleBoss should:

- Remain readable as one recursive model/tool loop.
- Make the trace authoritative and the context window disposable.
- Preserve complete work while passing compact results between skills.
- Let every skill invoke a scoped set of other skills.
- Make tracing and hooks foundational.
- Support rolling compaction without embedding compaction logic in the kernel.
- Support reflection and skill improvement without embedding reflection logic in the kernel.
- Permit skills to create and refine declarative skills.
- Start with conventions and promote only demonstrated invariants into code.

## 4. Non-goals

The initial kernel does not provide:

- Native MCP support.
- A sandbox or container platform.
- A workflow DAG.
- Agent teams or shared task claiming.
- Vector memory.
- Built-in browser or computer use.
- A special planning subsystem.
- Runtime parsing of reflector, compactor, curator, or creator artifacts.
- Automatic activation of newly generated executable tools.
- Foreground handoff semantics; UI conversation ownership is deferred.

# Part I: Kernel specification

## 5. Event store

The event store is an append-only record of every run. It supports append, ordered read, range read, subscription, and indexing by run and parent.

The kernel needs only a generic event envelope:

```typescript
type Event = {
  id: string
  runId: string
  rootRunId: string
  parentRunId?: string
  timestamp: string
  type: string
  payload: unknown
  refs?: string[]
}
```

Event type values are extensible strings. The kernel emits events for model calls, tool calls, skill calls, hook execution, errors, and run completion. Skills and hooks may emit additional event types without changing the kernel.

Events are never edited. Corrections, summaries, reflections, and redactions are represented by later events or referenced artifacts.

### 5.1 Required operations

```typescript
interface EventStore {
  append(event: Event): Promise<void>
  read(runId: string, options?: ReadOptions): AsyncIterable<Event>
  subscribe(runId: string): AsyncIterable<Event>
  children(runId: string): Promise<string[]>
}
```

### 5.2 Trace as truth

The event trace is the durable truth. The prompt sent to a model is only one materialized view. Compaction may remove events from that view, but never from the trace.

Every run receives a stable reference when it begins:

```text
context://run/<run-id>
```

That reference remains valid after completion, compaction, failure, or continuation.

## 6. Reference resolver

References allow skills to exchange access to work without exchanging the work itself.

The kernel treats a reference as an opaque URI string:

```text
context://run/193
context://run/193/episode/4
context://project/ccda-research
artifact://run/193/reflection.md
artifact://skill/postgres-migration/examples/rollback.md
skill://postgres-migration@1.2.0
```

The resolver provides three operations:

```typescript
interface RefResolver {
  describe(ref: string): Promise<string>
  read(ref: string, selector?: unknown): Promise<ResolvedContent>
  search(refs: string[], query: string, options?: SearchOptions): Promise<SearchResult[]>
}
```

The backing implementation may use files, JSONL ranges, SQLite, object storage, or a remote service. Model-facing URIs remain stable when storage changes.

### 6.1 Reference-in/reference-out

Every skill invocation receives:

- An objective.
- Zero or more context or artifact references.
- A finite budget.

Every completed skill invocation returns:

```typescript
type SkillResult = {
  status: "completed" | "partial" | "failed" | "cancelled"
  summary: string
  workRef: string
  artifactRefs?: string[]
}
```

This is intentionally thin. If a caller needs supporting details, it searches workRef.

## 7. Skill runner

The skill runner owns the only agent loop:

```text
create run and workRef
load skill instructions
materialize context

repeat:
    call model
    append model output

    if no tool or skill calls:
        complete with summary + workRef

    execute tools and invoked skills
    append results
    rematerialize context
```

### 7.1 Minimal skill definition

```typescript
type SkillDefinition = {
  ref: string
  description: string
  instructionsRef: string
  tools: string[]
  allowedSkills: string[]
  maxDepth?: number
  tokenBudget?: number
  resourceRefs?: string[]
}
```

Only these fields require runtime meaning. Richer metadata may exist in the skill directory, but it is consumed by router or curator skills rather than the kernel.

### 7.2 Recursive invocation

The model-facing skill tool is:

```text
invoke_skill(skill, objective, refs?, token_budget?)
```

Invocation creates a child run with:

- A new active context.
- The chosen skill's instructions.
- Descriptions of the supplied references.
- Its own trace and workRef.
- A depth one greater than its parent.
- A token budget no larger than the amount granted by its parent.

The parent receives only the child's SkillResult. The child may invoke its own allowed skills under the same rules.

### 7.3 Scope and limits

For version one:

- A skill sees only allowedSkills from its definition.
- The root router may have access to the full active skill directory.
- maxDepth is enforced by the runner.
- Child token budgets cannot exceed the parent's remaining budget.
- Explicit cycle detection is unnecessary in version one because finite depth bounds termination.
- Concurrency limits and default child-budget policies are deferred.
- Self-invocation is allowed only if the skill appears in its own allowedSkills and depth remains.

### 7.4 Context isolation

No invoked skill inherits its caller's raw prompt. The runner materializes a new context from:

- Kernel instructions.
- The active skill instructions.
- The objective.
- Descriptions of supplied references.
- Retrieved content selected during the run.
- Current compacted context entries.
- A recent hot tail of events.

This avoids different behavior based on whether a skill happens to be near the root or deep in the run tree.

## 8. Context materialization

Context materialization belongs to the runner but remains deliberately mechanical. It does not understand domain-specific summary or reflection schemas.

Its inputs are ordered context entries:

```typescript
type ContextEntry =
  | { kind: "text"; content: string }
  | { kind: "ref"; ref: string; description: string }
  | { kind: "events"; runId: string; from?: string; to?: string }
```

Before each model call, hooks may transform the entry list. This is how compaction and reflection affect active context without becoming kernel primitives.

The default materializer:

1. Adds kernel and active-skill instructions.
2. Adds the objective and input-reference descriptions.
3. Applies hook-provided context transformations.
4. Adds the recent event tail.
5. Resolves selected refs under the remaining context budget.
6. Emits a manifest of included event ranges and refs.

## 9. Tool

A tool is a named executable function with a model-facing description and input schema.

```typescript
interface Tool {
  name: string
  description: string
  inputSchema: JSONSchema
  execute(input: unknown, context: ToolContext): Promise<ToolResult>
}
```

The initial coding-oriented tools are:

```text
read(path, offset?, limit?)
search(pattern, path?, limit?)
patch(patch)
exec(command, timeout?)
invoke_skill(skill, objective, refs?, token_budget?)
search_refs(refs, query, limit?)
read_ref(ref, selector?)
```

invoke_skill, search_refs, and read_ref are kernel-backed tools. Domain tools remain ordinary registered tools.

## 10. Hook

A hook observes or modifies a stable runner boundary:

```text
before_run
before_context
after_context
before_model
after_model
before_tool
after_tool
before_skill
after_skill
on_error
after_run
```

```typescript
interface Hook {
  event: string
  run(input: HookInput): Promise<HookOutput | void>
}
```

Hooks may:

- Append events.
- Transform pending context entries.
- Approve, reject, or transform tool actions.
- Transform tool results.
- Invoke a background skill.
- Attach artifact references to a run.

Hooks may not rewrite prior events. Hook execution is itself traced.

Reflection and compaction triggers are hooks whose action is simply to invoke the appropriate system skill.

## 11. Budgets and cancellation

The kernel enforces only essential limits:

- Maximum recursion depth.
- Token budget per run.
- Maximum model turns per run.
- Tool timeout.
- Cancellation.

Budgets flow downward. A child cannot grant itself more than its parent provides. The initial implementation need not optimize allocation; the calling skill chooses a child token budget explicitly.

Cancellation normally propagates to active descendants. Detached durable background work is deferred.

## 12. Failure behavior

The runner explicitly handles:

- Provider errors and partial output.
- Maximum turns or exhausted token budget.
- Unknown or invalid tool calls.
- Tool errors and timeouts.
- Missing or unreadable refs.
- Missing or disallowed skills.
- Maximum-depth violations.
- Child failure or cancellation.
- Hook failure.

Tool and child failures return structured error results to the calling model when safe continuation is possible. A failed run still returns its workRef, preserving all completed work.

System-skill failures degrade independently. A reflector or compactor failure does not automatically fail the foreground run; the hook records the failure and continues with the previous context state.

## 13. Storage

A simple local implementation may use:

```text
.turtleboss/
  runs/
    <run-id>/
      events.jsonl
      artifacts/
  skills/
    <skill-name>/
      <version>/
        manifest.json
        SKILL.md
        resources/
  refs.sqlite
```

JSONL provides portable traces and SQLite provides reference resolution, metadata, and lexical search. The kernel does not require a vector store.

# Part II: System skills

System skills are ordinary skill definitions shipped with TurtleBoss. They receive objectives and refs, use normal tools, write artifacts, and return a summary plus workRef.

The schemas described below are conventions for skill authors. The kernel does not parse or enforce them.

## 14. Router skill

The router selects another skill for an objective.

Its instructions should cover:

- Inspecting compact descriptions of available skills.
- Choosing the narrowest suitable skill.
- Passing relevant context refs without bulk-loading them.
- Using a generic skill for trivial one-off situations.
- Invoking the creator when no adequate reusable skill exists.

The root router has broad skill visibility. A specialist may use the same router instructions over a narrower allowedSkills set or route directly itself.

## 15. Reflector skill

Reflection is an ordinary skill:

```text
invoke_skill(
  skill://system/reflector,
  "Reflect on this run for immediate, downstream, and reusable lessons",
  [workRef],
  token_budget
)
```

Hooks decide when to invoke it. Initial triggers are:

- After repeated errors.
- After a child returns.
- Before apparent completion.
- After run completion.

The reflector writes an artifact containing whatever its instructions require, such as:

- Missed steps or unverified assumptions.
- Warnings for downstream skills.
- Context that future compaction should preserve.
- Evidence that the active skill should be tightened or honed.
- Useful successful, failure, correction, or routing examples.
- Possible skill extension, pruning, splitting, merging, or deprecation.

The taxonomy belongs in the reflector's SKILL.md, not in kernel types.

Reflection is not injected verbatim by default. A context hook or subsequent skill searches the reflection artifact and selects what is relevant.

## 16. Compactor skill

Compaction is an ordinary skill invoked when a context-budget hook detects pressure:

```text
invoke_skill(
  skill://system/compactor,
  "Compact the older context while preserving decisions, failures, unresolved work, and provenance",
  [runRef, previousEpisodeRefs...],
  token_budget
)
```

The compactor emits an episode artifact and returns its ref. The artifact convention should include:

- A compact summary.
- Source event range or refs.
- Important decisions and findings.
- Failed approaches worth avoiding.
- Unresolved work.
- Artifact refs.
- Search terms or a small index.

The kernel does not parse these fields. The compaction hook replaces older raw event entries with a reference and description of the episode artifact. The full events remain available through the run ref.

Skill-aware compaction is achieved through instructions and resource refs supplied to the compactor—not a kernel ContextPolicy object.

Retrieval should search episode artifacts first and raw repetitive traces only as drill-down.

## 17. Curator skill

The curator improves existing skills. It periodically reads:

- Reflection artifacts.
- Successful and failed run refs.
- User corrections.
- Downstream outcomes.
- Existing skill definitions and examples.

Its instructions distinguish operations such as tightening, honing, extending, pruning, splitting, merging, and deprecating. These are editorial concepts, not runtime enums.

The curator may:

- Remove ambiguity, duplication, or excess instruction text.
- Sharpen routing descriptions.
- Improve procedural guidance or tool selection.
- Add compact examples linked to full supporting run refs.
- Remove examples that are redundant or overfitted.
- Propose a new immutable version of a skill.

The output is an ordinary proposed skill directory plus an evidence artifact. Promotion is handled by validation conventions or external review, not by a kernel refinement API.

## 18. Creator skill

The creator handles novel reusable situations. It receives:

- A description of the desired capability.
- Refs to the motivating work and related skills.
- Relevant reflection artifacts.

It may create:

- SKILL.md instructions.
- A minimal manifest.
- Routing descriptions.
- References to allowed tools and skills.
- Resource files and compact examples.
- Suggested validation tasks or replay refs.

The creator may create declarative skills from existing capabilities. It may not automatically activate newly generated executable tools.

## 19. Ask-context skill

The ask-context skill answers questions about completed work:

```text
invoke_skill(
  skill://system/ask-context,
  "Why was the recursive parser approach rejected?",
  [workRef],
  token_budget
)
```

It searches the supplied refs and distinguishes recorded evidence from new inference. No special ask_context runtime operation is required.

## 20. Continuation convention

Continuation does not require a runtime feature. Invoke the relevant skill again with:

- A new objective.
- The prior workRef.
- Any prior artifact refs.

The new run gets a new trace and work ref. Its relationship to the earlier run is expressed through the supplied ref and events. A convenience CLI command may construct this invocation without adding kernel semantics.

## 21. Skill examples

Examples are ordinary files under a skill's resources directory:

```text
skills/postgres-migration/1.2.0/
  SKILL.md
  manifest.json
  resources/
    examples/
      safe-expand-contract.md
      rollback-failure.md
      not-a-schema-migration.md
```

Each compact example should link to the run ref that supports it. Progressive loading and ordinary ref search select relevant examples. The kernel does not understand positive, negative, edge-case, or correction example types.

## 22. Validation and promotion

The creator and curator need evidence, but validation remains a skill workflow rather than kernel machinery.

An initial validation ladder is:

1. Validate the skill directory and referenced resources.
2. Replay motivating contexts from before their resolution.
3. Replay related regression contexts.
4. Shadow the proposed skill on new tasks.
5. Promote only after independent success.

The validating skill writes results as an artifact with refs to the tested skill version and replay runs.

The initial source of validation tasks is replay of motivating and related historical contexts. Future real tasks become a stronger holdout set.

## 23. Convention-to-kernel ratchet

TurtleBoss deliberately starts with prompt- and artifact-level conventions. This creates two acknowledged costs:

- Conventions may drift more than schemas enforced by code.
- Debugging may require inspecting a skill trace rather than only runtime source.

These costs do not justify speculative kernel machinery. A convention should be promoted into the kernel only when evidence shows that:

1. It fails repeatedly across multiple skills or models.
2. The failure materially affects correctness, safety, cost, or debuggability.
3. Prompt, example, and validation improvements do not solve it reliably.
4. A small enforceable invariant can solve it without creating several new concepts.

This makes the kernel a ratchet: complexity enters only after repeated demonstrated need.

## 24. Implementation phases

Phase 1: Kernel

- Event store.
- Ref resolver.
- Streaming skill runner.
- Tool registry.
- Hook boundaries.
- Recursive invoke_skill.
- Depth, token, turn, timeout, and cancellation limits.
- CLI and JSON event stream.

Phase 2: References and context

- Stable run refs.
- Ref descriptions, reads, and lexical search.
- Mechanical context materializer.
- Hook-based context transformations.
- Context-source manifests.

Phase 3: Router and compactor skills

- Root router skill.
- Recursive specialist routing.
- Compaction trigger hook.
- Compactor skill and episode artifacts.
- Summary-first, raw-trace-second retrieval.

Phase 3 should demonstrate useful retrieval after compaction before reflection is added.

Phase 4: Reflection skill

- Reflection trigger hooks.
- Reflector skill.
- Reflection artifacts.
- Mediated use in future context and downstream runs.
- Measurement of false alarms and usefulness.

Phase 5: Skill evolution

- Creator skill.
- Curator skill.
- Validation/replay skill.
- Immutable skill versions.
- Evidence-linked examples.

## 25. Evaluation

Measure:

- Task completion and verification rate.
- Routing accuracy at each depth.
- Delegation utility and unnecessary delegation rate.
- Context retrieval precision and missed-context rate.
- Performance before and after compaction.
- Summary consistency with source traces.
- Reflection usefulness and false-alarm rate.
- Downstream improvement from reflection artifacts.
- Skill performance before and after curation.
- Skill instruction and example context cost over time.
- Token, latency, depth, and fan-out per run tree.
- Replay reproducibility.

Do not begin Phase 4 until Phase 3 retrieval and compaction measurements show that the reflector can reliably find the work it must assess.

## 26. Initial decisions

- Five kernel primitives only: event store, ref resolver, skill runner, tool, and hook.
- The root router is an ordinary skill.
- Every child agent is an ordinary recursive skill run.
- Results contain a summary, workRef, and optional artifact refs.
- Context is freshly materialized at every skill boundary.
- Skills see only explicitly allowed skills; the root router may see the registry.
- Version one enforces depth and token budgets but defers elaborate delegation policy.
- Reflection and compaction are system skills invoked by hooks.
- Reflection is mediated through artifacts and context selection, not injected verbatim.
- Compaction produces artifacts; source events remain immutable.
- Episode artifacts are searched before raw traces.
- Skill examples are ordinary progressively loaded resource files.
- Creation and curation produce declarative skill directories and evidence artifacts.
- Executable tool creation requires a separate explicit path.
- Convention failures are measured before anything is promoted into the kernel.

## 27. Open questions

1. What default maximum depth and token budget work across models?
2. How should the root router receive a large skill directory without routing-context bloat?
3. What minimum metadata should the ref resolver index for useful lexical retrieval?
4. How should compaction hooks represent replaced event ranges while remaining storage-independent?
5. What thresholds should trigger reflection and compaction skills?
6. Which validation evidence is sufficient to promote a skill version?
7. How should conflicting curator proposals be resolved?
8. Which convention is most likely to deserve the first promotion into the kernel?

## 28. Summary

TurtleBoss is a deliberately small kernel for recursively invoking skills:

```text
event store
ref resolver
skill runner
tool
hook
```

The rest is TurtleBoss using TurtleBoss:

```text
router skill
reflector skill
compactor skill
creator skill
curator skill
validation skill
ask-context skill
domain skills
```

Every skill may invoke further skills. Every run preserves a complete trace and returns a reference to its work. Reflection improves skills by operating on skill definitions as ordinary workspace artifacts. Compaction reduces live context by producing referenced summaries. Nothing becomes kernel machinery until repeated evidence proves that a convention cannot remain a skill.

## 29. Related implementations

- Pi: a minimal terminal coding harness with a small model-facing tool surface, sessions, compaction, skills, and extensions.
- mini-SWE-agent: evidence that a strong coding agent can operate effectively with a very small Bash-centered loop.
- learn-claude-code: a progressive decomposition of agent-loop, permission, skill, compaction, subagent, memory, and orchestration mechanisms.
- pi-agent-go: a small reusable single-loop runtime with typed tools, hooks, steering, events, and snapshot resume.
- smolagents: a compact general agent implementation with code agents and sandbox integrations.
- OpenAI Agents SDK: a broader runtime demonstrating tools, handoffs, guardrails, sessions, human approval, and tracing.
- Anthropic tool-use loop: the canonical client-driven model/tool/result loop.
