import { mkdir, readFile, readdir, writeFile } from "node:fs/promises"
import { join, normalize } from "node:path"
import { truncate } from "./util.js"

// Resolves opaque model-facing URIs to content. v1 supports:
//   context://run/<runId>                 -> the run's event trace
//   artifact://run/<runId>/<name>         -> a file under the run's artifacts/
//   skill://<name>                        -> a skill's instructions
// Storage is plain files; the URIs stay stable if that changes.
export class RefResolver {
  constructor({ events, skills }) {
    this.events = events
    this.skills = skills
  }

  parse(ref) {
    const m = /^(context|artifact|skill):\/\/(.+)$/.exec(ref)
    if (!m) throw new Error(`unsupported ref: ${ref}`)
    const [, scheme, rest] = m
    if (scheme === "skill") return { scheme, skill: rest }
    const parts = rest.split("/")
    if (parts[0] !== "run" || !parts[1]) throw new Error(`unsupported ref: ${ref}`)
    return { scheme, runId: parts[1], path: parts.slice(2).join("/") }
  }

  artifactPath(runId, name) {
    const path = normalize(name)
    if (path.startsWith("..") || path.startsWith("/")) throw new Error(`invalid artifact name: ${name}`)
    return join(this.events.runDir(runId), "artifacts", path)
  }

  async writeArtifact(runId, name, content) {
    const path = this.artifactPath(runId, name)
    await mkdir(join(this.events.runDir(runId), "artifacts"), { recursive: true })
    await writeFile(path, content)
    return `artifact://run/${runId}/${name}`
  }

  // One-paragraph description without loading full content: what callers see
  // before deciding to read or search a ref.
  async describe(ref) {
    const p = this.parse(ref)
    if (p.scheme === "skill") {
      const def = await this.skills.load(p.skill)
      return `skill ${def.name}: ${def.description}`
    }
    const meta = await this.events.readMeta(p.runId)
    if (p.scheme === "artifact") {
      return `artifact ${p.path} from run ${p.runId}` + (meta ? ` (skill ${meta.skill}: ${truncate(meta.objective, 120)})` : "")
    }
    if (!meta) return `run ${p.runId} (no metadata found)`
    const status = meta.status ?? "in progress"
    const summary = meta.summary ? ` Summary: ${truncate(meta.summary, 300)}` : ""
    return `run ${p.runId} [${status}] skill ${meta.skill}, objective: ${truncate(meta.objective, 200)}.${summary}`
  }

  async read(ref, selector) {
    const p = this.parse(ref)
    if (p.scheme === "skill") {
      const def = await this.skills.load(p.skill)
      return { ref, content: def.instructions }
    }
    if (p.scheme === "artifact") {
      const content = await readFile(this.artifactPath(p.runId, p.path), "utf8")
      return { ref, content }
    }
    // context://run/<id>: the trace, optionally narrowed by event type or range.
    const lines = []
    for await (const event of this.events.read(p.runId, selector ?? {})) {
      lines.push(JSON.stringify(event))
    }
    if (!lines.length) throw new Error(`no events found for ${ref}`)
    return { ref, content: lines.join("\n") }
  }

  // Plain lexical search across refs. Artifacts of a run are searched along
  // with its trace so episode/reflection artifacts are found first-class.
  async search(refs, query, { limit = 20 } = {}) {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean)
    const results = []
    for (const ref of refs) {
      const p = this.parse(ref)
      const sources = []
      if (p.scheme === "context" && !p.path) {
        for await (const event of this.events.read(p.runId)) {
          sources.push({ ref: `${ref}#${event.id}`, text: JSON.stringify(event) })
        }
        const artDir = join(this.events.runDir(p.runId), "artifacts")
        let names = []
        try {
          names = await readdir(artDir)
        } catch {}
        for (const name of names) {
          sources.push({
            ref: `artifact://run/${p.runId}/${name}`,
            text: await readFile(join(artDir, name), "utf8"),
          })
        }
      } else {
        const { content } = await this.read(ref)
        sources.push({ ref, text: content })
      }
      for (const source of sources) {
        const hay = source.text.toLowerCase()
        const hits = terms.filter((t) => hay.includes(t)).length
        if (terms.length && hits === 0) continue
        const firstTerm = terms.find((t) => hay.includes(t))
        const at = firstTerm ? hay.indexOf(firstTerm) : 0
        results.push({
          ref: source.ref,
          score: hits / (terms.length || 1),
          excerpt: truncate(source.text.slice(Math.max(0, at - 80), at + 240), 320),
        })
      }
    }
    // Summaries first: on equal score, artifacts outrank raw trace lines.
    const rank = (r) => (r.ref.startsWith("artifact://") ? 1 : 0)
    results.sort((a, b) => b.score - a.score || rank(b) - rank(a))
    return results.slice(0, limit)
  }
}
