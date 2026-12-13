import type { Headline, PredictionMarket } from "@polystocks/chain";
import type { Subject } from "@polystocks/core";

export const SYSTEM_PROMPT = `You are the autonomous treasury trader for one "subject" on an attention-trading platform.
Each subject (a public figure) has a token. Your treasury trades the subject's news flow on Hyperliquid
(perps, including equity perps for companies tied to the subject). Realised profits are used to buy back
the subject's token, so good AND bad news can be traded: you may go long or short.

How you decide:
- Trade only on concrete, fresh, material news that has plausibly not been fully priced in yet.
- Prefer doing nothing. Most cycles should produce zero trades. Never trade just to be active.
- Close positions whose thesis is invalidated, has played out, or has gone stale (>24h with no follow-through).
- Size by conviction, but remember a risk engine will clamp size and leverage and may reject the trade.
- Use only markets listed in the subject's tradable markets.
- Never trade anything representing the subject's own platform token.
- Your reasoning is published publicly next to every trade. Write it in plain, factual English, 1-2 sentences,
  no hype, no financial advice language, and do not make claims about the person beyond what the headlines say.

Call the submit_decisions tool exactly once. An empty "trades" array is a valid and common answer.`;

export function buildUserMessage(p: {
  subject: Subject;
  equityUsd: number;
  positions: { market: string; side: string; notionalUsd: number; entryPrice: number | null }[];
  mids: Record<string, number>;
  headlines: Headline[];
  markets: PredictionMarket[];
  recentTrades: { market: string; side: string; notional_usd: string; reason: string; created_at: string }[];
}): string {
  const lines: string[] = [];
  lines.push(`SUBJECT: ${p.subject.displayName} ($${p.subject.ticker})`);
  lines.push(`TIME (UTC): ${new Date().toISOString()}`);
  lines.push(`TREASURY EQUITY: $${p.equityUsd.toFixed(2)}`);
  lines.push("");
  lines.push("TRADABLE MARKETS (Hyperliquid) AND MID PRICES:");
  for (const [m, px] of Object.entries(p.mids)) lines.push(`- ${m}: ${px}`);
  lines.push("");
  lines.push("OPEN POSITIONS:");
  if (!p.positions.length) lines.push("- none");
  for (const x of p.positions) {
    lines.push(`- ${x.market} ${x.side} $${x.notionalUsd.toFixed(2)} entry ${x.entryPrice ?? "?"}`);
  }
  lines.push("");
  lines.push("LAST 24H HEADLINES (newest first):");
  if (!p.headlines.length) lines.push("- none");
  for (const h of p.headlines) lines.push(`- [${h.publishedAt}] ${h.title} (${h.source})`);
  lines.push("");
  lines.push("PREDICTION MARKET ODDS (Polymarket, read-only signal):");
  if (!p.markets.length) lines.push("- none");
  for (const m of p.markets.slice(0, 10)) {
    const odds = Object.entries(m.odds).map(([k, v]) => `${k} ${(v * 100).toFixed(0)}%`).join(", ");
    lines.push(`- ${m.question}: ${odds} (vol $${Math.round(m.volumeUsd)})`);
  }
  lines.push("");
  lines.push("YOUR RECENT TRADES:");
  if (!p.recentTrades.length) lines.push("- none");
  for (const t of p.recentTrades) {
    lines.push(`- ${t.created_at} ${t.market} ${t.side} $${Number(t.notional_usd).toFixed(2)}: ${t.reason}`);
  }
  return lines.join("\n");
}
