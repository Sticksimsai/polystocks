import { useEffect, useMemo, useRef, useState } from "react";
import { FUND_MINT, feeParts, impactPct, type Fund } from "./lib/fund";
import type { Quote } from "./lib/swap";

const SOL_MINT = "So11111111111111111111111111111111111111112";
const swapLib = () => import("./lib/swap");
import { connect, shortAddr, useWallet, walletOptions } from "./lib/wallet";
import { Icon, compact, price, sol, usd } from "./ui";

/**
 * The $ELON order ticket. Before launch it explains the fee and shows the
 * maths; once VITE_FUND_MINT is set it quotes and trades for real through
 * Jupiter (Raydium as fallback), signed in the user's own wallet.
 */
export default function FundTicket({ fund }: { fund: Fund }) {
  const w = useWallet();
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [amt, setAmt] = useState("0.5");
  const [slip, setSlip] = useState(100);
  const [q, setQ] = useState<Quote | null>(null);
  const [qErr, setQErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ sig: string } | { err: string } | null>(null);
  const [bal, setBal] = useState<{ sol: number; token: number } | null>(null);
  const [pick, setPick] = useState(false);
  const seq = useRef(0);

  const mint = FUND_MINT ?? fund.mint ?? null;
  const live = fund.status === "live" && !!mint;
  const buy = side === "buy";
  const parts = feeParts(fund.mechanics);
  const solUsd = fund.solUsd ?? 200;
  const px = fund.price?.usd ?? (fund.plannedSeedUsd ?? 500) / 1e9;
  const decimals = fund.decimals ?? 6;
  const n = Math.max(0, parseFloat(amt) || 0);
  const usdIn = buy ? n * solUsd : n * px;
  const sideUsd = fund.pool ? fund.pool.liquidityUsd / 2 : fund.plannedSeedUsd ?? 500;
  const estImpact = impactPct(usdIn, sideUsd);

  // Balances
  useEffect(() => {
    if (!w.address) { setBal(null); return; }
    let alive = true;
    const load = () => swapLib().then((m) => m.balances(w.address!, mint)).then((b) => alive && setBal(b)).catch(() => undefined);
    load();
    const t = setInterval(load, 20_000);
    return () => { alive = false; clearInterval(t); };
  }, [w.address, mint, done]);

  // Live quote (debounced)
  useEffect(() => {
    setQ(null); setQErr(null);
    if (!live || !(n > 0)) return;
    const id = ++seq.current;
    const t = setTimeout(async () => {
      try {
        const amountRaw = buy ? BigInt(Math.round(n * 1e9)) : BigInt(Math.round(n * 10 ** decimals));
        const r = await (await swapLib()).quote(buy ? SOL_MINT : mint!, buy ? mint! : SOL_MINT, amountRaw, slip);
        if (id === seq.current) setQ(r);
      } catch (e) {
        if (id === seq.current) setQErr((e as Error).message);
      }
    }, 350);
    return () => clearTimeout(t);
  }, [live, n, buy, slip, mint, decimals]);

  const receive = useMemo(() => {
    if (q) return buy ? `${compact(Number(q.outAmount) / 10 ** decimals)} ELON` : sol(Number(q.outAmount) / 1e9);
    const net = usdIn * (1 - parts.total / 100) * (1 - estImpact / 100);
    return buy ? `${compact(net / px)} ELON` : sol(net / solUsd);
  }, [q, buy, decimals, usdIn, parts.total, estImpact, px, solUsd]);

  const submit = async () => {
    if (!w.address) { setPick(true); return; }
    if (!q) return;
    setBusy(true); setDone(null);
    try {
      setDone({ sig: await (await swapLib()).execute(q, w.address) });
    } catch (e) {
      setDone({ err: (e as Error).message || "Trade failed" });
    } finally {
      setBusy(false);
    }
  };

  const max = () => {
    if (!bal) return;
    setAmt(buy ? Math.max(0, bal.sol - 0.01).toFixed(4) : String(Math.floor(bal.token)));
  };

  const cta = !live ? "Opens at launch" : !w.address ? "Connect wallet" : busy ? "Confirm in your wallet…" : !q ? (qErr ? "No route yet" : "Getting a quote…") : `${buy ? "Buy" : "Sell"} $ELON`;

  return (
    <section className="pcard order" aria-label="Trade $ELON">
      <div className={`bs ${side}`} role="tablist" aria-label="Side">
        <button role="tab" aria-selected={buy} onClick={() => { setSide("buy"); setAmt("0.5"); }}>Buy</button>
        <button role="tab" aria-selected={!buy} onClick={() => { setSide("sell"); setAmt(bal ? String(Math.floor(bal.token / 2)) : "1000000"); }}>Sell</button>
        <span className="bs-ind" />
      </div>

      <div className="ph" style={{ marginTop: 16 }}>
        <label htmlFor="famt" className="muted sm">{buy ? "You pay" : "You sell"}</label>
        <button type="button" className="linkish sm" onClick={max} disabled={!bal}>
          Balance {bal ? (buy ? sol(bal.sol) : `${compact(bal.token)} ELON`) : "—"}
        </button>
      </div>
      <div className="field">
        <input id="famt" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^0-9.]/g, ""))} />
        <span className="unit">{buy ? "SOL" : "ELON"}</span>
      </div>
      <div className="muted sm num" style={{ marginTop: 6 }}>≈ {usd(usdIn, 2)}</div>
      <div className="quick">
        {(buy ? ["0.1", "0.5", "1", "2"] : ["25%", "50%", "75%", "100%"]).map((x) => (
          <button key={x} type="button" aria-pressed={amt === x} onClick={() => {
            if (buy) setAmt(x);
            else if (bal) setAmt(String(Math.floor((bal.token * parseInt(x)) / 100)));
          }}>{buy ? `${x} SOL` : x}</button>
        ))}
      </div>

      <div className="sumbox">
        <div className="kv"><span>You receive{q ? "" : " (est.)"}</span><span className="num" style={{ color: "var(--text)", fontWeight: 600 }}>{receive}</span></div>
        <div className="kv"><span>Price</span><span className="num">{price(px)}</span></div>
        <div className="kv"><span>Price impact</span><span className={`num ${(q?.priceImpactPct ?? estImpact) > 3 ? "down" : ""}`}>{(q?.priceImpactPct ?? estImpact).toFixed(2)}%</span></div>
        <div className="kv"><span>Fee ({parts.total}%, paid in SOL)</span><span className="num">{usd(usdIn * parts.total / 100, 2)}</span></div>
        <div className="feebar" aria-label="Where your fee goes">
          <span className="seg-t" style={{ flexGrow: parts.treasury }} title={`Treasury ${parts.treasury}%`} />
          <span className="seg-p" style={{ flexGrow: parts.pool }} title={`Pool ${parts.pool}%`} />
          <span className="seg-x" style={{ flexGrow: parts.platform }} title={`Platform ${parts.platform}%`} />
          <span className="seg-r" style={{ flexGrow: parts.raydium }} title={`Raydium ${parts.raydium}%`} />
        </div>
        <div className="feekeys">
          <span><i className="seg-t" />Treasury {usd(usdIn * parts.treasury / 100, 2)}</span>
          <span><i className="seg-p" />Pool {usd(usdIn * parts.pool / 100, 2)}</span>
          <span><i className="seg-x" />Platform {usd(usdIn * parts.platform / 100, 2)}</span>
          <span><i className="seg-r" />Raydium {usd(usdIn * parts.raydium / 100, 2)}</span>
        </div>
        <div className="kv"><span>Max slippage</span>
          <span className="slip">{[50, 100, 300].map((v) => <button key={v} type="button" aria-pressed={slip === v} onClick={() => setSlip(v)}>{v / 100}%</button>)}</span>
        </div>
      </div>

      <button type="button" className={`btn ${buy ? "btn-up" : "btn-down"}`} style={{ width: "100%", marginTop: 14, height: 50 }}
        disabled={!live || busy || (!!w.address && !q)} onClick={submit}>{cta}</button>

      {qErr && live && <div className="note warn">Couldn't find a route: {qErr}. A brand-new pool can take a few minutes to appear on Jupiter.</div>}
      {done && "sig" in done && <div className="note ok"><Icon name="check" size={14} />Done. <a href={`https://solscan.io/tx/${done.sig}`} target="_blank" rel="noreferrer">View on Solscan</a></div>}
      {done && "err" in done && <div className="note warn">{done.err}</div>}
      {w.address && <div className="muted sm" style={{ marginTop: 10, textAlign: "center" }}>Connected {shortAddr(w.address)} · {q ? `routed via ${q.source === "jupiter" ? "Jupiter" : "Raydium"}` : "Raydium pool"}</div>}
      {!live && <div className="muted sm" style={{ marginTop: 10 }}>Trading opens when $ELON launches. Numbers above use the planned ${fund.plannedSeedUsd ?? 500} starting pool.</div>}

      {pick && <WalletPicker onClose={() => setPick(false)} />}
    </section>
  );
}

export function WalletPicker({ onClose }: { onClose: () => void }) {
  const w = useWallet();
  useEffect(() => { if (w.address) onClose(); }, [w.address, onClose]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="wp-h" onClick={(e) => e.stopPropagation()}>
        <div className="ph"><h3 id="wp-h">Connect a wallet</h3><button type="button" className="x" aria-label="Close" onClick={onClose}>×</button></div>
        <div className="wallets">
          {walletOptions().map((o) => (
            <button key={o.id} type="button" onClick={() => connect(o.id)} disabled={w.connecting}>
              <span className={`wl wl-${o.id}`}>{o.name[0]}</span><b>{o.name}</b>
              <span className="muted sm">{o.installed ? "Detected" : "Install"}</span>
            </button>
          ))}
        </div>
        {w.error && <div className="note warn">{w.error}</div>}
        <p className="muted sm" style={{ marginTop: 12 }}>We never see your keys or recovery phrase. Every trade is signed in your own wallet.</p>
      </div>
    </div>
  );
}
