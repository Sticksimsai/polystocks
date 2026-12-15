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
    lead: "Polystocks is an attention market. Each well-known person gets one official token, and that token is backed by a treasury that trades the person's news.",
    body: () => <>
      <p>Memecoins about famous people usually follow the same arc: a spike in attention, a rush of copycat tokens, then a slow bleed once the news cycle moves on. Nothing holds value in place except hype.</p>
      <p>Polystocks changes the shape of that arc. Every person gets <b>one official token</b>, launched by the platform itself. Every trade of that token pays a fee, and 80% of the fee goes into a <b>treasury</b> run by an AI trader. The trader watches the person's headlines, prediction markets and posts, and takes long or short positions on related markets. When a trade makes money, the profit is used to <b>buy the token back and burn it</b>.</p>
      <Note kind="tip" title="The short version">You trade attention. The treasury trades the news behind that attention. Its wins flow back into the token as constant buybacks.</Note>
      <H2>Why it works differently</H2>
      <ul>
        <li><b>News in either direction can be traded.</b> A scandal can be shorted just as a product launch can be bought. The treasury isn't hoping for good news; it's looking for any news it can read.</li>
        <li><b>Copies are worthless.</b> Anyone can copy a name or a picture, but only the official token has a treasury feeding it. See <L to="tokens">One token per person</L>.</li>
        <li><b>Buybacks are constant.</b> Not weekly, not when someone remembers. Every 20–70 seconds, plus an instant buyback after every winning trade.</li>
        <li><b>Everything is on the record.</b> Every trade is published with the AI's reasoning, and every buyback with its transaction.</li>
      </ul>
      <H2>Where to go next</H2>
      <Cards items={[
        ["How it works", "The full loop, step by step", "how-it-works"],
        ["Quickstart", "Buy your first token in a few minutes", "quickstart"],
        ["The AI trader", "What it reads and how it decides", "ai-trader"],
        ["Risk limits", "The rules it can't break", "risk"],
      ]} />
    </>,
  },
  {
    slug: "how-it-works", group: "Getting started", title: "How it works",
    lead: "The same loop runs for every person. Here it is end to end, using Elon Musk ($ELON) as the example.",
    body: () => <>
      <Flow items={["You trade $ELON", "1.5% fee", "80% → treasury", "AI trades the news", "Profit buys $ELON", "Burned"]} />
      <H2>1. You trade the token</H2>
      <p>$ELON trades on a Raydium LaunchLab bonding curve, and later on a full Raydium pool once the curve completes. Every buy or sell pays a <b>1.5% platform fee</b> plus Raydium's own 0.25%.</p>
      <H2>2. The fee is split 80 / 20</H2>
      <p>Every 60 seconds the engine claims the fees that $ELON's pool has earned. <b>80% goes to Elon's treasury</b>, 20% to the platform. Fees are tracked per pool, so each person's treasury is funded only by trading in their own token.</p>
      <H2>3. The treasury trades the news</H2>
      <p>Most of the treasury (75% of what it receives) is moved to Hyperliquid, where an AI trader takes positions on markets tied to the person, for example TSLA and DOGE perps for Elon. Every 90 seconds it reads the latest headlines, Polymarket odds, posts on X and prices, then decides whether to go long, go short, close or do nothing.</p>
      <p>Every decision passes a risk check before anything is sent. See <L to="risk">Risk limits</L>.</p>
      <H2>4. Profits buy the token back</H2>
      <p>The other 25% stays on Solana as a float, ready to buy instantly. When a trade closes in profit, <b>40% of the profit is bought back immediately</b>, fronted from the float. Separately, a drip buyback runs every 20–70 seconds. All bought tokens are burned.</p>
      <Note>The treasury never trades its own token directly. The only way it touches $ELON is through buybacks, and those tokens are burned, never resold.</Note>
      <H2>What this means for holders</H2>
      <ul>
        <li>Trading volume funds the treasury, whatever direction the price goes.</li>
        <li>A treasury that trades well turns its profits into steady buy pressure and shrinking supply.</li>
        <li>A treasury that trades badly loses money, and buybacks slow down. Nothing is guaranteed. See <L to="risks">Risks</L>.</li>
      </ul>
    </>,
  },
  {
    slug: "quickstart", group: "Getting started", title: "Quickstart",
    lead: "Buying your first attention token takes a Solana wallet, a little SOL and about two minutes.",
    body: () => <>
      <Steps items={[
        ["Get a Solana wallet", <>Phantom, Solflare and Backpack all work. Write down your recovery phrase and never share it. Polystocks will never ask for it.</>],
        ["Add SOL", <>Buy SOL on an exchange and send it to your wallet address. Keep a little extra for network fees (a few cents per trade).</>],
        ["Find a person", <>Open <a href={href.markets}>Markets</a>, filter by category or search by name or ticker. Only official tokens are listed.</>],
        ["Check the page", <>Look at recent news, the AI trader's log, the treasury and the bonding curve before you buy. The <b>Overview</b> tab sums it up.</>],
        ["Buy", <>Enter an amount in SOL, check the estimate and price impact, set your max slippage, then connect your wallet and confirm.</>],
        ["Sell any time", <>Switch the ticket to <b>Sell</b>, enter how many tokens, confirm. Selling pays the same fee, which also funds the treasury.</>],
      ]} />
      <Note kind="warn" title="Check the address">Only trade tokens reached from this site. Copycat tokens with the same name or picture exist and have no treasury behind them.</Note>
      <H2>Reading the order ticket</H2>
      <T head={["Field", "What it means"]} rows={[
        ["You receive (est.)", "Tokens or SOL you should get after fees, at the current price."],
        ["Price impact", "How much your own trade moves the price. Large trades on a young curve move it more."],
        ["Fee", "1.5% platform fee plus 0.25% to Raydium."],
        ["Funds the treasury", "The part of your fee (80% of the 1.5%) that goes to this person's treasury."],
        ["Max slippage", "The most worse-than-quoted price you'll accept. If the price moves further before your trade lands, it fails instead of filling."],
      ]} />
    </>,
  },
  {
    slug: "glossary", group: "Getting started", title: "Glossary",
    lead: "Terms used across the site and these docs.",
    body: () => <T head={["Term", "Meaning"]} rows={[
      ["Attention token", "The single official token for a person, e.g. $ELON."],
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
      ["Float", "SOL the treasury keeps on Solana so it can buy back instantly."],
      ["Profit lock", "The 40% of each winning trade that is set aside for buybacks."],
      ["Bonding curve", "The LaunchLab pricing curve a token starts on. Price rises as tokens are bought."],
      ["Graduation", "When the curve fills and liquidity moves to a full Raydium pool."],
      ["Drawdown", "How far the treasury has fallen from its value at the start of the day."],
      ["Preview data", "Example numbers shown before tokens launch. Always labelled on the site."],
    ]} />,
  },

  /* ---------- Tokens ---------- */
  {
    slug: "tokens", group: "Tokens", title: "One token per person",
    lead: "Each person has exactly one official token, and only the platform can launch it.",
    body: () => <>
      <p>On open launchpads, a famous name can have hundreds of tokens within an hour. Buyers can't tell which one matters, liquidity is split, and most of them go to zero. Polystocks avoids this by design.</p>
      <H2>Why copies don't matter</H2>
      <p>A copycat can reuse a name, a ticker or a photo. It can't reuse the <b>treasury</b>. Fees are claimed per pool from the platform's own LaunchLab configuration, so only trading in the official token funds the official treasury. A copy has no AI trader, no buybacks and no burns behind it.</p>
      <H2>Token facts</H2>
      <T head={["Property", "Value"]} rows={[
        ["Chain", "Solana"],
        ["Launch venue", "Raydium LaunchLab (platform-owned config)"],
        ["Total supply", "1,000,000,000"],
        ["Creator fee on the curve", "0% (all fees go through the platform split)"],
        ["Team allocation", "None"],
        ["Supply change over time", "Only down, through buyback burns"],
      ]} />
      <H2>Who gets a token</H2>
      <p>People are added by the platform, starting with figures whose news reliably moves liquid markets: tech founders, politicians, artists and creators. Each listing defines the keywords used to search for news, the Polymarket query and the markets the treasury is allowed to trade.</p>
      <Note kind="warn" title="No affiliation">Listing a person does not mean they endorse, own or are connected to their token or to Polystocks. Tokens give no claim on the person or any company.</Note>
    </>,
  },
  {
    slug: "launch", group: "Tokens", title: "Launch and bonding curve",
    lead: "Tokens start on a Raydium LaunchLab bonding curve and graduate to a full Raydium pool.",
    body: () => <>
      <H2>The curve</H2>
      <p>At launch, the token trades against a bonding curve: the more tokens are bought, the higher the price. There's no order book and no need for someone on the other side. The curve progress bar on each token page shows how close it is to graduating.</p>
      <H2>Graduation</H2>
      <p>When the curve fills, liquidity migrates to a Raydium CPMM pool. The pool's creator fee is pointed at the platform engine, so <b>fees keep following the same 80 / 20 split</b> after graduation. Nothing about the treasury or buybacks changes.</p>
      <H2>Launch process</H2>
      <Steps items={[
        ["Profile", "The person's keywords, Polymarket query, X handle and tradable markets are set."],
        ["Mint", "The platform launches the token on its LaunchLab config, with zero creator fee and no team allocation."],
        ["Treasury", "A treasury record and a dedicated Hyperliquid sub-account are created for the person."],
        ["Go live", "Fee claims, the AI trader and buybacks switch on."],
      ]} />
    </>,
  },
  {
    slug: "fees", group: "Tokens", title: "Fees",
    lead: "One simple fee on every trade, split between the person's treasury and the platform.",
    body: () => <>
      <T head={["Item", "Amount", "Goes to"]} rows={[
        ["Platform fee", "1.5% of each trade", "Split below"],
        ["  → Treasury", "80% of the platform fee (1.2% of the trade)", "That person's treasury"],
        ["  → Platform", "20% of the platform fee (0.3% of the trade)", "Platform revenue"],
        ["Raydium protocol fee", "0.25% of each trade", "Raydium"],
        ["Network fee", "A fraction of a cent", "Solana validators"],
      ]} />
      <H2>Worked example</H2>
      <p>You buy $200 of $ELON.</p>
      <T head={["", "Amount"]} rows={[
        ["Platform fee (1.5%)", "$3.00"],
        ["To Elon's treasury (80%)", "$2.40"],
        ["To the platform (20%)", "$0.60"],
        ["Raydium fee (0.25%)", "$0.50"],
        ["Total fees", "$3.50"],
      ]} />
      <H2>Inside the treasury</H2>
      <p>Of the 80% the treasury receives, 25% stays on Solana as the buyback float and 75% is moved to Hyperliquid for trading. When a trade closes in profit, 40% of the profit is locked for buybacks. See <L to="treasury">Treasury</L>.</p>
      <Note>Fees are claimed every 60 seconds, per pool. Each person's treasury is funded only by trading in their own token.</Note>
    </>,
  },
  {
    slug: "trading", group: "Tokens", title: "Trading tips",
    lead: "How to read price impact, slippage and the live tape before you trade.",
    body: () => <>
      <H2>Price impact</H2>
      <p>On a bonding curve your own buy pushes the price up. The ticket shows the estimated impact before you confirm. Big orders on young tokens can have several percent of impact; splitting them up helps.</p>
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
        ["Float", "Solana", "Fronting instant buybacks after a win (25% of incoming fees)"],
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
    lead: "Two kinds of buyback: instant after every win, and a steady drip every 20–70 seconds.",
    body: () => <>
      <H2>After a winning trade</H2>
      <p>The moment a profitable close is recorded, 40% of the profit is bought back immediately. It's fronted from the Solana float and bought in chunks of at most 2 SOL so it doesn't hit the price all at once.</p>
      <H2>The drip</H2>
      <p>Each person has their own timer that fires at a random point between 20 and 70 seconds, buying a randomised 1.4–2.6% of the buyback buffer each time. Randomness makes the buys harder to front-run.</p>
      <H2>Protection</H2>
      <T head={["Guard", "Setting"]} rows={[
        ["Quote first", "Every buy is quoted before it's sent"],
        ["Price impact cap", "Skipped if impact would be over 1.5%"],
        ["Slippage cap", "1%"],
        ["Private sending", "Sent through Jito on mainnet to avoid sandwich attacks"],
        ["Atomic accounting", "The buffer is debited before sending and refunded if a buy is skipped or fails"],
      ]} />
      <H2>Burns</H2>
      <p>Every token bought back is burned in the same flow. Burned tokens can never return to circulation, so supply only goes down. Burn totals are shown on each token page.</p>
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
        <li><b>Liquidity risk.</b> Young tokens on a bonding curve can have high price impact.</li>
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
        ["Does the treasury only make money on good news?", "No. It can go short, so bad news can be profitable too. That's the point: attention in either direction can feed the token."],
        ["What happens if the treasury loses money?", "Its losses are capped per trade and per day. Buybacks slow because there are fewer profits to recycle. The drip keeps running from fees already in the buffer."],
        ["Who controls the money?", "The engine, which follows fixed code and limits. The AI can only suggest trades. The platform can pause a trader or stop everything with the kill switch."],
        ["Why are some numbers labelled Preview?", "Before tokens launch, prices, charts, trades and treasury figures are example data. News, Polymarket odds and posts are always live."],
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
