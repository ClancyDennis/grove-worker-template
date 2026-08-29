// End-to-end demo with a scripted (offline) model: router -> general -> child,
// with tool calls, an artifact, and a post-hoc ask over the trace.
// Run: npm run demo
import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { Kernel } from "../src/runner.js"
import { ScriptedProvider } from "../src/model.js"

const HERE = dirname(fileURLToPath(import.meta.url))
const workspaceDir = await mkdtemp(join(tmpdir(), "turtleboss-demo-"))

const provider = new ScriptedProvider([
  // router (depth 0)
  { toolCalls: [{ name: "list_skills", input: {} }] },
  { toolCalls: [{ name: "invoke_skill", input: { skill: "general", objective: "Create greet.sh that prints a greeting, then verify it runs.", token_budget: 80000 } }] },
  // general (depth 1)
  { toolCalls: [{ name: "patch", input: { path: "greet.sh", old_text: "", new_text: "#!/bin/sh\necho 'hello from the turtle stack'\n" } }] },
  { toolCalls: [{ name: "exec", input: { command: "sh greet.sh" } }] },
  { toolCalls: [{ name: "write_artifact", input: { name: "notes.md", content: "greet.sh verified: prints 'hello from the turtle stack'. No error handling needed for the demo." } }] },
  { text: "Created greet.sh and verified it prints the greeting. Notes recorded in an artifact." },
  // router finishes (depth 0)
  { text: "Routed to general. greet.sh was created and verified; see the child workRef for the full trace." },
])

const kernel = new Kernel({
  root: join(workspaceDir, ".turtleboss"),
  workspaceDir,
  skillsDirs: [join(HERE, "..", "skills")],
  provider,
})

kernel.events.bus.on("*", (event) => {
  const line = {
    run_started: () => `▶ ${event.runId} [${event.payload.skill}] depth=${event.payload.depth} — ${event.payload.objective}`,
    tool_called: () => `  ⚙ ${event.payload.tool} ${JSON.stringify(event.payload.input).slice(0, 100)}`,
    skill_called: () => `  ↳ invoke_skill ${event.payload.skill} (budget ${event.payload.tokenBudget})`,
    run_completed: () => `✓ ${event.runId} ${event.payload.status}`,
  }[event.type]
  if (line) console.log(line())
})

console.log(`workspace: ${workspaceDir}\n`)
const result = await kernel.run({ skill: "system/router", objective: "Make a greeting script and prove it works." })

console.log("\n=== SkillResult returned to the caller ===")
console.log(JSON.stringify(result, null, 2))

console.log("\n=== Asking the trace a question (kernel.refs.search) ===")
const runId = result.workRef.split("/").pop()
const [childId] = await kernel.events.children(runId)
const hits = await kernel.refs.search([`context://run/${childId}`], "verified greeting")
for (const hit of hits.slice(0, 3)) console.log(`- ${hit.ref} (score ${hit.score.toFixed(2)})\n    ${hit.excerpt.replaceAll("\n", " ")}`)

console.log(`\nInspect the full trace:\n  node ${join(HERE, "..", "src/cli.js")} trace ${runId} --workspace ${workspaceDir}`)
