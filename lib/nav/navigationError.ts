import { ApiError } from "@/lib/api/client";

export type NavigationFailure = {
  /** Backend or transport code, kept for support and logs. */
  code: string;
  /** Short sentence shown to the courier. */
  message: string;
  /** Whether asking again can succeed without the courier changing anything. */
  retriable: boolean;
};

/**
 * `GET /missions/{id}/navigation` never falls back to a straight line, so each
 * failure has to tell the courier what to do next. External navigation stays
 * available on every one of them.
 */
export function describeNavigationError(err: unknown): NavigationFailure {
  if (!(err instanceof ApiError)) {
    return {
      code: "unknown",
      message: "Itinéraire indisponible pour le moment.",
      retriable: true,
    };
  }
  const { status, code } = err.problem;
  switch (status) {
    case 403:
      return {
        code,
        message: "Cette course ne vous est pas attribuée.",
        retriable: false,
      };
    case 404:
      return {
        code,
        message: "Course introuvable.",
        retriable: false,
      };
    case 409:
      return {
        code,
        message: "Cette course est déjà terminée ou annulée.",
        retriable: false,
      };
    case 422:
      return {
        code,
        message: "Adresse ou itinéraire invalide. Utilisez votre GPS externe.",
        retriable: true,
      };
    case 503:
      return {
        code,
        message: "Calcul d’itinéraire indisponible. Réessayez dans un instant.",
        retriable: true,
      };
    case 0:
      return {
        code,
        message:
          code === "timeout"
            ? "Le serveur met trop de temps à répondre."
            : "Pas de connexion. L’itinéraire reviendra avec le réseau.",
        retriable: true,
      };
    default:
      return {
        code,
        message: "Itinéraire indisponible pour le moment.",
        retriable: status >= 500,
      };
  }
}
