import { kvDelete, kvGet, kvSet } from "@/lib/auth/kvStore";

const prefix = "qs_courier_kyc_status_";

export type CourierKycRecord = {
  status: string;
  documentRefs: string[];
  displayName?: string;
  vehicle?: string;
};

function key(accountId: string) {
  return `${prefix}${accountId}`;
}

export async function loadCourierKycRecord(
  accountId: string
): Promise<CourierKycRecord | null> {
  const raw = await kvGet(key(accountId));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<CourierKycRecord>;
    if (parsed && typeof parsed === "object" && typeof parsed.status === "string") {
      return {
        status: parsed.status,
        documentRefs: Array.isArray(parsed.documentRefs)
          ? parsed.documentRefs.filter((ref): ref is string => typeof ref === "string")
          : [],
        displayName: parsed.displayName,
        vehicle: parsed.vehicle,
      };
    }
  } catch {
    // Legacy: plain kyc_status string.
  }
  return { status: raw, documentRefs: [] };
}

export async function saveCourierKycRecord(
  accountId: string,
  record: CourierKycRecord
): Promise<void> {
  await kvSet(key(accountId), JSON.stringify(record));
}

export async function saveCourierKycStatus(
  accountId: string,
  status: string
): Promise<void> {
  const existing = await loadCourierKycRecord(accountId);
  await saveCourierKycRecord(accountId, {
    status,
    documentRefs: existing?.documentRefs ?? [],
    displayName: existing?.displayName,
    vehicle: existing?.vehicle,
  });
}

export async function loadCourierKycStatus(
  accountId: string
): Promise<string | null> {
  const record = await loadCourierKycRecord(accountId);
  return record?.status ?? null;
}

export async function clearCourierKycStatus(accountId: string): Promise<void> {
  await kvDelete(key(accountId));
}
