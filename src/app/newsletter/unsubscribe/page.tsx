'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { CheckCircle2, AlertCircle, Loader2, ArrowLeft } from 'lucide-react';
import { client } from '@/lib/orpc';

function UnsubscribeContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token') || '';
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [email, setEmail] = useState<string | null>(null);
  const [message, setMessage] = useState<string>('');

  useEffect(() => {
    if (!token) {
      setStatus('error');
      setMessage('Missing unsubscribe token.');
      return;
    }

    let cancelled = false;
    client.newsletter
      .unsubscribe({ token })
      .then((res) => {
        if (cancelled) return;
        setEmail(res.email);
        setStatus('success');
      })
      .catch((err) => {
        if (cancelled) return;
        setStatus('error');
        setMessage(err instanceof Error ? err.message : 'Invalid or expired unsubscribe link.');
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  return (
    <div data-ledger className="flex min-h-[70vh] items-center justify-center px-4 py-16">
      <div className="w-full max-w-md rounded-[var(--l-radius)] border border-[var(--border)] bg-[var(--surface)] p-6 text-center">
        {status === 'loading' && (
          <div className="flex flex-col items-center gap-3 py-4">
            <Loader2 className="h-7 w-7 animate-spin text-[var(--brand-strong)]" />
            <p className="text-sm text-[var(--ink-muted)]">Updating your subscription preferences...</p>
          </div>
        )}

        {status === 'success' && (
          <div className="flex flex-col items-center gap-3">
            <CheckCircle2 className="h-9 w-9 text-[#15803d]" />
            <h1 className="t-h3 text-[var(--ink)]">Unsubscribed</h1>
            <p className="text-sm text-[var(--ink-muted)]">
              {email ? (
                <>
                  <span className="font-mono text-[var(--ink)]">{email}</span> has been removed from EIPsInsight
                  newsletters.
                </>
              ) : (
                'You have been removed from EIPsInsight newsletters.'
              )}
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Link href="/newsletter" className="btn text-xs">
                Resubscribe
              </Link>
              <Link href="/" className="btn btn-primary inline-flex items-center gap-1.5 text-xs">
                <ArrowLeft className="h-3.5 w-3.5" /> Home
              </Link>
            </div>
          </div>
        )}

        {status === 'error' && (
          <div className="flex flex-col items-center gap-3">
            <AlertCircle className="h-9 w-9 text-[#b91c1c]" />
            <h1 className="t-h3 text-[var(--ink)]">Could not unsubscribe</h1>
            <p className="text-sm text-[var(--ink-muted)]">{message}</p>
            <Link href="/" className="btn mt-3 inline-flex items-center gap-1.5 text-xs">
              <ArrowLeft className="h-3.5 w-3.5" /> Back to EIPsInsight
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}

export default function NewsletterUnsubscribePage() {
  return (
    <Suspense fallback={<div className="min-h-[60vh]" />}>
      <UnsubscribeContent />
    </Suspense>
  );
}
