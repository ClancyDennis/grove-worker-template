import { EventEmitter } from "node:events"
import { appendFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises"
import { join } from "node:path"

// Append-only event store. One JSONL file per run under <root>/runs/<runId>/.
// Events are never edited; corrections are later events or referenced artifacts.
export class EventStore {
  constructor(rootDir) {
    this.rootDir = rootDir
    this.bus = new EventEmitter()
    this.bus.setMaxListeners(0)
    this.seq = new Map() // runId -> next event seq
  }

  runDir(runId) {
    return join(this.rootDir, "runs", runId)
  }

  eventsFile(runId) {
    return join(this.runDir(runId), "events.jsonl")
  }

  nextEventId(runId) {
    const n = (this.seq.get(runId) ?? 0) + 1
    this.seq.set(runId, n)
    return String(n).padStart(8, "0")
  }

  async append(event) {
    await mkdir(this.runDir(event.runId), { recursive: true })
    await appendFile(this.eventsFile(event.runId), JSON.stringify(event) + "\n")
    this.bus.emit(event.runId, event)
    this.bus.emit("*", event)
  }

  // Small mutable sidecar (not part of the immutable trace) so children() and
  // the ref resolver don't have to scan every trace.
  async writeMeta(runId, meta) {
    await mkdir(this.runDir(runId), { recursive: true })
    await writeFile(join(this.runDir(runId), "meta.json"), JSON.stringify(meta, null, 2))
  }

  async readMeta(runId) {
    try {
      return JSON.parse(await readFile(join(this.runDir(runId), "meta.json"), "utf8"))
    } catch {
      return null
    }
  }

  async *read(runId, { types, from, to } = {}) {
    let text
    try {
      text = await readFile(this.eventsFile(runId), "utf8")
    } catch {
      return
    }
    for (const line of text.split("\n")) {
      if (!line.trim()) continue
      const event = JSON.parse(line)
      if (types && !types.includes(event.type)) continue
      if (from && event.id < from) continue
      if (to && event.id > to) continue
      yield event
    }
  }

  subscribe(runId) {
    const queue = []
    let wake = null
    let done = false
    const bus = this.bus
    const onEvent = (event) => {
      queue.push(event)
      if (wake) {
        wake()
        wake = null
      }
    }
    bus.on(runId, onEvent)
    return {
      async *[Symbol.asyncIterator]() {
        try {
          while (!done) {
            while (queue.length) {
              const event = queue.shift()
              yield event
              if (event.type === "run_completed" || event.type === "run_failed") {
                done = true
                break
              }
            }
            if (done) break
            await new Promise((resolve) => {
              wake = resolve
            })
          }
        } finally {
          bus.off(runId, onEvent)
        }
      },
    }
  }

  async children(runId) {
    const runsDir = join(this.rootDir, "runs")
    let entries
    try {
      entries = await readdir(runsDir)
    } catch {
      return []
    }
    const result = []
    for (const id of entries) {
      const meta = await this.readMeta(id)
      if (meta?.parentRunId === runId) result.push(id)
    }
    return result.sort()
  }

  async listRuns() {
    try {
      return (await readdir(join(this.rootDir, "runs"))).sort()
    } catch {
      return []
    }
  }
}
