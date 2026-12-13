import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { TradeIntent } from "@polystocks/core";

const Decision = z.object({
  trades: z
    .array(
      z.object({
        market: z.string().min(1),
        side: z.enum(["long", "short", "close"]),
        notional_usd: z.number().nonnegative(),
        leverage: z.number().int().min(1).max(50),
        confidence: z.number().min(0).max(1),
        reason: z.string().min(5).max(400),
        sources: z.array(z.string()).max(5).default([]),
      }),
    )
    .max(3),
});

const TOOL: Anthropic.Tool = {
  name: "submit_decisions",
  description: "Submit this cycle's trade decisions. Empty trades array means do nothing.",
  input_schema: {
    type: "object",
    properties: {
      trades: {
        type: "array",
        maxItems: 3,
        items: {
          type: "object",
          properties: {
            market: { type: "string", description: "Exact market name from the tradable list" },
            side: { type: "string", enum: ["long", "short", "close"] },
            notional_usd: { type: "number", description: "Position size in USD (ignored for close)" },
            leverage: { type: "integer", minimum: 1, maximum: 50 },
            confidence: { type: "number", minimum: 0, maximum: 1 },
            reason: { type: "string", description: "1-2 plain sentences, published publicly" },
            sources: { type: "array", items: { type: "string" }, description: "Headline titles relied on" },
          },
          required: ["market", "side", "notional_usd", "leverage", "confidence", "reason"],
        },
      },
    },
    required: ["trades"],
  },
};

export async function decide(
  client: Anthropic,
  model: string,
  system: string,
  user: string,
  subjectId: string,
  allowedMarkets: string[],
): Promise<TradeIntent[]> {
  const msg = await client.messages.create({
    model,
    max_tokens: 2000,
    system,
    tools: [TOOL],
    tool_choice: { type: "tool", name: TOOL.name },
    messages: [{ role: "user", content: user }],
  });
  const block = msg.content.find((b) => b.type === "tool_use");
  if (!block || block.type !== "tool_use") return [];
  const parsed = Decision.safeParse(block.input);
  if (!parsed.success) throw new Error(`model returned invalid decision: ${parsed.error.message}`);

  const allowed = new Set(allowedMarkets);
  return parsed.data.trades
    .filter((t) => allowed.has(t.market)) // the model may only name listed markets
    .map((t) => ({
      subjectId,
      venue: "hyperliquid" as const,
      market: t.market,
      side: t.side,
      notionalUsd: t.side === "close" ? 0 : t.notional_usd,
      leverage: t.leverage,
      confidence: t.confidence,
      reason: t.reason,
      sources: t.sources,
    }));
}
