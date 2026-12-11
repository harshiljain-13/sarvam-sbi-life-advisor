"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, errorText } from "./api";

// Fetch a staff API path, optionally re-polling. Returns data, error, loading and a reload function.
export function useApi<T>(path: string | null, opts: { poll?: number } = {}) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);

  const load = useCallback(async () => {
    if (!path) return;
    const my = ++seq.current;
    try {
      const d = await api<T>(path);
      if (my === seq.current) {
        setData(d);
        setError(null);
      }
    } catch (e) {
      if (my === seq.current) setError(errorText(e));
    } finally {
      if (my === seq.current) setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    // Loading state flips when the path changes; the fetch itself is the side effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    load();
    if (!opts.poll) return;
    const t = setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, opts.poll);
    return () => clearInterval(t);
  }, [load, opts.poll]);

  return { data, error, loading, reload: load, setData };
}
