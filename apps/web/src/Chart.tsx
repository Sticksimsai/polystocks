import { useEffect, useRef } from "react";
import {
  CandlestickSeries, ColorType, CrosshairMode, HistogramSeries, createChart, createSeriesMarkers,
  type IChartApi, type ISeriesApi, type ISeriesMarkersPluginApi, type SeriesMarker, type Time, type UTCTimestamp,
} from "lightweight-charts";
import type { Candle } from "./demo";

interface Props {
  candles: Candle[];
  /** Unix seconds of AI buybacks to mark on the chart. */
  buybacks: number[];
  showMarkers: boolean;
  /** Called with a function that pushes a live tick into the last candle. */
  onReady?: (tick: (price: number) => void) => void;
}

export default function Chart({ candles, buybacks, showMarkers, onReady }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const series = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const markers = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const last = useRef<Candle | null>(null);

  useEffect(() => {
    if (!el.current) return;
    const c = createChart(el.current, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: "#80877a", fontFamily: "Inter, sans-serif", fontSize: 11, attributionLogo: false },
      grid: { vertLines: { color: "rgba(222,240,200,0.04)" }, horzLines: { color: "rgba(222,240,200,0.06)" } },
      rightPriceScale: { borderColor: "rgba(222,240,200,0.12)" },
      timeScale: { borderColor: "rgba(222,240,200,0.12)", timeVisible: true, secondsVisible: false },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: "rgba(222,240,200,0.35)", labelBackgroundColor: "#3e6a2a" },
        horzLine: { color: "rgba(222,240,200,0.35)", labelBackgroundColor: "#3e6a2a" },
      },
    });
    const s = c.addSeries(CandlestickSeries, {
      upColor: "#9be36d", downColor: "#ff7a63", borderVisible: false,
      wickUpColor: "#9be36d", wickDownColor: "#ff7a63",
      priceFormat: { type: "price", precision: 5, minMove: 0.00001 },
      priceLineColor: "#c6f07a",
    });
    const v = c.addSeries(HistogramSeries, { priceScaleId: "vol", priceFormat: { type: "volume" }, lastValueVisible: false, priceLineVisible: false });
    c.priceScale("vol").applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    s.priceScale().applyOptions({ scaleMargins: { top: 0.08, bottom: 0.22 } });

    s.setData(candles.map((k) => ({ time: k.time as UTCTimestamp, open: k.open, high: k.high, low: k.low, close: k.close })));
    v.setData(candles.map((k) => ({ time: k.time as UTCTimestamp, value: k.volume, color: k.close >= k.open ? "rgba(155,227,109,0.22)" : "rgba(255,122,99,0.22)" })));
    c.timeScale().fitContent();

    chart.current = c;
    series.current = s;
    markers.current = createSeriesMarkers(s, []);
    last.current = candles[candles.length - 1] ? { ...candles[candles.length - 1]! } : null;

    onReady?.((p: number) => {
      const k = last.current;
      if (!k || !series.current) return;
      k.close = p;
      k.high = Math.max(k.high, p);
      k.low = Math.min(k.low, p);
      series.current.update({ time: k.time as UTCTimestamp, open: k.open, high: k.high, low: k.low, close: k.close });
    });

    return () => { c.remove(); chart.current = null; series.current = null; markers.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candles]);

  useEffect(() => {
    if (!markers.current || !candles.length) return;
    const step = candles.length > 1 ? candles[1]!.time - candles[0]!.time : 3600;
    const first = candles[0]!.time;
    const bucket = new Set(buybacks.map((t) => first + Math.floor((t - first) / step) * step).filter((t) => t >= first));
    const list: SeriesMarker<Time>[] = showMarkers
      ? [...bucket].sort((a, b) => a - b).map((t) => ({ time: t as UTCTimestamp, position: "belowBar", color: "#c6f07a", shape: "circle", size: 0.6 }))
      : [];
    markers.current.setMarkers(list);
  }, [buybacks, showMarkers, candles]);

  return <div ref={el} className="chart" role="img" aria-label="Price chart with AI buyback markers" />;
}
