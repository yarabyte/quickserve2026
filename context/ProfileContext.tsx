import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useAuth } from "@/context/AuthContext";
import {
  CLIENT_PAYMENT_METHODS,
  getClientPaymentMethod,
  type ClientPaymentMethod,
} from "@/lib/payments";
import type { DeliveryMode } from "@/lib/api/orders";
import type { PlaceHit } from "@/lib/api/places";
import {
  loadAddressGeo,
  lookupAddressGeo,
  saveAddressGeo,
  withAddressGeo,
  type AddressGeoMap,
} from "@/lib/addressGeo";
import type { LatLng } from "@/lib/checkout/dropoff";
import {
  defaultHomeAddress,
  emptyUserProfile,
  loadLastIdentifier,
  loadUserProfile,
  profileFromAuthSeed,
  saveUserProfile,
  type SavedAddress,
  type StoredUserProfile,
} from "@/lib/auth/profileStorage";

export type { SavedAddress };

export type CustomerProfile = {
  name: string;
  email: string;
  phone: string;
  avatar: string;
  address: string;
  addressDetail: string;
  paymentLabel: string;
};

type AppliedPromo = {
  code: string;
  label: string;
} | null;

type ProfileContextValue = {
  profile: CustomerProfile;
  profileReady: boolean;
  updateProfile: (
    patch: Partial<Omit<CustomerProfile, "paymentLabel">>
  ) => Promise<void>;
  /** Coordinates of the current delivery address, when it came from a place search. */
  addressCoords: LatLng | null;
  /** Use a place search hit as the delivery address, keeping its coordinates. */
  selectPlace: (hit: PlaceHit) => Promise<void>;
  addresses: SavedAddress[];
  selectedAddressId: string;
  selectedAddress: SavedAddress;
  setSelectedAddressId: (id: string) => void;
  selectedPaymentId: string;
  selectedPayment: ClientPaymentMethod;
  setSelectedPaymentId: (id: string) => void;
  deliveryMode: DeliveryMode;
  setDeliveryMode: (mode: DeliveryMode) => void;
  appliedPromo: AppliedPromo;
  applyPromoCode: (code: string) => { ok: boolean; message: string };
  clearPromo: () => void;
};

const ProfileContext = createContext<ProfileContextValue | null>(null);

function toCustomerProfile(stored: StoredUserProfile): CustomerProfile {
  return {
    name: stored.name,
    email: stored.email,
    phone: stored.phone,
    avatar: stored.avatar,
    address: stored.address,
    addressDetail: stored.addressDetail,
    paymentLabel: CLIENT_PAYMENT_METHODS[0].label,
  };
}

const GUEST_PROFILE: CustomerProfile = {
  ...emptyUserProfile({ name: "QS" }),
  name: "",
  email: "",
  phone: "",
  paymentLabel: CLIENT_PAYMENT_METHODS[0].label,
};

const GUEST_HOME = defaultHomeAddress();

export function ProfileProvider({ children }: { children: React.ReactNode }) {
  const { session, profileEpoch } = useAuth();
  const [profile, setProfile] = useState<CustomerProfile>(GUEST_PROFILE);
  const [profileReady, setProfileReady] = useState(false);
  const [addresses, setAddresses] = useState<SavedAddress[]>([GUEST_HOME]);
  const [selectedAddressId, setSelectedAddressIdState] = useState(GUEST_HOME.id);
  const [selectedPaymentId, setSelectedPaymentIdState] = useState(
    CLIENT_PAYMENT_METHODS[0].id
  );
  const [addressGeo, setAddressGeo] = useState<AddressGeoMap>({});
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>("standard");
  const [appliedPromo, setAppliedPromo] = useState<AppliedPromo>(null);

  const persistFull = useCallback(
    async (
      nextProfile: CustomerProfile,
      nextAddresses: SavedAddress[],
      nextSelectedId: string
    ) => {
      const accountId = session?.accountId;
      if (!accountId) return;
      const toStore: StoredUserProfile = emptyUserProfile({
        name: nextProfile.name,
        email: nextProfile.email,
        phone: nextProfile.phone,
        avatar: nextProfile.avatar,
        address: nextProfile.address,
        addressDetail: nextProfile.addressDetail,
        addresses: nextAddresses,
        selectedAddressId: nextSelectedId,
      });
      await saveUserProfile(accountId, toStore);
    },
    [session?.accountId]
  );

  useEffect(() => {
    let cancelled = false;

    (async () => {
      if (!session?.accountId) {
        if (!cancelled) {
          setProfile(GUEST_PROFILE);
          setAddressGeo({});
          setAddresses([GUEST_HOME]);
          setSelectedAddressIdState(GUEST_HOME.id);
          setProfileReady(true);
        }
        return;
      }

      setProfileReady(false);
      const accountId = session.accountId;
      const stored = await loadUserProfile(accountId);
      const geo = await loadAddressGeo(accountId).catch(() => ({}));
      if (cancelled) return;
      setAddressGeo(geo);

      if (stored && (stored.name || stored.email || stored.phone)) {
        setProfile(toCustomerProfile(stored));
        setAddresses(stored.addresses);
        setSelectedAddressIdState(stored.selectedAddressId);
        setProfileReady(true);
        return;
      }

      const identifier = (await loadLastIdentifier()) ?? undefined;
      const seeded = profileFromAuthSeed({ identifier });
      const merged = emptyUserProfile({
        ...(stored ?? seeded),
        ...seeded,
        address: stored?.address ?? seeded.address,
        addressDetail: stored?.addressDetail ?? seeded.addressDetail,
        addresses: stored?.addresses ?? seeded.addresses,
        selectedAddressId: stored?.selectedAddressId ?? seeded.selectedAddressId,
        avatar: stored?.avatar ?? seeded.avatar,
      });
      await saveUserProfile(accountId, merged);
      if (!cancelled) {
        setProfile(toCustomerProfile(merged));
        setAddresses(merged.addresses);
        setSelectedAddressIdState(merged.selectedAddressId);
        setProfileReady(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [session?.accountId, profileEpoch]);

  const selectedAddress =
    addresses.find((a) => a.id === selectedAddressId) ??
    addresses[0] ??
    GUEST_HOME;

  const updateProfile = useCallback(
    async (
      patch: Partial<Omit<CustomerProfile, "paymentLabel">>
    ) => {
      const nextProfile: CustomerProfile = { ...profile, ...patch };
      let nextAddresses = addresses;
      let nextSelectedId = selectedAddressId;

      if (patch.address !== undefined || patch.addressDetail !== undefined) {
        const line = nextProfile.address.trim();
        const detail = nextProfile.addressDetail.trim();
        nextAddresses = addresses.map((addr) =>
          addr.id === selectedAddressId ? { ...addr, line, detail } : addr
        );
        if (!nextAddresses.some((a) => a.id === selectedAddressId)) {
          nextAddresses = [defaultHomeAddress(line, detail)];
          nextSelectedId = "home";
        }
        setAddresses(nextAddresses);
        setSelectedAddressIdState(nextSelectedId);
      }

      setProfile(nextProfile);
      await persistFull(nextProfile, nextAddresses, nextSelectedId);
    },
    [addresses, persistFull, profile, selectedAddressId]
  );

  const selectPlace = useCallback(
    async (hit: PlaceHit) => {
      const accountId = session?.accountId;
      const nextGeo = withAddressGeo(addressGeo, hit.label, {
        lat: hit.lat,
        lng: hit.lng,
      });
      setAddressGeo(nextGeo);
      if (accountId) {
        await saveAddressGeo(accountId, nextGeo).catch(() => undefined);
      }
      await updateProfile({ address: hit.label });
    },
    [addressGeo, session?.accountId, updateProfile]
  );

  const addressCoords = useMemo(
    () => lookupAddressGeo(addressGeo, profile.address),
    [addressGeo, profile.address]
  );

  const setSelectedAddressId = useCallback(
    (id: string) => {
      const addr = addresses.find((a) => a.id === id);
      if (!addr) return;
      setSelectedAddressIdState(id);
      setProfile((prev) => {
        const next = {
          ...prev,
          address: addr.line,
          addressDetail: addr.detail,
        };
        void persistFull(next, addresses, id);
        return next;
      });
    },
    [addresses, persistFull]
  );

  const setSelectedPaymentId = useCallback((id: string) => {
    const method = getClientPaymentMethod(id);
    setSelectedPaymentIdState(method.id);
    setProfile((prev) => ({
      ...prev,
      paymentLabel: method.label,
    }));
  }, []);

  const applyPromoCode = useCallback((raw: string) => {
    const code = raw.trim().toUpperCase();
    if (code.length < 2) {
      return { ok: false, message: "Saisissez un code promo." };
    }
    setAppliedPromo({ code, label: code });
    return {
      ok: true,
      message: `Code ${code} appliqué. La réduction sera confirmée au paiement.`,
    };
  }, []);

  const clearPromo = useCallback(() => setAppliedPromo(null), []);

  const value = useMemo(
    () => ({
      profile,
      profileReady,
      updateProfile,
      addressCoords,
      selectPlace,
      addresses,
      selectedAddressId,
      selectedAddress,
      setSelectedAddressId,
      selectedPaymentId,
      selectedPayment: getClientPaymentMethod(selectedPaymentId),
      setSelectedPaymentId,
      deliveryMode,
      setDeliveryMode,
      appliedPromo,
      applyPromoCode,
      clearPromo,
    }),
    [
      profile,
      profileReady,
      updateProfile,
      addressCoords,
      selectPlace,
      addresses,
      selectedAddressId,
      selectedAddress,
      setSelectedAddressId,
      selectedPaymentId,
      setSelectedPaymentId,
      deliveryMode,
      setDeliveryMode,
      appliedPromo,
      applyPromoCode,
      clearPromo,
    ]
  );

  return (
    <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>
  );
}

export function useProfile() {
  const ctx = useContext(ProfileContext);
  if (!ctx) throw new Error("useProfile must be used within ProfileProvider");
  return ctx;
}
