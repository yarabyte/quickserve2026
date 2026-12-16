import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import type { PlaceHit } from "@/lib/api/places";
import {
  PLACE_SEARCH_DEBOUNCE_MS,
  usePlaceSearch,
  type PlaceSearch,
} from "@/lib/api/usePlaceSearch";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Search = (q: string, signal?: AbortSignal) => Promise<PlaceHit[]>;

function Harness({ search, out }: { search: Search; out: { v: PlaceSearch | null } }) {
  out.v = usePlaceSearch(search);
  return null;
}

const hit = (label: string): PlaceHit => ({ label, lat: 3.87, lng: 11.51 });

describe("usePlaceSearch", () => {
  let renderer: ReactTestRenderer;
  const out: { v: PlaceSearch | null } = { v: null };

  const mount = (search: Search) => {
    act(() => {
      renderer = create(<Harness search={search} out={out} />);
    });
  };
  const type = (text: string) => act(() => out.v!.setQuery(text));
  const wait = async (ms: number) => {
    await act(async () => {
      jest.advanceTimersByTime(ms);
    });
  };

  beforeEach(() => {
    jest.useFakeTimers();
    out.v = null;
  });
  afterEach(() => {
    act(() => renderer?.unmount());
    jest.useRealTimers();
  });

  it("n'appelle pas le serveur sous 2 lettres", async () => {
    const search = jest.fn<ReturnType<Search>, Parameters<Search>>().mockResolvedValue([]);
    mount(search);
    type("b");
    await wait(PLACE_SEARCH_DEBOUNCE_MS * 2);
    expect(search).not.toHaveBeenCalled();
    expect(out.v!.loading).toBe(false);
  });

  it("attend la fin de la frappe : une seule requête pour « bastos »", async () => {
    const search = jest.fn<ReturnType<Search>, Parameters<Search>>().mockResolvedValue([hit("Bastos")]);
    mount(search);
    for (const text of ["ba", "bas", "bast", "basto", "bastos"]) {
      type(text);
      await wait(100);
    }
    expect(search).not.toHaveBeenCalled();
    expect(out.v!.loading).toBe(true);
    await wait(PLACE_SEARCH_DEBOUNCE_MS);
    expect(search).toHaveBeenCalledTimes(1);
    expect(search.mock.calls[0][0]).toBe("bastos");
    expect(out.v!.hits).toEqual([hit("Bastos")]);
    expect(out.v!.loading).toBe(false);
  });

  it("n'affiche jamais la réponse en retard d'une ancienne frappe", async () => {
    let resolveOld!: (h: PlaceHit[]) => void;
    const search = jest
      .fn<ReturnType<Search>, Parameters<Search>>()
      .mockImplementationOnce(() => new Promise((resolve) => (resolveOld = resolve)))
      .mockResolvedValueOnce([hit("Bastos Nouveau")]);
    mount(search);
    type("bast");
    await wait(PLACE_SEARCH_DEBOUNCE_MS);
    type("bastos");
    await wait(PLACE_SEARCH_DEBOUNCE_MS);
    expect(out.v!.hits).toEqual([hit("Bastos Nouveau")]);
    await act(async () => resolveOld([hit("Bastos Ancien")]));
    expect(out.v!.hits).toEqual([hit("Bastos Nouveau")]);
  });

  it("annule la requête précédente", async () => {
    const signals: AbortSignal[] = [];
    const search: Search = (_q, signal) => {
      if (signal) signals.push(signal);
      return new Promise(() => undefined);
    };
    mount(search);
    type("bast");
    await wait(PLACE_SEARCH_DEBOUNCE_MS);
    type("bastos");
    expect(signals[0].aborted).toBe(true);
  });

  it("signale l'échec au lieu d'afficher « aucun résultat »", async () => {
    const search = jest.fn<ReturnType<Search>, Parameters<Search>>().mockRejectedValue(new Error("réseau"));
    mount(search);
    type("bastos");
    await wait(PLACE_SEARCH_DEBOUNCE_MS);
    expect(out.v!.failed).toBe(true);
    expect(out.v!.hits).toEqual([]);
    expect(out.v!.loading).toBe(false);
  });

  it("repart de zéro après reset et vide les résultats en effaçant le texte", async () => {
    const search = jest.fn<ReturnType<Search>, Parameters<Search>>().mockResolvedValue([hit("Bastos")]);
    mount(search);
    type("bastos");
    await wait(PLACE_SEARCH_DEBOUNCE_MS);
    expect(out.v!.hits).toHaveLength(1);
    type("");
    expect(out.v!.hits).toEqual([]);
    type("bastos");
    await wait(PLACE_SEARCH_DEBOUNCE_MS);
    act(() => out.v!.reset());
    expect(out.v!.query).toBe("");
    expect(out.v!.hits).toEqual([]);
  });

  it("ne met rien à jour après le démontage", async () => {
    const search = jest.fn<ReturnType<Search>, Parameters<Search>>().mockResolvedValue([hit("Bastos")]);
    mount(search);
    type("bastos");
    act(() => renderer.unmount());
    await wait(PLACE_SEARCH_DEBOUNCE_MS * 2);
    expect(search).not.toHaveBeenCalled();
  });
});
