import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  reactCompiler: true,
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'github.com', pathname: '/**' },
      { protocol: 'https', hostname: 'avatars.githubusercontent.com', pathname: '/**' },
      { protocol: 'https', hostname: 'res.cloudinary.com', pathname: '/**' },
      { protocol: 'https', hostname: 'lh3.googleusercontent.com', pathname: '/**' },
      { protocol: 'https', hostname: 'img.youtube.com', pathname: '/**' },
      { protocol: 'https', hostname: 'pbs.twimg.com', pathname: '/**' },
    ],
  },

  // Backward-compatible redirects for legacy routes
  async redirects() {
    return [
      // Persona redirects (persona system deprecated)
      { source: '/p', destination: '/', permanent: true },
      { source: '/p/:path*', destination: '/', permanent: true },
      { source: '/debug/persona', destination: '/', permanent: false },
      // Legacy route redirects
      { source: '/resources/blogs', destination: '/blogs', permanent: true },
      { source: '/resources/blogs/:path*', destination: '/blogs/:path*', permanent: true },
      { source: '/pqai', destination: '/pq', permanent: false },
      { source: '/pqai/:path*', destination: '/pq/:path*', permanent: false },
      // Contributor profiles are canonical at /contributors/:name.
      // /user and /people are legacy aliases kept working for old links.
      {
        source: '/people/:actor',
        destination: '/contributors/:actor',
        permanent: true,
      },
      {
        source: '/user/:actor',
        destination: '/contributors/:actor',
        permanent: false,
      },
      {
        // The contributors list links rows to /analytics/contributors/:actor,
        // which has no route. Point those at the canonical profile page.
        // Exclude the generated opengraph-image metadata route for this segment.
        source: '/analytics/contributors/:actor((?!opengraph-image).*)',
        destination: '/contributors/:actor',
        permanent: false,
      },
      {
        source: '/standards-by-repo',
        destination: '/standards',
        permanent: true,
      },
      {
        source: '/all',
        destination: '/standards',
        permanent: false,
      },
      {
        source: '/n-w-upgrades',
        destination: '/upgrade',
        permanent: true,
      },
      // Upgrade dashboard shortcuts (Root path redirects)
      {
        source: '/schedule',
        destination: '/upgrade/schedule',
        permanent: false,
      },
      // Aliases for the Lucid / encrypted-mempool project page.
      {
        source: '/mempool',
        destination: '/lucid',
        permanent: false,
      },
      {
        source: '/encrypted-mempool',
        destination: '/lucid',
        permanent: false,
      },
      // Aliases for the EIP Builder tool.
      { source: '/eipbuilder', destination: '/eip-builder', permanent: false },
      { source: '/eip_builder', destination: '/eip-builder', permanent: false },
      { source: '/eip-builder-tool', destination: '/eip-builder', permanent: false },
      { source: '/builder', destination: '/eip-builder', permanent: false },
      { source: '/eip/builder', destination: '/eip-builder', permanent: false },
      // Analytics merged into the main /upgrade page (#analytics section).
      {
        source: '/upgrade/analytics',
        destination: '/upgrade#analytics',
        permanent: true,
      },
      // Calls moved out of the /upgrade tree to top-level /calls.
      // Keep the old paths working for existing links/bookmarks.
      {
        source: '/upgrade/calls',
        destination: '/calls',
        permanent: true,
      },
      {
        source: '/upgrade/calls/:series/:number',
        destination: '/calls/:series/:number',
        permanent: true,
      },
      {
        source: '/devnets',
        destination: '/upgrade/devnets',
        permanent: false,
      },
      {
        source: '/upgrade-hub',
        destination: '/upgrade',
        permanent: false,
      },
      {
        source: '/upgrades',
        destination: '/upgrade',
        permanent: false,
      },
      {
        source: '/eips',
        destination: '/upgrade/eips',
        permanent: false,
      },
      // Decisions moved out of the /upgrade tree to top-level /decisions.
      {
        source: '/upgrade/decisions',
        destination: '/decisions',
        permanent: true,
      },
      // Per-upgrade shortcuts (current/in-progress forks only)
      {
        source: '/glamsterdam',
        destination: '/upgrade/glamsterdam',
        permanent: false,
      },
      {
        source: '/hegota',
        destination: '/upgrade/hegota',
        permanent: false,
      },
      {
        source: '/fusaka',
        destination: '/upgrade/fusaka',
        permanent: false,
      },
      {
        source: '/pectra',
        destination: '/upgrade/pectra',
        permanent: false,
      },
      // Explore drilldown shortcuts
      {
        source: '/draft',
        destination: '/explore/details/status/draft',
        permanent: false,
      },
      {
        source: '/review',
        destination: '/explore/details/status/review',
        permanent: false,
      },
      {
        source: '/last-call',
        destination: '/explore/details/status/last-call',
        permanent: false,
      },
      {
        source: '/final',
        destination: '/explore/details/status/final',
        permanent: false,
      },
      {
        source: '/living',
        destination: '/explore/details/status/living',
        permanent: false,
      },
      {
        source: '/stagnant',
        destination: '/explore/details/status/stagnant',
        permanent: false,
      },
      {
        source: '/withdrawn',
        destination: '/explore/details/status/withdrawn',
        permanent: false,
      },
      {
        source: '/core',
        destination: '/explore/details/category/core',
        permanent: false,
      },
      {
        source: '/networking',
        destination: '/explore/details/category/networking',
        permanent: false,
      },
      {
        source: '/interface',
        destination: '/explore/details/category/interface',
        permanent: false,
      },
      {
        source: '/meta',
        destination: '/explore/details/category/meta',
        permanent: false,
      },
      {
        source: '/informational',
        destination: '/explore/details/category/informational',
        permanent: false,
      },
      {
        source: '/repo/eips',
        destination: '/explore/details/repo/eips',
        permanent: false,
      },
      {
        source: '/repo/ercs',
        destination: '/explore/details/repo/ercs',
        permanent: false,
      },
      {
        source: '/repo/rips',
        destination: '/explore/details/repo/rips',
        permanent: false,
      },
      // Canonical proposal detail routes are plural repo paths: /eips/:number, /ercs/:number, /rips/:number
      // Keep legacy singular detail links working across the app and shared links.
      {
        source: '/eip/:path*',
        destination: '/eips/:path*',
        permanent: true,
      },
      {
        source: '/erc/:path*',
        destination: '/ercs/:path*',
        permanent: true,
      },
      {
        source: '/rip/:path*',
        destination: '/rips/:path*',
        permanent: true,
      },
      // Legacy singular repo roots
      {
        source: '/eip',
        destination: '/standards?repo=eips',
        permanent: true,
      },
      {
        source: '/erc',
        destination: '/explore/details/category/erc',
        permanent: true,
      },
      {
        source: '/rip',
        destination: '/standards?repo=rips',
        permanent: true,
      },
{
        source: '/insights/year-month-analysis',
        destination: '/insights',
        permanent: true,
      },
      {
        source: '/tools/board',
        destination: '/board',
        permanent: true,
      },
      {
        source: '/tools/eip-builder',
        destination: '/eip-builder',
        permanent: true,
      },
      {
        source: '/tools/dependencies',
        destination: '/dependencies',
        permanent: true,
      },
      {
        source: '/tools/timeline',
        destination: '/timeline',
        permanent: true,
      },
      // Legacy onboarding/resource links
      {
        source: '/resources/getting-started',
        destination: '/resources/docs',
        permanent: true,
      },
      {
        source: '/resources/docs',
        destination: 'https://docs.eipsinsight.com/',
        permanent: true,
      },
      {
        source: '/docs',
        destination: 'https://docs.eipsinsight.com/',
        permanent: true,
      },
      {
        source: '/office-hours',
        destination: '/officehours',
        permanent: true,
      },
            {
        source: '/oh',
        destination: '/officehours',
        permanent: true,
      },
                  {
        source: '/office-hour',
        destination: '/officehours',
        permanent: true,
      },
                        {
        source: '/officehour',
        destination: '/officehours',
        permanent: true,
      }
    ];
  },

  async headers() {
    return [
      {
        source: "/rpc/:path*",
        headers: [
          { key: "Access-Control-Allow-Origin", value: "*" },
          { key: "Access-Control-Allow-Methods", value: "GET, POST, OPTIONS" },
          { key: "Access-Control-Allow-Headers", value: "Content-Type, Authorization, x-api-token" },
        ],
      },
      {
        source: "/api/eip-builder/:path*",
        headers: [
          { key: "Access-Control-Allow-Origin", value: "*" },
          { key: "Access-Control-Allow-Methods", value: "GET, POST, OPTIONS" },
          { key: "Access-Control-Allow-Headers", value: "Content-Type, Authorization, x-api-token" },
        ],
      },
    ];
  },
};

export default nextConfig;
