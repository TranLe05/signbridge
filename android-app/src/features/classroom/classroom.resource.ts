import { useEffect, useRef, useState } from "react";
import type { R04Client } from "./classroom.api";
import { useApp } from "./classroom.app-context";

export type Resource<T> = { data?: T; error?: unknown; loading: boolean; retry: () => void };

export function useResource<T>(
    load: (api: R04Client) => Promise<T>,
    key = "",
    stableApi?: R04Client,
): Resource<T> {
  const { api } = useApp();
  const client = stableApi ?? api;
  const latest = useRef(load);
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{
    key: string;
    version: number;
    api: R04Client;
    data?: T;
    error?: unknown;
  }>();

  useEffect(() => {
    latest.current = load;
  }, [load]);

  useEffect(() => {
    let active = true;
    const source = { key, version, api: client };
    void latest.current(client).then(
        (data) => {
          if (active) setResult({ ...source, data });
        },
        (error) => {
          if (active) setResult({ ...source, error });
        },
    );
    return () => {
      active = false;
    };
  }, [client, key, version]);

  const current =
      result?.api === client && result.key === key && result.version === version ? result : undefined;
  return {
    data: current?.data,
    error: current?.error,
    loading: !current,
    retry: () => setVersion((v) => v + 1),
  };
}
