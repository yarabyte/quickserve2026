import { useCallback, useEffect, useRef, useState } from "react";
import { searchPlaces, type PlaceHit } from "@/lib/api/places";

export const PLACE_SEARCH_DEBOUNCE_MS = 300;
export const PLACE_SEARCH_MIN_CHARS = 2;

export type PlaceSearch = {
  query: string;
  setQuery: (value: string) => void;
  hits: PlaceHit[];
  /** Une recherche est en cours pour le texte affiché. */
  loading: boolean;
  /** La dernière recherche a échoué (réseau, serveur) ; les résultats sont vides. */
  failed: boolean;
  reset: () => void;
};

/**
 * Recherche d'adresse en saisie. Une requête part 300 ms après la dernière
 * frappe, la précédente est annulée, et une réponse arrivée en retard ne
 * remplace jamais celle du texte actuel : l'ancien code lançait une requête
 * par lettre et affichait celle qui revenait en dernier.
 */
export function usePlaceSearch(
  search: typeof searchPlaces = searchPlaces
): PlaceSearch {
  const [query, setQueryState] = useState("");
  const [hits, setHits] = useState<PlaceHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abort = useRef<AbortController | null>(null);
  const latest = useRef(0);

  const cancel = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    abort.current?.abort();
    abort.current = null;
    latest.current += 1;
  }, []);

  useEffect(() => cancel, [cancel]);

  const setQuery = useCallback(
    (value: string) => {
      setQueryState(value);
      cancel();
      const text = value.trim();
      if (text.length < PLACE_SEARCH_MIN_CHARS) {
        setHits([]);
        setLoading(false);
        setFailed(false);
        return;
      }
      const ticket = latest.current;
      setLoading(true);
      timer.current = setTimeout(() => {
        const controller = new AbortController();
        abort.current = controller;
        search(text, controller.signal)
          .then((result) => {
            if (ticket !== latest.current) return;
            setHits(result);
            setFailed(false);
          })
          .catch(() => {
            if (ticket !== latest.current) return;
            setHits([]);
            setFailed(true);
          })
          .finally(() => {
            if (ticket === latest.current) setLoading(false);
          });
      }, PLACE_SEARCH_DEBOUNCE_MS);
    },
    [cancel, search]
  );

  const reset = useCallback(() => {
    cancel();
    setQueryState("");
    setHits([]);
    setLoading(false);
    setFailed(false);
  }, [cancel]);

  return { query, setQuery, hits, loading, failed, reset };
}
