import { useMemo } from 'react';
import { useSettings } from './settings';

/** Synchronous SQLite read that re-runs after any data mutation (rev bump). */
export function useData<T>(fn: () => T, deps: unknown[] = []): { data: T | undefined; error: string | null; reload: () => void } {
  const rev = useSettings((s) => s.rev);
  const key = JSON.stringify(deps);
  const res = useMemo(() => {
    try {
      return { data: fn(), error: null };
    } catch (e) {
      console.warn(e);
      return { data: undefined, error: 'Could not read your data. Please try again.' };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rev, key]);
  return { ...res, reload: useSettings.getState().bump };
}
