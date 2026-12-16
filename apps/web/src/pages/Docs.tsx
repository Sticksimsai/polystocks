import { FeeCalc, FeeFlow, FloorCalc, ImpactCalc, LiveConfig, Loop } from "../DocWidgets";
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
    lead: "Popstocks is an attention market. Each well-known person gets one official token, and that token is backed by a treasury that trades the person's news.",
    body: () => <>
      <p>Memecoins about famous people usually follow the same arc: a spike in attention, a rush of copycat tokens, then a slow bleed once the news cycle moves on. Nothing holds value in place except hype.</p>
      <p>Popstocks changes the shape of that arc. Every person gets <b>one official token</b>, launched by the platform into a Raydium pool whose liquidity is <b>locked forever</b>. Every buy and sell pays a <b>2% fee in SOL</b>. Most of our share funds a <b>treasury</b> run by an AI trader that reads the person's headlines, prediction markets and posts, and trades related markets long or short. Its winnings <b>buy the token back and burn it</b>, every 20–70 seconds, and faster whenever the price is below the treasury's <L to="backing">backing floor</L>.</p>
      <Loop />
      <Note kind="tip" title="The short version">You trade attention. The treasury trades the news behind that attention. Its wins flow back into the token as constant buybacks, and part of every fee makes the pool permanently deeper.</Note>
      <H2>Why it works differently</H2>
      <ul>
        <li><b>News in either direction can be traded.</b> A scandal can be shorted just as a product launch can be bought.</li>
        <li><b>Copies are worthless.</b> Anyone can copy a name or a picture, but only the official pool pays fees into the treasury. See <L to="tokens">One token per person</L>.</li>
        <li><b>Liquidity, not hype.</b> The launch liquidity can't be pulled, and 20% of our fee is added to it and locked, so the market gets steadier as it trades.</li>
        <li><b>A published floor.</b> Treasury equity ÷ tokens left is shown live. Below it, buybacks speed up to 3×.</li>
        <li><b>Everything is on the record.</b> Every AI trade with its reasoning, every buyback with its transaction, and the engine's live settings.</li>
      </ul>
      <H2>Start here</H2>
      <Cards items={[
        ["How it works", "The full loop, step by step", "how-it-works"],
        ["Fees", "2% per trade, and exactly where it goes", "fees"],
        ["Backing floor", "What backs each token, with a calculator", "backing"],
        ["Security", "Keys, limits and what's audited", "security"],
      ]} />
    </>,
  },
  {
    slug: "how-it-works", group: "Getting started", title: "How it works",
    lead: "The same loop runs for every fund. Here it is end to end, using Elon Musk ($ELON), the first fund.",
    body: () => <>
      <FeeFlow />
      <H2>1. You trade the token</H2>
      <p>$ELON trades in a Raydium CPMM pool (SOL / ELON). You can buy on this site, on Jupiter or on Raydium; the pool is the same. Every buy and every sell pays <b>2%</b>: 0.25% to the pool's liquidity providers and a <b>1.75% creator fee</b>, always paid in SOL.</p>
      <H2>2. The fee is split 60 / 20 / 20</H2>
      <p>Every 60 seconds the engine collects the creator fee. <b>60% goes to Elon's treasury</b>, <b>20% is added to the pool and locked</b>, and 20% is platform revenue. Fees are collected per pool, so each treasury is funded only by trading in its own token.</p>
      <H2>3. The treasury trades the news</H2>
      <p>Of the treasury's share, 25% stays on Solana as a float for instant buybacks and 75% moves to Hyperliquid, where an AI trader takes positions on markets tied to the person (for Elon: TSLA and DOGE perps, among others). Every 90 seconds it reads the latest headlines, Polymarket odds, posts and prices, then decides to go long, short, close or do nothing. Every decision passes <L to="risk">hard risk limits</L> first.</p>
      <H2>4. Profits buy the token back</H2>
      <p>When a trade closes in profit, <b>40% of the profit is locked</b>. If the price is below backing, all of it buys $ELON back and burns it. Otherwise half buys back and burns and half deepens the pool. Separately, a <b>drip buyback</b> fires every 20–70 seconds and speeds up to 3× below backing.</p>
      <H2>5. The pool keeps getting deeper</H2>
      <p>Three flows add liquidity that can never be withdrawn: 20% of every creator fee, the hourly harvest of the locked LP's own trading fees, and half of locked profits above the floor. See <L to="launch">Launch and liquidity</L>.</p>
      <Loop />
      <Note>The treasury never sells $ELON. The only way it touches the token is buying it back, and those tokens are burned.</Note>
      <H2>What this means for holders</H2>
      <ul>
        <li>Trading volume funds the treasury and the pool whichever way the price goes.</li>
        <li>A treasury that trades well turns profits into buy pressure, a shrinking supply and a rising backing per token.</li>
        <li>A treasury that trades badly loses money, and buybacks slow. Nothing is guaranteed. See <L to="risks">Risks</L>.</li>
      </ul>
    </>,
  },
  {
    slug: "quickstart", group: "Getting started", title: "Quickstart",
    lead: "Buying your first attention token takes a Solana wallet, a little SOL and about two minutes.",
    body: () => <>
      <Steps items={[
        ["Get a Solana wallet", <>Phantom, Solflare and Backpack all work. Write down your recovery phrase and never share it. Popstocks will never ask for it.</>],
        ["Add SOL", <>Buy SOL on an exchange and send it to your wallet address. Keep a little extra for network fees (a few cents per trade).</>],
        ["Find a person", <>Open <a href={href.markets}>Markets</a>, filter by category or search by name or ticker. Only official tokens are listed.</>],
        ["Check the page", <>Look at recent news, the AI trader's log, the treasury and the price against its backing floor before you buy. The <b>Overview</b> tab sums it up.</>],
        ["Buy", <>Enter an amount in SOL, check the estimate and price impact, set your max slippage, then connect your wallet and confirm.</>],
        ["Sell any time", <>Switch the ticket to <b>Sell</b>, enter how many tokens, confirm. Selling pays the same fee, which also funds the treasury.</>],
      ]} />
      <Note kind="warn" title="Check the address">Only trade tokens reached from this site. Copycat tokens with the same name or picture exist and have no treasury behind them.</Note>
      <H2>Reading the order ticket</H2>
      <T head={["Field", "What it means"]} rows={[
        ["You receive (est.)", "Tokens or SOL you should get after fees, at the current price."],
        ["Price impact", "How much your own trade moves the price. Large trades into a young, thin pool move it more."],
        ["Fee", "2% in total: 1.75% creator fee (ours) plus 0.25% to the pool's liquidity providers."],
        ["Funds the treasury", "60% of the 1.75% creator fee, which is 1.05% of your trade."],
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
      ["Profit lock", "The 40% of each winning trade set aside: all of it for buybacks below backing, half buybacks and half liquidity above."],
      ["CPMM pool", "Raydium's constant-product pool. Price is set by the ratio of SOL to tokens in it."],
      ["Creator fee", "The 1.75% of every trade the pool pays to Popstocks, always in SOL."],
      ["LP lock", "Liquidity-provider tokens sent to Raydium's lock, so the liquidity can never be withdrawn. Fees it earns can still be harvested."],
      ["Zap", "Swapping about half of some SOL into the token, then depositing both sides as liquidity."],
      ["Backing floor", "Treasury equity divided by the tokens that still exist. A target the treasury defends, not a redemption price."],
      ["Drip multiplier", "How much faster the drip buyback runs below backing: 1× at the floor, up to 3× at 20% under."],
      ["Drawdown", "How far the treasury has fallen from its value at the start of the day."],
      ["Preview data", "Example numbers shown before tokens launch. Always labelled on the site."],
    ]} />,
  },

  /* ---------- Tokens ---------- */
  {
    slug: "tokens", group: "Tokens", title: "One token per person",
    lead: "Each person has exactly one official token, and only the platform can launch it.",
    body: () => <>
      <p>On open launchpads, a famous name can have hundreds of tokens within an hour. Buyers can't tell which one matters, liquidity is split, and most of them go to zero. Popstocks avoids this by design.</p>
      <H2>Why copies don't matter</H2>
      <p>A copycat can reuse a name, a ticker or a photo. It can't reuse the <b>pool</b>. The creator fee is paid by the official pool to the platform's wallet, so only trading in the official token funds the official treasury. A copy has no AI trader, no buybacks, no burns and no locked liquidity behind it.</p>
      <H2>Token facts</H2>
      <T head={["Property", "Value"]} rows={[
        ["Chain", "Solana"],
        ["Venue", "Raydium CPMM pool, SOL / token"],
        ["Total supply", "1,000,000,000 (6 decimals)"],
        ["Mint authority", "Revoked at launch: no more can ever be made"],
        ["Freeze authority", "Revoked at launch: nobody can freeze your tokens"],
        ["Team allocation", "None. 100% of supply goes into the pool at launch"],
        ["Launch liquidity", "Locked forever"],
        ["Supply over time", "Only down, through buyback burns"],
      ]} />
      <H2>Who gets a token</H2>
      <p>People are added by the platform, starting with figures whose news reliably moves liquid markets. Each listing defines the keywords used to search for news, the Polymarket query and the markets the treasury may trade. We're starting with one fund, <b>$ELON</b>, and adding others only once it's running well.</p>
      <Note kind="warn" title="No affiliation">Listing a person does not mean they endorse, own or are connected to their token or to Popstocks. Tokens give no claim on the person, any company or the treasury.</Note>
    </>,
  },
  {
    slug: "launch", group: "Tokens", title: "Launch and liquidity",
    lead: "Each fund launches straight into a Raydium pool with $500 of SOL and 100% of supply, and that liquidity is locked forever.",
    body: () => <>
      <H2>Launch, step by step</H2>
      <Steps items={[
        ["Mint", "1,000,000,000 tokens are created with on-chain metadata. Mint and freeze authority are revoked in the same flow."],
        ["Pool", <>A Raydium CPMM pool is created on fee config <C>#24</C> (2% total), with the creator fee set to the SOL side so it is always paid in SOL.</>],
        ["Seed", "$500 of SOL and 100% of the token supply go in. There is no presale and no team allocation."],
        ["Lock", "All LP tokens are sent to Raydium's lock. The lock issues a fee key that lets us harvest the trading fees the liquidity earns, never the liquidity itself."],
        ["Go live", "Fee collection, the AI trader, buybacks and pool deepening switch on."],
      ]} />
      <H2>Why start with only $500</H2>
      <p>A small, locked seed means the price starts low and nobody (including us) can pull the floor out from under it. The trade-off is volatility at the start: the pool is thin, so early trades move the price a lot. Try it:</p>
      <ImpactCalc />
      <H2>How the pool gets steadier</H2>
      <T head={["Source", "How much", "How often"]} rows={[
        ["Creator fee share", "20% of every 1.75% fee", "Zapped in every 5 minutes (min 0.05 SOL)"],
        ["Locked LP fees", "The 0.25% the pool earns, on our share of liquidity", "Harvested hourly, added back"],
        ["Locked profits", "50% of locked profit while the price is above backing", "After each winning trade"],
      ]} />
      <p>Each addition is a <b>zap</b>: about half the SOL is swapped into the token, both sides are deposited, and the new LP tokens are locked. None of it can ever be withdrawn.</p>
      <Note kind="warn" title="Thin at the start">For the first days the pool will be thin and prices will swing hard. The site shows price impact before every trade.</Note>
    </>,
  },
  {
    slug: "fees", group: "Tokens", title: "Fees",
    lead: "2% on every buy and sell, charged by the pool itself, paid in SOL, and split in the open.",
    body: () => <>
      <FeeFlow />
      <T head={["Item", "Of each trade", "Goes to"]} rows={[
        ["Raydium LP fee", "0.25%", "The pool's liquidity providers (mostly our locked LP, which is harvested back into the pool)"],
        ["Creator fee", "1.75%", "Popstocks, in SOL, split below"],
        ["  → Treasury (60%)", "1.05%", "This person's treasury"],
        ["  → Pool liquidity (20%)", "0.35%", "Added to the pool and locked"],
        ["  → Platform (20%)", "0.35%", "Platform revenue"],
        ["Network fee", "A fraction of a cent", "Solana validators"],
      ]} />
      <FeeCalc />
      <H2>Worked example</H2>
      <p>You buy $200 of $ELON. Total fees are <b>$4.00</b>: $0.50 to the pool's LPs, and $3.50 creator fee, of which <b>$2.10</b> goes to Elon's treasury, $0.70 is added to the pool and locked, and $0.70 is platform revenue. Selling $200 later costs the same.</p>
      <H2>Why the fee is on buys and sells</H2>
      <p>A pool on Raydium can be traded by anyone directly: Jupiter, bots and wallets all skip our website. A fee charged only by our swap screen would be skipped too. Raydium's creator fee is charged by the pool on every trade in both directions, so it can't be avoided. A buy-only fee would need our own exchange program, which would need an audit and wouldn't be routed by Jupiter.</p>
      <H2>Inside the treasury</H2>
      <p>Of the treasury's 60%, 25% stays on Solana as the buyback float and 75% goes to Hyperliquid for trading. When a trade closes in profit, 40% of the profit is locked for buybacks or liquidity, depending on the <L to="backing">backing floor</L>.</p>
      <LiveConfig />
    </>,
  },
  {
    slug: "trading", group: "Tokens", title: "Trading tips",
    lead: "How to read price impact, slippage and the live tape before you trade.",
    body: () => <>
      <H2>Price impact</H2>
      <p>In a constant-product pool your own buy pushes the price up, more so when the pool is thin. The ticket shows the estimated impact before you confirm. Big orders on young pools can move the price a lot; splitting them up helps. See <L to="launch">Launch and liquidity</L>.</p>
      <H2>Slippage</H2>
      <p>Prices move while your transaction is in flight. Max slippage sets the worst price you'll accept. Too low and busy markets will fail your trade; too high and you can fill at a poor price. 1% is a sensible default.</p>
      <H2>Reading the tape</H2>
      <p>The <b>Trades</b> tab shows every swap. Rows marked <span className="tag tag-buy">BUYBACK</span> are the treasury buying, and those tokens are burned. The chart marks treasury longs, shorts and buybacks so you can see what the AI did around each price move.</p>
      <H2>What moves price</H2>
      <ul>
        <li>Attention: headlines, posts and prediction-market swings drive traders in and out.</li>
        <li>Buybacks: steady drip buys plus bursts after winning trades, faster below the backing floor.</li>
        <li>Everyone else: ordinary buyers and sellers, who are most of the volume.</li>
      </ul>
    </>,
  },

  /* ---------- Treasury ---------- */
  {
    slug: "treasury", group: "Treasury", title: "Treasury overview",
    lead: "Each fund's treasury is split across Solana and Hyperliquid and tracked in a public ledger.",
    body: () => <>
      <H2>Where the money sits</H2>
      <T head={["Bucket", "Where", "Used for"]} rows={[
        ["Trading", "Hyperliquid sub-account", "Margin for the AI's perp positions (75% of incoming treasury fees)"],
        ["Float", "Solana", "Fronting instant buybacks after a win (25% of incoming treasury fees)"],
        ["Buyback buffer", "Solana", "SOL queued for drip buybacks"],
        ["Liquidity buffer", "Solana", "SOL waiting to be zapped into the pool and locked"],
        ["Pending", "In transit", "Funds moving between Solana and Hyperliquid"],
        ["Owed from venue", "Ledger only", "Profit fronted from the float that Hyperliquid still owes back"],
      ]} />
      <H2>The profit lock</H2>
      <p>When a position closes in profit, 40% of the profit is locked. Moving money off Hyperliquid takes time, so the engine doesn't wait: it <b>fronts the amount from the Solana float straight away</b> and records it as owed. The rebalancer later moves profit back to refill the float.</p>
      <T head={["Price vs backing", "Locked profit goes to"]} rows={[
        ["Below backing", "100% buy back and burn"],
        ["At or above backing", "50% buy back and burn, 50% added to the pool and locked"],
      ]} />
      <H2>Equity, backing and drawdown</H2>
      <p>Treasury equity is recalculated continuously from all buckets plus open position value. Divided by the tokens that still exist, it gives the published <L to="backing">backing per token</L>. The value at 00:00 UTC is the day's starting point; if equity falls 15% below it, the trader pauses. See <L to="halts">Halts and safety</L>.</p>
      <H2>Separate accounts</H2>
      <p>Each fund trades in its own Hyperliquid sub-account, so one treasury's losses can never touch another's margin.</p>
    </>,
  },
  {
    slug: "backing", group: "Treasury", title: "Backing floor",
    lead: "Backing per token is the treasury's equity divided by the tokens that still exist. It's published live, and the treasury buys harder whenever the price is below it.",
    body: () => <>
      <Code lang="formula">{`backing per token = treasury equity (USD) ÷ (1,000,000,000 − tokens burned)`}</Code>
      <FloorCalc />
      <H2>What the floor changes</H2>
      <T head={["Price vs backing", "Drip buyback", "Locked profits"]} rows={[
        ["Above backing", "Normal speed (1×)", "50% buy back, 50% to the pool"],
        ["At backing", "1×", "100% buy back"],
        ["10% under", "2×", "100% buy back"],
        ["20% or more under", "3× (the maximum)", "100% buy back"],
      ]} />
      <p>The multiplier rises in a straight line from 1× at the floor to 3× at 20% under it. Every burn lowers the number of tokens left, so <b>backing per token rises with every buyback</b>, even if equity doesn't change.</p>
      <H2>What it is not</H2>
      <Note kind="warn" title="No redemption">Holders have no claim on the treasury. You can't hand tokens back for their backing. The floor is a target the treasury spends its own money defending, and it can fall if the AI trader loses money.</Note>
      <H2>Where to see it</H2>
      <ul>
        <li>The <a href={href.buybacks}>Buybacks</a> dashboard and every token page show price against backing.</li>
        <li>Charts draw backing as a dashed line.</li>
        <li><C>GET /v1/fund/elon</C> returns it in real time. See <L to="api">API reference</L>.</li>
      </ul>
    </>,
  },
  {
    slug: "ai-trader", group: "Treasury", title: "The AI trader",
    lead: "A model reads each person's news every 90 seconds and proposes zero to three trades. It never holds keys.",
    body: () => <>
      <H2>What it reads</H2>
      <T head={["Input", "Source"]} rows={[
        ["Latest headlines", "Google News and Bing News, filtered by the person's keywords"],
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
        ["Headlines", "Google News and Bing News per person", "Every 3 minutes"],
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
    lead: "Two kinds of buyback: instant after every win, and a steady drip every 20–70 seconds that speeds up below the backing floor.",
    body: () => <>
      <H2>After a winning trade</H2>
      <p>The moment a profitable close is recorded, 40% of the profit is locked. Below backing, all of it is bought back; otherwise half is. It's fronted from the Solana float and bought in chunks of at most 2 SOL so it doesn't hit the price all at once.</p>
      <H2>The drip</H2>
      <p>Each fund has its own timer that fires at a random point between 20 and 70 seconds, buying a randomised 1.4–2.6% of the buyback buffer. Below backing the size is multiplied, up to 3×. Randomness makes the buys harder to front-run.</p>
      <H2>Protection</H2>
      <T head={["Guard", "Setting"]} rows={[
        ["Quote first", "Every buy is quoted before it's sent"],
        ["Price impact cap", "Skipped if impact would be over 1.5%"],
        ["Slippage cap", "1%"],
        ["Private sending", "Sent through Jito on mainnet to avoid sandwich attacks"],
        ["Atomic accounting", "The buffer is debited before sending and refunded if a buy is skipped or fails"],
        ["One wallet lock", "Buy-and-burn, zaps and harvests never run at the same time, so a burn can't eat tokens meant for a deposit"],
      ]} />
      <H2>Burns</H2>
      <p>Every token bought back is burned in the same flow. Burned tokens can never return, so supply only goes down and backing per token goes up. See it live on the <a href={href.buybacks}>Buybacks</a> dashboard.</p>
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
    slug: "security", group: "Treasury", title: "Security",
    lead: "How the system is split so that no single part, and no AI answer, can drain a treasury, and what has and hasn't been reviewed.",
    body: () => <>
      <H2>Who holds which key</H2>
      <T head={["Part", "Holds", "Can", "Can't"]} rows={[
        ["AI agent", "A model API key", "Write trade ideas to a queue", "Sign anything, move money, change limits"],
        ["Engine", "Solana wallet, Hyperliquid trade-only agent key", "Trade within limits, buy back, burn, add liquidity", "Withdraw from Hyperliquid"],
        ["Rebalancer", "Hyperliquid withdrawal key", "Move funds between Solana and Hyperliquid", "Trade"],
        ["API", "Nothing secret", "Read data", "Change anything"],
      ]} />
      <H2>On-chain guarantees</H2>
      <ul>
        <li><b>Fixed supply.</b> Mint authority is revoked at launch; nobody can make more tokens.</li>
        <li><b>No freezing.</b> Freeze authority is revoked; nobody can freeze a holder's tokens.</li>
        <li><b>Locked liquidity.</b> LP tokens sit in Raydium's lock; only the fees they earn can be harvested.</li>
        <li><b>Standard programs.</b> The pool is a standard Raydium CPMM pool, not a custom contract.</li>
      </ul>
      <H2>Operational safeguards</H2>
      <ul>
        <li>Hard <L to="risk">risk limits</L> on every trade, a daily loss stop, manual halts and a platform-wide kill switch.</li>
        <li>Buybacks are quoted first, capped on impact and slippage, and sent privately through Jito.</li>
        <li>All wallet work runs under one lock, and every ledger change is written before money moves, with refunds on failure.</li>
        <li>Every risk decision is written to an audit log.</li>
      </ul>
      <H2>Audits</H2>
      <Note kind="warn" title="Not yet audited">Popstocks' own code has not had a third-party security audit. It launches no custom on-chain program (it uses Raydium's audited, widely used programs), but the engine that holds the keys is our own code. Treat it as unaudited until a report is published here.</Note>
      <H2>Reporting a problem</H2>
      <p>If you find a vulnerability, please report it privately through the GitHub repository's security advisory page rather than in public.</p>
    </>,
  },
  {
    slug: "addresses", group: "Treasury", title: "Contracts and addresses",
    lead: "Every address you need to verify a fund yourself. Fund addresses are published here the moment each fund launches.",
    body: () => <>
      <H2>$ELON</H2>
      <T head={["What", "Address", "Status"]} rows={[
        ["Token mint", "—", <span className="pill pill-warn">Published at launch</span>],
        ["Raydium pool", "—", <span className="pill pill-warn">Published at launch</span>],
        ["LP lock (fee key)", "—", <span className="pill pill-warn">Published at launch</span>],
        ["Treasury wallet (Solana)", "—", <span className="pill pill-warn">Published at launch</span>],
        ["Hyperliquid sub-account", "—", <span className="pill pill-warn">Published at launch</span>],
      ]} />
      <Note kind="warn" title="Only trust addresses from here">Until this table shows real addresses, any token claiming to be $ELON from Popstocks is not ours.</Note>
      <H2>Programs we rely on</H2>
      <T head={["Program", "Mainnet ID"]} rows={[
        ["Raydium CPMM (Standard AMM)", <C>CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C</C>],
      ]} />
      <p>Check program IDs against <a href="https://docs.raydium.io/reference/program-addresses" target="_blank" rel="noreferrer">Raydium's published list</a>. If a transaction asks you to sign for a different program, don't sign it.</p>
    </>,
  },
  {
    slug: "transparency", group: "Treasury", title: "Transparency",
    lead: "What is published, how to check it yourself, and the engine's settings as they are right now.",
    body: () => <>
      <T head={["Published", "Where"]} rows={[
        ["Every treasury trade, with the AI's reason", "Token page → AI trader, and the API"],
        ["Every buyback and burn, with its transaction", "Token page → Buybacks, the Buybacks dashboard, and the API"],
        ["Backing per token and price vs backing", "Buybacks dashboard, token pages, GET /v1/fund/:id"],
        ["Liquidity added and locked", "GET /v1/fund/:id/liquidity"],
        ["Open positions and today's drawdown", "Token page → Treasury card"],
        ["Halts and their reasons", "Live feed"],
      ]} />
      <H2>Live engine settings</H2>
      <p>This table is fetched from the engine's API when you open the page, so it shows what's running, not what we wrote down.</p>
      <LiveConfig />
      <H2>Check it on-chain</H2>
      <ul>
        <li>Buybacks and burns are Solana transactions; follow the signature to any explorer.</li>
        <li>The pool, its reserves and the LP lock are visible on Raydium and any Solana explorer. See <L to="addresses">Contracts and addresses</L>.</li>
        <li>Positions live in each fund's Hyperliquid sub-account, viewable on Hyperliquid.</li>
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
      <H2>Funds</H2>
      <T head={["Method", "Path", "Returns"]} rows={[
        [<C>GET</C>, <C>/v1/fund/:id</C>, "Mechanics (fees, split, floor settings) and, once live: price, market cap, pool reserves, backing per token, treasury, lifetime fees, liquidity added, 24h buybacks"],
        [<C>GET</C>, <C>/v1/fund/:id/chart?range=1h|1d|1w|1m|all</C>, "Price and backing history from 30-second pool snapshots"],
        [<C>GET</C>, <C>/v1/fund/:id/liquidity</C>, "Every liquidity addition, with its source and transaction"],
      ]} />
      <Code lang="bash">{`curl ${BASE}/v1/fund/elon`}</Code>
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
        <li><b>Liquidity risk.</b> Funds start with a $500 pool. Early trades can move the price by double digits.</li>
        <li><b>No claim on backing.</b> The backing floor is a target the treasury defends with its own money, not a price you can redeem at. It can fall.</li>
        <li><b>Legal risk.</b> A token tied to an AI-managed treasury may be treated as a regulated investment in some countries, and using a real person's name carries its own legal risk. The service may have to change or close in some places.</li>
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
        ["Is the person involved?", "No. Listing a person doesn't mean they endorse or are connected to their token or to Popstocks."],
        ["Can I launch a token for someone?", "No. Only the platform launches tokens, one per person, so there's never a question about which one is real."],
        ["Does the treasury only make money on good news?", "No. It can go short, so bad news can be profitable too. That's the point: attention in either direction can feed the token."],
        ["What happens if the treasury loses money?", "Its losses are capped per trade and per day. Buybacks slow because there are fewer profits to recycle. The drip keeps running from fees already in the buffer."],
        ["Who controls the money?", "The engine, which follows fixed code and limits. The AI can only suggest trades. The platform can pause a trader or stop everything with the kill switch."],
        ["Why are some numbers labelled Preview?", "Before tokens launch, prices, charts, trades and treasury figures are example data. News, Polymarket odds and posts are always live."],
        ["Why don't I see posts from X?", "The X feed switches on once an X API key is added to the server."],
        ["Why is there a fee on sells too?", "The pool charges it, so it applies on every route, including Jupiter. A buy-only fee could be skipped by trading the pool directly."],
        ["Can the liquidity be pulled?", "No. The LP tokens are locked in Raydium's lock forever. Only the trading fees they earn can be harvested, and those are added back."],
        ["What is the backing floor?", "Treasury equity divided by the tokens that still exist. Below it, buybacks run up to 3× faster. It isn't a redemption price."],
        ["Has the code been audited?", "Not yet. The pool uses Raydium's standard programs, but our engine is unaudited. See Security."],
        ["Where can I check the trades?", "On each token page under AI trader and Buybacks, through the API, and on-chain."],
      ] as const).map(([q, a]) => (
        <details key={q} className="faq"><summary>{q}<Icon name="chev" size={14} /></summary><p>{a}</p></details>
      ))}
    </>,
  },
  {
    slug: "changelog", group: "Help", title: "Changelog",
    lead: "Every change to how funds work, newest first.",
    body: () => <>
      <div className="clog">
        {([
          ["16 Dec 2026", "Fund mechanics v2", ["One fund to start: $ELON.", "Launch into a Raydium CPMM pool with $500 of SOL and 100% of supply; LP locked forever; mint and freeze authority revoked.", "2% fee on every buy and sell (1.75% creator fee in SOL + 0.25% LP). Our share split 60% treasury / 20% pool / 20% platform.", "Published backing floor. Drip buybacks speed up to 3× below it; locked profits go 100% to buybacks below it.", "Pool deepening: fee share, harvested LP fees and half of locked profits above the floor are added and locked."]],
          ["16 Dec 2026", "Buybacks dashboard and docs", ["New Buybacks page with backing, burns and fee flows.", "Docs now pull the engine's live settings."]],
          ["Earlier", "Preview site", ["Markets, token pages, live wire (news, Polymarket, X) and the AI trader log, on preview data."]],
        ] as const).map(([d, t, items]) => (
          <section key={t} className="clog-i">
            <div className="clog-d">{d}</div>
            <div><h3>{t}</h3><ul>{items.map((x) => <li key={x}>{x}</li>)}</ul></div>
          </section>
        ))}
      </div>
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
  const [prog, setProg] = useState(0);
  const [mins, setMins] = useState(1);
  const [vote, setVote] = useState<"y" | "n" | null>(null);

  // Reading progress.
  useEffect(() => {
    const on = () => { const h = document.documentElement; setProg(Math.min(1, h.scrollTop / Math.max(1, h.scrollHeight - h.clientHeight))); };
    on();
    addEventListener("scroll", on, { passive: true });
    return () => removeEventListener("scroll", on);
  }, []);

  // Read time, and blocks that ease in as they scroll into view.
  useEffect(() => {
    setVote(null);
    const root = body.current;
    if (!root) return;
    setMins(Math.max(1, Math.round((root.innerText.split(/\s+/).length || 0) / 220)));
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const blocks = [...root.children].slice(4) as HTMLElement[];
    blocks.forEach((b) => b.classList.add("dv"));
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { rootMargin: "0px 0px -8% 0px" });
    blocks.forEach((b) => io.observe(b));
    return () => io.disconnect();
  }, [page]);

  useEffect(() => {
    document.title = `${page.title} · Popstocks Docs`;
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
      <div className="docs-prog" style={{ transform: `scaleX(${prog})` }} aria-hidden="true" />
      <aside className={`docs-nav${open ? " open" : ""}`} aria-label="Docs">
        <a className="docs-brand" href={href.docs()}><Logo size={24} /><b>Popstocks</b><span>Docs</span></a>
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
          <div className="doc-meta">
            <span><Icon name="check" size={13} />Reviewed 16 Dec 2026</span>
            <span>{mins} min read</span>
            <a href={href.docs("transparency")}><Icon name="shield" size={13} />Settings checked against the live engine</a>
          </div>
          {page.body()}
          <div className="doc-pn">
            {prev ? <a href={href.docs(prev.slug)}><span>Previous</span><b>← {prev.title}</b></a> : <span />}
            {next ? <a href={href.docs(next.slug)} className="r"><span>Next</span><b>{next.title} →</b></a> : <span />}
          </div>
          <div className="doc-foot muted sm">
            <span className="doc-vote">
              {vote ? <>Thanks, noted.</> : <>Was this page useful? <button type="button" onClick={() => setVote("y")}>Yes</button><button type="button" onClick={() => setVote("n")}>No</button></>}
            </span>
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
