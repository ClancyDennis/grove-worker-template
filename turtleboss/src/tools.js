import { exec as cpExec } from "node:child_process"
import { readFile, readdir, stat, writeFile, mkdir } from "node:fs/promises"
import { dirname, join, relative, resolve } from "node:path"
import { promisify } from "node:util"
import { truncate } from "./util.js"

const execAsync = promisify(cpExec)

// A tool is { name, description, inputSchema, execute(input, ctx) }.
// ToolContext (ctx): { workspaceDir, run, kernel, signal }.
export class ToolRegistry {
  constructor(tools = []) {
    this.tools = new Map()
    for (const tool of tools) this.register(tool)
  }

  register(tool) {
    this.tools.set(tool.name, tool)
  }

  get(name) {
    return this.tools.get(name)
  }

  schemas(names) {
    return names
      .map((name) => this.tools.get(name))
      .filter(Boolean)
      .map((tool) => ({ name: tool.name, description: tool.description, input_schema: tool.inputSchema }))
  }
}

function insideWorkspace(workspaceDir, path) {
  const abs = resolve(workspaceDir, path)
  if (relative(workspaceDir, abs).startsWith("..")) throw new Error(`path escapes workspace: ${path}`)
  return abs
}

const SKIP_DIRS = new Set([".git", "node_modules", ".turtleboss", "dist", "build"])

async function* walkFiles(dir) {
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) yield* walkFiles(join(dir, entry.name))
    } else if (entry.isFile()) {
      yield join(dir, entry.name)
    }
  }
}

export function builtinTools() {
  return [
    {
      name: "read",
      description: "Read a file from the workspace. Returns numbered lines.",
      inputSchema: {
        type: "object",
        properties: {
          path: { type: "string" },
          offset: { type: "integer", description: "1-based first line" },
          limit: { type: "integer", description: "max lines, default 200" },
        },
        required: ["path"],
      },
      async execute({ path, offset = 1, limit = 200 }, ctx) {
        const abs = insideWorkspace(ctx.workspaceDir, path)
        const lines = (await readFile(abs, "utf8")).split("\n")
        const slice = lines.slice(offset - 1, offset - 1 + limit)
        return slice.map((line, i) => `${offset + i}\t${line}`).join("\n") || "(empty file)"
      },
    },
    {
      name: "search",
      description: "Search workspace files for a regex pattern. Returns file:line matches.",
      inputSchema: {
        type: "object",
        properties: {
          pattern: { type: "string" },
          path: { type: "string", description: "subdirectory to search, default workspace root" },
          limit: { type: "integer", description: "max matches, default 50" },
        },
        required: ["pattern"],
      },
      async execute({ pattern, path = ".", limit = 50 }, ctx) {
        const re = new RegExp(pattern)
        const root = insideWorkspace(ctx.workspaceDir, path)
        const matches = []
        for await (const file of walkFiles(root)) {
          let text
          try {
            text = await readFile(file, "utf8")
          } catch {
            continue
          }
          const lines = text.split("\n")
          for (let i = 0; i < lines.length && matches.length < limit; i++) {
            if (re.test(lines[i])) {
              matches.push(`${relative(ctx.workspaceDir, file)}:${i + 1}: ${truncate(lines[i].trim(), 200)}`)
            }
          }
          if (matches.length >= limit) break
        }
        return matches.length ? matches.join("\n") : "no matches"
      },
    },
    {
      name: "patch",
      description:
        "Edit a workspace file by exact text replacement. old_text must appear exactly once; empty old_text creates or overwrites the file with new_text.",
      inputSchema: {
        type: "object",
        properties: {
          path: { type: "string" },
          old_text: { type: "string" },
          new_text: { type: "string" },
        },
        required: ["path", "old_text", "new_text"],
      },
      async execute({ path, old_text, new_text }, ctx) {
        const abs = insideWorkspace(ctx.workspaceDir, path)
        if (old_text === "") {
          await mkdir(dirname(abs), { recursive: true })
          await writeFile(abs, new_text)
          return `wrote ${path} (${new_text.length} chars)`
        }
        const text = await readFile(abs, "utf8")
        const first = text.indexOf(old_text)
        if (first === -1) throw new Error("old_text not found")
        if (text.indexOf(old_text, first + 1) !== -1) throw new Error("old_text is not unique; include more context")
        await writeFile(abs, text.slice(0, first) + new_text + text.slice(first + old_text.length))
        return `patched ${path}`
      },
    },
    {
      name: "exec",
      description: "Run a shell command in the workspace. Returns stdout and stderr.",
      inputSchema: {
        type: "object",
        properties: {
          command: { type: "string" },
          timeout: { type: "integer", description: "milliseconds, default 60000" },
        },
        required: ["command"],
      },
      async execute({ command, timeout = 60000 }, ctx) {
        try {
          const { stdout, stderr } = await execAsync(command, {
            cwd: ctx.workspaceDir,
            timeout,
            signal: ctx.signal,
            maxBuffer: 4 * 1024 * 1024,
          })
          return truncate(`${stdout}${stderr ? `\n[stderr]\n${stderr}` : ""}`.trim() || "(no output)", 8000)
        } catch (error) {
          return truncate(
            `exit code ${error.code ?? "?"}\n${error.stdout ?? ""}${error.stderr ? `\n[stderr]\n${error.stderr}` : ""}`.trim(),
            8000,
          )
        }
      },
    },
    {
      name: "write_artifact",
      description:
        "Write a named artifact into this run's artifact store (durable output such as a summary, reflection, or report). Returns its artifact:// ref.",
      inputSchema: {
        type: "object",
        properties: {
          name: { type: "string", description: "relative filename, e.g. reflection.md" },
          content: { type: "string" },
        },
        required: ["name", "content"],
      },
      async execute({ name, content }, ctx) {
        const ref = await ctx.kernel.refs.writeArtifact(ctx.run.runId, name, content)
        ctx.run.artifactRefs.push(ref)
        return ref
      },
    },
    {
      name: "read_ref",
      description:
        "Read the content behind a context://, artifact://, or skill:// reference. For run refs, optional selector narrows by event types.",
      inputSchema: {
        type: "object",
        properties: {
          ref: { type: "string" },
          selector: {
            type: "object",
            properties: { types: { type: "array", items: { type: "string" } } },
          },
        },
        required: ["ref"],
      },
      async execute({ ref, selector }, ctx) {
        const { content } = await ctx.kernel.refs.read(ref, selector)
        return truncate(content, 20000)
      },
    },
    {
      name: "search_refs",
      description: "Lexically search one or more refs (run traces search their artifacts too). Returns scored excerpts with refs.",
      inputSchema: {
        type: "object",
        properties: {
          refs: { type: "array", items: { type: "string" } },
          query: { type: "string" },
          limit: { type: "integer" },
        },
        required: ["refs", "query"],
      },
      async execute({ refs, query, limit = 10 }, ctx) {
        const results = await ctx.kernel.refs.search(refs, query, { limit })
        if (!results.length) return "no matches"
        return results.map((r) => `${r.ref} (score ${r.score.toFixed(2)})\n  ${r.excerpt}`).join("\n")
      },
    },
    {
      name: "list_skills",
      description: "List the skills this skill may invoke, with their routing descriptions.",
      inputSchema: { type: "object", properties: {} },
      async execute(_input, ctx) {
        const lines = []
        for (const name of ctx.run.skill.allowedSkills) {
          try {
            const def = await ctx.kernel.skills.load(name)
            lines.push(`${name}: ${def.description}`)
          } catch {
            lines.push(`${name}: (missing)`)
          }
        }
        return lines.length ? lines.join("\n") : "no skills allowed"
      },
    },
  ]
}
