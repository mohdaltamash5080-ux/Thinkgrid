"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";

/** Milliseconds since the component appeared. Only for event handlers and effects. */
export function useStopwatch() {
  const start = useRef<number | null>(null);
  useEffect(() => {
    start.current ??= performance.now();
  }, []);
  return useCallback(() => (start.current === null ? 0 : performance.now() - start.current), []);
}

/** Counts down from `limitMs`, then calls `onExpire` once. Pass null to stop it. */
export function useTimeLimit(limitMs: number | null, onExpire: () => void) {
  const [leftMs, setLeftMs] = useState<number | null>(null);
  const expire = useEffectEvent(onExpire);
  useEffect(() => {
    if (limitMs === null) return;
    const end = performance.now() + limitMs;
    const timer = setInterval(() => {
      const left = Math.max(0, end - performance.now());
      setLeftMs(left);
      if (left === 0) {
        clearInterval(timer);
        expire();
      }
    }, 100);
    return () => clearInterval(timer);
  }, [limitMs]);
  return leftMs ?? limitMs ?? 0;
}

/** Listens for key presses anywhere on the page, leaving browser shortcuts alone. */
export function useKeys(handler: (key: string, event: KeyboardEvent) => void) {
  const handle = useEffectEvent(handler);
  useEffect(() => {
    const listen = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
      handle(event.key, event);
    };
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, []);
}
