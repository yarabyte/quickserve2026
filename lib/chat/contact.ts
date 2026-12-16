/**
 * Lien d'appel `tel:` pour un numéro venu du serveur, ou null s'il n'est pas
 * utilisable. On ne garde que les chiffres et un « + » de tête : rien d'autre
 * ne doit passer dans l'URL.
 */
export function telUrl(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const trimmed = phone.trim();
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 6 || digits.length > 15) return null;
  return `tel:${trimmed.startsWith("+") ? "+" : ""}${digits}`;
}
