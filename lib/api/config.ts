import { apiRequest } from "@/lib/api/client";

export type AppConfig = {
  /** Observed null when no force-upgrade policy is configured — never assume an array. */
  versions: unknown | null;
  flags: {
    multi_restaurant_grouping?: boolean;
    optimized_routes?: boolean;
    quick_delivery?: boolean;
    restaurant_growth_insights?: boolean;
    [key: string]: boolean | undefined;
  };
  /**
   * Fournisseurs de paiement enregistrés côté serveur. Absent sur un ancien serveur :
   * dans ce cas seuls les moyens historiques sont proposés.
   */
  payment_providers?: string[];
  map: {
    provider: string;
    tile_template: string;
    attribution: string;
  };
  server_time: number;
};

export function fetchConfig(signal?: AbortSignal) {
  return apiRequest<AppConfig>("/config", { signal });
}

/** True only when the server published a non-empty versions payload. */
export function hasVersionConstraints(config: AppConfig | null | undefined) {
  return Array.isArray(config?.versions) && config.versions.length > 0;
}
