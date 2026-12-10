'use client';

import React from 'react';
import Image from 'next/image';
import { motion } from 'motion/react';
import { Github, Linkedin, Twitter } from 'lucide-react';
import { LedgerBadge } from '@/components/ledger/badge';

interface TeamCardProps {
  name: string;
  role: string;
  contribution: string;
  avatar?: string;
  github?: string;
  twitter?: string;
  linkedin?: string;
  index?: number;
}

export function TeamCard({
  name,
  role,
  contribution,
  avatar,
  github,
  twitter,
  linkedin,
  index = 0,
}: TeamCardProps) {
  const initials = name
    .split(' ')
    .map((n) => n[0])
    .join('');

  return (
    <motion.article
      initial={{ opacity: 0, y: 14 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-40px' }}
      transition={{ duration: 0.32, delay: index * 0.05 }}
      className="group flex h-full flex-col justify-between rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 transition-colors duration-200 hover:border-[var(--ink)]"
    >
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            {avatar ? (
              <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface-2)]">
                <Image
                  src={avatar}
                  alt={name}
                  width={56}
                  height={56}
                  className="h-14 w-14 object-cover transition-transform duration-300 group-hover:scale-105"
                />
              </div>
            ) : (
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--brand-soft)] font-mono text-base font-bold text-[var(--brand-strong)]">
                {initials}
              </div>
            )}

            <div className="min-w-0">
              <h3 className="dec-title text-lg font-semibold tracking-tight text-[var(--ink)] truncate">
                {name}
              </h3>
              <div className="mt-1">
                <LedgerBadge token="core" label={role} />
              </div>
            </div>
          </div>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-[var(--ink-muted)]">{contribution}</p>
      </div>

      <div className="mt-5 flex items-center justify-between border-t border-[var(--border)] pt-3.5">
        <span className="font-mono text-[11px] text-[var(--ink-faint)]">Avarch · Core</span>
        <div className="flex items-center gap-1.5">
          {github && (
            <a
              href={`https://github.com/${github}`}
              target="_blank"
              rel="noreferrer"
              aria-label={`${name} GitHub`}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface-2)] text-[var(--ink-muted)] transition-colors hover:border-[var(--ink)] hover:text-[var(--ink)]"
            >
              <Github className="h-3.5 w-3.5" />
            </a>
          )}
          {twitter && (
            <a
              href={`https://x.com/${twitter}`}
              target="_blank"
              rel="noreferrer"
              aria-label={`${name} X`}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface-2)] text-[var(--ink-muted)] transition-colors hover:border-[var(--ink)] hover:text-[var(--ink)]"
            >
              <Twitter className="h-3.5 w-3.5" />
            </a>
          )}
          {linkedin && (
            <a
              href={linkedin}
              target="_blank"
              rel="noreferrer"
              aria-label={`${name} LinkedIn`}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface-2)] text-[var(--ink-muted)] transition-colors hover:border-[var(--ink)] hover:text-[var(--ink)]"
            >
              <Linkedin className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      </div>
    </motion.article>
  );
}
