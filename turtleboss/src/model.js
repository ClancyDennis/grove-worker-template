import { estimateTokens } from "./util.js"

// A ModelProvider implements:
//   complete({ system, messages, tools, maxTokens, signal })
//     -> { content: ContentBlock[], stopReason, usage: { inputTokens, outputTokens } }
// Content blocks follow the Anthropic Messages shape:
//   { type: "text", text } | { type: "tool_use", id, name, input }

export class AnthropicProvider {
  constructor({ apiKey = process.env.ANTHROPIC_API_KEY, model = "claude-sonnet-5", baseUrl = "https://api.anthropic.com" } = {}) {
    if (!apiKey) throw new Error("AnthropicProvider requires ANTHROPIC_API_KEY")
    this.apiKey = apiKey
    this.model = model
    this.baseUrl = baseUrl
  }

  async complete({ system, messages, tools, maxTokens = 4096, signal }) {
    const res = await fetch(`${this.baseUrl}/v1/messages`, {
      method: "POST",
      signal,
      headers: {
        "content-type": "application/json",
        "x-api-key": this.apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({ model: this.model, max_tokens: maxTokens, system, messages, tools }),
    })
    if (!res.ok) throw new Error(`model call failed: ${res.status} ${await res.text()}`)
    const body = await res.json()
    return {
      content: body.content,
      stopReason: body.stop_reason,
      usage: { inputTokens: body.usage?.input_tokens ?? 0, outputTokens: body.usage?.output_tokens ?? 0 },
    }
  }
}

// Deterministic provider for tests and demos. Constructed with a queue of
// turns consumed across ALL runs in creation order (parent and child runs
// interleave deterministically because the kernel awaits child runs).
// A turn is { text } or { toolCalls: [{ name, input }] } or a function
// ({ system, messages }) -> turn.
export class ScriptedProvider {
  constructor(turns) {
    this.turns = [...turns]
    this.calls = []
  }

  async complete({ system, messages, tools }) {
    this.calls.push({ system, messages, tools })
    let turn = this.turns.shift()
    if (typeof turn === "function") turn = turn({ system, messages, tools })
    if (!turn) turn = { text: "Script exhausted; stopping." }
    const content = []
    if (turn.text) content.push({ type: "text", text: turn.text })
    for (const [i, call] of (turn.toolCalls ?? []).entries()) {
      content.push({ type: "tool_use", id: `call-${this.calls.length}-${i}`, name: call.name, input: call.input })
    }
    return {
      content,
      stopReason: turn.toolCalls?.length ? "tool_use" : "end_turn",
      usage: { inputTokens: estimateTokens(messages) + estimateTokens(system), outputTokens: estimateTokens(content) },
    }
  }
}

export function providerFromEnv({ model } = {}) {
  return new AnthropicProvider({ model })
}
