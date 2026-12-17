export async function ensureTemporal(): Promise<void> {
  if (typeof globalThis.Temporal !== 'undefined') return
  const mod = await import('temporal-polyfill')
  Object.assign(globalThis, { Temporal: mod.Temporal })
  if (typeof Date.prototype.toTemporalInstant !== 'function') {
    Date.prototype.toTemporalInstant = mod.toTemporalInstant
  }
}
