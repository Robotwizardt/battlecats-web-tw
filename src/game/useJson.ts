import { useEffect, useState } from 'react';

export interface JsonState<T> {
  data: T | null;
  error: string | null;
}

const jsonCache = new Map<string, unknown>();
const inFlight = new Map<string, Promise<unknown>>();

function cachedState<T>(url: string): JsonState<T> {
  if (jsonCache.has(url)) {
    return { data: jsonCache.get(url) as T, error: null };
  }
  return { data: null, error: null };
}

export function fetchJsonCached<T>(url: string): Promise<T> {
  if (jsonCache.has(url)) {
    return Promise.resolve(jsonCache.get(url) as T);
  }

  const pending = inFlight.get(url);
  if (pending) {
    return pending as Promise<T>;
  }

  const request = fetch(url)
    .then((res) => {
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      return res.json() as Promise<T>;
    })
    .then((data) => {
      jsonCache.set(url, data);
      inFlight.delete(url);
      return data;
    })
    .catch((err: unknown) => {
      inFlight.delete(url);
      throw err;
    });

  inFlight.set(url, request);
  return request;
}

interface InternalJsonState<T> extends JsonState<T> {
  url: string;
}

export function useJson<T>(url: string): JsonState<T> {
  // Seed synchronously from the module cache so already-loaded screens render on
  // the very first frame with zero loading flash.
  const [state, setState] = useState<InternalJsonState<T>>(() => ({
    url,
    ...cachedState<T>(url),
  }));

  // Drop the previous URL's data immediately when the URL prop changes instead
  // of briefly rendering stale content.
  if (state.url !== url) {
    setState({ url, ...cachedState<T>(url) });
  }

  useEffect(() => {
    if (jsonCache.has(url)) return;

    let alive = true;
    fetchJsonCached<T>(url)
      .then((data) => {
        if (alive) setState({ url, data, error: null });
      })
      .catch((err: unknown) => {
        if (alive) {
          setState({
            url,
            data: null,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      });

    return () => {
      alive = false;
    };
  }, [url]);

  return { data: state.data, error: state.error };
}
