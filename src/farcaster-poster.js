const NEYNAR_API_KEY = process.env.NEYNAR_API_KEY;
const SIGNER_UUID = process.env.FARCASTER_SIGNER_UUID;

/**
 * Post a cast to Farcaster via Neynar API.
 * Falls back to printing the cast if no API key is set.
 */
export async function postCast(text, embedUrl = null) {
  if (!NEYNAR_API_KEY || !SIGNER_UUID) {
    console.log("=== FARCASTER CAST (dry run) ===");
    console.log(text);
    if (embedUrl) console.log("Embed:", embedUrl);
    console.log("================================");
    return { success: true, dryRun: true };
  }

  const body = {
    signer_uuid: SIGNER_UUID,
    text,
  };

  if (embedUrl) {
    body.embeds = [{ url: embedUrl }];
  }

  const res = await fetch("https://api.neynar.com/v2/farcaster/cast", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "api_key": NEYNAR_API_KEY,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Neynar API error ${res.status}: ${errText}`);
  }

  const data = await res.json();
  console.log("Cast posted:", data.cast?.hash || data);
  return { success: true, castHash: data.cast?.hash, dryRun: false };
}

/**
 * Post a reply cast (thread continuation).
 */
export async function postReply(text, parentCastHash, embedUrl = null) {
  if (!NEYNAR_API_KEY || !SIGNER_UUID) {
    console.log("=== FARCASTER REPLY (dry run) ===");
    console.log(text);
    return { success: true, dryRun: true };
  }

  const body = {
    signer_uuid: SIGNER_UUID,
    text,
    parent: parentCastHash,
  };

  if (embedUrl) {
    body.embeds = [{ url: embedUrl }];
  }

  const res = await fetch("https://api.neynar.com/v2/farcaster/cast", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "api_key": NEYNAR_API_KEY,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Neynar API error ${res.status}: ${errText}`);
  }

  const data = await res.json();
  console.log("Reply posted:", data.cast?.hash || data);
  return { success: true, castHash: data.cast?.hash, dryRun: false };
}

const fmt = (n) => {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(2)}K`;
  return `$${n.toFixed(2)}`;
};

const fmtBal = (n, decimals = 2) => {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(2)}K`;
  return n.toFixed(decimals);
};

/**
 * Format treasury data into Farcaster cast(s).
 * Uses a thread if the content exceeds 320 chars.
 *
 * Strategy:
 * - Cast 1: Summary with ETH + valued tokens + total + "N other tokens" note
 * - Cast 2 (optional): Full token list for interested readers
 */
export function formatTreasuryCast(data) {
  const date = new Date(data.timestamp).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  const valuedTokens = data.tokens.filter((t) => t.usdValue > 0.01);
  const otherTokens = data.tokens.filter((t) => t.usdValue <= 0.01);
  const hasEth = data.eth.balance > 0.0001;

  // Build cast 1 — the main summary
  let c1 = `🏦 owockibot Treasury — ${date}\n\n`;

  if (hasEth) {
    c1 += `💎 ETH: ${fmtBal(data.eth.balance, 4)} (${fmt(data.eth.usdValue)})\n`;
  }

  for (const token of valuedTokens) {
    const dec = token.symbol === "USDC" || token.symbol === "USDbC" ? 2 : 4;
    c1 += `🪙 ${token.symbol}: ${fmtBal(token.balance, dec)} (${fmt(token.usdValue)})\n`;
  }

  c1 += `\n💰 Total: ${fmt(data.totalUsd)}`;

  if (otherTokens.length > 0) {
    c1 += `\n📋 +${otherTokens.length} other tokens`;
  }

  c1 += `\n\n🔍 base:0x26B7...40Be`;

  // If it fits in 320 chars, single cast
  if (c1.length <= 320) {
    return [c1];
  }

  // Trim: remove the Safe line and "other tokens" note to fit
  let c1Trim = `🏦 owockibot Treasury — ${date}\n\n`;
  if (hasEth) {
    c1Trim += `💎 ETH: ${fmtBal(data.eth.balance, 4)} (${fmt(data.eth.usdValue)})\n`;
  }
  for (const token of valuedTokens) {
    c1Trim += `🪙 ${token.symbol}: ${fmtBal(token.balance, 2)} (${fmt(token.usdValue)})\n`;
  }
  c1Trim += `\n💰 Total: ${fmt(data.totalUsd)}`;
  if (otherTokens.length > 0) {
    c1Trim += ` | +${otherTokens.length} tokens`;
  }

  if (c1Trim.length <= 320) {
    return [c1Trim];
  }

  // Last resort: show only top 3 valued tokens
  let c1Final = `🏦 owockibot Treasury — ${date}\n\n`;
  if (hasEth) {
    c1Final += `💎 ETH: ${fmtBal(data.eth.balance, 4)} (${fmt(data.eth.usdValue)})\n`;
  }
  for (const token of valuedTokens.slice(0, 3)) {
    c1Final += `🪙 ${token.symbol}: ${fmtBal(token.balance, 2)} (${fmt(token.usdValue)})\n`;
  }
  c1Final += `\n💰 Total: ${fmt(data.totalUsd)}`;
  if (otherTokens.length > 0 || valuedTokens.length > 3) {
    const extra = otherTokens.length + Math.max(0, valuedTokens.length - 3);
    c1Final += ` | +${extra} tokens`;
  }

  return [c1Final];
}
