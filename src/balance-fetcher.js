import { createPublicClient, http, formatUnits } from "viem";
import { base } from "viem/chains";
import ERC20_ABI from "../abis/erc20.js";

const SAFE_ADDRESS = process.env.SAFE_ADDRESS || "0x26B7805Dd8aEc26DA55fc8e0c659cf6822b740Be";

// Known tokens on Base with price feed info
const KNOWN_TOKENS = {
  USDC: {
    address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    decimals: 6,
    coingeckoId: "usd-coin",
  },
  WETH: {
    address: "0x4200000000000000000000000000000000000006",
    decimals: 18,
    coingeckoId: "weth",
  },
  USDbC: {
    address: "0xd9aAEc86B65D86f6A7B5B1b0c42FFA531710b6CA",
    decimals: 6,
    coingeckoId: "bridged-usdc-base",
  },
  DAI: {
    address: "0x50c5725949A6F0c72E6C4a641F24049A917DB0Cb",
    decimals: 18,
    coingeckoId: "dai",
  },
  cbETH: {
    address: "0x2Ae3F1Ec7F1F5012CFEab0185bfc7AA19Cf7096a",
    decimals: 18,
    coingeckoId: "coinbase-wrapped-staked-eth",
  },
  rETH: {
    address: "0xB6fe221Fe9EeF5146d3Cd0A80782f89B3bE37Cd4",
    decimals: 18,
    coingeckoId: "rocket-pool-eth",
  },
  AXOBOTL: {
    address: "0x810affc8aadad2824c65e0a2c5ef96ef1de42ba3",
    decimals: 18,
    coingeckoId: null,
  },
};

const FALLBACK_PRICES = {
  eth: 2500,
  weth: 2500,
  usdc: 1,
  usdbc: 1,
  dai: 1,
  cbeth: 2600,
  reth: 2600,
};

async function getPrices() {
  try {
    const ids = [
      "ethereum",
      "weth",
      "usd-coin",
      "bridged-usdc-base",
      "dai",
      "coinbase-wrapped-staked-eth",
      "rocket-pool-eth",
    ].join(",");
    const url = `https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=usd`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`CoinGecko ${res.status}`);
    const data = await res.json();
    return {
      eth: data.ethereum?.usd || FALLBACK_PRICES.eth,
      weth: data.weth?.usd || FALLBACK_PRICES.weth,
      usdc: data["usd-coin"]?.usd || FALLBACK_PRICES.usdc,
      usdbc: data["bridged-usdc-base"]?.usd || FALLBACK_PRICES.usdbc,
      dai: data.dai?.usd || FALLBACK_PRICES.dai,
      cbeth: data["coinbase-wrapped-staked-eth"]?.usd || FALLBACK_PRICES.cbeth,
      reth: data["rocket-pool-eth"]?.usd || FALLBACK_PRICES.reth,
    };
  } catch (e) {
    console.warn("Price fetch failed, using fallback:", e.message);
    return FALLBACK_PRICES;
  }
}

/**
 * Discover ERC-20 tokens held by the Safe via the Safe Transaction Service API.
 * This catches tokens not in our KNOWN_TOKENS list.
 */
async function discoverTokens(safeAddr) {
  try {
    const url = `https://safe-transaction-base.safe.global/api/v1/safes/${safeAddr}/balances/?trusted=false&exclude_spam=true`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Safe API ${res.status}`);
    const balances = await res.json();

    const discovered = [];
    for (const item of balances) {
      if (item.tokenAddress === null) continue; // native ETH handled separately
      discovered.push({
        address: item.tokenAddress,
        symbol: item.token?.symbol || "UNKNOWN",
        decimals: item.token?.decimals || 18,
        balance: parseFloat(item.balance) / Math.pow(10, item.token?.decimals || 18),
      });
    }
    return discovered;
  } catch (e) {
    console.warn("Safe token discovery failed:", e.message);
    return [];
  }
}

export async function fetchTreasuryBalances() {
  const client = createPublicClient({
    chain: base,
    transport: http(process.env.BASE_RPC_URL || "https://mainnet.base.org"),
  });

  const safeAddr = SAFE_ADDRESS;
  const prices = await getPrices();

  // 1. ETH balance
  const ethBalanceWei = await client.getBalance({ address: safeAddr });
  const ethBalance = Number(formatUnits(ethBalanceWei, 18));
  const ethUsd = ethBalance * prices.eth;

  // 2. Discovered tokens via Safe API
  const discoveredTokens = await discoverTokens(safeAddr);
  const discoveredAddresses = new Set(discoveredTokens.map((t) => t.address.toLowerCase()));

  // 3. Known tokens on-chain check (for accurate balances + price data)
  const tokenBalances = [];

  for (const [symbol, token] of Object.entries(KNOWN_TOKENS)) {
    try {
      const raw = await client.readContract({
        address: token.address,
        abi: ERC20_ABI,
        functionName: "balanceOf",
        args: [safeAddr],
      });
      const formatted = Number(formatUnits(raw, token.decimals));
      if (formatted < 0.0001) continue;

      const priceKey = symbol.toLowerCase();
      const price = prices[priceKey] || 0;
      const usdValue = formatted * price;

      tokenBalances.push({
        symbol,
        address: token.address,
        balance: formatted,
        decimals: token.decimals,
        priceUsd: price,
        usdValue,
      });
    } catch (e) {
      console.warn(`Failed to fetch ${symbol}:`, e.message);
    }
  }

  // 4. Add discovered tokens not in KNOWN_TOKENS (no price, but still show holdings)
  const knownAddresses = new Set(Object.values(KNOWN_TOKENS).map((t) => t.address.toLowerCase()));
  for (const disc of discoveredTokens) {
    if (knownAddresses.has(disc.address.toLowerCase())) continue;
    if (disc.balance < 0.0001) continue;

    tokenBalances.push({
      symbol: disc.symbol,
      address: disc.address,
      balance: disc.balance,
      decimals: disc.decimals,
      priceUsd: 0,
      usdValue: 0,
    });
  }

  // Sort by USD value descending
  tokenBalances.sort((a, b) => b.usdValue - a.usdValue);

  // 5. Total USD
  const totalUsd = ethUsd + tokenBalances.reduce((sum, t) => sum + t.usdValue, 0);

  return {
    safeAddress: safeAddr,
    timestamp: new Date().toISOString(),
    eth: { balance: ethBalance, priceUsd: prices.eth, usdValue: ethUsd },
    tokens: tokenBalances,
    totalUsd,
  };
}
