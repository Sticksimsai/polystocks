import { useEffect, useMemo, useRef, useState } from "react";
import type { Who, Wire } from "./api";
import { Avatar, pct, price } from "./ui";

/**
 * The hero's living explainer. A price line scrolls and climbs while the
 * things that move it are pinned to the moment they happen: news outlets,
 * Polymarket calls, Hyperliquid longs and shorts, closed profits and
 * buybacks. Underneath, a rail shows the money flowing:
 * fees → treasury → Hyperliquid → buyback → burn.
 */

type Kind = "news" | "poly" | "long" | "short" | "fees" | "profit" | "buyback";
interface Ev { id: number; kind: Kind; idx: number; above: boolean; eyebrow: string; title: string; tag?: { text: string; tone: "up" | "down" | "flat" } }

const SEQ: Kind[] = ["news", "poly", "long", "fees", "profit", "buyback", "news", "short", "fees", "news", "long", "profit", "buyback"];
const IMPULSE: Record<Kind, number> = { news: 0.012, poly: 0.007, long: 0.004, short: -0.006, fees: 0.002, profit: 0.009, buyback: 0.014 };
const SAMPLE_MS = 40;
const WINDOW = 300; // samples on screen (~12s)
const EVENT_MS = 2600;
const FLOW = ["Fees", "Treasury", "Hyperliquid", "Buyback", "Burn"];
const C = { long: "#00a888", short: "#e5484d", call: "#338ced", put: "#c56dd8", bb: "#d28e05", ink: "#0a0a0a" };
const FALLBACK_OUTLETS = ["Reuters", "Bloomberg", "CNBC", "Financial Times", "The Verge"];

export default function LiveLoop({ people, wire, livePrice }: { people: Who[]; wire: Wire | null; livePrice: number | null }) {
  const [who, setWho] = useState(0);
  const cur = people[who % Math.max(1, people.length)];
  const perp = cur?.id === "elon" ? "TSLA" : "BTC";
  const lpRef = useRef(livePrice);
  lpRef.current = livePrice;
  const reduce = useMemo(() => matchMedia("(prefers-reduced-motion: reduce)").matches, []);

  const chartRef = useRef<HTMLCanvasElement>(null);
  const flowRef = useRef<HTMLCanvasElement>(null);
  const labelRefs = useRef(new Map<number, HTMLDivElement>());
  const priceRef = useRef<HTMLSpanElement>(null);
  const changeRef = useRef<HTMLSpanElement>(null);
  const paused = useRef(false);
  const [events, setEvents] = useState<Ev[]>([]);
  const [activeNode, setActiveNode] = useState(-1);

  // Content for pins, from live data when we have it.
  const content = useMemo(() => {
    const news = wire?.news.filter((n) => n.person.id === cur?.id) ?? [];
    const pm = wire?.markets.find((m) => m.person.id === cur?.id);
    return { news, pm };
  }, [wire, cur?.id]);
  const contentRef = useRef(content);
  contentRef.current = content;

  useEffect(() => {
    if (!cur) return;
    const chart = chartRef.current!, flow = flowRef.current!;
    const cx = chart.getContext("2d")!, fx = flow.getContext("2d")!;
    let dpr = 1, cw = 0, ch = 0, fw = 0, fh = 0;
    const resize = () => {
      dpr = Math.min(2, devicePixelRatio || 1);
      const a = chart.getBoundingClientRect(), b = flow.getBoundingClientRect();
      cw = a.width; ch = a.height; fw = b.width; fh = b.height;
      chart.width = cw * dpr; chart.height = ch * dpr; flow.width = fw * dpr; flow.height = fh * dpr;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(chart); ro.observe(flow);

    // ---- simulation state ----
    const base = livePrice ?? 0.0005;
    let lv = Math.log(base * 0.9), impulse = 0, total = 0;
    const samples: number[] = [];
    const step = () => {
      impulse *= 0.93;
      lv += 0.00028 + (Math.random() - 0.5) * 0.0042 + impulse * 0.12;
      samples.push(lv);
      total++;
      if (samples.length > WINDOW + 40) samples.shift();
    };
    for (let i = 0; i < WINDOW; i++) step();
    const startOpen = Math.exp(samples[0]!);

    let evId = 0, seqI = 0, newsI = 0;
    let sLo = NaN, sHi = NaN; // eased y-range so the chart never jumps
    const born = performance.now(); // line draws in on load
    const ripples: { idx: number; t0: number; color: string }[] = [];
    const sparks: { x: number; y: number; vx: number; vy: number; life: number; c: string }[] = [];
    const toneOf = (e: Ev) => e.kind === "long" ? C.long : e.kind === "short" ? C.short : e.kind === "buyback" || e.kind === "profit" ? C.bb
      : e.kind === "news" ? (e.tag?.tone === "down" ? C.put : e.tag?.tone === "up" ? C.call : "#77776f") : e.kind === "poly" ? C.call : C.ink;
    let evs: Ev[] = [];
    const particles: { seg: number; t: number; speed: number; tone: string; r: number }[] = [];
    const nodePulse = FLOW.map(() => 0);

    const makeEvent = (kind: Kind): Ev => {
      const c = contentRef.current;
      const above = evId % 2 === 0;
      const id = ++evId;
      const idx = total - 1;
      const first = cur.name.split(" ")[0];
      switch (kind) {
        case "news": {
          const n = c.news[newsI++ % Math.max(1, c.news.length)];
          const call = n?.call ?? "call";
          return { id, kind, idx, above, eyebrow: n?.source ?? FALLBACK_OUTLETS[newsI % FALLBACK_OUTLETS.length]!, title: n?.title ?? `${cur.name} makes headlines`,
            tag: { text: call === "put" ? "PUT" : call === "call" ? "CALL" : "WATCH", tone: call === "put" ? "down" : call === "call" ? "up" : "flat" } };
        }
        case "poly": {
          const o = c.pm?.outcomes[0];
          const to = Math.round((o?.prob ?? 0.52) * 100), from = Math.max(1, to - 9);
          return { id, kind, idx, above, eyebrow: "Polymarket", title: c.pm?.question ?? `Markets on ${first} reprice`, tag: { text: `${from}% → ${to}%`, tone: "up" } };
        }
        case "long": return { id, kind, idx, above, eyebrow: "Hyperliquid", title: `Long ${perp}-PERP · 3x`, tag: { text: "LONG", tone: "up" } };
        case "short": return { id, kind, idx, above, eyebrow: "Hyperliquid", title: `Short ${perp}-PERP · hedge`, tag: { text: "SHORT", tone: "down" } };
        case "fees": return { id, kind, idx, above, eyebrow: "Trading fees", title: "60% of fees to the treasury", tag: { text: "+0.8 SOL", tone: "flat" } };
        case "profit": return { id, kind, idx, above, eyebrow: "Position closed", title: `${perp}-PERP profit locked`, tag: { text: "+$2,410", tone: "up" } };
        case "buyback": return { id, kind, idx, above, eyebrow: "Buyback", title: `4.8 SOL of $${cur.ticker} bought`, tag: { text: "BURNED", tone: "up" } };
      }
    };

    const flowFor: Record<Kind, number[]> = { fees: [0], news: [], poly: [], long: [1], short: [1], profit: [2], buyback: [3] };
    const fire = (kind: Kind) => {
      const e = makeEvent(kind);
      let imp = IMPULSE[kind];
      if (kind === "news" && e.tag?.tone === "down") imp = -0.008;
      impulse += imp;
      evs = [...evs, e];
      setEvents(evs);
      ripples.push({ idx: e.idx, t0: performance.now(), color: toneOf(e) });
      if (kind === "buyback") burst = 36;
      for (const seg of flowFor[kind]) {
        for (let i = 0; i < 6; i++) particles.push({ seg, t: -i * 0.06, speed: 0.012 + Math.random() * 0.004, tone: kind === "short" ? C.short : kind === "long" ? C.long : C.bb, r: 3.2 });
        nodePulse[seg + 1] = 1;
        setActiveNode(seg + 1);
      }
    };
    // Seed a few past pins so the chart is never empty.
    if (!reduce) {
      ["news", "poly", "long"].forEach((k, i) => {
        const e = makeEvent(k as Kind);
        e.idx = total - 1 - (3 - i) * 70;
        evs.push(e);
      });
      setEvents([...evs]);
    }

    let burst = 0;
    let last = performance.now(), acc = 0, evAcc = 0, feeAcc = 0, raf = 0;
    const frame = (now: number) => {
      const dt = Math.min(100, now - last);
      last = now;
      if (!paused.current && !reduce) {
        acc += dt; evAcc += dt; feeAcc += dt;
        while (acc >= SAMPLE_MS) { step(); acc -= SAMPLE_MS; }
        if (evAcc >= EVENT_MS) { evAcc = 0; fire(SEQ[seqI++ % SEQ.length]!); }
        if (feeAcc > 420) { feeAcc = 0; particles.push({ seg: 0, t: 0, speed: 0.008 + Math.random() * 0.004, tone: "#0a0a0a", r: 2.2 }); }
      }
      const frac = paused.current || reduce ? 0 : acc / SAMPLE_MS;

      // ---------- chart ----------
      cx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cx.clearRect(0, 0, cw, ch);
      const vis = samples.slice(-WINDOW);
      const firstIdx = total - vis.length;
      let tlo = Infinity, thi = -Infinity;
      for (const v of vis) { if (v < tlo) tlo = v; if (v > thi) thi = v; }
      if (Number.isNaN(sLo)) { sLo = tlo; sHi = thi; }
      const k = 1 - Math.pow(0.0025, dt / 1000);
      sLo += (tlo - sLo) * k; sHi += (thi - sHi) * k;
      const lo = Math.min(sLo, tlo), hi = Math.max(sHi, thi);
      const reveal = reduce ? 1 : Math.min(1, (now - born) / 1400);
      const ease = 1 - Math.pow(1 - reveal, 3);
      const pad = (hi - lo) * 0.28 + 1e-6;
      const top = 54, bottom = ch - 26;
      const X = (i: number) => ((i - firstIdx - frac) / (WINDOW - 1)) * (cw - 96);
      const Y = (v: number) => bottom - ((v - (lo - pad)) / (hi - lo + pad * 2)) * (bottom - top);

      // grid
      cx.strokeStyle = "rgba(10,10,10,.07)"; cx.lineWidth = 1; cx.setLineDash([3, 6]);
      for (let g = 1; g <= 3; g++) { const y = top + ((bottom - top) * g) / 4; cx.beginPath(); cx.moveTo(0, y); cx.lineTo(cw, y); cx.stroke(); }
      cx.setLineDash([]);

      // area + line (smooth)
      const pts = vis.map((v, i) => [X(firstIdx + i), Y(v)] as const);
      const path = () => {
        cx.beginPath();
        cx.moveTo(pts[0]![0], pts[0]![1]);
        for (let i = 1; i < pts.length - 1; i++) {
          const [x0, y0] = pts[i]!, [x1, y1] = pts[i + 1]!;
          cx.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
        }
        const l = pts[pts.length - 1]!;
        cx.lineTo(l[0], l[1]);
      };
      cx.save();
      cx.beginPath(); cx.rect(0, 0, (cw - 96) * ease + 2, ch); cx.clip();
      path(); cx.lineTo(pts[pts.length - 1]![0], ch); cx.lineTo(pts[0]![0], ch); cx.closePath();
      const grd = cx.createLinearGradient(0, top, 0, ch);
      grd.addColorStop(0, "rgba(34,197,94,.22)"); grd.addColorStop(1, "rgba(34,197,94,0)");
      cx.fillStyle = grd; cx.fill();
      const lg = cx.createLinearGradient(0, 0, cw, 0);
      lg.addColorStop(0, "rgba(10,10,10,.25)"); lg.addColorStop(0.55, "#0a0a0a"); lg.addColorStop(1, "#0a0a0a");
      path(); cx.strokeStyle = lg; cx.lineWidth = 2.6; cx.lineJoin = "round"; cx.lineCap = "round"; cx.stroke();
      cx.restore();

      // head
      const realHead = pts[pts.length - 1]!;
      const hi2 = Math.max(0, Math.min(pts.length - 1, Math.round((pts.length - 1) * ease)));
      const head = pts[hi2] ?? realHead;
      const pulse = (now / 900) % 1;
      cx.beginPath(); cx.arc(head[0], head[1], 5 + pulse * 14, 0, Math.PI * 2); cx.fillStyle = `rgba(34,197,94,${0.28 * (1 - pulse)})`; cx.fill();
      cx.beginPath(); cx.arc(head[0], head[1], 5, 0, Math.PI * 2); cx.fillStyle = "#22c55e"; cx.fill();
      cx.lineWidth = 2; cx.strokeStyle = "#fff"; cx.stroke();
      // dashed price line to a live tag on the right
      cx.setLineDash([2, 4]); cx.strokeStyle = "rgba(10,10,10,.35)"; cx.lineWidth = 1;
      cx.beginPath(); cx.moveTo(head[0] + 10, head[1]); cx.lineTo(cw - 84, head[1]); cx.stroke(); cx.setLineDash([]);
      const tagTxt = lpRef.current != null ? price(lpRef.current) : "$ELON";
      cx.font = "600 11.5px Inter, sans-serif";
      const tw = cx.measureText(tagTxt).width + 16;
      cx.fillStyle = "#0a0a0a"; cx.beginPath(); cx.roundRect(cw - tw - 4, head[1] - 11, tw, 22, 6); cx.fill();
      cx.fillStyle = "#fff"; cx.textBaseline = "middle"; cx.fillText(tagTxt, cw - tw + 4, head[1] + 0.5);
      // buyback burn sparks
      if (burst > 0 && !paused.current) {
        for (let b = 0; b < 3 && burst > 0; b++, burst--) sparks.push({ x: head[0], y: head[1], vx: -0.6 - Math.random() * 1.4, vy: -1.2 - Math.random() * 1.8, life: 1, c: Math.random() < 0.6 ? C.bb : "#f2a600" });
      }
      for (let q = sparks.length - 1; q >= 0; q--) {
        const sp = sparks[q]!;
        sp.x += sp.vx * (dt / 16); sp.y += sp.vy * (dt / 16); sp.vy += 0.05 * (dt / 16); sp.life -= dt / 900;
        if (sp.life <= 0) { sparks.splice(q, 1); continue; }
        cx.globalAlpha = sp.life; cx.fillStyle = sp.c;
        cx.beginPath(); cx.arc(sp.x, sp.y, 1.5 + sp.life * 2, 0, Math.PI * 2); cx.fill();
      }
      cx.globalAlpha = 1;
      // price tag at head
      const px = Math.exp(vis[vis.length - 1]!);
      if (priceRef.current) priceRef.current.textContent = lpRef.current != null ? price(lpRef.current) : "Illustration";
      if (changeRef.current && lpRef.current == null) changeRef.current.style.display = "none";
      else if (changeRef.current) {
        const chg = (px / startOpen - 1) * 100;
        changeRef.current.textContent = pct(chg);
        changeRef.current.className = `loop-chg ${chg >= 0 ? "up" : "down"}`;
      }

      // event pins + leader lines, labels positioned via refs
      const keep: Ev[] = [];
      for (const e of evs) {
        const i = e.idx - firstIdx;
        if (i < -30) continue;
        keep.push(e);
        const v = vis[Math.max(0, Math.min(vis.length - 1, i))]!;
        const x = X(e.idx), y = Y(v);
        const far = e.id % 4 >= 2;
        const ly = e.above ? Math.max(8, y - (far ? 150 : 96)) : Math.min(ch - 74, y + (far ? 104 : 52));
        if (x > (cw - 96) * ease + 4) continue;
        const tone = toneOf(e);
        const vis01 = Math.max(0, Math.min(1, (x - cw * 0.42) / 90));
        if (vis01 > 0) {
          const g = cx.createLinearGradient(x, y, x, e.above ? ly + 46 : ly);
          g.addColorStop(0, tone); g.addColorStop(1, "rgba(10,10,10,.12)");
          cx.globalAlpha = vis01; cx.strokeStyle = g; cx.lineWidth = 1.5;
          cx.beginPath(); cx.moveTo(x, y); cx.lineTo(x, e.above ? ly + 46 : ly); cx.stroke();
          cx.globalAlpha = 1;
        }
        for (const r of ripples) if (r.idx === e.idx) {
          const t = (now - r.t0) / 1100;
          if (t < 1) { cx.beginPath(); cx.arc(x, y, 6 + t * 22, 0, Math.PI * 2); cx.strokeStyle = tone; cx.globalAlpha = 1 - t; cx.lineWidth = 2; cx.stroke(); cx.globalAlpha = 1; }
        }
        cx.fillStyle = tone; cx.strokeStyle = "#fff"; cx.lineWidth = 2;
        cx.beginPath();
        if (e.kind === "long") { cx.moveTo(x, y - 7); cx.lineTo(x + 7, y + 5); cx.lineTo(x - 7, y + 5); cx.closePath(); }
        else if (e.kind === "short") { cx.moveTo(x, y + 7); cx.lineTo(x + 7, y - 5); cx.lineTo(x - 7, y - 5); cx.closePath(); }
        else if (e.kind === "news" || e.kind === "poly") cx.roundRect(x - 6, y - 6, 12, 12, 3);
        else cx.arc(x, y, 6.5, 0, Math.PI * 2);
        cx.fill(); cx.stroke();
        const el = labelRefs.current.get(e.id);
        if (el) {
          const w = el.offsetWidth;
          const lx = Math.max(4, Math.min(cw - 100 - w, x - 18));
          el.style.transform = `translate(${lx}px, ${ly}px)`;
          // Only the newest pins keep their label; older ones fade back to a dot.
          el.style.opacity = String(Math.max(0, Math.min(1, (x - cw * 0.42) / 90)) * (x > (cw - 96) * ease + 4 ? 0 : 1));
          el.style.setProperty("--tone", tone);
        }
      }
      if (keep.length !== evs.length) { evs = keep; setEvents(keep); }
      for (let r = ripples.length - 1; r >= 0; r--) if (now - ripples[r]!.t0 > 1200) ripples.splice(r, 1);

      // ---------- flow rail ----------
      fx.setTransform(dpr, 0, 0, dpr, 0, 0);
      fx.clearRect(0, 0, fw, fh);
      const ny = 22, nx = (k: number) => 20 + (k * (fw - 40)) / (FLOW.length - 1);
      fx.strokeStyle = "rgba(10,10,10,.16)"; fx.lineWidth = 2;
      fx.beginPath(); fx.moveTo(nx(0), ny); fx.lineTo(nx(FLOW.length - 1), ny); fx.stroke();
      for (let k = particles.length - 1; k >= 0; k--) {
        const q = particles[k]!;
        if (!paused.current) q.t += q.speed * (dt / 16);
        if (q.t >= 1) {
          nodePulse[q.seg + 1] = Math.max(nodePulse[q.seg + 1]!, 0.6);
          if (q.seg < FLOW.length - 2 && q.tone !== "#0a0a0a" && q.seg >= 2) { q.seg++; q.t = 0; continue; }
          particles.splice(k, 1); continue;
        }
        if (q.t < 0) continue;
        const x = nx(q.seg) + (nx(q.seg + 1) - nx(q.seg)) * q.t;
        fx.beginPath(); fx.arc(x, ny, q.r, 0, Math.PI * 2); fx.fillStyle = q.tone; fx.fill();
      }
      FLOW.forEach((_, k) => {
        nodePulse[k] = Math.max(0, nodePulse[k]! - dt / 900);
        const pz = nodePulse[k]!;
        if (pz > 0) { fx.beginPath(); fx.arc(nx(k), ny, 9 + pz * 10, 0, Math.PI * 2); fx.fillStyle = `rgba(210,142,5,${0.28 * pz})`; fx.fill(); }
        fx.beginPath(); fx.arc(nx(k), ny, 8, 0, Math.PI * 2);
        fx.fillStyle = k === FLOW.length - 1 ? "#0a0a0a" : "#fff"; fx.fill();
        fx.lineWidth = 2; fx.strokeStyle = pz > 0.05 ? C.bb : "#0a0a0a"; fx.stroke();
      });

      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur?.id, reduce]);

  // Rotate people every ~25s.
  useEffect(() => {
    if (people.length < 2 || reduce) return;
    const t = setInterval(() => { if (!paused.current) setWho((w) => (w + 1) % people.length); }, 25_000);
    return () => clearInterval(t);
  }, [people.length, reduce]);

  if (!cur) return <div className="loop" />;

  return (
    <div className="loop" onMouseEnter={() => (paused.current = true)} onMouseLeave={() => (paused.current = false)} aria-label={`Live explainer: how ${cur.name}'s treasury trades attention`}>
      <div className="loop-head">
        <Avatar id={cur.id} name={cur.name} size={38} />
        <div style={{ lineHeight: 1.15 }}>
          <div style={{ fontWeight: 600 }}>${cur.ticker}</div>
          <div className="loop-sub">{cur.name}</div>
        </div>
        <div className="loop-price"><span ref={priceRef} className={`num${livePrice == null ? " illus" : ""}`}>{livePrice != null ? price(livePrice) : "Illustration"}</span><span ref={changeRef} className="loop-chg up">+0.0%</span></div>
        <span className="grow" />
        {people.length > 1 ? (
          <div className="loop-switch" role="tablist" aria-label="Choose a person">
            {people.map((r, i) => <button key={r.id} role="tab" aria-selected={i === who} onClick={() => setWho(i)}>${r.ticker}</button>)}
          </div>
        ) : <span className="loop-illus">{livePrice != null ? "Live price · illustrated loop" : "How the loop works"}</span>}
      </div>

      <div className="loop-chart">
        <canvas ref={chartRef} aria-hidden="true" />
        {events.map((e) => (
          <div key={`${cur.id}-${e.id}`} className={`pin pin-${e.kind}`} ref={(el) => { if (el) labelRefs.current.set(e.id, el); else labelRefs.current.delete(e.id); }}>
            <div className="pin-eyebrow">{e.eyebrow}</div>
            <div className="pin-title">{e.title}</div>
            {e.tag && <span className={`pin-tag ${e.tag.tone}`}>{e.tag.text}</span>}
          </div>
        ))}
      </div>

      <div className="loop-flow">
        <canvas ref={flowRef} aria-hidden="true" />
        <div className="loop-flow-labels">
          {FLOW.map((f, i) => <span key={f} className={activeNode === i ? "on" : undefined}>{f}</span>)}
        </div>
      </div>
      <div className="loop-note">Illustration of the loop · headlines and odds are live · hover to pause</div>
    </div>
  );
}
