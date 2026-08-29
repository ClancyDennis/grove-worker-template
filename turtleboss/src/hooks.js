// Hooks observe or modify stable runner boundaries:
//   before_run, before_context, after_context, before_model, after_model,
//   before_tool, after_tool, before_skill, after_skill, on_error, after_run
//
// A hook is { event, run(input) -> output | void }. Outputs are shallow-merged
// into the boundary's mutable payload (e.g. { entries }, { input },
// { action: "reject", reason }, { result }). Hook failures never fail the
// foreground run: they are traced as hook_failed events and skipped.
export class HookRegistry {
  constructor(hooks = []) {
    this.hooks = new Map()
    for (const hook of hooks) this.add(hook)
  }

  add(hook) {
    if (!this.hooks.has(hook.event)) this.hooks.set(hook.event, [])
    this.hooks.get(hook.event).push(hook)
  }

  async dispatch(event, input, { emit } = {}) {
    let payload = input
    for (const hook of this.hooks.get(event) ?? []) {
      try {
        await emit?.("hook_started", { boundary: event, hook: hook.name ?? "anonymous" })
        const output = await hook.run(payload)
        if (output && typeof output === "object") payload = { ...payload, ...output }
      } catch (error) {
        await emit?.("hook_failed", { boundary: event, hook: hook.name ?? "anonymous", error: String(error) })
      }
    }
    return payload
  }
}
