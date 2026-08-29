import { readFile, readdir, stat } from "node:fs/promises"
import { join } from "node:path"

// Skills are directories: skills/<name>/manifest.json + SKILL.md.
// <name> may contain slashes (e.g. system/router). Versioning is deferred;
// a manifest may carry a "version" field for humans.
export class SkillDirectory {
  constructor(skillsDirs) {
    this.skillsDirs = Array.isArray(skillsDirs) ? skillsDirs : [skillsDirs]
  }

  async load(name) {
    for (const dir of this.skillsDirs) {
      const skillDir = join(dir, name)
      let manifest
      try {
        manifest = JSON.parse(await readFile(join(skillDir, "manifest.json"), "utf8"))
      } catch {
        continue
      }
      const instructions = await readFile(join(skillDir, "SKILL.md"), "utf8")
      return {
        ref: `skill://${name}`,
        name,
        dir: skillDir,
        description: manifest.description ?? "",
        instructions,
        tools: manifest.tools ?? [],
        allowedSkills: manifest.allowedSkills ?? [],
        maxDepth: manifest.maxDepth,
        tokenBudget: manifest.tokenBudget,
        resourceRefs: manifest.resourceRefs ?? [],
      }
    }
    throw new Error(`unknown skill: ${name}`)
  }

  // Recursively find every directory containing a manifest.json.
  async list() {
    const found = []
    const walk = async (base, rel) => {
      const dir = join(base, rel)
      let entries
      try {
        entries = await readdir(dir)
      } catch {
        return
      }
      if (entries.includes("manifest.json")) {
        found.push(rel)
        return
      }
      for (const entry of entries) {
        if ((await stat(join(dir, entry))).isDirectory()) await walk(base, join(rel, entry))
      }
    }
    for (const base of this.skillsDirs) {
      let tops
      try {
        tops = await readdir(base)
      } catch {
        continue
      }
      for (const top of tops) {
        if ((await stat(join(base, top))).isDirectory()) await walk(base, top)
      }
    }
    return [...new Set(found)].sort()
  }
}
