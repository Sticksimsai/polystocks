import { useEffect, useRef, useState } from "react";
import {
  AreaSeries, CandlestickSeries, ColorType, CrosshairMode, HistogramSeries, LineSeries, createChart, createSeriesMarkers,
  type IChartApi, type ISeriesApi, type ISeriesMarkersPluginApi, type SeriesMarker, type SeriesType, type Time, type UTCTimestamp,
} from "lightweight-charts";
import type { Candle } from "./demo";

export type ChartMode = "candles" | "line" | "area";

interface Props {
  candles: Candle[];
  /** Unix seconds of AI buybacks to mark on the chart. */
  buybacks: number[];
  /** Unix seconds + side of treasury perp trades to mark. */
  trades?: { time: number; side: string }[];
  showMarkers: boolean;
  mode?: ChartMode;
  height?: number;
  /** Optional dashed line drawn over the price (e.g. backing per token). */
  overlay?: { time: number; value: number }[];
  overlayLabel?: string;
  /** Called with a function that pushes a live tick into the last candle. */
  onReady?: (tick: (price: number) => void) => void;
}

const fmt = (n: number) => (n >= 1 ? n.toFixed(2) : n >= 0.01 ? n.toFixed(5) : n.toPrecision(4));

export default function Chart({ candles, buybacks, trades = [], showMarkers, mode = "candles", height, onReady, overlay, overlayLabel = "Backing" }: Props) {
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
    const ref = candles[candles.length - 1]?.close ?? 1;
    const prec = ref >= 1 ? 2 : Math.min(12, Math.max(4, Math.ceil(-Math.log10(ref)) + 3));
    const pf = { type: "price" as const, precision: prec, minMove: 10 ** -prec };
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
    if (overlay?.length) {
      const o = c.addSeries(LineSeries, { color: "#5092CC", lineWidth: 2, lineStyle: 2, priceFormat: pf, title: overlayLabel, lastValueVisible: true, priceLineVisible: false, crosshairMarkerVisible: false });
      o.setData(overlay.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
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

    return () => { c.remove(); chart.current = null; series.current = null; markers.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candles, mode, overlay]);

  useEffect(() => {
    if (!markers.current || !candles.length) return;
    const step = candles.length > 1 ? candles[1]!.time - candles[0]!.time : 3600;
    const first = candles[0]!.time;
    const snap = (t: number) => first + Math.floor((t - first) / step) * step;
    const list: SeriesMarker<Time>[] = [];
    if (showMarkers) {
      for (const t of new Set(buybacks.map(snap).filter((t) => t >= first))) list.push({ time: t as UTCTimestamp, position: "belowBar", color: "#e5e5e0", shape: "circle", size: 0.5 });
      for (const x of trades) {
        const t = snap(x.time);
        if (t < first) continue;
        const long = x.side === "long";
        list.push(x.side === "close"
          ? { time: t as UTCTimestamp, position: "aboveBar", color: "#a1a1aa", shape: "square", size: 0.5 }
          : { time: t as UTCTimestamp, position: long ? "belowBar" : "aboveBar", color: long ? "#22c55e" : "#ef4444", shape: long ? "arrowUp" : "arrowDown", size: 0.9, text: long ? "Long" : "Short" });
      }
    }
    list.sort((a, b) => (a.time as number) - (b.time as number));
    markers.current.setMarkers(list);
  }, [buybacks, trades, showMarkers, candles, mode]);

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
      <div ref={el} className="chart" role="img" aria-label="Price chart with treasury trades and buyback markers" />
    </div>
  );
}
