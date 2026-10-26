import { kvDelete, kvGet, kvSet } from "@/lib/auth/kvStore";

export type SavedAddress = {
  id: string;
  label: string;
  line: string;
  detail: string;
  isDefault?: boolean;
};

export type StoredUserProfile = {
  name: string;
  email: string;
  phone: string;
  avatar: string;
  address: string;
  addressDetail: string;
  addresses: SavedAddress[];
  selectedAddressId: string;
};

const PROFILE_PREFIX = "qs_user_profile_";
const CHUNK = 1500;

function profileStorageKey(accountId: string) {
  const safe = accountId.replace(/[^\w.-]/g, "_");
  return `${PROFILE_PREFIX}${safe}`;
}

async function writeProfileJson(key: string, value: string) {
  if (value.length <= CHUNK) {
    await kvSet(key, value);
    const previous = Number(await kvGet(`${key}_parts`));
    if (previous > 0) {
      await kvDelete(`${key}_parts`);
      for (let i = 0; i < previous; i += 1) {
        await kvDelete(`${key}_part_${i}`);
      }
    }
    return;
  }
  const parts = Math.ceil(value.length / CHUNK);
  await kvSet(`${key}_parts`, String(parts));
  for (let i = 0; i < parts; i += 1) {
    await kvSet(`${key}_part_${i}`, value.slice(i * CHUNK, (i + 1) * CHUNK));
  }
}

async function readProfileJson(key: string): Promise<string | null> {
  const parts = Number(await kvGet(`${key}_parts`));
  if (parts > 0) {
    let out = "";
    for (let i = 0; i < parts; i += 1) {
      out += (await kvGet(`${key}_part_${i}`)) ?? "";
    }
    return out || null;
  }
  return kvGet(key);
}
const LAST_IDENTIFIER_KEY = "qs_last_identifier";

function profileKey(accountId: string) {
  return profileStorageKey(accountId);
}

export function defaultAvatarUrl(name: string): string {
  const label = name.trim() || "QS";
  return `https://ui-avatars.com/api/?name=${encodeURIComponent(label)}&background=EE5A24&color=fff&size=256&bold=true`;
}

export function defaultHomeAddress(
  line = "",
  detail = ""
): SavedAddress {
  return {
    id: "home",
    label: "Domicile",
    line: line.trim(),
    detail: detail.trim(),
    isDefault: true,
  };
}

/** Keep primary delivery fields in sync with the selected / home address. */
export function syncProfileAddresses(
  profile: Pick<StoredUserProfile, "address" | "addressDetail"> &
    Partial<Pick<StoredUserProfile, "addresses" | "selectedAddressId">>
): Pick<StoredUserProfile, "address" | "addressDetail" | "addresses" | "selectedAddressId"> {
  const address = profile.address?.trim() || "";
  const addressDetail = profile.addressDetail?.trim() || "";
  let addresses =
    profile.addresses && profile.addresses.length > 0
      ? profile.addresses.map((a) => ({ ...a }))
      : [defaultHomeAddress(address, addressDetail)];

  const selectedAddressId =
    (profile.selectedAddressId &&
      addresses.some((a) => a.id === profile.selectedAddressId) &&
      profile.selectedAddressId) ||
    addresses.find((a) => a.isDefault)?.id ||
    addresses[0].id;

  const idx = addresses.findIndex((a) => a.id === selectedAddressId);
  if (idx >= 0) {
    addresses[idx] = {
      ...addresses[idx],
      line: address,
      detail: addressDetail,
    };
  }

  // Prefer the selected address as the canonical delivery line.
  const selected = addresses.find((a) => a.id === selectedAddressId) ?? addresses[0];
  return {
    address: address || selected.line,
    addressDetail:
      address || addressDetail ? addressDetail : selected.detail || addressDetail,
    addresses,
    selectedAddressId,
  };
}

export function emptyUserProfile(
  seed?: Partial<StoredUserProfile>
): StoredUserProfile {
  const name = seed?.name?.trim() || "Utilisateur Quick Serve";
  const address = seed?.address?.trim() || "";
  const addressDetail = seed?.addressDetail?.trim() || "";
  const synced = syncProfileAddresses({
    address,
    addressDetail,
    addresses: seed?.addresses,
    selectedAddressId: seed?.selectedAddressId,
  });

  return {
    name,
    email: seed?.email?.trim() || "",
    phone: seed?.phone?.trim() || "",
    avatar: seed?.avatar?.trim() || defaultAvatarUrl(name),
    ...synced,
  };
}

export async function loadUserProfile(
  accountId: string
): Promise<StoredUserProfile | null> {
  const raw = await readProfileJson(profileKey(accountId));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredUserProfile>;
    return emptyUserProfile(parsed);
  } catch {
    return null;
  }
}

export async function saveUserProfile(
  accountId: string,
  profile: StoredUserProfile
): Promise<void> {
  await writeProfileJson(
    profileKey(accountId),
    JSON.stringify(emptyUserProfile(profile))
  );
}

export async function saveLastIdentifier(identifier: string): Promise<void> {
  await kvSet(LAST_IDENTIFIER_KEY, identifier.trim());
}

export async function loadLastIdentifier(): Promise<string | null> {
  return kvGet(LAST_IDENTIFIER_KEY);
}

export async function clearLastIdentifier(): Promise<void> {
  await kvDelete(LAST_IDENTIFIER_KEY);
}

/** Build a first profile from signup / login identifier when none is stored yet. */
export function profileFromAuthSeed(input: {
  displayName?: string;
  email?: string;
  phone?: string;
  identifier?: string;
}): StoredUserProfile {
  const identifier = input.identifier?.trim() || "";
  const isEmail = identifier.includes("@");
  const email =
    input.email?.trim() ||
    (isEmail ? identifier : "") ||
    "";
  const phone =
    input.phone?.trim() ||
    (!isEmail && identifier ? identifier : "") ||
    "";
  const nameFromEmail = email.includes("@")
    ? email.split("@")[0]?.replace(/[._]/g, " ") || ""
    : "";
  const name =
    input.displayName?.trim() ||
    nameFromEmail ||
    (phone ? "Utilisateur" : "Utilisateur Quick Serve");

  return emptyUserProfile({ name, email, phone });
}

/**
 * Create or merge identity fields from auth (signup/login).
 * Always writes so the profile screen shows the connected user.
 */
export async function upsertUserProfile(
  accountId: string,
  seed: {
    displayName?: string;
    email?: string;
    phone?: string;
    identifier?: string;
  }
): Promise<StoredUserProfile> {
  const existing = await loadUserProfile(accountId);
  const fromSeed = profileFromAuthSeed(seed);
  const name = seed.displayName?.trim() || existing?.name || fromSeed.name;
  const email = seed.email?.trim() || existing?.email || fromSeed.email;
  const phone = seed.phone?.trim() || existing?.phone || fromSeed.phone;

  // Refresh avatar initials when the display name changes from a placeholder.
  const avatarNeedsRefresh =
    !existing?.avatar ||
    (seed.displayName?.trim() &&
      existing.name !== seed.displayName.trim() &&
      existing.avatar.includes("ui-avatars.com"));

  const merged = emptyUserProfile({
    name,
    email,
    phone,
    address: existing?.address,
    addressDetail: existing?.addressDetail,
    addresses: existing?.addresses,
    selectedAddressId: existing?.selectedAddressId,
    avatar: avatarNeedsRefresh ? defaultAvatarUrl(name) : existing?.avatar,
  });

  await saveUserProfile(accountId, merged);
  return merged;
}
