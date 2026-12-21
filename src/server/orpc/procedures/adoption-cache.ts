import { prisma } from '@/lib/prisma'

// Stale-while-revalidate cache for heavy /adoption payloads.
//
// Complete results are written to `adoption_snapshots` (key `<name>:<window>`),
// so a restart, deploy or cold instance serves the last good copy instantly
// instead of waiting on ClickHouse. Once an entry is older than `ttlMs` the
// next request still gets the stale copy while one background refresh runs.
// Partial results (some query timed out) are never persisted and never
// replace a complete copy.

type Cacheable = { available: boolean; complete: boolean }
type Entry<T> = { at: number; data: T }

const PARTIAL_RETRY_MS = 30_000

async function readPersisted<T>(key: string): Promise<Entry<T> | null> {
  try {
    const rows = await prisma.$queryRaw<{ payload: unknown; updated_at: Date }[]>`
      SELECT payload, updated_at FROM adoption_snapshots WHERE key = ${key} LIMIT 1`
    const r = rows[0]
    if (!r?.payload) return null
    return { at: new Date(r.updated_at).getTime(), data: r.payload as T }
  } catch {
    return null
  }
}

async function persist(key: string, payload: unknown): Promise<void> {
  try {
    const json = JSON.stringify(payload)
    await prisma.$executeRaw`
      INSERT INTO adoption_snapshots (key, payload, updated_at)
      VALUES (${key}, ${json}::jsonb, NOW())
      ON CONFLICT (key) DO UPDATE SET payload = EXCLUDED.payload, updated_at = NOW()`
  } catch (e) {
    console.warn(`[adoption-cache] persist ${key} failed:`, (e as Error).message)
  }
}

export function persistentCache<W extends string, T extends Cacheable>(
  name: string,
  ttlMs: number,
  compute: (w: W) => Promise<T>,
): (w: W) => Promise<T> {
  const mem = new Map<W, Entry<T>>()
  const inflight = new Map<W, Promise<T>>()
  const loaded = new Set<W>()

  function refresh(w: W, prev: Entry<T> | undefined): Promise<T> {
    const pending = inflight.get(w)
    if (pending) return pending
    const run = compute(w)
      .then((data) => {
        if (data.available && data.complete) {
          mem.set(w, { at: Date.now(), data })
          void persist(`${name}:${w}`, data)
          return data
        }
        // partial: keep the last complete copy, retry soon
        const keep = prev?.data ?? data
        if (prev || data.available) mem.set(w, { at: Date.now() - ttlMs + PARTIAL_RETRY_MS, data: keep })
        return keep
      })
      .catch((e) => {
        if (prev) return prev.data
        throw e
      })
      .finally(() => inflight.delete(w))
    inflight.set(w, run)
    return run
  }

  return async function get(w: W): Promise<T> {
    let hit = mem.get(w)
    if (!hit && !loaded.has(w)) {
      loaded.add(w)
      const snap = await readPersisted<T>(`${name}:${w}`)
      if (snap) {
        hit = snap
        mem.set(w, snap)
      }
    }
    if (hit && Date.now() - hit.at < ttlMs) return hit.data
    if (hit) {
      void refresh(w, hit).catch(() => {})
      return hit.data
    }
    return refresh(w, undefined)
  }
}
