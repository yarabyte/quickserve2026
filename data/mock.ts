export type CategoryFilter = "Tout" | "Burgers" | "Tacos" | "Sushi" | "Africain";

export type Restaurant = {
  id: string;
  name: string;
  image: string;
  rating: number;
  ratingCountLabel: string;
  cuisine: string;
  priceLevel: "XAF" | "XAF+" | "XAF++";
  tags: CategoryFilter[];
  etaMin: number;
  etaMax: number;
  deliveryFee: number;
  deliveryFeeLabel: string;
  minOrder: number;
  distanceKm?: number;
  promoBadge?: string;
};

export type MenuCategory = "Populaire" | "Brochettes" | "Burgers" | "Accomp." | "Boissons";

export type DishOptionGroup = {
  id: string;
  label: string;
  required: boolean;
  choices: { label: string; image?: string }[];
};

export type Dish = {
  id: string;
  restaurantId: string;
  name: string;
  description: string;
  price: number;
  image: string;
  categories: MenuCategory[];
  optionGroups?: DishOptionGroup[];
  likeCount?: number;
};

export const MENU_CATEGORIES: MenuCategory[] = [
  "Populaire",
  "Brochettes",
  "Burgers",
  "Accomp.",
  "Boissons",
];

export type HomeOffer = {
  id: string;
  badge: string;
  title: string;
  code?: string;
  image?: string;
  href: "/(customer)/promo-code" | "/(customer)/promos" | `/(customer)/restaurant/${string}`;
};
