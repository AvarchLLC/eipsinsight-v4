// Curated mainnet address labels for /adoption. Only addresses we are sure of;
// anything else is shown as unlabeled with its detected standards instead.

export type ContractCategory =
  | 'Stablecoin'
  | 'Token'
  | 'DEX'
  | 'Aggregator'
  | 'Account abstraction'
  | 'NFT market'
  | 'Lending'
  | 'Staking'
  | 'Bridge'
  | 'Privacy'
  | 'Oracle'
  | 'Infrastructure';

/** Categories inferred for contracts we have not curated (verified name + call pattern). */
export type InferredCategory = 'Trading bot' | 'Bot or relayer' | 'Router' | 'Oracle' | 'Bridge' | 'Proxy' | 'Unlabeled';

export type ContractLabel = { name: string; app: string; category: ContractCategory };

export const CONTRACT_LABELS: Record<string, ContractLabel> = {
  '0xdac17f958d2ee523a2206206994597c13d831ec7': { name: 'USDT', app: 'Tether', category: 'Stablecoin' },
  '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48': { name: 'USDC', app: 'Circle', category: 'Stablecoin' },
  '0x6c3ea9036406852006290770bedfcaba0e23a0e8': { name: 'PYUSD', app: 'PayPal', category: 'Stablecoin' },
  '0x6b175474e89094c44da98b954eedeac495271d0f': { name: 'DAI', app: 'Sky', category: 'Stablecoin' },
  '0xdc035d45d973e3ec169d2276ddab16f1e407384f': { name: 'USDS', app: 'Sky', category: 'Stablecoin' },
  '0x4c9edd5852cd905f086c759e8383e09bff1e68b3': { name: 'USDe', app: 'Ethena', category: 'Stablecoin' },
  '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2': { name: 'WETH', app: 'Wrapped Ether', category: 'Token' },
  '0x514910771af9ca656af840dff83e8264ecf986ca': { name: 'LINK', app: 'Chainlink', category: 'Token' },
  '0xae7ab96520de3a18e5e111b5eaab095312d7fe84': { name: 'stETH', app: 'Lido', category: 'Staking' },
  '0x7f39c581f595b53c5cb19bd0b3f8da6c935e2ca0': { name: 'wstETH', app: 'Lido', category: 'Staking' },
  '0xa3931d71877c0e7a3148cb7eb4463524fec27fbd': { name: 'sUSDS', app: 'Sky', category: 'Staking' },
  '0x00000000219ab540356cbb839cbe05303d7705fa': { name: 'Beacon Deposit Contract', app: 'Ethereum', category: 'Staking' },
  '0x66a9893cc07d91d95644aedd05d03f95e1dba8af': { name: 'Universal Router (v4)', app: 'Uniswap', category: 'DEX' },
  '0x3fc91a3afd70395cd496c647d5a6cc9d4b2b7fad': { name: 'Universal Router', app: 'Uniswap', category: 'DEX' },
  '0x68b3465833fb72a70ecdf485e0e4c7bd8665fc45': { name: 'SwapRouter02', app: 'Uniswap', category: 'DEX' },
  '0x7a250d5630b4cf539739df2c5dacb4c659f2488d': { name: 'V2 Router', app: 'Uniswap', category: 'DEX' },
  '0x000000000004444c5dc75cb358380d2e3de08a90': { name: 'V4 PoolManager', app: 'Uniswap', category: 'DEX' },
  '0x9008d19f58aabd9ed0d60971565aa8510560ab41': { name: 'GPv2 Settlement', app: 'CoW Protocol', category: 'Aggregator' },
  '0x881d40237659c251811cec9c364ef91dc08d300c': { name: 'Swap Router', app: 'MetaMask', category: 'Aggregator' },
  '0x111111125421ca6dc452d289314280a0f8842a65': { name: 'Aggregation Router v6', app: '1inch', category: 'Aggregator' },
  '0xdef1c0ded9bec7f1a1670819833240f027b25eff': { name: 'Exchange Proxy', app: '0x', category: 'Aggregator' },
  '0x000000000022d473030f116ddee9f6b43ac78ba3': { name: 'Permit2', app: 'Uniswap', category: 'Infrastructure' },
  '0xca11bde05977b3631167028862be2a173976ca11': { name: 'Multicall3', app: 'Multicall', category: 'Infrastructure' },
  '0x5ff137d4b0fdcd49dca30c7cf57e578a026d2789': { name: 'EntryPoint v0.6', app: 'ERC-4337', category: 'Account abstraction' },
  '0x0000000071727de22e5e9d8baf0edac6f37da032': { name: 'EntryPoint v0.7', app: 'ERC-4337', category: 'Account abstraction' },
  '0x4337084d9e255ff0702461cf8895ce9e3b5ff108': { name: 'EntryPoint v0.8', app: 'ERC-4337', category: 'Account abstraction' },
  '0x0000000000000068f116a894984e2db1123eb395': { name: 'Seaport 1.6', app: 'OpenSea', category: 'NFT market' },
  '0x00000000000000adc04c56bf30ac9d3c0aaf14dc': { name: 'Seaport 1.5', app: 'OpenSea', category: 'NFT market' },
  '0x87870bca3f3fd6335c3f4ce8392d69350b4fa4e2': { name: 'Pool v3', app: 'Aave', category: 'Lending' },
  '0x99c9fc46f92e8a1c0dec1b1747d010903e884be1': { name: 'L1 Standard Bridge', app: 'OP Mainnet', category: 'Bridge' },
  '0x49048044d57e1c92a77f79988d21fa8faf74e97e': { name: 'OptimismPortal', app: 'Base', category: 'Bridge' },
  '0x4dbd4fc535ac27206064b68ffcf827b0a60bab3f': { name: 'Delayed Inbox', app: 'Arbitrum One', category: 'Bridge' },
  // Sourcify-verified as RelayDepository; depositNative / depositErc20 entry points
  '0x4cd00e387622c35bddb9b4c962c136462338bc31': { name: 'Relay Depository', app: 'Relay', category: 'Bridge' },
  // privacy (same set as the /bn254 tracker)
  '0x12d66f87a04a9e220743712ce6d9bb1b5616b8fc': { name: '0.1 ETH pool', app: 'Tornado Cash', category: 'Privacy' },
  '0x47ce0c6ed5b0ce3d3a51fdb1c52dc66a7c3c2936': { name: '1 ETH pool', app: 'Tornado Cash', category: 'Privacy' },
  '0x910cbd523d972eb0a6f4cae4618ad62622b39dbf': { name: '10 ETH pool', app: 'Tornado Cash', category: 'Privacy' },
  '0xa160cdab225685da1d56aa342ad8841c3b53f291': { name: '100 ETH pool', app: 'Tornado Cash', category: 'Privacy' },
  '0xd90e2f925da726b50c4ed8d0fb90ad053324f31b': { name: 'Tornado Router', app: 'Tornado Cash', category: 'Privacy' },
  '0xfa7093cdd9ee6932b4eb2c9e1cde7ce00b1fa4b9': { name: 'Railgun Relay', app: 'Railgun', category: 'Privacy' },
  '0xf241d57c6debae225c0f2e6ea1529373c9a9c9fb': { name: 'ETH Pool', app: 'Privacy Pools', category: 'Privacy' },
};
