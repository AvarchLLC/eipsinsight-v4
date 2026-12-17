'use client';

import { SidebarProvider, SidebarInset } from '@/components/ui/sidebar';
import { AppSidebar } from '@/components/app-sidebar';
import { TheDaoBanner } from '@/components/thedao-banner';
import { GivethBanner } from '@/components/giveth-banner';
import Navbar from '@/components/navbar';
import Footer from '@/components/footer';
import { GlobalPageFeedback } from '@/components/global-page-feedback';
import { GithubSourceLink } from '@/components/github-source-link';
import { AIDisclaimerBox } from '@/components/ai-disclaimer-box';
import { Breadcrumbs } from '@/components/breadcrumbs';

/**
 * The default app chrome: sidebar + top navbar + footer. Extracted verbatim
 * from the root layout so the /upgrade tree can swap in its own shell
 * (see shell-switcher.tsx).
 */
export function MainAppShell({ children }: { children: React.ReactNode }) {
  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="flex h-screen flex-col overflow-hidden">
        <div className="shrink-0">
          <GivethBanner />
          <TheDaoBanner />
          <Navbar />
        </div>
        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">
          <Breadcrumbs />
          <main className="min-h-full w-full">
            {children}
          </main>
          <GlobalPageFeedback />
          <GithubSourceLink />
          <AIDisclaimerBox />
          <Footer />
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
