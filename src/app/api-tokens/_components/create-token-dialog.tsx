'use client'

import { useState } from 'react'
import { Check, Copy, Eye, EyeOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card } from '@/components/ui/card'
import { SCOPE_CATEGORIES, SCOPE_DESCRIPTIONS, type ApiScope } from '@/lib/apiScopes'
import { toast } from 'sonner'

interface CreateTokenDialogProps {
  isOpen: boolean
  onClose: () => void
  onCreateToken: (input: { name: string; scopes: ApiScope[]; expiryDays?: number }) => Promise<{
    plainToken: string
    createdAt: Date
    expiresAt: Date | null
    name: string
    id: string
    scopes: ApiScope[]
  } | undefined>
  isLoading?: boolean
}

export function CreateTokenDialog({
  isOpen,
  onClose,
  onCreateToken,
  isLoading = false,
}: CreateTokenDialogProps) {
  const [name, setName] = useState('')
  const [selectedScopes, setSelectedScopes] = useState<ApiScope[]>([])
  const [expiryDays, setExpiryDays] = useState(90)
  const [showToken, setShowToken] = useState(false)
  const [createdToken, setCreatedToken] = useState<{
    plainToken: string
    createdAt: Date
    expiresAt: Date | null
    name: string
    id: string
  } | null>(null)
  const [copied, setCopied] = useState(false)

  const handleCreateToken = async () => {
    if (!name.trim() || selectedScopes.length === 0) return

    try {
      const result = await onCreateToken({
        name,
        scopes: selectedScopes,
        expiryDays,
      })
      if (result) {
        setCreatedToken({
          plainToken: result.plainToken,
          createdAt: result.createdAt,
          expiresAt: result.expiresAt,
          name: result.name,
          id: result.id,
        })
      }
    } catch (error) {
      console.error('Error creating token:', error)
    }
  }

  const handleCopyToken = () => {
    if (createdToken) {
      navigator.clipboard.writeText(createdToken.plainToken)
      setCopied(true)
      toast.success('API token copied')
      setTimeout(() => setCopied(false), 2000)
    }
  }

  const handleClose = () => {
    setName('')
    setSelectedScopes([])
    setExpiryDays(90)
    setShowToken(false)
    setCreatedToken(null)
    setCopied(false)
    onClose()
  }

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <Card className="w-full max-w-2xl rounded-xl border border-[var(--border)] bg-[var(--overlay)] p-6 shadow-xl sm:p-8">
        <h2 className="dec-title mb-2 text-2xl font-semibold text-[var(--ink)]">Create API Token</h2>
        <p className="mb-6 text-sm text-[var(--ink-muted)]">
          {createdToken ? 'Save your token securely. You won\'t see it again.' : 'Create a new API token to authenticate requests.'}
        </p>

        {createdToken ? (
          <div className="space-y-6">
            {/* Token Display */}
            <div className="space-y-2">
              <label className="text-xs font-mono uppercase tracking-wider text-[var(--ink-faint)]">Your API Token</label>
              <div className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3">
                <code className="flex-1 break-all font-mono text-sm text-[var(--ink)]">
                  {showToken ? createdToken.plainToken : '•'.repeat(Math.min(createdToken.plainToken.length, 50))}
                </code>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  onClick={() => setShowToken(!showToken)}
                  className="text-[var(--ink-muted)] hover:text-[var(--ink)]"
                >
                  {showToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  onClick={handleCopyToken}
                  className="text-[var(--ink-muted)] hover:text-[var(--ink)]"
                >
                  {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                </Button>
              </div>
              <p className="text-xs text-amber-300">
                {"⚠️ Store this token securely. We can\u2019t show it again."}
              </p>
            </div>

            {/* Token Details */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <p className="text-xs text-slate-400">Token Name</p>
                <p className="font-mono text-sm text-slate-300">{createdToken.name}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Created At</p>
                <p className="text-sm text-slate-300">{new Date(createdToken.createdAt).toLocaleString()}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Expires At</p>
                <p className="text-sm text-slate-300">{createdToken.expiresAt ? new Date(createdToken.expiresAt).toLocaleString() : 'N/A'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Scopes</p>
                <p className="text-sm text-slate-300">{createdToken.plainToken ? 'See list below' : 'N/A'}</p>
              </div>
            </div>

            <div className="flex gap-3">
              <Button onClick={handleClose} className="flex-1 rounded-lg bg-cyan-500 text-black hover:bg-cyan-400">
                Done
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Token Name */}
            <div>
              <label className="text-sm font-medium text-[var(--ink)]">Token Name</label>
              <Input
                placeholder="e.g., GitHub Actions CI, Analytics Dashboard"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-2 border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink)] placeholder:text-[var(--ink-faint)]"
              />
            </div>

            {/* Scopes Selection */}
            <div>
              <label className="text-sm font-medium text-[var(--ink)]">Scopes</label>
              <p className="mb-3 text-xs text-[var(--ink-muted)]">Select what this token can access</p>
              <div className="space-y-3 max-h-64 overflow-y-auto">
                {Object.entries(SCOPE_CATEGORIES).map(([category, scopes]) => (
                  <div key={category} className="space-y-2">
                    <p className="text-xs font-mono font-semibold uppercase text-[var(--ink-faint)] tracking-wider">{category}</p>
                    <div className="ml-2 space-y-2">
                      {scopes.map((scope) => (
                        <label
                          key={scope}
                          className="flex items-center gap-2 rounded-lg p-2 hover:bg-[var(--surface-2)] cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={selectedScopes.includes(scope)}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedScopes([...selectedScopes, scope as ApiScope])
                              } else {
                                setSelectedScopes(selectedScopes.filter((s) => s !== scope))
                              }
                            }}
                            className="h-4 w-4 rounded border border-[var(--border-strong)] bg-[var(--surface)] accent-[var(--brand)]"
                          />
                          <div>
                            <p className="text-sm font-mono text-[var(--ink)]">{scope}</p>
                            <p className="text-xs text-[var(--ink-muted)]">{SCOPE_DESCRIPTIONS[scope as ApiScope]}</p>
                          </div>
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Expiry Days */}
            <div>
              <label className="text-sm font-medium text-[var(--ink)]">Expires In (days)</label>
              <div className="mt-2 flex items-center gap-3">
                <input
                  type="number"
                  min="7"
                  max="365"
                  value={expiryDays}
                  onChange={(e) => setExpiryDays(Math.max(7, Math.min(365, parseInt(e.target.value) || 90)))}
                  className="w-20 rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-center font-mono text-[var(--ink)]"
                />
                <span className="text-sm text-[var(--ink-muted)]">days (7–365)</span>
              </div>
            </div>

            {/* Actions */}
            <div className="flex gap-3">
              <Button
                onClick={handleClose}
                variant="outline"
                className="flex-1 rounded-md border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-2)]"
              >
                Cancel
              </Button>
              <Button
                onClick={handleCreateToken}
                disabled={!name.trim() || selectedScopes.length === 0 || isLoading}
                className="flex-1 rounded-md bg-[var(--brand)] text-[var(--brand-ink)] hover:opacity-90 disabled:opacity-50"
              >
                {isLoading ? 'Creating...' : 'Create Token'}
              </Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  )
}
