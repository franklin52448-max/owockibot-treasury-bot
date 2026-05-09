# owockibot Treasury Bot

A Farcaster bot that posts daily treasury balance updates for the owockibot Safe on Base.

**Safe Address:** `0x26B7805Dd8aEc26DA55fc8e0c659cf6822b740Be`  
**Network:** Base (Coinbase L2)  
**Farcaster Handle:** _(set when bot account is created)_

## What It Posts

Daily updates including:
- ETH balance + USD value
- WETH balance + USD value
- USDC balance + USD value
- All other ERC-20 token holdings (auto-discovered via Safe API)
- Total USD value of the treasury

## Setup

### Prerequisites
- Node.js 18+
- A Farcaster bot account (via [Neynar](https://neynar.com))
- (Optional) CoinGecko API key for reliable price data

### Install

```bash
git clone <repo-url>
cd owockibot-treasury-bot
npm install
cp .env.example .env
# Edit .env with your keys
```

### Environment Variables

| Variable | Description | Required |
|---|---|---|
| `NEYNAR_API_KEY` | Neynar API key for posting casts | For live posting |
| `FARCASTER_SIGNER_UUID` | Neynar signer UUID | For live posting |
| `BASE_RPC_URL` | Base RPC endpoint (default: public RPC) | No |
| `SAFE_ADDRESS` | Safe address to monitor | No (has default) |
| `COINGECKO_API_KEY` | CoinGecko Pro API key | No |

### Run

```bash
# One-time run (posts if keys set, prints if not)
npm start

# Test run (always prints to console)
npm test
```

## Architecture

```
src/
├── index.js              # Main entry point
├── balance-fetcher.js    # On-chain balance fetching + price lookup
└── farcaster-poster.js   # Cast formatting + Neynar API posting
abis/
└── erc20.js              # ERC-20 ABI for balanceOf
```

### How It Works

1. **Balance Fetcher** connects to Base via Viem and queries:
   - Native ETH balance via `getBalance`
   - ERC-20 balances via `balanceOf` for known tokens
   - Auto-discovers additional tokens via the Safe Transaction Service API
   
2. **Price Lookup** fetches live USD prices from CoinGecko (with static fallbacks)

3. **Formatter** builds a Farcaster-castable string with emoji formatting, compact number display, and 320-char limit compliance

4. **Poster** sends the cast via Neynar API (or prints to console in dry-run mode)

## Scheduling

### Cron (Linux/macOS)

```bash
# Post daily at 12:00 UTC
0 12 * * * cd /path/to/owockibot-treasury-bot && npm start >> logs/treasury.log 2>&1
```

### GitHub Actions

See `.github/workflows/daily-treasury.yml` for a ready-to-use GitHub Actions workflow.

## Example Cast Output

```
🏦 owockibot Treasury Update — May 9, 2026

💎 ETH: 0.0000 ($0.00)
🪙 WETH: 4.5946 ($10.64K)
🪙 USDC: 409.64 ($409.58)

💰 Total: $11.05K

🔍 Safe: base:0x26B7...40Be
```

## License

MIT
