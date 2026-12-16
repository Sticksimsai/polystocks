import { useEffect, useMemo, useRef, useState } from "react";
import {
  AreaSeries, CandlestickSeries, ColorType, CrosshairMode, HistogramSeries, LineSeries, createChart, createSeriesMarkers,
  type IChartApi, type ISeriesApi, type ISeriesMarkersPluginApi, type SeriesMarker, type SeriesType, type Time, type UTCTimestamp,
} from "lightweight-charts";
export interface Candle { time: number; open: number; high: number; low: number; close: number; volume: number }

export type ChartMode = "candles" | "line" | "area";

interface Props {
  candles: Candle[];
  /** Unix seconds of AI buybacks to mark on the chart. */
  buybacks: number[];
  /** Unix seconds + side of treasury perp trades to mark. */
  trades?: { time: number; side: string }[];
  /** News calls (bullish) and puts (bearish) to mark. */
  calls?: { time: number; call: "call" | "put" | "watch" | undefined }[];
  /** Backing per token, drawn as a dashed floor line. */
  floor?: number | null;
  /** Show the interactive legend under the chart (default true). */
  legend?: boolean;
  showMarkers: boolean;
  mode?: ChartMode;
  height?: number;
  /** Called with a function that pushes a live tick into the last candle. */
  onReady?: (tick: (price: number) => void) => void;
}

const fmt = (n: number) => (n < 1 ? n.toFixed(n < 0.01 ? 6 : 5) : n.toFixed(2));

/** Validated on the dark chart surface (dataviz validator: all checks pass). Each layer also has its own shape and label. */
export const LAYERS = {
  long:  { label: "HL long",  color: "#00a888", glyph: "up" },
  short: { label: "HL short", color: "#e5484d", glyph: "down" },
  call:  { label: "Call",     color: "#338ced", glyph: "square" },
  put:   { label: "Put",      color: "#c56dd8", glyph: "square" },
  bb:    { label: "Buyback",  color: "#d28e05", glyph: "circle" },
  floor: { label: "Backing floor", color: "#9c9c9c", glyph: "dash" },
} as const;
export type Layer = keyof typeof LAYERS;

export function Glyph({ k, size = 12 }: { k: Layer; size?: number }) {
  const c = LAYERS[k].color, g = LAYERS[k].glyph;
  return (
    <svg width={size} height={size} viewBox="0 0 12 12" aria-hidden="true">
      {g === "up" && <path d="M6 1.5L11 10H1z" fill={c} />}
      {g === "down" && <path d="M6 10.5L1 2h10z" fill={c} />}
      {g === "square" && <rect x="1.5" y="1.5" width="9" height="9" rx="2" fill={c} />}
      {g === "circle" && <circle cx="6" cy="6" r="4.5" fill={c} />}
      {g === "dash" && <path d="M0 6h3.2M4.4 6h3.2M8.8 6H12" stroke={c} strokeWidth="2" />}
    </svg>
  );
}

export default function Chart({ candles, buybacks, trades = [], calls = [], floor = null, legend: showLegend = true, showMarkers, mode = "candles", height, onReady }: Props) {
  const [hidden, setHidden] = useState<Set<Layer>>(() => new Set());
  const floorLine = useRef<ReturnType<ISeriesApi<SeriesType>["createPriceLine"]> | null>(null);
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const series = useRef<ISeriesApi<SeriesType> | null>(null);
  const markers = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const last = useRef<Candle | null>(null);
  const [legend, setLegend] = useState<Candle | null>(null);

  useEffect(() => {
    if (!el.current) return;
    const c = createChart(el.current, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: "#8a8a85", fontFamily: "Inter, sans-serif", fontSize: 11, attributionLogo: false },
      grid: { vertLines: { color: "rgba(255,255,255,0.035)" }, horzLines: { color: "rgba(255,255,255,0.035)" } },
      rightPriceScale: { borderColor: "#1f1f22" },
      timeScale: { borderColor: "#1f1f22", timeVisible: true, secondsVisible: false, rightOffset: 6 },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: "rgba(255,255,255,0.25)", labelBackgroundColor: "#2a2a2e", style: 3 },
        horzLine: { color: "rgba(255,255,255,0.25)", labelBackgroundColor: "#2a2a2e", style: 3 },
      },
    });
    const up = candles.length > 1 && candles[candles.length - 1]!.close >= candles[0]!.close;
    const lineColor = up ? "#22c55e" : "#ef4444";
    const pf = { type: "price" as const, precision: 6, minMove: 0.000001 };
    let s: ISeriesApi<SeriesType>;
    if (mode === "candles") {
      s = c.addSeries(CandlestickSeries, {
        upColor: "#22c55e", downColor: "#ef4444", borderVisible: false, wickUpColor: "#22c55e", wickDownColor: "#ef4444",
        priceFormat: pf, priceLineColor: "#6b6b66",
      });
      s.setData(candles.map((k) => ({ time: k.time as UTCTimestamp, open: k.open, high: k.high, low: k.low, close: k.close })));
    } else if (mode === "line") {
      s = c.addSeries(LineSeries, { color: lineColor, lineWidth: 2, priceFormat: pf, priceLineColor: "#6b6b66" });
      s.setData(candles.map((k) => ({ time: k.time as UTCTimestamp, value: k.close })));
    } else {
      s = c.addSeries(AreaSeries, { lineColor, topColor: up ? "rgba(34,197,94,.28)" : "rgba(239,68,68,.28)", bottomColor: "rgba(0,0,0,0)", lineWidth: 2, priceFormat: pf, priceLineColor: "#6b6b66" });
      s.setData(candles.map((k) => ({ time: k.time as UTCTimestamp, value: k.close })));
    }
    const v = c.addSeries(HistogramSeries, { priceScaleId: "vol", priceFormat: { type: "volume" }, lastValueVisible: false, priceLineVisible: false });
    c.priceScale("vol").applyOptions({ scaleMargins: { top: 0.84, bottom: 0 } });
    s.priceScale().applyOptions({ scaleMargins: { top: 0.1, bottom: 0.2 } });
    v.setData(candles.map((k) => ({ time: k.time as UTCTimestamp, value: k.volume, color: k.close >= k.open ? "rgba(34,197,94,0.22)" : "rgba(239,68,68,0.22)" })));
    c.timeScale().fitContent();

    const byTime = new Map(candles.map((k) => [k.time, k]));
    c.subscribeCrosshairMove((p) => {
      const t = p.time as number | undefined;
      setLegend(t != null ? byTime.get(t) ?? null : null);
    });

    chart.current = c;
    series.current = s;
    markers.current = createSeriesMarkers(s, []);
    last.current = candles[candles.length - 1] ? { ...candles[candles.length - 1]! } : null;

    onReady?.((price: number) => {
      const k = last.current;
      if (!k || !series.current) return;
      k.close = price;
      k.high = Math.max(k.high, price);
      k.low = Math.min(k.low, price);
      const time = k.time as UTCTimestamp;
      if (mode === "candles") (series.current as ISeriesApi<"Candlestick">).update({ time, open: k.open, high: k.high, low: k.low, close: k.close });
      else (series.current as ISeriesApi<"Line">).update({ time, value: k.close });
    });

    return () => { c.remove(); chart.current = null; series.current = null; markers.current = null; floorLine.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candles, mode]);

  const counts = useMemo(() => {
    if (!candles.length) return { long: 0, short: 0, call: 0, put: 0, bb: 0, floor: floor ? 1 : 0 } as Record<Layer, number>;
    const first = candles[0]!.time;
    return {
      long: trades.filter((x) => x.side === "long" && x.time >= first).length,
      short: trades.filter((x) => x.side === "short" && x.time >= first).length,
      call: calls.filter((x) => x.call === "call" && x.time >= first).length,
      put: calls.filter((x) => x.call === "put" && x.time >= first).length,
      bb: buybacks.filter((t) => t >= first).length,
      floor: floor ? 1 : 0,
    } as Record<Layer, number>;
  }, [candles, trades, calls, buybacks, floor]);

  useEffect(() => {
    if (!markers.current || !candles.length) return;
    const step = candles.length > 1 ? candles[1]!.time - candles[0]!.time : 3600;
    const first = candles[0]!.time;
    const snap = (t: number) => first + Math.floor((t - first) / step) * step;
    const on = (k: Layer) => showMarkers && !hidden.has(k);
    const list: SeriesMarker<Time>[] = [];
    if (on("bb")) {
      const bins = new Map<number, number>();
      for (const t of buybacks) { const s = snap(t); if (s >= first) bins.set(s, (bins.get(s) ?? 0) + 1); }
      for (const [t, n] of bins) list.push({ time: t as UTCTimestamp, position: "belowBar", color: LAYERS.bb.color, shape: "circle", size: 0.8, text: n > 1 ? `×${n}` : "" });
    }
    for (const x of trades) {
      const t = snap(x.time);
      if (t < first) continue;
      if (x.side === "close") { if (showMarkers && !hidden.has("long") && !hidden.has("short")) list.push({ time: t as UTCTimestamp, position: "aboveBar", color: "#77776f", shape: "square", size: 0.4 }); continue; }
      const long = x.side === "long";
      if (!on(long ? "long" : "short")) continue;
      list.push({ time: t as UTCTimestamp, position: long ? "belowBar" : "aboveBar", color: long ? LAYERS.long.color : LAYERS.short.color, shape: long ? "arrowUp" : "arrowDown", size: 1.3, text: long ? "LONG" : "SHORT" });
    }
    const cb = new Map<string, number>();
    for (const x of calls) {
      if (x.call !== "call" && x.call !== "put") continue;
      const t = snap(x.time);
      if (t < first || !on(x.call)) continue;
      const key = `${t}|${x.call}`;
      cb.set(key, (cb.get(key) ?? 0) + 1);
    }
    for (const [key, n] of cb) {
      const [t, k] = key.split("|") as [string, "call" | "put"];
      list.push({ time: Number(t) as UTCTimestamp, position: "aboveBar", color: LAYERS[k].color, shape: "square", size: 0.9, text: `${k === "call" ? "CALL" : "PUT"}${n > 1 ? ` ×${n}` : ""}` });
    }
    list.sort((a, b) => (a.time as number) - (b.time as number));
    markers.current.setMarkers(list);

    floorLine.current && series.current?.removePriceLine(floorLine.current);
    floorLine.current = null;
    if (floor && series.current && on("floor")) {
      floorLine.current = series.current.createPriceLine({ price: floor, color: LAYERS.floor.color, lineWidth: 2, lineStyle: 2, axisLabelVisible: true, title: "Backing" });
    }
  }, [buybacks, trades, calls, floor, showMarkers, candles, mode, hidden]);

  const toggle = (k: Layer) => setHidden((h) => { const n = new Set(h); n.has(k) ? n.delete(k) : n.add(k); return n; });
  const layers = (Object.keys(LAYERS) as Layer[]).filter((k) => k !== "floor" || floor);

  const k = legend ?? candles[candles.length - 1];
  const chg = k ? ((k.close - k.open) / k.open) * 100 : 0;
  return (
    <div className="chart-wrap" style={height ? { height } : undefined}>
      {k && (
        <div className="ohlc num" aria-hidden="true">
          <span>O <b className={chg >= 0 ? "up" : "down"}>{fmt(k.open)}</b></span>
          <span>H <b className={chg >= 0 ? "up" : "down"}>{fmt(k.high)}</b></span>
          <span>L <b className={chg >= 0 ? "up" : "down"}>{fmt(k.low)}</b></span>
          <span>C <b className={chg >= 0 ? "up" : "down"}>{fmt(k.close)}</b></span>
          <span className={chg >= 0 ? "up" : "down"}>{chg >= 0 ? "+" : ""}{chg.toFixed(2)}%</span>
          <span className="hide-sm">Vol <b>{Intl.NumberFormat("en-US", { notation: "compact" }).format(k.volume)}</b></span>
        </div>
      )}
      <div ref={el} className="chart" role="img" aria-label="Price chart with Hyperliquid longs and shorts, news calls and puts, buybacks and the backing floor" />
      {showLegend && showMarkers && (
        <div className="ckey" role="group" aria-label="Chart key: click to show or hide">
          {layers.map((k) => (
            <button key={k} type="button" className="ckey-i" aria-pressed={!hidden.has(k)} onClick={() => toggle(k)} style={{ ["--c" as string]: LAYERS[k].color }}>
              <Glyph k={k} /><span>{LAYERS[k].label}</span>{k !== "floor" && <b className="num">{counts[k]}</b>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
