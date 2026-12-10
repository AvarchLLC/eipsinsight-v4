'use client'

import { AlertCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'

interface RevokeTokenDialogProps {
  isOpen: boolean
  tokenName: string
  onConfirm: () => Promise<void>
  onCancel: () => void
  isLoading?: boolean
}

export function RevokeTokenDialog({
  isOpen,
  tokenName,
  onConfirm,
  onCancel,
  isLoading = false,
}: RevokeTokenDialogProps) {
  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <Card className="w-full max-w-md rounded-xl border border-[var(--border)] bg-[var(--overlay)] p-6 shadow-xl sm:p-8">
        <div className="flex items-start gap-3">
          <div className="shrink-0">
            <AlertCircle className="h-5 w-5 text-rose-600 dark:text-rose-400" />
          </div>
          <div className="flex-1">
            <h2 className="dec-title text-xl font-semibold text-[var(--ink)]">Revoke Token?</h2>
            <p className="mt-2 text-sm text-[var(--ink-muted)]">
              Are you sure you want to revoke <span className="font-mono font-semibold text-[var(--ink)]">"{tokenName}"</span>? This
              action cannot be undone.
            </p>
            <p className="mt-2 text-xs text-[var(--ink-faint)]">
              Any applications using this token will immediately lose access.
            </p>
          </div>
        </div>

        <div className="mt-6 flex gap-3">
          <Button
            onClick={onCancel}
            disabled={isLoading}
            variant="outline"
            className="flex-1 rounded-md border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-2)]"
          >
            Keep Token
          </Button>
          <Button
            onClick={onConfirm}
            disabled={isLoading}
            className="flex-1 rounded-md bg-rose-600 text-white hover:bg-rose-700"
          >
            {isLoading ? 'Revoking...' : 'Revoke'}
          </Button>
        </div>
      </Card>
    </div>
  )
}
