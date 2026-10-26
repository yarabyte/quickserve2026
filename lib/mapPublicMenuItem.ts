import type { PublicMenuItem } from "@/lib/api/restaurants";
import type { Dish, MenuCategory } from "@/data/mock";

function asCategory(raw?: string): MenuCategory {
  const value = (raw || "Populaire").trim();
  const allowed: MenuCategory[] = [
    "Populaire",
    "Brochettes",
    "Burgers",
    "Accomp.",
    "Boissons",
  ];
  if ((allowed as string[]).includes(value)) return value as MenuCategory;
  return "Populaire";
}

function mapOptions(options?: PublicMenuItem["options"]): Dish["optionGroups"] {
  if (!options?.length) return undefined;
  const groups = new Map<string, NonNullable<Dish["optionGroups"]>[number]>();
  for (const option of options) {
    if (option.available === false || !option.name) continue;
    const key = option.group?.trim() || "Options";
    const group = groups.get(key) ?? {
      id: key,
      label: key,
      required: false,
      choices: [],
    };
    group.required = group.required || !!option.required;
    const extra =
      option.price_delta && option.price_delta > 0
        ? ` (+${option.price_delta})`
        : "";
    group.choices.push({ label: `${option.name}${extra}` });
    groups.set(key, group);
  }
  const mapped = [...groups.values()].filter((group) => group.choices.length > 0);
  return mapped.length ? mapped : undefined;
}

export function mapPublicMenuItem(
  item: PublicMenuItem,
  restaurantId: string
): Dish {
  return {
    id: item.id,
    restaurantId,
    name: item.name,
    description: item.description || "",
    price: item.price,
    image: item.image_urls?.[0] || "",
    categories: [asCategory(item.category)],
    likeCount: item.like_count,
    optionGroups: mapOptions(item.options),
  };
}
