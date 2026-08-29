#!/usr/bin/env node
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { Kernel } from "./runner.js"
import { providerFromEnv } from "./model.js"
import { truncate } from "./util.js"

const HERE = dirname(fileURLToPath(import.meta.url))

function parseArgs(argv) {
  const positional = []
  const options = { refs: [] }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === "--ref") options.refs.push(argv[++i])
    else if (arg === "--budget") options.budget = Number(argv[++i])
    else if (arg === "--model") options.model = argv[++i]
    else if (arg === "--workspace") options.workspace = argv[++i]
    else if (arg === "--quiet") options.quiet = true
    else positional.push(arg)
  }
  return { positional, options }
}

function makeKernel(options, provider) {
  const workspaceDir = options.workspace ?? process.cwd()
  return new Kernel({
    root: join(workspaceDir, ".turtleboss"),
    workspaceDir,
    skillsDirs: [join(workspaceDir, "skills"), join(HERE, "..", "skills")],
    provider,
  })
}

function watchRun(kernel, quiet) {
  if (quiet) return
  kernel.events.bus.on("*", (event) => {
    const indent = "  ".repeat((event.payload?.depth ?? 0))
    if (event.type === "run_started") {
      console.error(`${indent}▶ ${event.runId} ${event.payload.skill} — ${truncate(event.payload.objective, 100)}`)
    } else if (event.type === "tool_called") {
      console.error(`  ⚙ ${event.payload.tool} ${truncate(JSON.stringify(event.payload.input), 120)}`)
    } else if (event.type === "skill_called") {
      console.error(`  ↳ invoke ${event.payload.skill} — ${truncate(event.payload.objective, 100)}`)
    } else if (event.type === "run_completed") {
      console.error(`  ✓ ${event.runId} ${event.payload.status}`)
    } else if (event.type === "run_failed") {
      console.error(`  ✗ ${event.runId} failed`)
    }
  })
}

async function main() {
  const { positional, options } = parseArgs(process.argv.slice(2))
  const command = positional[0]

  if (command === "run") {
    const [, skill, objective] = positional
    if (!skill || !objective) {
      console.error('usage: turtleboss run <skill> "<objective>" [--ref <ref>]... [--budget N] [--model id] [--workspace dir]')
      process.exit(1)
    }
    const kernel = makeKernel(options, providerFromEnv({ model: options.model }))
    watchRun(kernel, options.quiet)
    const controller = new AbortController()
    process.on("SIGINT", () => controller.abort())
    const result = await kernel.run({
      skill,
      objective,
      refs: options.refs,
      tokenBudget: options.budget,
      signal: controller.signal,
    })
    console.log(JSON.stringify(result, null, 2))
    process.exit(result.status === "failed" ? 1 : 0)
  }

  if (command === "trace") {
    const [, runId] = positional
    const kernel = makeKernel(options, null)
    for await (const event of kernel.events.read(runId)) {
      console.log(JSON.stringify(event))
    }
    return
  }

  if (command === "runs") {
    const kernel = makeKernel(options, null)
    for (const runId of await kernel.events.listRuns()) {
      const meta = await kernel.events.readMeta(runId)
      console.log(`${runId}  ${meta?.status ?? "?"}  ${meta?.skill ?? "?"}  ${truncate(meta?.objective ?? "", 80)}`)
    }
    return
  }

  if (command === "skills") {
    const kernel = makeKernel(options, null)
    for (const name of await kernel.skills.list()) {
      const def = await kernel.skills.load(name)
      console.log(`${name}: ${def.description}`)
    }
    return
  }

  console.error(`usage:
  turtleboss run <skill> "<objective>" [--ref <ref>]... [--budget N] [--model id] [--workspace dir] [--quiet]
  turtleboss trace <runId>
  turtleboss runs
  turtleboss skills`)
  process.exit(1)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
