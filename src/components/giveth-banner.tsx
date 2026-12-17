"use client";
import { useState, useEffect } from "react";
import { AnimatePresence, motion } from "motion/react";
import { StickyBanner } from "@/components/ui/sticky-banner";

const carouselMessages = [
  {
    text: "The Giveth Winter QF round is live through Jan 10. Quadratic matching means a small donation goes a long way. Back EIPsInsight on",
    link: "Giveth",
    href: "https://www.giveth.io/project/eipsinsight?roundId=239",
    emoji: "❄️",
  },
  {
    text: "Public goods infrastructure for Ethereum governance. Find us in the",
    link: "Winter Round",
    href: "https://www.giveth.io/qf/winter?search=EIPs",
    emoji: "💙",
  },
  {
    text: "Explore detailed EIP insights and upgrade timelines at",
    link: "Insights",
    href: "/insights",
    emoji: "📊",
  },
];

export function GivethBanner() {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;

    const interval = setInterval(() => {
      setIndex((prev) => (prev + 1) % carouselMessages.length);
    }, 6000);

    return () => clearInterval(interval);
  }, [paused]);

  const current = carouselMessages[index];

  return (
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <StickyBanner className="relative overflow-hidden border-b border-sky-300/40 bg-linear-to-r from-sky-200/50 via-cyan-100/40 to-blue-200/50 backdrop-blur-sm dark:border-sky-400/20 dark:from-sky-900/40 dark:via-cyan-900/25 dark:to-blue-900/40">
        {/* Frosty snow accents */}
        <span aria-hidden className="pointer-events-none absolute left-[8%] top-1 text-[10px] text-sky-400/60 select-none">❄</span>
        <span aria-hidden className="pointer-events-none absolute left-[22%] bottom-1 text-[8px] text-cyan-400/50 select-none">❄</span>
        <span aria-hidden className="pointer-events-none absolute right-[18%] top-0.5 text-[9px] text-sky-400/50 select-none">❅</span>
        <span aria-hidden className="pointer-events-none absolute right-[6%] bottom-0.5 text-[10px] text-blue-400/50 select-none">❄</span>

        <div className="mx-auto flex w-full max-w-7xl items-center justify-center px-4 sm:px-6 lg:px-8 py-0.5">
          <div className="flex flex-1 items-center justify-center">
            <AnimatePresence mode="wait">
              <motion.p
                key={index}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.4 }}
                className="text-center text-[13px] font-medium text-sky-900 dark:text-sky-50 sm:text-sm"
              >
                {current.text}{" "}
                <a
                  href={current.href}
                  target={current.href.startsWith("http") ? "_blank" : undefined}
                  rel={current.href.startsWith("http") ? "noopener noreferrer" : undefined}
                  className="font-semibold text-sky-700 underline decoration-sky-400/60 underline-offset-2 transition-colors duration-200 hover:text-sky-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/50 dark:text-sky-200 dark:hover:text-white"
                >
                  {current.link}
                </a>
                <span className="font-semibold"> {current.emoji}</span>
              </motion.p>
            </AnimatePresence>
          </div>

          {/* Indicator Dots */}
          <div className="ml-4 flex items-center gap-1.5">
            {carouselMessages.map((_, i) => (
              <button
                key={i}
                onClick={() => {
                  setIndex(i);
                  setPaused(true);
                  setTimeout(() => setPaused(false), 3000);
                }}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  i === index ? "bg-sky-500 w-3" : "bg-sky-400/40 w-1.5 hover:bg-sky-400/60"
                }`}
                aria-label={`Go to message ${i + 1}`}
              />
            ))}
          </div>
        </div>
      </StickyBanner>
    </div>
  );
}
