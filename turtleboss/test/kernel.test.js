import test from "node:test"
import assert from "node:assert/strict"
import { mkdtemp, readFile, mkdir, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { dirname } from "node:path"
import { fileURLToPath } from "node:url"
import { Kernel } from "../src/runner.js"
import { ScriptedProvider } from "../src/model.js"

const SKILLS_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "skills")

async function makeKernel(turns, { limits } = {}) {
  const workspaceDir = await mkdtemp(join(tmpdir(), "turtleboss-test-"))
  const provider = new ScriptedProvider(turns)
  const kernel = new Kernel({
    root: join(workspaceDir, ".turtleboss"),
    workspaceDir,
    skillsDirs: [SKILLS_DIR],
    provider,
    limits,
  })
  return { kernel, workspaceDir, provider }
}

async function events(kernel, runId) {
  const out = []
  for await (const event of kernel.events.read(runId)) out.push(event)
  return out
}

test("a run completes, returns a workRef, and leaves an authoritative trace", async () => {
  const { kernel } = await makeKernel([{ text: "All done: nothing to do." }])
  const result = await kernel.run({ skill: "general", objective: "do nothing" })

  assert.equal(result.status, "completed")
  assert.equal(result.summary, "All done: nothing to do.")
  assert.match(result.workRef, /^context:\/\/run\/r-/)

  const runId = result.workRef.split("/").pop()
  const trace = await events(kernel, runId)
  assert.deepEqual(
    trace.map((e) => e.type),
    ["run_started", "model_output", "run_completed"],
  )
  const meta = await kernel.events.readMeta(runId)
  assert.equal(meta.status, "completed")
})

test("tool calls execute against the workspace and results reach the next model turn", async () => {
  const { kernel, workspaceDir, provider } = await makeKernel([
    { toolCalls: [{ name: "patch", input: { path: "hello.txt", old_text: "", new_text: "hi turtle" } }] },
    { toolCalls: [{ name: "exec", input: { command: "cat hello.txt" } }] },
    { text: "File created and verified." },
  ])
  const result = await kernel.run({ skill: "general", objective: "create hello.txt" })

  assert.equal(result.status, "completed")
  assert.equal(await readFile(join(workspaceDir, "hello.txt"), "utf8"), "hi turtle")
  // The exec result must have been fed back into the third model call.
  const lastCall = provider.calls.at(-1)
  assert.match(JSON.stringify(lastCall.messages), /hi turtle/)
})

test("invoke_skill runs an isolated child; parent gets only the SkillResult and pays for it", async () => {
  const { kernel, provider } = await makeKernel([
    { toolCalls: [{ name: "invoke_skill", input: { skill: "general", objective: "child task", token_budget: 50000 } }] },
    { text: "Child finished its task." }, // consumed by the child run
    { text: "Delegated and done." },
  ])
  const result = await kernel.run({ skill: "general", objective: "parent task" })
  assert.equal(result.status, "completed")

  const parentId = result.workRef.split("/").pop()
  const childIds = await kernel.events.children(parentId)
  assert.equal(childIds.length, 1)

  const childMeta = await kernel.events.readMeta(childIds[0])
  assert.equal(childMeta.parentRunId, parentId)
  assert.equal(childMeta.summary, "Child finished its task.")
  assert.equal(childMeta.status, "completed")

  // Parent's final model call saw the child's summary + workRef, not its trace.
  const lastCall = provider.calls.at(-1)
  const fedBack = JSON.stringify(lastCall.messages)
  assert.match(fedBack, /Child finished its task/)
  assert.match(fedBack, new RegExp(childIds[0]))
  assert.ok(!/child task.*model_output/.test(fedBack))

  // Child spend is charged to the parent.
  const parentMeta = await kernel.events.readMeta(parentId)
  assert.ok(parentMeta.tokensUsed > childMeta.tokensUsed)
})

test("disallowed skills and unknown tools come back as structured errors, not crashes", async () => {
  const { kernel } = await makeKernel([
    { toolCalls: [{ name: "invoke_skill", input: { skill: "system/router", objective: "x" } }] },
    { toolCalls: [{ name: "launch_rockets", input: {} }] },
    { text: "Recovered from both errors." },
  ])
  const result = await kernel.run({ skill: "general", objective: "misbehave" })
  assert.equal(result.status, "completed")
  const trace = await events(kernel, result.workRef.split("/").pop())
  const errors = trace.filter((e) => e.type === "skill_result" || (e.type === "tool_result" && e.payload.error))
  assert.equal(errors.length, 2)
})

test("recursion depth is bounded", async () => {
  const invoke = { toolCalls: [{ name: "invoke_skill", input: { skill: "recurse", objective: "go deeper" } }] }
  const { kernel, workspaceDir } = await makeKernel([
    invoke, // depth 0 -> 1: allowed
    invoke, // depth 1 -> 2: rejected by maxDepth 1
    { text: "hit the floor" }, // depth 1 finishes
    { text: "surfaced" }, // depth 0 finishes
  ])
  const skillDir = join(workspaceDir, "skills", "recurse")
  await mkdir(skillDir, { recursive: true })
  await writeFile(
    join(skillDir, "manifest.json"),
    JSON.stringify({ name: "recurse", description: "recurses", tools: [], allowedSkills: ["recurse"], maxDepth: 1 }),
  )
  await writeFile(join(skillDir, "SKILL.md"), "# Recurse\nAlways go deeper.")
  kernel.skills.skillsDirs.unshift(join(workspaceDir, "skills"))

  const result = await kernel.run({ skill: "recurse", objective: "recurse forever" })
  assert.equal(result.status, "completed")
  assert.equal(result.summary, "surfaced")

  const parentId = result.workRef.split("/").pop()
  const [childId] = await kernel.events.children(parentId)
  const childTrace = await events(kernel, childId)
  const rejection = childTrace.find((e) => e.type === "skill_result" && e.payload.error)
  assert.match(rejection.payload.error, /max depth/)
})

test("hooks can reject tool calls at before_tool", async () => {
  const { kernel } = await makeKernel([
    { toolCalls: [{ name: "exec", input: { command: "rm -rf /" } }] },
    { text: "Understood, not doing that." },
  ])
  kernel.hooks.add({
    name: "no-rm",
    event: "before_tool",
    run: ({ tool, input }) =>
      tool === "exec" && /rm -rf/.test(input.command) ? { action: "reject", reason: "destructive command" } : undefined,
  })
  const result = await kernel.run({ skill: "general", objective: "clean up" })
  assert.equal(result.status, "completed")
  const trace = await events(kernel, result.workRef.split("/").pop())
  const rejected = trace.find((e) => e.type === "tool_result" && e.payload.rejected)
  assert.ok(rejected)
})

test("the ref resolver describes, reads, and searches finished runs and their artifacts", async () => {
  const { kernel } = await makeKernel([
    {
      toolCalls: [
        { name: "write_artifact", input: { name: "findings.md", content: "The flux capacitor overheats above 88mph." } },
      ],
    },
    { text: "Investigation recorded." },
  ])
  const result = await kernel.run({ skill: "general", objective: "investigate the flux capacitor" })
  assert.equal(result.artifactRefs.length, 1)

  const description = await kernel.refs.describe(result.workRef)
  assert.match(description, /investigate the flux capacitor/)
  assert.match(description, /completed/)

  const artifact = await kernel.refs.read(result.artifactRefs[0])
  assert.match(artifact.content, /overheats/)

  const hits = await kernel.refs.search([result.workRef], "flux capacitor overheats")
  assert.ok(hits.length > 0)
  assert.equal(hits[0].ref, result.artifactRefs[0]) // artifact outranks raw trace lines
})

test("exhausting the turn limit returns partial, with the trace preserved", async () => {
  const spin = { toolCalls: [{ name: "exec", input: { command: "true" } }] }
  const { kernel } = await makeKernel([spin, spin, spin, spin, spin], { limits: { maxTurns: 3 } })
  const result = await kernel.run({ skill: "general", objective: "spin" })
  assert.equal(result.status, "partial")
  assert.match(result.summary, /turn limit/)
  const trace = await events(kernel, result.workRef.split("/").pop())
  assert.equal(trace.filter((e) => e.type === "model_output").length, 3)
})

test("a skill from a workspace skills dir shadows nothing and loads with scoped tools", async () => {
  const { kernel, workspaceDir } = await makeKernel([{ text: "ok" }])
  const skillDir = join(workspaceDir, "skills", "echo-only")
  await mkdir(skillDir, { recursive: true })
  await writeFile(
    join(skillDir, "manifest.json"),
    JSON.stringify({ name: "echo-only", description: "test skill", tools: ["exec"], allowedSkills: [] }),
  )
  await writeFile(join(skillDir, "SKILL.md"), "# Echo only\nJust echo.")
  kernel.skills.skillsDirs.unshift(join(workspaceDir, "skills"))
  const def = await kernel.skills.load("echo-only")
  assert.deepEqual(def.tools, ["exec"])
  const result = await kernel.run({ skill: "echo-only", objective: "say ok" })
  assert.equal(result.status, "completed")
})
