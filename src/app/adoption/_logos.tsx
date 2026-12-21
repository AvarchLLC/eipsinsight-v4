'use client';

import { useState } from 'react';
import { cn } from '@/lib/utils';

export const tokenLogo = (address: string) => `https://token-icons.llamao.fi/icons/tokens/1/${address}?h=48&w=48`;

const APP_LOGO: Record<string, string> = {
  Tether: 'https://icons.llamao.fi/icons/pegged/tether?w=48&h=48',
  Circle: 'https://icons.llamao.fi/icons/pegged/usd-coin?w=48&h=48',
  Uniswap: 'https://icons.llamao.fi/icons/protocols/uniswap?w=48&h=48',
  MetaMask: 'https://icons.llamao.fi/icons/protocols/metamask?w=48&h=48',
  '1inch': 'https://icons.llamao.fi/icons/protocols/1inch?w=48&h=48',
  '0x': 'https://icons.llamao.fi/icons/protocols/0x?w=48&h=48',
  Aave: 'https://icons.llamao.fi/icons/protocols/aave-v3?w=48&h=48',
  Lido: 'https://icons.llamao.fi/icons/protocols/lido?w=48&h=48',
  Sky: 'https://icons.llamao.fi/icons/protocols/sky?w=48&h=48',
  'Sky (Maker)': 'https://icons.llamao.fi/icons/protocols/sky?w=48&h=48',
  OpenSea: 'https://icons.llamao.fi/icons/protocols/opensea?w=48&h=48',
  'CoW Protocol': 'https://icons.llamao.fi/icons/protocols/cowswap?w=48&h=48',
  'OP Mainnet': 'https://icons.llamao.fi/icons/protocols/optimism?w=48&h=48',
  'Arbitrum One': 'https://icons.llamao.fi/icons/protocols/arbitrum?w=48&h=48',
  Base: 'https://icons.llamao.fi/icons/protocols/base-bridge?w=48&h=48',
  Ethereum: 'https://icons.llamao.fi/icons/protocols/ethereum?w=48&h=48',
  'Tornado Cash': 'https://icons.llamao.fi/icons/protocols/tornado-cash?w=48&h=48',
  Railgun: 'https://icons.llamao.fi/icons/protocols/railgun?w=48&h=48',
  'Privacy Pools': 'https://icons.llamao.fi/icons/protocols/privacy-pools?w=48&h=48',
  Relay: 'https://icons.llamao.fi/icons/protocols/relay?w=48&h=48',
  Chainlink: 'https://icons.llamao.fi/icons/protocols/chainlink?w=48&h=48',
  Ethena: 'https://icons.llamao.fi/icons/protocols/ethena?w=48&h=48',
  PayPal: 'https://icons.llamao.fi/icons/pegged/paypal-usd?w=48&h=48',
  'Wrapped Ether': 'https://token-icons.llamao.fi/icons/tokens/1/0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2?h=48&w=48',
};
export const appLogo = (app: string | null, address?: string, category?: string): string => {
  if (app && APP_LOGO[app]) return APP_LOGO[app];
  if (address && (category === 'Stablecoin' || category === 'Token' || category === 'Staking')) return tokenLogo(address);
  return '';
};

export function Avatar({ src, label, size = 24, className }: { src: string; label: string; size?: number; className?: string }) {
  const [broken, setBroken] = useState(false);
  const style = { width: size, height: size };
  if (!src || broken) {
    // deterministic two-tone gradient from the address/label, like a tiny blockie
    let h = 0
    for (const c of label.toLowerCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0
    const a1 = h % 360
    const a2 = (a1 + 40 + ((h >>> 9) % 120)) % 360
    const angle = (h >>> 3) % 360
    return (
      <span
        aria-label={label}
        style={{ ...style, background: `linear-gradient(${angle}deg, hsl(${a1} 70% 55%), hsl(${a2} 75% 45%))` }}
        className={cn('inline-block shrink-0 rounded-full border border-border', className)}
      />
    )
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={label}
      width={size}
      height={size}
      style={style}
      onError={() => setBroken(true)}
      className={cn('shrink-0 rounded-full border border-border bg-muted object-cover', className)}
    />
  );
}

