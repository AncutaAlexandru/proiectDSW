import { useEffect, useMemo, useRef, useState } from "react";

export function useDebounce(value, delayMs = 500) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(t);
  }, [value, delayMs]);
  return debounced;
}

export function useLocalStorageState(key, initialValue) {
  const [state, setState] = useState(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : initialValue;
    } catch {
      return initialValue;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(state));
    } catch {}
  }, [key, state]);

  return [state, setState];
}

export function useClientRateGuard({ maxRequests = 8, windowMs = 60_000, minIntervalMs = 800 }) {
  const timestampsRef = useRef([]);
  const lastRef = useRef(0);

  return useMemo(() => {
    return function canRequest() {
      const now = Date.now();

      if (now - lastRef.current < minIntervalMs) {
        return { ok: false, reason: "Too many requests too quickly. Please slow down." };
      }

      timestampsRef.current = timestampsRef.current.filter((t) => now - t < windowMs);

      if (timestampsRef.current.length >= maxRequests) {
        return { ok: false, reason: "Rate limit reached. Please wait a moment and try again." };
      }

      timestampsRef.current.push(now);
      lastRef.current = now;
      return { ok: true };
    };
  }, [maxRequests, windowMs, minIntervalMs]);
}