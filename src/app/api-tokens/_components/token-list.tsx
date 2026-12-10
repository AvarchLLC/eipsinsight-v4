'use client'

import { useState } from 'react'
import { Trash2, Copy, Check, Lock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { SCOPE_DESCRIPTIONS, type ApiScope } from '@/lib/apiScopes'
import { getTokenAge, getTimeUntilExpiration } from '@/lib/token-utils'

interface TokenListProps {
  tokens: Array<{
    id: string
    name: string
    scopes: string[]
    lastUsed: Date | null
    expiresAt: Date | null
    createdAt: Date
  }>
  onRevoke: (tokenId: string) => void
  isLoading?: boolean
}

export function TokenList({ tokens, onRevoke, isLoading = false }: TokenListProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const handleCopyMasked = (tokenId: string) => {
    navigator.clipboard.writeText(`Token ID: ${tokenId}`)
    setCopiedId(tokenId)
    setTimeout(() => setCopiedId(null), 2000)
  }

  if (tokens.length === 0) {
    return (
      <Card className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-12 text-center shadow-none">
        <Lock className="mx-auto h-10 w-10 text-[var(--ink-faint)]" />
        <h3 className="mt-4 dec-title text-lg font-semibold text-[var(--ink)]">No tokens yet</h3>
        <p className="mt-2 text-sm text-[var(--ink-muted)]">Create your first token to get started with API access.</p>
      </Card>
    )
  }

  return (
    <div className="space-y-4">
      {tokens.map((token) => {
        const isExpired = token.expiresAt && new Date(token.expiresAt) < new Date()
        const expiryStatus = getTimeUntilExpiration(token.expiresAt)

        return (
          <Card
            key={token.id}
            className={`rounded-xl border p-4 shadow-none sm:p-6 ${
              isExpired
                ? 'border-rose-500/40 bg-rose-500/5'
                : 'border-[var(--border)] bg-[var(--surface)]'
            }`}
          >
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              {/* Token Info */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="dec-title text-lg font-semibold text-[var(--ink)] truncate">{token.name}</h3>
                  {isExpired && (
                    <span className="shrink-0 rounded border border-rose-500/40 bg-rose-500/10 px-2 py-0.5 text-xs font-mono font-medium text-rose-600 dark:text-rose-400">
                      Expired
                    </span>
                  )}
                </div>

                {/* Scopes */}
                <div className="mt-3">
                  <p className="text-[11px] font-mono font-medium uppercase tracking-wide text-[var(--ink-faint)]">Scopes</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {token.scopes.map((scope) => (
                      <span
                        key={scope}
                        className="rounded border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-0.5 font-mono text-xs font-medium text-[var(--ink-muted)]"
                        title={SCOPE_DESCRIPTIONS[scope as ApiScope]}
                      >
                        {scope}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Metadata */}
                <div className="flex flex-col gap-1 text-xs font-mono text-[var(--ink-muted)] sm:flex-row sm:gap-4 mt-3">
                  <div>
                    Created {getTokenAge(new Date(token.createdAt))}
                  </div>
                  {token.lastUsed ? (
                    <div className="text-cyan-300">
                      Last used {getTokenAge(new Date(token.lastUsed))}
                    </div>
                  ) : (
                    <div className="text-slate-500">Never used</div>
                  )}
                  {token.expiresAt && (
                    <div className={isExpired ? 'text-red-400' : 'text-emerald-400'}>
                      {expiryStatus || 'Expired'}
                    </div>
                  )}
                </div>
              </div>

              {/* Actions */}
              <div className="flex gap-2 shrink-0">
                <Button
                  size="icon-sm"
                  variant="ghost"
                  onClick={() => handleCopyMasked(token.id)}
                  title="Copy token ID"
                  className="text-slate-400 hover:text-slate-200"
                >
                  {copiedId === token.id ? (
                    <Check className="h-4 w-4" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  onClick={() => onRevoke(token.id)}
                  disabled={isLoading}
                  title="Revoke this token"
                  className="text-red-400 hover:text-red-300 hover:bg-red-500/10"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </Card>
        )
      })}
    </div>
  )
}
