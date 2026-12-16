import { useCallback, useEffect, useRef, useState } from "react";
import { classifyManageError } from "@/components/restaurant/manageHelpers";
import { createIntentStore } from "@/lib/api/intent";

export type PanelStatus = "loading" | "ready" | "error" | "forbidden" | "unavailable";

type State<T> = { status: PanelStatus; data: T | null; message: string };

/**
 * Charge une ressource au montage et à chaque changement de `load`
 * (qui doit être stable : `useCallback`). Une réponse périmée, ou arrivée après
 * le démontage, est ignorée. Les données déjà affichées restent visibles si un
 * rechargement échoue.
 */
export function usePanelData<T>(load: () => Promise<T>, opts: { ownerOnly?: boolean } = {}) {
  const { ownerOnly } = opts;
  const [state, setState] = useState<State<T>>({ status: "loading", data: null, message: "" });
  const sequence = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++sequence.current;
    setState((s) => ({ ...s, status: "loading", message: "" }));
    try {
      const data = await load();
      if (mine !== sequence.current) return;
      setState({ status: "ready", data, message: "" });
    } catch (err) {
      if (mine !== sequence.current) return;
      const { kind, message } = classifyManageError(err, { read: true, ownerOnly });
      const status: PanelStatus =
        kind === "forbidden" ? "forbidden" : kind === "unavailable" ? "unavailable" : "error";
      setState((s) => ({ status, data: status === "error" ? s.data : null, message }));
    }
  }, [load, ownerOnly]);

  useEffect(() => {
    void reload();
    return () => {
      sequence.current++;
    };
  }, [reload]);

  const setData = useCallback((next: T | null | ((prev: T | null) => T | null)) => {
    setState((s) => ({
      ...s,
      data: typeof next === "function" ? (next as (prev: T | null) => T | null)(s.data) : next,
    }));
  }, []);

  return { ...state, reload, setData };
}

/**
 * Une seule action à la fois par panneau : le second appui pendant un envoi est
 * ignoré tout de suite (le drapeau est un `ref`, pas besoin d'attendre le rendu
 * qui désactive le bouton).
 */
export function useBusy() {
  const [busy, setBusy] = useState<string | null>(null);
  const current = useRef<string | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const run = useCallback(async (key: string, task: () => Promise<void>) => {
    if (current.current) return;
    current.current = key;
    setBusy(key);
    try {
      await task();
    } finally {
      current.current = null;
      if (mounted.current) setBusy(null);
    }
  }, []);

  return { busy, run };
}

/** Une mémoire d'intentions par panneau : clé d'idempotence stable entre deux essais. */
export function useIntents() {
  return useState(() => createIntentStore())[0];
}
