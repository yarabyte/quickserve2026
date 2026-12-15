/** Only https links returned by the API may be opened. */
export function isSafeRedirectUrl(url: unknown): url is string {
  if (typeof url !== "string") return false;
  const trimmed = url.trim();
  if (/[\s\u0000-\u001f]/.test(trimmed)) return false;
  const m = /^https:\/\/([^/?#]*)/i.exec(trimmed);
  if (!m) return false;
  const authority = m[1];
  return authority.length > 0 && !authority.includes("@");
}

export const UNSAFE_REDIRECT_MESSAGE =
  "Le lien de paiement reçu n’est pas sécurisé. Il n’a pas été ouvert. Choisissez un autre moyen de paiement ou contactez le support.";
