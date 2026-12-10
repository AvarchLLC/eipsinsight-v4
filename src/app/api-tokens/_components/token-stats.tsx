'use client'

import { Key, Shield, BarChart3 } from 'lucide-react'
import { Card } from '@/components/ui/card'

interface TokenStatsProps {
  total: number
  active: number
  lastUsed: Date | null
}

export function TokenStats({ total, active, lastUsed }: TokenStatsProps) {
  const formatLastUsed = (lastUsed: Date | null): string => {
    if (!lastUsed) return 'Never'
    const now = new Date()
    const diff = now.getTime() - new Date(lastUsed).getTime()
    const days = Math.floor(diff / (1000 * 60 * 60 * 24))
    const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60))
    const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60))

    if (days > 0) return `${days}d ago`
    if (hours > 0) return `${hours}h ago`
    if (minutes > 0) return `${minutes}m ago`
    return 'Just now'
  }

  return (
    <div className="grid gap-4 md:grid-cols-3">
      <Card className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-none">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs font-mono uppercase tracking-wider text-[var(--ink-faint)]">Total Tokens</p>
            <p className="mt-2 dec-title text-3xl font-bold text-[var(--ink)]">{total}</p>
          </div>
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-2.5">
            <Key className="h-5 w-5 text-[var(--ink-muted)]" />
          </div>
        </div>
      </Card>

      <Card className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-none">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs font-mono uppercase tracking-wider text-[var(--ink-faint)]">Active Tokens</p>
            <p className="mt-2 dec-title text-3xl font-bold text-[var(--brand-strong)]">{active}</p>
            <p className="mt-1 text-xs font-mono text-[var(--ink-muted)]">
              {total > 0 ? Math.round((active / total) * 100) : 0}% active
            </p>
          </div>
          <div className="rounded-lg border border-[var(--border)] bg-[var(--brand-soft)] p-2.5">
            <Shield className="h-5 w-5 text-[var(--brand-strong)]" />
          </div>
        </div>
      </Card>

      <Card className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-none">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs font-mono uppercase tracking-wider text-[var(--ink-faint)]">Last Used</p>
            <p className="mt-2 dec-title text-xl font-semibold text-[var(--ink)]">{formatLastUsed(lastUsed)}</p>
            {lastUsed && <p className="mt-1 text-xs text-[var(--ink-muted)]">Most recent activity</p>}
          </div>
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-2.5">
            <BarChart3 className="h-5 w-5 text-[var(--ink-muted)]" />
          </div>
        </div>
      </Card>
    </div>
  )
}
