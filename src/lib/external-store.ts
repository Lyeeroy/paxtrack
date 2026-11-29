import { useSyncExternalStore } from "react";

/**
 * Subscribe to a module-level store without repeating the `useSyncExternalStore`
 * wiring in every module. Pass a stable server snapshot (a module constant) so
 * hydration never sees a different value on the client.
 */
export function useExternalStore<T>(
  subscribe: (cb: () => void) => () => void,
  getSnapshot: () => T,
  getServerSnapshot: () => T,
): T {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
