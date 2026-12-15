import { execFileSync } from 'node:child_process'
import { registerHooks } from 'node:module'

export async function loadEngine(revision) {
  const tag = `?reference=${revision}`
  const hook = registerHooks({
    resolve(name, context, next) {
      const result = next(name, context)
      if (context.parentURL?.endsWith(tag) && result.url.includes('/core/')) result.url += tag
      return result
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
