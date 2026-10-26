import { useEffect, useState } from "react";
import { getRestaurantMenu } from "@/lib/api/restaurants";

type MenuSnap = { cover: string; dishes: string[] };

const cache = new Map<string, MenuSnap>();
const inflight = new Map<string, Promise<MenuSnap>>();

function firstMenuImage(
  items: { image_urls?: string[] }[] | undefined
): string {
  for (const item of items ?? []) {
    const url = item.image_urls?.find((value) => value.trim().length > 0);
    if (url) return url;
  }
  return "";
}

function loadMenu(id: string): Promise<MenuSnap> {
  const cached = cache.get(id);
  if (cached) return Promise.resolve(cached);
  const pending = inflight.get(id);
  if (pending) return pending;
  const job = getRestaurantMenu(id)
    .then((page) => {
      const snap: MenuSnap = {
        cover: firstMenuImage(page.items),
        dishes: (page.items ?? [])
          .map((item) => item.name?.trim() || "")
          .filter((name) => name.length > 0),
      };
      cache.set(id, snap);
      return snap;
    })
    .catch(() => {
      const empty: MenuSnap = { cover: "", dishes: [] };
      cache.set(id, empty);
      return empty;
    })
    .finally(() => {
      inflight.delete(id);
    });
  inflight.set(id, job);
  return job;
}

async function loadMenus(ids: string[], limit = 4) {
  const missing = [...new Set(ids)].filter((id) => !cache.has(id));
  let cursor = 0;
  async function worker() {
    while (cursor < missing.length) {
      const id = missing[cursor];
      cursor += 1;
      if (id) await loadMenu(id);
    }
  }
  if (missing.length > 0) {
    await Promise.all(
      Array.from({ length: Math.min(limit, missing.length) }, () => worker())
    );
  }
  const menus: Record<string, MenuSnap> = {};
  for (const id of ids) {
    const snap = cache.get(id);
    if (snap) menus[id] = snap;
  }
  return menus;
}

/** Menu photos and dish names. Discovery itself has neither. */
export function useRestaurantMenus(ids: string[]) {
  const key = ids.join("\n");
  const [menus, setMenus] = useState<Record<string, MenuSnap>>({});

  useEffect(() => {
    const list = key ? key.split("\n") : [];
    if (!list.length) return;
    let cancelled = false;
    void loadMenus(list).then((next) => {
      if (!cancelled) setMenus(next);
    });
    return () => {
      cancelled = true;
    };
  }, [key]);

  const pending = ids.some((id) => menus[id] == null);
  return { menus, pending };
}

/** First dish photo for each restaurant. */
export function useRestaurantCovers(ids: string[]) {
  const { menus } = useRestaurantMenus(ids);
  const covers: Record<string, string> = {};
  for (const [id, snap] of Object.entries(menus)) {
    if (snap.cover) covers[id] = snap.cover;
  }
  return covers;
}
