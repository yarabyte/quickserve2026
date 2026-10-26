/**
 * Normalize a phone number to E.164.
 * Default country: Cameroon (+237) when local digits are provided.
 */
export function toE164(
  raw: string,
  defaultCountryCode = "237"
): string | null {
  let value = raw.trim().replace(/[\s\-().]/g, "");
  if (!value) return null;

  if (value.startsWith("00")) {
    value = `+${value.slice(2)}`;
  }

  if (value.startsWith("+")) {
    const digits = value.slice(1).replace(/\D/g, "");
    if (!/^[1-9][0-9]{7,14}$/.test(digits)) return null;
    return `+${digits}`;
  }

  let digits = value.replace(/\D/g, "");
  // Drop leading 0 for local mobile formats (e.g. 06… / 6…)
  if (digits.startsWith("0")) digits = digits.slice(1);
  const combined = `${defaultCountryCode}${digits}`;
  if (!/^[1-9][0-9]{7,14}$/.test(combined)) return null;
  return `+${combined}`;
}

export function looksLikeEmail(value: string): boolean {
  return value.includes("@");
}
