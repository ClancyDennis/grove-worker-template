import { randomBytes } from "node:crypto"

let counter = 0

// Short, sortable-enough run ids: r-<epoch36>-<seq>-<rand>
export function newRunId() {
  counter += 1
  return `r-${Date.now().toString(36)}-${counter.toString(36)}-${randomBytes(3).toString("hex")}`
}

// Event ids are per-run sequence numbers, zero-padded so lexical order == append order.
export function eventId(seq) {
  return String(seq).padStart(8, "0")
}

export function now() {
  return new Date().toISOString()
}

// Crude but honest fallback when a provider reports no usage: ~4 chars per token.
export function estimateTokens(value) {
  const text = typeof value === "string" ? value : JSON.stringify(value) ?? ""
  return Math.ceil(text.length / 4)
}

export function truncate(text, max = 400) {
  if (typeof text !== "string") text = JSON.stringify(text) ?? ""
  return text.length <= max ? text : text.slice(0, max) + ` …[${text.length - max} more chars]`
}
