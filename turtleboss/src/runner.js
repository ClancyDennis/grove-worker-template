import { join } from "node:path"
import { EventStore } from "./events.js"
import { RefResolver } from "./refs.js"
import { SkillDirectory } from "./skills.js"
import { ToolRegistry, builtinTools } from "./tools.js"
import { HookRegistry } from "./hooks.js"
import { materializeContext } from "./context.js"
import { newRunId, now, truncate } from "./util.js"

const INVOKE_SKILL_SCHEMA = {
  name: "invoke_skill",
  description:
    "Invoke another skill as an isolated child run. It receives only the objective and refs you pass, works in its own context, and returns { status, summary, workRef, artifactRefs }. Use search_refs on workRef for details.",
  input_schema: {
    type: "object",
    properties: {
      skill: { type: "string", description: "skill name, e.g. general or system/ask-context" },
      objective: { type: "string" },
      refs: { type: "array", items: { type: "string" }, description: "context/artifact/skill refs to hand the child" },
      token_budget: { type: "integer", description: "max tokens the child may spend (capped by your remaining budget)" },
    },
    required: ["skill", "objective"],
  },
}

const DEFAULT_LIMITS = {
  maxDepth: 4,
  maxTurns: 24,
  tokenBudget: 200_000,
  toolTimeoutMs: 120_000,
  maxModelTokens: 4096,
}

export class Kernel {
  constructor({ root = ".turtleboss", workspaceDir = process.cwd(), skillsDirs, provider, hooks = [], tools = [], limits = {} }) {
    this.root = root
    this.workspaceDir = workspaceDir
    this.provider = provider
    this.limits = { ...DEFAULT_LIMITS, ...limits }
    this.events = new EventStore(root)
    this.skills = new SkillDirectory(skillsDirs ?? [join(workspaceDir, "skills")])
    this.refs = new RefResolver({ events: this.events, skills: this.skills })
    this.tools = new ToolRegistry([...builtinTools(), ...tools])
    this.hooks = new HookRegistry(hooks)
  }

  // Entry point. Returns a SkillResult: { status, summary, workRef, artifactRefs }.
  async run({ skill, objective, refs = [], tokenBudget, signal }) {
    return this.#runSkill({ skillName: skill, objective, refs, budgetLimit: tokenBudget, depth: 0, parent: null, signal })
  }

  async #runSkill({ skillName, objective, refs, budgetLimit, depth, parent, signal }) {
    const runId = newRunId()
    const workRef = `context://run/${runId}`
    const skill = await this.skills.load(skillName)
    // A run's budget is its skill's default, but never more than the caller granted.
    const limit = Math.min(budgetLimit ?? Infinity, skill.tokenBudget ?? this.limits.tokenBudget)
    const run = {
      runId,
      workRef,
      rootRunId: parent?.rootRunId ?? runId,
      parentRunId: parent?.runId,
      skill,
      objective,
      refs,
      depth,
      budget: { limit, used: 0 },
      artifactRefs: [],
      messages: [], // the hot tail; every message is also in the trace
    }
    const emit = async (type, payload, extraRefs) => {
      await this.events.append({
        id: this.events.nextEventId(runId),
        runId,
        rootRunId: run.rootRunId,
        parentRunId: run.parentRunId,
        timestamp: now(),
        type,
        payload,
        ...(extraRefs ? { refs: extraRefs } : {}),
      })
    }
    run.emit = emit

    await this.events.writeMeta(runId, {
      runId,
      rootRunId: run.rootRunId,
      parentRunId: run.parentRunId,
      skill: skill.name,
      objective,
      startedAt: now(),
    })
    await emit("run_started", { skill: skill.ref, objective, refs, depth, tokenBudget: limit })
    await this.hooks.dispatch("before_run", { run }, { emit })

    let result
    try {
      result = await this.#loop(run, signal)
    } catch (error) {
      await this.hooks.dispatch("on_error", { run, error }, { emit })
      await emit("run_failed", { error: String(error?.stack ?? error) })
      result = { status: "failed", summary: `run failed: ${truncate(String(error), 500)}` }
    }

    const skillResult = {
      status: result.status,
      summary: result.summary,
      workRef,
      artifactRefs: run.artifactRefs,
      tokensUsed: run.budget.used,
    }
    await this.events.writeMeta(runId, {
      runId,
      rootRunId: run.rootRunId,
      parentRunId: run.parentRunId,
      skill: skill.name,
      objective,
      startedAt: (await this.events.readMeta(runId))?.startedAt,
      finishedAt: now(),
      status: skillResult.status,
      summary: skillResult.summary,
      tokensUsed: run.budget.used,
    })
    if (result.status !== "failed") {
      await emit("run_completed", { status: skillResult.status, summary: skillResult.summary }, run.artifactRefs)
    }
    await this.hooks.dispatch("after_run", { run, result: skillResult }, { emit })
    return skillResult
  }

  async #loop(run, signal) {
    const { skill, emit } = run
    const refDescriptions = []
    for (const ref of run.refs) {
      let description
      try {
        description = await this.refs.describe(ref)
      } catch (error) {
        description = `(unresolvable: ${error.message})`
      }
      refDescriptions.push({ ref, description })
    }

    const toolSchemas = [...this.tools.schemas(skill.tools), INVOKE_SKILL_SCHEMA]

    for (let turn = 1; turn <= this.limits.maxTurns; turn++) {
      if (signal?.aborted) return { status: "cancelled", summary: "cancelled by caller" }
      if (run.budget.used >= run.budget.limit) {
        return { status: "partial", summary: `token budget exhausted after ${turn - 1} turns (${run.budget.used}/${run.budget.limit}); see trace for completed work` }
      }

      // Context is freshly materialized every turn; hooks may rewrite entries
      // (this is where a compaction skill will splice in episode refs later).
      let entries = [{ kind: "events", events: run.messages }]
      ;({ entries } = await this.hooks.dispatch("before_context", { run, entries }, { emit }))
      const { system, messages, manifest } = materializeContext({
        skill,
        objective: run.objective,
        refDescriptions,
        entries,
      })
      await this.hooks.dispatch("after_context", { run, manifest }, { emit })

      await this.hooks.dispatch("before_model", { run, turn }, { emit })
      const output = await this.provider.complete({
        system,
        messages,
        tools: toolSchemas,
        maxTokens: this.limits.maxModelTokens,
        signal,
      })
      run.budget.used += (output.usage?.inputTokens ?? 0) + (output.usage?.outputTokens ?? 0)
      await emit("model_output", {
        turn,
        stopReason: output.stopReason,
        content: output.content,
        usage: output.usage,
        contextManifest: manifest,
      })
      await this.hooks.dispatch("after_model", { run, turn, output }, { emit })

      const toolUses = output.content.filter((block) => block.type === "tool_use")
      const text = output.content
        .filter((block) => block.type === "text")
        .map((block) => block.text)
        .join("\n")
        .trim()

      if (!toolUses.length) {
        return { status: "completed", summary: text || "(no summary produced)" }
      }

      run.messages.push({ role: "assistant", content: output.content })
      const results = []
      for (const toolUse of toolUses) {
        const resultBlock = await this.#executeToolUse(run, toolUse, signal)
        results.push(resultBlock)
      }
      run.messages.push({ role: "user", content: results })
    }
    return {
      status: "partial",
      summary: `turn limit (${this.limits.maxTurns}) reached without a final answer; see trace for completed work`,
    }
  }

  async #executeToolUse(run, toolUse, signal) {
    const { emit } = run
    const asResult = (content, isError = false) => ({
      type: "tool_result",
      tool_use_id: toolUse.id,
      content: typeof content === "string" ? content : JSON.stringify(content),
      ...(isError ? { is_error: true } : {}),
    })

    if (toolUse.name === "invoke_skill") {
      return this.#invokeChildSkill(run, toolUse, signal, asResult)
    }

    if (!run.skill.tools.includes(toolUse.name)) {
      await emit("tool_result", { tool: toolUse.name, error: "tool not allowed for this skill" })
      return asResult(`tool not available to this skill: ${toolUse.name}`, true)
    }
    const tool = this.tools.get(toolUse.name)
    if (!tool) {
      await emit("tool_result", { tool: toolUse.name, error: "unknown tool" })
      return asResult(`unknown tool: ${toolUse.name}`, true)
    }

    const hookOut = await this.hooks.dispatch("before_tool", { run, tool: toolUse.name, input: toolUse.input }, { emit })
    if (hookOut.action === "reject") {
      await emit("tool_result", { tool: toolUse.name, rejected: hookOut.reason })
      return asResult(`tool call rejected: ${hookOut.reason ?? "blocked by hook"}`, true)
    }
    const input = hookOut.input ?? toolUse.input

    await emit("tool_called", { tool: toolUse.name, input })
    let resultText
    let isError = false
    try {
      const ctx = { workspaceDir: this.workspaceDir, run, kernel: this, signal }
      resultText = await withTimeout(tool.execute(input, ctx), this.limits.toolTimeoutMs, toolUse.name)
    } catch (error) {
      resultText = `tool error: ${truncate(String(error?.message ?? error), 1000)}`
      isError = true
    }
    const after = await this.hooks.dispatch(
      "after_tool",
      { run, tool: toolUse.name, input, result: resultText, isError },
      { emit },
    )
    resultText = after.result ?? resultText
    await emit("tool_result", { tool: toolUse.name, result: truncate(String(resultText), 4000), isError })
    return asResult(String(resultText), isError)
  }

  async #invokeChildSkill(run, toolUse, signal, asResult) {
    const { emit } = run
    const { skill: childName, objective, refs = [], token_budget } = toolUse.input ?? {}

    const maxDepth = run.skill.maxDepth ?? this.limits.maxDepth
    if (run.depth + 1 > maxDepth) {
      await emit("skill_result", { skill: childName, error: "max depth reached" })
      return asResult(`cannot invoke ${childName}: maximum recursion depth (${maxDepth}) reached; finish with what you have`, true)
    }
    if (!run.skill.allowedSkills.includes(childName)) {
      await emit("skill_result", { skill: childName, error: "skill not allowed" })
      return asResult(`skill not allowed from ${run.skill.name}: ${childName}. Allowed: ${run.skill.allowedSkills.join(", ") || "(none)"}`, true)
    }

    const remaining = run.budget.limit - run.budget.used
    const childBudget = Math.max(0, Math.min(token_budget ?? remaining, remaining))
    const hookOut = await this.hooks.dispatch(
      "before_skill",
      { run, skill: childName, objective, refs, tokenBudget: childBudget },
      { emit },
    )
    if (hookOut.action === "reject") {
      return asResult(`skill invocation rejected: ${hookOut.reason ?? "blocked by hook"}`, true)
    }

    await emit("skill_called", { skill: childName, objective, refs, tokenBudget: childBudget })
    let childResult
    try {
      childResult = await this.#runSkill({
        skillName: childName,
        objective,
        refs,
        budgetLimit: childBudget,
        depth: run.depth + 1,
        parent: run,
        signal,
      })
    } catch (error) {
      childResult = { status: "failed", summary: `child failed to start: ${truncate(String(error), 500)}`, workRef: null }
    }
    run.budget.used += childResult.tokensUsed ?? 0
    const { tokensUsed, ...visible } = childResult
    await emit("skill_result", { skill: childName, result: visible }, visible.workRef ? [visible.workRef] : [])
    await this.hooks.dispatch("after_skill", { run, skill: childName, result: childResult }, { emit })
    return asResult(visible, childResult.status === "failed")
  }
}

function withTimeout(promise, ms, label) {
  let timer
  return Promise.race([
    promise.finally(() => clearTimeout(timer)),
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms)
      if (timer.unref) timer.unref()
    }),
  ])
}
