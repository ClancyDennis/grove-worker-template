// Mechanical context materialization. The runner keeps ordered context
// entries; hooks may transform them at before_context. The materializer only
// renders entries — it understands no domain schemas.
//
// Entry kinds:
//   { kind: "text", content }                       — rendered verbatim
//   { kind: "ref", ref, description }               — rendered as a pointer
//   { kind: "events", events }                      — the hot tail: prior
//        model/tool messages, rendered as the conversation itself

export const KERNEL_INSTRUCTIONS = `You are a TurtleBoss skill agent: one run of a recursive agent loop.

Rules of the loop:
- You receive an objective and zero or more references (context://, artifact://, skill:// URIs). References are pointers to complete prior work; use read_ref or search_refs to pull in only what you need instead of assuming.
- Work using your tools. Invoking a skill with invoke_skill starts an isolated child run; you get back only its summary and a workRef to its complete trace.
- Durable output belongs in the workspace or in artifacts (write_artifact), not only in conversation text.
- To finish, reply with plain text and no tool calls. That final text is your result summary passed to your caller: state the outcome first, then key decisions, failures worth avoiding, unresolved work, and any artifact refs.
- Budgets are finite (tokens, turns, depth). Prefer finishing with a clear partial summary over running out silently.`

export function materializeContext({ skill, objective, refDescriptions, entries }) {
  const system = [KERNEL_INSTRUCTIONS, `## Active skill: ${skill.name}\n\n${skill.instructions}`].join("\n\n---\n\n")

  const intro = []
  intro.push(`Objective: ${objective}`)
  if (refDescriptions.length) {
    intro.push(
      "References provided:\n" + refDescriptions.map((r) => `- ${r.ref}\n  ${r.description}`).join("\n"),
    )
  }

  const messages = [{ role: "user", content: [{ type: "text", text: intro.join("\n\n") }] }]
  for (const entry of entries) {
    if (entry.kind === "text") {
      messages.push({ role: "user", content: [{ type: "text", text: entry.content }] })
    } else if (entry.kind === "ref") {
      messages.push({
        role: "user",
        content: [{ type: "text", text: `[reference] ${entry.ref}\n${entry.description}` }],
      })
    } else if (entry.kind === "events") {
      messages.push(...entry.events)
    }
  }

  const manifest = {
    entryKinds: entries.map((e) => e.kind),
    refs: refDescriptions.map((r) => r.ref),
    messageCount: messages.length,
  }
  return { system, messages, manifest }
}
