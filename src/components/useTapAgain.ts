"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Arms a value for a short confirmation window ("Tap again"). A second arm
 * restarts the timer, and the pending timer is always cleared on unmount.
 */
export function useTapAgain<T>(delay = 3000) {
  const [armed, setArmed] = useState<T | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const disarm = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setArmed(null);
  }, []);

  const arm = useCallback(
    (value: T) => {
      if (timer.current) clearTimeout(timer.current);
      setArmed(value);
      timer.current = setTimeout(() => {
        timer.current = null;
        setArmed(null);
      }, delay);
    },
    [delay],
  );

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  return { armed, arm, disarm } as const;
}
