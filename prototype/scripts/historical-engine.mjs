import { execFileSync } from 'node:child_process'
import { registerHooks } from 'node:module'

export async function loadEngine(revision) {
  const tag = `?reference=${revision}`
  const hook = registerHooks({
    resolve(name, context, next) {
      // resolved without touching the disk: that revision's modules may no longer exist here
      const url = context.parentURL?.endsWith(tag) && name.startsWith('.') ? new URL(name, context.parentURL) : null
      return url?.pathname.includes('/core/') ? { url: url.href + tag, shortCircuit: true } : next(name, context)
    },
    load(url, context, next) {
      if (!url.endsWith(tag)) return next(url, context)
      const file = new URL(url).pathname.split('/core/')[1]
      const source = execFileSync('git', ['show', revision + ':prototype/src/lib/core/' + file], { encoding: 'utf8' })
      return { format: 'module-typescript', source, shortCircuit: true }
    },
  })
  return await import(`../src/lib/core/pipeline.ts${tag}`).finally(() => hook.deregister())
}
export const previous = await loadEngine(process.env.PIXILATE_REFERENCE ?? '887e3e3') // any revision that has prototype/src/lib/core
export const historical = loadEngine
