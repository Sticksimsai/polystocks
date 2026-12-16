import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { API_URL } from "../api";
import { Icon, Logo, href } from "../ui";

/* ---------------- building blocks ---------------- */

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
function H2({ children }: { children: string }) { return <h2 id={slugify(children)}><a href={`#${slugify(children)}`} className="anchor" onClick={(e) => { e.preventDefault(); document.getElementById(slugify(children))?.scrollIntoView({ behavior: "smooth" }); }}>#</a>{children}</h2>; }
function H3({ children }: { children: string }) { return <h3 id={slugify(children)}>{children}</h3>; }
function Note({ kind = "info", title, children }: { kind?: "info" | "warn" | "tip"; title?: string; children: ReactNode }) {
  return <div className={`callout ${kind}`}><div className="ct">{title ?? (kind === "warn" ? "Important" : kind === "tip" ? "Tip" : "Note")}</div><div>{children}</div></div>;
}
function T({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return <div className="dtbl"><table><thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table></div>;
}
function Code({ lang, children }: { lang?: string; children: string }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="code">
      <div className="code-h"><span>{lang ?? ""}</span><button type="button" onClick={() => { navigator.clipboard?.writeText(children).then(() => { setOk(true); setTimeout(() => setOk(false), 1400); }); }}>{ok ? "Copied" : "Copy"}</button></div>
      <pre><code>{children}</code></pre>
    </div>
  );
}
function Steps({ items }: { items: [string, ReactNode][] }) {
  return <ol className="dsteps">{items.map(([t, b], i) => <li key={i}><span className="n">{i + 1}</span><div><b>{t}</b><div>{b}</div></div></li>)}</ol>;
}
function Cards({ items }: { items: [string, string, string][] }) {
  return <div className="dcards">{items.map(([t, b, s]) => <a key={s} href={href.docs(s)} className="dcard"><b>{t}</b><span>{b}</span><Icon name="right" size={14} /></a>)}</div>;
}
function Flow({ items }: { items: string[] }) {
  return <div className="dflow">{items.map((x, i) => <span key={i}><b>{x}</b>{i < items.length - 1 && <Icon name="right" size={14} />}</span>)}</div>;
}
const L = ({ to, children }: { to: string; children: ReactNode }) => <a href={href.docs(to)}>{children}</a>;
const C = ({ children }: { children: ReactNode }) => <code className="ic">{children}</code>;
const BASE = API_URL || "https://polystocks-api-ssh9.onrender.com";

/* ---------------- pages ---------------- */

interface Page { slug: string; group: string; title: string; lead: string; body: () => ReactNode }

const PAGES: Page[] = [
  /* ---------- Getting started ---------- */
  {
    slug: "introduction", group: "Getting started", title: "Introduction",
    lead: "Polystocks turns a person's news into a fund you can trade. The first fund is $ELON.",
    body: () => <>
      <p>Memecoins about famous people usually follow the same arc: a spike in attention, a rush of copycats, then a slow bleed once the news moves on. Nothing holds the price up except hype.</p>
      <p>Polystocks is built to work more like a small fund. <b>$ELON</b> trades on a Raydium pool that starts with $500 of real liquidity, locked forever. Every buy and sell pays a <b>2% fee in SOL</b>. Most of that fee goes to a <b>treasury</b> that an AI trader uses to trade Elon Musk's news on Hyperliquid, long or short. Part of it deepens the pool. Treasury profits <b>buy $ELON back and burn it</b>, and the treasury defends a published <b>backing floor</b>.</p>
      <Note kind="tip" title="The short version">You trade the token. The treasury trades the news behind it. Fees deepen the pool, profits buy back and burn, and a floor tells you what the treasury holds per token.</Note>
      <H2>What makes it different</H2>
      <ul>
        <li><b>Liquidity first.</b> The pool is seeded with real money and locked. 20% of our fee and the pool's own LP fees are added back in, so it keeps getting deeper.</li>
        <li><b>A number you can check.</b> Backing per token is the treasury's value divided by every token that still exists. It's published live.</li>
        <li><b>News in both directions.</b> The treasury can short a scandal as easily as it can buy a launch.</li>
        <li><b>One fund at a time.</b> $ELON first. Each new fund gets its own pool, treasury and floor.</li>
      </ul>
      <H2>Where to go next</H2>
      <Cards items={[
        ["How it works", "The whole loop on one page", "how-it-works"],
        ["Fees", "Where every 2% goes", "fees"],
        ["Backing floor", "How the treasury supports the price", "backing-floor"],
        ["Risk limits", "The rules the AI can't break", "risk"],
      ]} />
    </>,
  },
  {
    slug: "how-it-works", group: "Getting started", title: "How it works",
    lead: "One loop, from your trade to a burn. $ELON is the example.",
    body: () => <>
      <Flow items={["You trade $ELON", "2% fee in SOL", "60% treasury", "20% pool", "20% platform", "AI trades the news", "Profit buys back", "Burned"]} />
      <H2>1. You trade on the pool</H2>
      <p>$ELON trades on a Raydium pool (SOL / ELON) that was seeded with $500 of SOL and the entire supply. The liquidity is locked forever. Every buy and every sell pays a <b>2% fee</b>: 0.25% is Raydium's trade fee and <b>1.75% comes to us</b>, always paid in SOL.</p>
      <H2>2. The 1.75% is split three ways</H2>
      <p>Every 60 seconds the engine collects the fee and splits it: <b>60% to Elon's treasury, 20% into the pool, 20% to the platform</b>. Per trade that's 1.05%, 0.35% and 0.35%. See <L to="fees">Fees</L>.</p>
      <H2>3. The treasury trades the news</H2>
      <p>Most of the treasury is moved to Hyperliquid, where an AI trader takes positions on markets tied to Elon, like TSLA and DOGE perps. Every 90 seconds it reads the latest headlines, Polymarket odds, posts and prices. Every decision passes hard <L to="risk">risk limits</L> before anything is sent.</p>
      <H2>4. Profits buy back, or deepen the pool</H2>
      <p>When a trade closes in profit, 40% is locked straight away. If $ELON is trading <b>below its backing floor</b>, all of it buys $ELON back. Above the floor, half buys back and half is added to the pool. A drip buyback also runs every 20–70 seconds. Every token bought back is burned.</p>
      <H2>5. The pool keeps getting deeper</H2>
      <p>The pool's share of fees is swapped half into $ELON, deposited and locked. The locked liquidity earns Raydium's LP fees, which the engine harvests every hour and adds back. A deeper pool means each trade moves the price less. See <L to="liquidity">Liquidity</L>.</p>
      <Note>The treasury never sells $ELON. It only buys, and everything it buys is burned or locked in the pool.</Note>
    </>,
  },
  {
    slug: "quickstart", group: "Getting started", title: "Quickstart",
    lead: "Buying your first attention token takes a Solana wallet, a little SOL and about two minutes.",
    body: () => <>
      <Steps items={[
        ["Get a Solana wallet", <>Phantom, Solflare and Backpack all connect from the <b>Connect</b> button. Write down your recovery phrase and never share it. Polystocks will never ask for it.</>],
        ["Add SOL", <>Buy SOL on an exchange and send it to your wallet address. Keep a little extra for network fees (a few cents per trade).</>],
        ["Open the fund", <>Go to <a href={href.terminal("elon")}>$ELON</a>. Check the price, the backing per token, the pool's depth and what the AI trader has been doing.</>],
        ["Buy", <>Enter an amount in SOL, check the quote and price impact, set your max slippage, then confirm in your wallet. Trades route through Jupiter, or Raydium directly while a new pool is being indexed.</>],
        ["Sell any time", <>Switch the ticket to <b>Sell</b>, enter how many tokens, confirm. Selling pays the same fee, which also funds the treasury.</>],
      ]} />
      <Note kind="warn" title="Check the address">Only trade tokens reached from this site. Copycat tokens with the same name or picture exist and have no treasury behind them.</Note>
      <H2>Reading the order ticket</H2>
      <T head={["Field", "What it means"]} rows={[
        ["You receive (est.)", "Tokens or SOL you should get after fees, at the current price."],
        ["Price impact", "How much your own trade moves the price. Large trades on a young curve move it more."],
        ["Fee", "2% of the trade, paid in SOL: 1.05% treasury, 0.35% pool, 0.35% platform, 0.25% Raydium."],
        ["Where your fee goes", "The coloured bar under the fee shows each share in dollars for your trade."],
        ["Max slippage", "The most worse-than-quoted price you'll accept. If the price moves further before your trade lands, it fails instead of filling."],
      ]} />
    </>,
  },
  {
    slug: "glossary", group: "Getting started", title: "Glossary",
    lead: "Terms used across the site and these docs.",
    body: () => <T head={["Term", "Meaning"]} rows={[
      ["Fund token", "The single official token for a person, e.g. $ELON."],
      ["Treasury", "The pool of money funded by fees for one person. Run by the AI trader."],
      ["AI trader", "The model that reads news and proposes trades. It holds no keys."],
      ["Engine", "The service that holds keys, runs risk checks and executes trades and buybacks."],
      ["Perp", "Perpetual future: a contract that tracks a price with optional leverage and no expiry. The treasury trades these on Hyperliquid."],
      ["Long / Short", "A bet that a price goes up / down."],
      ["Call / Put / Watch", "Our headline tags. Call: the wording reads bullish. Put: bearish. Watch: neutral or mixed. A quick read, not a trade signal."],
      ["Breaking", "A headline published in the last 90 minutes."],
      ["Buyback", "The treasury buying its own person's token on the open market."],
      ["Drip", "The routine buyback that runs every 20–70 seconds."],
      ["Burn", "Sending tokens to an address nobody controls, removing them from supply for good."],
      ["Float", "SOL the treasury keeps on Solana (25% of its share) so it can buy back instantly."],
      ["Profit lock", "The 40% of each winning trade that is set aside for buybacks."],
      ["Pool", "The Raydium SOL / token pool where the token trades. Its liquidity is locked forever."],
      ["Backing per token", "Treasury value divided by every token that still exists. The floor the treasury defends."],
      ["Liquidity buffer", "SOL waiting to be added to the pool (20% of fees, plus part of profits above the floor)."],
      ["Zap", "Swapping about half of some SOL into the token so both sides can be deposited into the pool."],
      ["Creator fee", "Raydium's name for the 1.75% of each trade that comes to us, in SOL."],
      ["Drawdown", "How far the treasury has fallen from its value at the start of the day."],
      ["Preview data", "Example numbers shown before tokens launch. Always labelled on the site."],
    ]} />,
  },

  /* ---------- Tokens ---------- */
  {
    slug: "tokens", group: "Tokens", title: "One token per person",
    lead: "Each person has exactly one official token, launched by the platform into a locked pool.",
    body: () => <>
      <p>On open launchpads a famous name can have hundreds of tokens within an hour. Buyers can't tell which one matters, liquidity is split, and most go to zero. Polystocks launches one, and only one, per person.</p>
      <H2>Why copies don't matter</H2>
      <p>A copycat can reuse a name, a ticker or a photo. It can't reuse the <b>pool</b> or the <b>treasury</b>. Fees are collected from the official pool only, so only trading in the official token funds the treasury, deepens the pool and pays for buybacks.</p>
      <H2>Token facts</H2>
      <T head={["Property", "$ELON"]} rows={[
        ["Chain", "Solana"],
        ["Where it trades", "Raydium CPMM pool, SOL / ELON"],
        ["Total supply", "1,000,000,000 (6 decimals)"],
        ["Team allocation", "None. 100% of supply went into the pool"],
        ["Mint authority", "Revoked at launch. No more can ever be made"],
        ["Freeze authority", "Revoked at launch. Nobody can freeze your tokens"],
        ["Starting liquidity", "$500 of SOL, locked forever"],
        ["Supply over time", "Only down, through buyback burns"],
      ]} />
      <Note kind="warn" title="No affiliation">Listing a person does not mean they endorse, own or are connected to their token or to Polystocks. Tokens give no claim on the person, any company or the treasury.</Note>
    </>,
  },
  {
    slug: "launch", group: "Tokens", title: "How a fund launches",
    lead: "Straight into a Raydium pool with real liquidity. No bonding curve, no presale, no team tokens.",
    body: () => <>
      <Steps items={[
        ["Mint", "The full supply of 1,000,000,000 is minted to the platform, metadata is attached, then the mint and freeze authorities are revoked in the same transaction."],
        ["Create the pool", "A Raydium CPMM pool is created on fee config #24: 0.25% Raydium trade fee plus a 1.75% creator fee, set to be taken in SOL on both buys and sells."],
        ["Seed it", "The pool is seeded with $500 of SOL and 100% of the supply. The starting price is simply $500 ÷ 1,000,000,000."],
        ["Lock it", "Every LP token is locked forever with Raydium's lock. The lock issues a fee key, which can only collect the LP's share of fees, never the liquidity."],
        ["Switch on", "Fee collection, price snapshots, the AI trader, buybacks and pool deepening start."],
      ]} />
      <H2>Why not a bonding curve</H2>
      <p>Bonding curves reward the very first buyers and then dump liquidity into a pool at graduation. A fund should behave the same for the first buyer and the thousandth, so $ELON starts on the pool it will always trade on.</p>
      <H2>The honest catch</H2>
      <p>$500 is a small pool. Early on, a $100 buy moves the price by roughly 40%. That gets smaller as fees and profits deepen the pool. See <L to="liquidity">Liquidity</L>.</p>
    </>,
  },
  {
    slug: "fees", group: "Tokens", title: "Fees",
    lead: "2% on every buy and every sell, always paid in SOL.",
    body: () => <>
      <T head={["Share", "% of each trade", "Goes to"]} rows={[
        ["Treasury (60% of ours)", "1.05%", "Elon's treasury: trades the news, pays for buybacks"],
        ["Pool (20% of ours)", "0.35%", "Added to the pool and locked forever"],
        ["Platform (20% of ours)", "0.35%", "Platform revenue"],
        ["Raydium trade fee", "0.25%", "Mostly to the pool's LP, which is ours and locked, so it's added back"],
        ["Total", "2.00%", ""],
      ]} />
      <H2>Why both buys and sells</H2>
      <p>Anyone can trade a Raydium pool directly, through Jupiter, a wallet or a bot. A fee charged only by our own buy screen would be skipped by everyone else. Raydium's pool fee is charged on every trade, wherever it comes from, so it's the only fee that actually reaches the treasury.</p>
      <H2>Why SOL</H2>
      <p>The fee is set to be taken from the SOL side of every trade. On a buy it comes out of the SOL you pay in; on a sell, out of the SOL you receive. The treasury never has to sell $ELON to get paid.</p>
      <H2>Worked example</H2>
      <T head={["You buy $200 of $ELON", "Amount"]} rows={[
        ["Total fee (2%)", "$4.00"],
        ["To Elon's treasury", "$2.10"],
        ["Into the pool", "$0.70"],
        ["To the platform", "$0.70"],
        ["Raydium", "$0.50"],
      ]} />
      <H2>Inside the treasury share</H2>
      <p>25% of the treasury's share stays on Solana as a float for instant buybacks. 75% goes to Hyperliquid for trading. Fees are collected every 60 seconds.</p>
    </>,
  },
  {
    slug: "trading", group: "Tokens", title: "Trading tips",
    lead: "How to read price impact, slippage and the live tape before you trade.",
    body: () => <>
      <H2>Price impact</H2>
      <p>On a constant-product pool your own buy pushes the price up, and the smaller the pool the more it moves. The ticket shows the impact before you confirm. While the pool is young, splitting big orders up helps a lot.</p>
      <H2>Slippage</H2>
      <p>Prices move while your transaction is in flight. Max slippage sets the worst price you'll accept. Too low and busy markets will fail your trade; too high and you can fill at a poor price. 1% is a sensible default.</p>
      <H2>Reading the tape</H2>
      <p>The <b>Trades</b> tab shows every swap. Rows marked <span className="tag tag-buy">BUYBACK</span> are the treasury buying, and those tokens are burned. The chart marks treasury longs, shorts and buybacks so you can see what the AI did around each price move.</p>
      <H2>What moves price</H2>
      <ul>
        <li>Attention: headlines, posts and prediction-market swings drive traders in and out.</li>
        <li>Buybacks: steady drip buys plus bursts after winning trades.</li>
        <li>Everyone else: ordinary buyers and sellers, who are most of the volume.</li>
      </ul>
    </>,
  },

  /* ---------- Treasury ---------- */
  {
    slug: "treasury", group: "Treasury", title: "Treasury overview",
    lead: "Each person has a treasury split across Solana and Hyperliquid, tracked in a public ledger.",
    body: () => <>
      <H2>Where the money sits</H2>
      <T head={["Bucket", "Where", "Used for"]} rows={[
        ["Trading", "Hyperliquid sub-account", "Margin for the AI's perp positions"],
        ["Float", "Solana", "Fronting instant buybacks after a win (25% of the treasury's fee share)"],
        ["Liquidity buffer", "Solana", "SOL waiting to be added to the pool and locked"],
        ["Buyback buffer", "Solana", "SOL queued for drip buybacks"],
        ["Pending", "In transit", "Funds moving between Solana and Hyperliquid"],
        ["Owed from venue", "Ledger only", "Profit fronted from the float that Hyperliquid still owes back"],
      ]} />
      <H2>The profit lock</H2>
      <p>When a position closes in profit, 40% of the profit is set aside for buybacks. Moving money from Hyperliquid to Solana takes time, so the engine doesn't wait: it <b>fronts the buyback from the Solana float straight away</b> and records the amount as owed. The rebalancer later moves profits back to refill the float.</p>
      <H2>Equity and drawdown</H2>
      <p>Treasury equity is recalculated continuously from all buckets plus open position value. The value at 00:00 UTC is the day's starting point; if equity falls 15% below it, the trader is paused. See <L to="halts">Halts and safety</L>.</p>
      <H2>Separate accounts</H2>
      <p>Each person trades in their own Hyperliquid sub-account, so one treasury's losses can never touch another's margin.</p>
    </>,
  },
  {
    slug: "ai-trader", group: "Treasury", title: "The AI trader",
    lead: "A model reads each person's news every 90 seconds and proposes zero to three trades. It never holds keys.",
    body: () => <>
      <H2>What it reads</H2>
      <T head={["Input", "Source"]} rows={[
        ["Latest headlines", "Google News, filtered by the person's keywords"],
        ["Prediction-market odds", "Polymarket (read-only)"],
        ["Posts", "The person's X account, when the X feed is connected"],
        ["Prices", "Hyperliquid mid prices for the person's markets"],
        ["Its own state", "Open positions, recent trades, equity and today's drawdown"],
      ]} />
      <H2>How it decides</H2>
      <p>The model is given one tool, <C>submit_decisions</C>, and must answer through it. Each decision names a market, a side (long, short or close), a size in USD, leverage, a confidence score, a plain-English reason that gets published, and the headlines it relied on. Doing nothing is a valid answer and is often the right one.</p>
      <Code lang="json">{`{
  "trades": [
    {
      "market": "TSLA",
      "side": "long",
      "notional_usd": 4200,
      "leverage": 2,
      "confidence": 0.68,
      "reason": "Delivery beat across major outlets; Polymarket odds up 9 pts.",
      "sources": ["Tesla deliveries beat estimates"]
    }
  ]
}`}</Code>
      <H2>From idea to trade</H2>
      <Steps items={[
        ["Validate", "The answer is checked against a schema. Markets outside the person's list are dropped."],
        ["Queue", "Valid decisions are written as trade intents. This is all the AI can do."],
        ["Check", "The engine picks up each intent and runs it through the risk rules."],
        ["Execute", "Approved trades are sent to Hyperliquid with a key that can trade but can't withdraw."],
        ["Publish", "The trade, its reason and its result appear in the token's AI trader log."],
      ]} />
      <Note kind="tip" title="Why the split matters">The AI never touches keys. Even a badly wrong or manipulated model answer can only become a queued idea, which then has to pass hard limits it cannot change.</Note>
    </>,
  },
  {
    slug: "signals", group: "Treasury", title: "Signals and data",
    lead: "The live data behind the site and the trader: news, sentiment tags, Polymarket, X and prices.",
    body: () => <>
      <T head={["Signal", "Source", "Refreshed"]} rows={[
        ["Headlines", "Google News RSS per person", "Every 3 minutes"],
        ["Polymarket odds", "Polymarket public search API", "Every 2 minutes"],
        ["Posts on X", "X API v2 (needs a server key)", "Every 5 minutes"],
        ["Prices", "Hyperliquid mids", "Every 10 seconds"],
      ]} />
      <H2>Call, put and watch tags</H2>
      <p>Every headline gets a quick tag from its wording. Words like <i>surge</i>, <i>beats</i> or <i>approved</i> push it towards <span className="cp call">CALL ▲</span>; words like <i>probe</i>, <i>plunge</i> or <i>lawsuit</i> towards <span className="cp put">PUT ▼</span>. Balanced or neutral headlines are <span className="cp watch">WATCH</span>.</p>
      <Note kind="warn" title="Not a trade signal">The tags are a fast keyword read meant to help you scan. They can be wrong, for example with sarcasm or negation. The AI trader reads the full headlines itself.</Note>
      <H2>Breaking</H2>
      <p>A headline is marked <b>Breaking</b> (or <b>NEW</b> in the ticker) for 90 minutes after it's published.</p>
      <H2>Live vs preview</H2>
      <p>News, Polymarket odds, posts and reference prices are always real. Token prices, charts, trades and treasury numbers show <b>preview data</b> until tokens launch, and are labelled as such.</p>
    </>,
  },
  {
    slug: "risk", group: "Treasury", title: "Risk limits",
    lead: "Hard rules every trade must pass. The AI can't see around them or change them.",
    body: () => <>
      <T head={["Rule", "Limit", "What happens"]} rows={[
        ["Biggest new position", "10% of equity", "Larger requests are rejected"],
        ["Leverage", "5x max", "Higher requests are reduced to 5x"],
        ["Total exposure", "3x equity", "Trades that would exceed it are rejected"],
        ["Open positions", "6 max", "New positions rejected until one closes"],
        ["Minimum confidence", "55%", "Less sure ideas are dropped"],
        ["Minimum order", "$10", "Dust orders are dropped"],
        ["Daily loss stop", "15% from 00:00 UTC", "No new positions until midnight UTC"],
        ["Own token", "Never", "The treasury can't trade its own token"],
        ["Closing", "Always allowed", "Even while paused, positions can be closed to cut risk"],
      ]} />
      <H2>Why these numbers</H2>
      <p>The limits are set so no single headline or bad call can empty a treasury. If several trades go wrong in a row, the daily stop pauses new positions once the treasury is down 15% on the day.</p>
      <Note>Every risk decision, approved or rejected, is written to an audit log.</Note>
    </>,
  },
  {
    slug: "buybacks", group: "Treasury", title: "Buybacks and burns",
    lead: "A steady drip every 20–70 seconds, instant buys after wins, and a faster pace below the floor.",
    body: () => <>
      <H2>After a winning trade</H2>
      <p>40% of every realised profit is locked straight away and fronted from the Solana float, so it never waits on a bridge. Below the <L to="backing-floor">backing floor</L> all of it buys $ELON; above, half buys and half deepens the pool. Buys are split into chunks of at most 2 SOL.</p>
      <H2>The drip</H2>
      <p>A timer fires at a random point every 20–70 seconds and buys a randomised slice of the buyback buffer. Below the floor the slice is multiplied by up to ×3. Randomness makes the buys harder to front-run.</p>
      <H2>Protection</H2>
      <T head={["Guard", "Setting"]} rows={[
        ["Quote first", "Every buy is quoted before it's sent"],
        ["Price impact cap", "Skipped if impact would be over 1.5%"],
        ["Slippage cap", "1%"],
        ["Private sending", "Sent through Jito on mainnet to avoid sandwich attacks"],
        ["Atomic accounting", "The buffer is debited before sending and refunded if a buy is skipped or fails"],
        ["One wallet lock", "Buy + burn and zap + deposit never overlap, so a burn can't eat tokens meant for the pool"],
      ]} />
      <H2>Burns</H2>
      <p>Every token bought back is burned in the same flow. Burned tokens can never come back, so supply only goes down and backing per token goes up.</p>
    </>,
  },
  {
    slug: "backing-floor", group: "Treasury", title: "Backing floor",
    lead: "One published number, and a rule for what the treasury does around it.",
    body: () => <>
      <Code lang="formula">{`backing per token = treasury value (USD) ÷ (supply − burned)`}</Code>
      <p>It's shown live on the home page, on the $ELON page and at <C>/v1/fund/elon</C>.</p>
      <H2>What the treasury does</H2>
      <T head={["Price vs backing", "Drip buyback", "Locked profits"]} rows={[
        ["At or above", "Normal size, every 20–70s", "Half buys back, half deepens the pool"],
        ["10% below", "×2", "All buy back"],
        ["20% or more below", "×3 (the cap)", "All buy back"],
      ]} />
      <p>Every buyback is burned, which shrinks the number of tokens sharing the treasury, so the floor rises with every burn.</p>
      <H2>What it isn't</H2>
      <Note kind="warn" title="Not a redemption price">You can't cash $ELON in for its backing. Holders have no claim on the treasury. The floor is a target the treasury defends with buybacks, and the treasury can lose money, which lowers it.</Note>
    </>,
  },
  {
    slug: "liquidity", group: "Treasury", title: "Liquidity",
    lead: "The pool starts small and only ever gets deeper. Nothing added can be taken out.",
    body: () => <>
      <H2>Three sources</H2>
      <T head={["Source", "How much", "How often"]} rows={[
        ["Our fee", "20% of the 1.75% (0.35% of every trade)", "Added once the buffer reaches 0.05 SOL, checked every 5 minutes"],
        ["Raydium LP fees", "About 0.21% of every trade, earned by our locked LP", "Harvested hourly and added back"],
        ["Treasury profits", "Half of each locked profit, while price is at or above backing", "After every winning trade"],
      ]} />
      <H2>How SOL becomes liquidity</H2>
      <Steps items={[
        ["Zap", "About half the SOL is swapped for $ELON, using the exact amount that leaves both sides matching the pool's ratio."],
        ["Deposit", "SOL and $ELON are deposited together."],
        ["Lock", "The LP tokens received are locked forever, like the original $500."],
        ["Tidy up", "Any $ELON left over is burned."],
      ]} />
      <H2>Why it matters</H2>
      <T head={["Pool size", "A $100 buy moves the price"]} rows={[["$1k (launch)", "≈ +44%"], ["$11k", "≈ +3.7%"], ["$101k", "≈ +0.4%"]]} />
      <p>Deeper liquidity is what turns a volatile new token into something that trades on news rather than on every single order.</p>
    </>,
  },
  {
    slug: "halts", group: "Treasury", title: "Halts and safety",
    lead: "Three levels of stop: per person automatically, per person manually, and everything at once.",
    body: () => <>
      <T head={["Stop", "Trigger", "Effect"]} rows={[
        ["Daily breaker", "Treasury down 15% since 00:00 UTC", "No new positions until midnight UTC. Closes still allowed."],
        ["Manual halt", "Platform admin, 1 hour to 30 days", "Same as the breaker, for a set time, with a public reason."],
        ["Kill switch", "Platform-wide setting", "Nothing is signed anywhere: no trades, no buybacks."],
      ]} />
      <p>When a person's trader is paused, their token page shows <span className="chip chip-warn">Trader paused</span> and the live feed records why. Buybacks from existing funds keep running unless the kill switch is on.</p>
      <H2>Keys</H2>
      <p>The AI service holds only a model API key. The engine holds the Solana wallet and a Hyperliquid agent key that can place orders but cannot withdraw. Moving money off Hyperliquid needs a separate key held only by the rebalancer.</p>
    </>,
  },
  {
    slug: "transparency", group: "Treasury", title: "Transparency",
    lead: "What is published, and how to check it yourself.",
    body: () => <>
      <T head={["Published", "Where"]} rows={[
        ["Every treasury trade, with the AI's reason", "Token page → AI trader, and the API"],
        ["Every buyback, with its transaction", "Token page → Buybacks, and the API"],
        ["Open positions", "Token page → Treasury card"],
        ["Treasury value and today's drawdown", "Token page and the API"],
        ["Halts and their reasons", "Live feed"],
      ]} />
      <H2>Check it on-chain</H2>
      <ul>
        <li>Buybacks and burns are Solana transactions; follow the signature to any explorer.</li>
        <li>Positions live in each person's Hyperliquid sub-account, viewable on Hyperliquid.</li>
        <li>Fee claims come from the token's own pool, visible on Raydium.</li>
      </ul>
      <Note>Before launch, the site shows preview data so you can see how it will look. It is always labelled <span className="pill pill-warn">Preview</span>.</Note>
    </>,
  },

  /* ---------- Developers ---------- */
  {
    slug: "api", group: "Developers", title: "API reference",
    lead: "A public, read-only JSON API. No key needed.",
    body: () => <>
      <Code lang="base url">{BASE}</Code>
      <p>Rate limit: 300 requests per minute per IP. Responses are JSON. Lists accept a <C>limit</C> query (default 50, max 200).</p>
      <H2>The fund</H2>
      <T head={["Method", "Path", "Returns"]} rows={[
        [<C>GET</C>, <C>/v1/fund/:id</C>, "Status, mechanics, price, market cap, pool depth, backing per token, treasury, fees and liquidity added"],
        [<C>GET</C>, <C>/v1/fund/:id/chart?range=1d</C>, "Price, backing and liquidity history from the pool indexer (1h, 1d, 1w, 1m, all)"],
        [<C>GET</C>, <C>/v1/fund/:id/liquidity</C>, "Every time liquidity was added and locked"],
      ]} />
      <H2>Tokens and treasuries</H2>
      <T head={["Method", "Path", "Returns"]} rows={[
        [<C>GET</C>, <C>/v1/subjects</C>, "All live tokens with treasury value, 24h change, halt status and 24h buybacks"],
        [<C>GET</C>, <C>/v1/subjects/:id</C>, "One token: treasury buckets, open positions, lifetime fees"],
        [<C>GET</C>, <C>/v1/subjects/:id/trades</C>, "Treasury trades, newest first, with reasons"],
        [<C>GET</C>, <C>/v1/subjects/:id/buybacks</C>, "Buybacks, newest first, with signatures"],
        [<C>GET</C>, <C>/v1/feed</C>, "Recent trades, buybacks and halts across all tokens"],
        [<C>GET</C>, <C>/v1/leaderboard?days=30</C>, "Realised P&L per treasury (days 1–365)"],
      ]} />
      <H2>Live signals</H2>
      <T head={["Method", "Path", "Returns"]} rows={[
        [<C>GET</C>, <C>/v1/profiles</C>, "The people tracked and their tickers"],
        [<C>GET</C>, <C>/v1/signals/:id</C>, "News (with call/put tags), Polymarket markets, posts and prices for one person"],
        [<C>GET</C>, <C>/v1/wire</C>, "A combined live feed for every person"],
        [<C>GET</C>, <C>/v1/prices</C>, "Hyperliquid mid prices"],
        [<C>GET</C>, <C>/health</C>, "Service status and trading mode"],
      ]} />
      <H2>Example</H2>
      <Code lang="bash">{`curl ${BASE}/v1/signals/elon`}</Code>
      <Code lang="json">{`{
  "person": { "id": "elon", "name": "Elon Musk", "ticker": "ELON", "xHandle": "elonmusk" },
  "news": [
    {
      "title": "Tesla deliveries beat estimates",
      "source": "Reuters",
      "url": "https://…",
      "publishedAt": "2026-12-15T12:04:00Z",
      "call": "call",
      "score": 2,
      "breaking": true
    }
  ],
  "markets": [{ "question": "…", "outcomes": [{ "name": "Yes", "prob": 0.41 }], "volumeUsd": 1840000, "url": "https://polymarket.com/…" }],
  "posts": [],
  "xEnabled": false,
  "prices": { "TSLA": 431.2 },
  "at": "2026-12-15T12:10:02Z"
}`}</Code>
      <H2>Errors</H2>
      <T head={["Status", "Meaning"]} rows={[["404", "Unknown person or token"], ["429", "Rate limit hit; wait a minute"], ["5xx", "Temporary problem; retry with backoff"]]} />
      <p>If one live source fails, <C>/v1/signals/:id</C> still answers and lists the failed source in an <C>errors</C> field.</p>
    </>,
  },
  {
    slug: "data-models", group: "Developers", title: "Data models",
    lead: "The shapes returned by the API, in TypeScript.",
    body: () => <>
      <H2>Fund</H2>
      <Code lang="ts">{`interface Fund {
  id: string; name: string; ticker: string;
  status: "prelaunch" | "live";
  mechanics: { feeTotalBps: 200; feeRaydiumBps: 25; feeOursBps: 175;
    split: { treasuryBps: number; liquidityBps: number; platformBps: number };
    profitLockBps: number; profitLiquidityBps: number;
    floor: { maxMultiplier: number; fullDiscountBps: number } };
  price: { usd: number; sol: number } | null;
  marketCapUsd: number | null;
  pool: { solReserve: number; tokenReserve: number; liquidityUsd: number } | null;
  backing: { perTokenUsd: number; treasuryUsd: number; belowFloor: boolean };
  supply: number; burned: number;
  feesLifetimeSol: { total: number; treasury: number; liquidity: number; platform: number };
  liquidityAdded: { sol: number; adds: number };
}`}</Code>
      <H2>Subject</H2>
      <Code lang="ts">{`interface SubjectRow {
  id: string; name: string; ticker: string;
  mint: string | null; status: string; pool: string | null;
  equityUsd: number; dayChangePct: number;
  halted: boolean; boughtBack24hSol: number;
}`}</Code>
      <H2>Subject detail</H2>
      <Code lang="ts">{`interface SubjectDetail {
  id: string; name: string; ticker: string; mint: string | null;
  status: string; hlSubaccount: string | null;
  treasury: {
    equityUsd: number; startOfDayEquityUsd: number;
    haltedUntil: string | null;
    buybackBufferSol: number; floatSol: number; pendingToVenueSol: number;
  };
  positions: { venue: string; market: string; side: string; notionalUsd: number }[];
  feesLifetimeSol: { total: number; aiTreasury: number; platform: number };
}`}</Code>
      <H2>Trade</H2>
      <Code lang="ts">{`interface Trade {
  id: number; venue: string; market: string;
  side: "long" | "short" | "close";
  notionalUsd: number; leverage: number; fillPrice: number | null;
  realisedPnlUsd: number | null; mode: "live" | "paper";
  reason: string; sources: string[]; at: string;
}`}</Code>
      <H2>Buyback</H2>
      <Code lang="ts">{`interface Buyback {
  id: number; kind: "trade" | "drip"; sol: number;
  tokensOut: string | null; priceImpactBps: number | null;
  signature: string | null; at: string;
}`}</Code>
      <H2>Headline</H2>
      <Code lang="ts">{`interface Headline {
  title: string; source: string; url: string; publishedAt: string;
  call: "call" | "put" | "watch"; score: number; breaking: boolean;
}`}</Code>
    </>,
  },
  {
    slug: "architecture", group: "Developers", title: "Architecture",
    lead: "Four services and a database, split so the part that thinks never holds the keys.",
    body: () => <>
      <T head={["Service", "Holds", "Job"]} rows={[
        ["api", "Nothing secret", "Public read API and live signals"],
        ["agent", "Model API key only", "Reads signals, writes trade intents"],
        ["engine loops", "—", "fees 60s · snapshots 30s · drip 20–70s · liquidity 5m · LP harvest 1h · executor 1.5s"],
        ["engine", "Solana wallet, Hyperliquid trade-only key", "Fee claims, risk checks, execution, equity, buybacks"],
        ["rebalancer", "Solana wallet, Hyperliquid master key", "Moves funds between Solana and Hyperliquid every 10 minutes"],
        ["Postgres", "—", "State, the intent queue and the audit log"],
      ]} />
      <H2>The intent queue</H2>
      <p>The agent and the engine only talk through a database table. The engine claims intents with <C>FOR UPDATE SKIP LOCKED</C>, so each one is processed exactly once even with several workers.</p>
      <H2>Modes</H2>
      <p>The engine runs in <C>paper</C> or <C>live</C> mode. Paper mode simulates fills against real prices so the whole loop can be tested without risking money.</p>
      <p>Source code: <a href="https://github.com/Sticksimsai/polystocks" target="_blank" rel="noreferrer">github.com/Sticksimsai/polystocks</a></p>
    </>,
  },

  /* ---------- Help ---------- */
  {
    slug: "risks", group: "Help", title: "Risks",
    lead: "Please read this before trading. Attention tokens are speculative and you can lose everything you put in.",
    body: () => <>
      <ul>
        <li><b>Price risk.</b> Token prices can fall fast and far. Buybacks support price but don't guarantee it.</li>
        <li><b>Trading risk.</b> The AI trader can lose money. A losing treasury buys back less.</li>
        <li><b>Model risk.</b> AI models can misread news, miss context or be misled by false headlines. Hard limits cap the damage but don't remove it.</li>
        <li><b>Venue risk.</b> Hyperliquid, Raydium, Solana and bridges can fail, pause or be exploited.</li>
        <li><b>Liquidity risk.</b> The pool starts with $500. Early trades move the price a lot until it's deeper.</li>
        <li><b>Floor risk.</b> Backing per token falls if the treasury loses money. It's a target, not a guarantee, and you can't redeem at it.</li>
        <li><b>Regulatory risk.</b> Rules on tokens, prediction markets and derivatives differ by country and can change. Make sure you're allowed to use the service where you live.</li>
        <li><b>No rights.</b> Tokens aren't shares. They give no claim on any person, company, treasury or profit.</li>
      </ul>
      <Note kind="warn" title="Not advice">Nothing on this site is financial, investment or legal advice. Only use money you can afford to lose.</Note>
    </>,
  },
  {
    slug: "faq", group: "Help", title: "FAQ",
    lead: "Short answers to common questions.",
    body: () => <>
      {([
        ["Is the person involved?", "No. Listing a person doesn't mean they endorse or are connected to their token or to Polystocks."],
        ["Can I launch a token for someone?", "No. Only the platform launches tokens, one per person, so there's never a question about which one is real."],
        ["Why only $ELON?", "One fund at a time. Each fund needs its own pool, treasury and floor, and we'd rather get one right first."],
        ["Is the 2% only on buys?", "No, it's on buys and sells. A buy-only fee can be dodged by trading the pool directly, so it wouldn't reach the treasury."],
        ["Can the starting liquidity be pulled?", "No. The $500 and everything added later is locked forever with Raydium's lock."],
        ["Does the treasury only make money on good news?", "No. It can go short, so bad news can be profitable too. That's the point: attention in either direction can feed the token."],
        ["What happens if the treasury loses money?", "Its losses are capped per trade and per day. Buybacks slow because there are fewer profits to recycle. The drip keeps running from fees already in the buffer."],
        ["Who controls the money?", "The engine, which follows fixed code and limits. The AI can only suggest trades. The platform can pause a trader or stop everything with the kill switch."],
        ["Why are some numbers labelled Planned or Preview?", "Before $ELON launches, its numbers are the planned launch settings, and other names show example data. News, Polymarket odds and posts are always live."],
        ["Why don't I see posts from X?", "The X feed switches on once an X API key is added to the server."],
        ["Where can I check the trades?", "On each token page under AI trader and Buybacks, through the API, and on-chain."],
      ] as const).map(([q, a]) => (
        <details key={q} className="faq"><summary>{q}<Icon name="chev" size={14} /></summary><p>{a}</p></details>
      ))}
    </>,
  },
];

const GROUPS = [...new Set(PAGES.map((p) => p.group))];

/* ---------------- layout ---------------- */

export default function Docs({ slug }: { slug: string }) {
  const page = PAGES.find((p) => p.slug === slug) ?? PAGES[0]!;
  const idx = PAGES.indexOf(page);
  const prev = PAGES[idx - 1], next = PAGES[idx + 1];
  const [q, setQ] = useState("");
  const [toc, setToc] = useState<{ id: string; t: string }[]>([]);
  const [active, setActive] = useState("");
  const [open, setOpen] = useState(false);
  const body = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.title = `${page.title} · Polystocks Docs`;
    setOpen(false);
    const hs = [...(body.current?.querySelectorAll("h2[id]") ?? [])] as HTMLElement[];
    setToc(hs.map((h) => ({ id: h.id, t: h.textContent?.replace(/^#/, "") ?? "" })));
    if (!hs.length) return;
    const io = new IntersectionObserver((es) => {
      const vis = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (vis[0]) setActive(vis[0].target.id);
    }, { rootMargin: "-80px 0px -65% 0px" });
    hs.forEach((h) => io.observe(h));
    return () => io.disconnect();
  }, [page]);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? PAGES.filter((p) => `${p.title} ${p.lead} ${p.group}`.toLowerCase().includes(s)) : PAGES;
  }, [q]);

  return (
    <div className="docs">
      <aside className={`docs-nav${open ? " open" : ""}`} aria-label="Docs">
        <a className="docs-brand" href={href.docs()}><Logo size={24} /><b>Polystocks</b><span>Docs</span></a>
        <label className="docs-search">
          <Icon name="search" size={15} />
          <span className="sr">Search docs</span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search docs" />
        </label>
        {GROUPS.map((g) => {
          const items = filtered.filter((p) => p.group === g);
          if (!items.length) return null;
          return (
            <div key={g} className="docs-group">
              <div className="gh">{g}</div>
              {items.map((p) => <a key={p.slug} href={href.docs(p.slug)} aria-current={p.slug === page.slug ? "page" : undefined}>{p.title}</a>)}
            </div>
          );
        })}
        {!filtered.length && <div className="muted sm" style={{ padding: 12 }}>No pages match.</div>}
        <div className="docs-nav-foot"><a href={href.markets}>← Back to Markets</a></div>
      </aside>

      <div className="docs-main">
        <button type="button" className="docs-menu" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
          {page.group} / {page.title}
        </button>
        <article className="doc" ref={body} key={page.slug}>
          <div className="doc-eyebrow">{page.group}</div>
          <h1>{page.title}</h1>
          <p className="doc-lead">{page.lead}</p>
          {page.body()}
          <div className="doc-pn">
            {prev ? <a href={href.docs(prev.slug)}><span>Previous</span><b>← {prev.title}</b></a> : <span />}
            {next ? <a href={href.docs(next.slug)} className="r"><span>Next</span><b>{next.title} →</b></a> : <span />}
          </div>
          <div className="doc-foot muted sm">
            <span>Was this page useful? Tell us on X.</span>
            <a href={`https://github.com/Sticksimsai/polystocks/tree/main/apps/web/src/pages/Docs.tsx`} target="_blank" rel="noreferrer">Edit on GitHub <Icon name="ext" size={12} /></a>
          </div>
        </article>
      </div>

      <aside className="docs-toc" aria-label="On this page">
        {toc.length > 0 && <>
          <div className="gh">On this page</div>
          {toc.map((h) => <a key={h.id} href={`#${h.id}`} className={active === h.id ? "on" : undefined} onClick={(e) => { e.preventDefault(); document.getElementById(h.id)?.scrollIntoView({ behavior: "smooth" }); }}>{h.t}</a>)}
        </>}
      </aside>
    </div>
  );
}
