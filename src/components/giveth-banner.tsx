"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight } from "lucide-react";
import { StickyBanner } from "@/components/ui/sticky-banner";

interface BannerSlide {
  badge: string;
  text: string;
  cta: string;
  href: string;
}

const SLIDES: BannerSlide[] = [
  {
    badge: "WINTER QF · LIVE",
    text: "Giveth Winter Round is live through Jan 10. Even $5 boosts our match for open Ethereum research & standards.",
    cta: "Back on Giveth",
    href: "https://www.giveth.io/project/eipsinsight?roundId=239",
  },
  {
    badge: "PUBLIC GOODS",
    text: "No token, no VC, no paywall. Funding BN254 tracking, PQAI readiness, Onchain Adoption & ACD coverage.",
    cta: "Support Round #239",
    href: "https://www.giveth.io/project/eipsinsight?roundId=239",
  },
  {
    badge: "LIVE TRACKERS",
    text: "Track BN254 privacy exposure, Post-Quantum devnets, and Hegotá / Izar confirmed scope in one place.",
    cta: "Explore BN254",
    href: "/bn254",
  },
];

const SNOWFLAKES = [
  { left: "6%", size: 12, duration: 7.5, delay: 0, drift: 8 },
  { left: "16%", size: 9, duration: 9.2, delay: 1.4, drift: -6 },
  { left: "29%", size: 11, duration: 8.1, delay: 0.7, drift: 7 },
  { left: "44%", size: 8, duration: 10.4, delay: 2.1, drift: -5 },
  { left: "61%", size: 10, duration: 8.8, delay: 0.4, drift: 6 },
  { left: "74%", size: 12, duration: 7.8, delay: 1.8, drift: -8 },
  { left: "87%", size: 9, duration: 9.5, delay: 0.9, drift: 5 },
  { left: "94%", size: 11, duration: 8.4, delay: 2.6, drift: -6 },
];

function SnowflakeSvg({ size }: { size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <line x1="12" y1="2" x2="12" y2="22" />
      <line x1="3.34" y1="7" x2="20.66" y2="17" />
      <line x1="20.66" y1="7" x2="3.34" y2="17" />
      <polyline points="9,4.5 12,7 15,4.5" />
      <polyline points="9,19.5 12,17 15,19.5" />
    </svg>
  );
}

function FrostedEthBadge() {
  return (
    <motion.div
      aria-hidden="true"
      animate={{ rotate: [0, 3, -3, 0], scale: [1, 1.04, 1] }}
      transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
      className="hidden shrink-0 items-center justify-center sm:flex"
    >
      <svg width="26" height="26" viewBox="0 0 32 32" fill="none">
        {/* Pine accent behind crystal */}
        <path
          d="M6 22C8.5 18 11 16 14 15M26 22C23.5 18 21 16 18 15"
          stroke="#059669"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        {/* Frosted Ethereum crystal */}
        <polygon
          points="16,3 24,16 16,20.5 8,16"
          fill="#38bdf8"
          fillOpacity="0.28"
          stroke="#0284c7"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <polygon
          points="16,29 24,18 16,22.5 8,18"
          fill="#10b981"
          fillOpacity="0.22"
          stroke="#059669"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      </svg>
    </motion.div>
  );
}

export function GivethBanner() {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const interval = setInterval(() => {
      setIndex((prev) => (prev + 1) % SLIDES.length);
    }, 6500);
    return () => clearInterval(interval);
  }, [paused]);

  const current = SLIDES[index];
  const isExternal = current.href.startsWith("http");

  return (
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <StickyBanner className="relative overflow-hidden border-b border-sky-300 bg-[#edf6fb] text-[#102530] dark:border-sky-800/80 dark:bg-[#0c1d27] dark:text-sky-50">
        {/* Animated falling geometric snowflakes */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          {SNOWFLAKES.map((flake, i) => (
            <motion.div
              key={i}
              style={{ left: flake.left, top: -14 }}
              className="absolute text-sky-500/45 dark:text-sky-300/35"
              animate={{
                y: [0, 56],
                x: [0, flake.drift, 0],
                rotate: [0, 180],
                opacity: [0, 0.85, 0.85, 0],
              }}
              transition={{
                duration: flake.duration,
                delay: flake.delay,
                repeat: Infinity,
                ease: "linear",
              }}
            >
              <SnowflakeSvg size={flake.size} />
            </motion.div>
          ))}
        </div>

        <div className="relative z-10 mx-auto flex w-full max-w-7xl items-center justify-between gap-3 px-4 py-1 sm:px-6 lg:px-8">
          <div className="flex min-w-0 flex-1 items-center justify-center gap-2.5">
            <FrostedEthBadge />

            <AnimatePresence mode="wait">
              <motion.div
                key={index}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.28, ease: "easeOut" }}
                className="flex min-w-0 flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-center"
              >
                <span className="inline-flex shrink-0 items-center gap-1 rounded border border-sky-400/70 bg-white px-2 py-0.5 font-mono text-[10px] font-bold tracking-wider text-sky-800 dark:border-sky-500/40 dark:bg-sky-950 dark:text-sky-200">
                  <SnowflakeSvg size={10} />
                  {current.badge}
                </span>

                <p className="text-xs font-medium text-[#102530] dark:text-sky-50 sm:text-[13px]">
                  {current.text}
                </p>

                {isExternal ? (
                  <a
                    href={current.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group inline-flex shrink-0 items-center gap-1 rounded border border-[#059669] bg-[#10b981] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#06231a] transition-colors hover:bg-[#059669] hover:text-white"
                  >
                    {current.cta}
                    <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                  </a>
                ) : (
                  <Link
                    href={current.href}
                    className="group inline-flex shrink-0 items-center gap-1 rounded border border-[#059669] bg-[#10b981] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#06231a] transition-colors hover:bg-[#059669] hover:text-white"
                  >
                    {current.cta}
                    <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                  </Link>
                )}
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Slide Dots */}
          <div className="hidden shrink-0 items-center gap-1.5 sm:flex">
            {SLIDES.map((s, i) => (
              <button
                key={s.badge}
                type="button"
                onClick={() => {
                  setIndex(i);
                  setPaused(true);
                  setTimeout(() => setPaused(false), 4000);
                }}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  i === index
                    ? "w-4 bg-[#0284c7] dark:bg-sky-400"
                    : "w-1.5 bg-sky-400/50 hover:bg-sky-500"
                }`}
                aria-label={`Show ${s.badge}`}
              />
            ))}
          </div>
        </div>
      </StickyBanner>
    </div>
  );
}
