import { execFileSync } from 'node:child_process'
import { registerHooks } from 'node:module'
const revision = process.env.PIXILATE_REFERENCE ?? '887e3e3' // any revision that has prototype/src/lib/core
const hook = registerHooks({
  resolve(name, context, next) {
    const result = next(name, context)
    if (context.parentURL?.endsWith('?reference') && result.url.includes('/core/')) result.url += '?reference'
    return result
  },
  load(url, context, next) {
    if (!url.endsWith('?reference')) return next(url, context)
    const file = new URL(url).pathname.split('/core/')[1]
    const source = execFileSync('git', ['show', revision + ':prototype/src/lib/core/' + file], { encoding: 'utf8' })
    return { format: 'module-typescript', source, shortCircuit: true }
  },
})
export const previous = await import('../src/lib/core/pipeline.ts?reference').finally(() => hook.deregister())
