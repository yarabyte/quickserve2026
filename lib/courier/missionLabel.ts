/** Courier-facing wording for a mission status. Never shows the raw API value. */
export function missionStatusLabel(status: string | null | undefined): string {
  switch (status) {
    case "pending":
    case "assigned":
      return "Course acceptée";
    case "to_pickup":
      return "En route vers le restaurant";
    case "at_restaurant":
      return "Au restaurant";
    case "delivering":
      return "En route vers le client";
    case "near_client":
      return "Proche du client";
    case "at_client":
      return "Chez le client";
    case "completed":
      return "Terminée";
    case "failed":
      return "Échec";
    case "cancelled":
      return "Annulée";
    default:
      return "Course en cours";
  }
}
