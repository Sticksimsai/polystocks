import { useEffect, useState } from "react";
import { fetchSignals, fetchWire, type Signals, type Wire } from "./api";

export type Live<T> = { data: T | null; loading: boolean; failed: boolean };

/** Poll a loader every `ms`, keeping the last good result. */
function usePoll<T>(load: () => Promise<T | null>, ms: number, key: string): Live<T> {
  const [state, setState] = useState<Live<T>>({ data: null, loading: true, failed: false });
  useEffect(() => {
    let alive = true;
    setState({ data: null, loading: true, failed: false });
    const run = async () => {
      const d = await load();
      if (!alive) return;
      setState((s) => (d ? { data: d, loading: false, failed: false } : { data: s.data, loading: false, failed: !s.data }));
    };
    run();
    const t = setInterval(run, ms);
    return () => { alive = false; clearInterval(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ms]);
  return state;
}

export const useWire = () => usePoll<Wire>(fetchWire, 60_000, "wire");
export const useSignals = (id: string) => usePoll<Signals>(() => fetchSignals(id), 60_000, `sig:${id}`);
