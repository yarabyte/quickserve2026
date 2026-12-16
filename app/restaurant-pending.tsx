import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { RequireRole } from "@/components/AuthSessionGate";
import { RestaurantOrdersPanel } from "@/components/RestaurantOrdersPanel";
import { RestaurantReviewsPanel } from "@/components/RestaurantReviewsPanel";
import { RestaurantManagementTab } from "@/components/restaurant/RestaurantManagementTab";
import { CheckCircle, FileText, Logo, MapPin } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/TextField";
import { getErrorMessage, useAuth } from "@/context/AuthContext";
import { useBootstrap } from "@/context/BootstrapContext";
import { ApiError } from "@/lib/api/client";
import {
  getOwnRestaurantMenu,
  getRestaurantKyc,
  getRestaurantProfile,
  patchRestaurantLocation,
  putRestaurantHours,
  submitRestaurantKyc,
  uploadRestaurantImage,
  uploadRestaurantKybDocument,
  upsertMenuItem,
  type MenuItem,
  type RestaurantProfile,
} from "@/lib/api/restaurantPartner";
import { authRoutes } from "@/lib/auth/appRoutes";
import { restaurantResourceId } from "@/lib/auth/restaurantId";
import { newIdempotencyKey } from "@/lib/auth/uuid";

type Tab = "orders" | "reviews" | "manage" | "kyc" | "location" | "hours" | "menu";

const TABS: { key: Tab; label: string }[] = [
  { key: "orders", label: "Commandes" },
  { key: "reviews", label: "Avis" },
  { key: "manage", label: "Gestion" },
  { key: "kyc", label: "Dossier" },
  { key: "location", label: "Adresse" },
  { key: "hours", label: "Horaires" },
  { key: "menu", label: "Menu" },
];

const AV_COOLDOWN_MS = 8_000;

function profileStatusLabel(status?: string | null): string {
  switch (status) {
    case "paused":
      return "Pas encore visible";
    case "active":
      return "Visible";
    default:
      return status ?? "";
  }
}

function kycStatusLabel(status?: string | null): string {
  switch (status) {
    case "pending":
      return "Dossier à envoyer";
    case "submitted":
      return "Dossier envoyé";
    case "validated":
      return "Dossier validé";
    case "rejected":
      return "Dossier refusé";
    default:
      return status ? `KYC ${status}` : "";
  }
}

function suggestedTab(profile: RestaurantProfile, kyc: string): Tab {
  if (profile.status === "active") return "orders";
  if (kyc === "pending" || kyc === "rejected") return "kyc";
  if (!profile.location_set) return "location";
  return "hours";
}

export default function RestaurantPending() {
  return (
    <RequireRole role="restaurant">
      <RestaurantConsole />
    </RequireRole>
  );
}

function RestaurantConsole() {
  const { session, logout } = useAuth();
  const { coords, zone } = useBootstrap();
  // Contract §2.4: URL {id} == JWT sub (REST-…), not qs_partner_id (PTN-…).
  const restaurantId = restaurantResourceId(session);

  const [hydrated, setHydrated] = useState(false);
  const [tab, setTab] = useState<Tab>("orders");
  const tabPicked = useRef(false);
  const [profile, setProfile] = useState<RestaurantProfile | null>(null);
  const [kycStatus, setKycStatus] = useState<string>("pending");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const [legalName, setLegalName] = useState("");
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [taxId, setTaxId] = useState("");
  const [docRef, setDocRef] = useState<string | null>(null);
  const [docUploading, setDocUploading] = useState(false);
  const [avReadyAt, setAvReadyAt] = useState<number | null>(null);
  const [cooldownLeft, setCooldownLeft] = useState(0);
  const [fieldErrors, setFieldErrors] = useState<{
    legalName?: string;
    registrationNumber?: string;
    address?: string;
    menuName?: string;
  }>({});

  const [address, setAddress] = useState("");
  const [lat, setLat] = useState(coords.lat);
  const [lng, setLng] = useState(coords.lng);

  const [kycEditorOpen, setKycEditorOpen] = useState(false);
  const [hoursSaved, setHoursSaved] = useState(false);
  const [menuName, setMenuName] = useState("");
  const [menuPrice, setMenuPrice] = useState("3500");
  const [menuDescription, setMenuDescription] = useState("");
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [imageRef, setImageRef] = useState<string | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageAvReadyAt, setImageAvReadyAt] = useState<number | null>(null);
  const [imageCooldown, setImageCooldown] = useState(0);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);

  const lastKnown = useRef<{ lat: number; lng: number; address: string } | null>(
    null
  );

  const applyProfile = useCallback((
    next: RestaurantProfile,
    kycOverride?: string | null
  ) => {
    setProfile(next);
    const effectiveKyc = kycOverride || next.kyc_status || "pending";
    setKycStatus(effectiveKyc);
    if (!tabPicked.current) {
      tabPicked.current = true;
      setTab(suggestedTab(next, effectiveKyc));
    }
  }, []);

  const loadProfile = useCallback(async () => {
    if (!restaurantId) {
      setHydrated(true);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const [next, kyc, menu] = await Promise.all([
        getRestaurantProfile(restaurantId),
        getRestaurantKyc(restaurantId).catch(() => null),
        getOwnRestaurantMenu(restaurantId).catch(() => null),
      ]);
      setLegalName((value) => value || kyc?.legal_name || next.name || "");
      if (kyc?.registration_number) {
        setRegistrationNumber((value) => value || kyc.registration_number || "");
      }
      if (kyc?.tax_id) {
        setTaxId((value) => value || kyc.tax_id || "");
      }
      if (kyc?.status) setKycStatus(kyc.status);
      if (kyc?.document_refs?.length) {
        setDocRef((prev) => prev || kyc.document_refs[0] || null);
      }
      if (next.address) setAddress(next.address);
      if (next.lat) setLat(next.lat);
      if (next.lng) setLng(next.lng);
      if (next.lat && next.lng) {
        lastKnown.current = {
          lat: next.lat,
          lng: next.lng,
          address:
            next.address || lastKnown.current?.address || "Adresse restaurant",
        };
      }
      if (menu?.items) setMenuItems(menu.items);
      applyProfile(next, kyc?.status);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
      setHydrated(true);
    }
  }, [applyProfile, restaurantId]);

  useFocusEffect(
    useCallback(() => {
      void loadProfile();
    }, [loadProfile])
  );

  useEffect(() => {
    if (!avReadyAt) {
      setCooldownLeft(0);
      return;
    }
    const tick = () => {
      const left = Math.max(0, Math.ceil((avReadyAt - Date.now()) / 1000));
      setCooldownLeft(left);
      if (left <= 0) setAvReadyAt(null);
    };
    tick();
    const timer = setInterval(tick, 400);
    return () => clearInterval(timer);
  }, [avReadyAt]);

  useEffect(() => {
    if (!imageAvReadyAt) {
      setImageCooldown(0);
      return;
    }
    const tick = () => {
      const left = Math.max(0, Math.ceil((imageAvReadyAt - Date.now()) / 1000));
      setImageCooldown(left);
      if (left <= 0) setImageAvReadyAt(null);
    };
    tick();
    const timer = setInterval(tick, 400);
    return () => clearInterval(timer);
  }, [imageAvReadyAt]);

  const onUploadKyb = async () => {
    if (!restaurantId) return;
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert("Permission requise", "Autorisez l’accès à vos photos.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.85,
    });
    if (result.canceled || !result.assets[0]?.uri) return;
    const asset = result.assets[0];
    setDocUploading(true);
    setError("");
    try {
      const uploaded = await uploadRestaurantKybDocument(restaurantId, {
        fileUri: asset.uri,
        mimeType: asset.mimeType ?? "image/jpeg",
        fileName: asset.fileName ?? "kyb.jpg",
      });
      setDocRef(uploaded.ref);
      setAvReadyAt(Date.now() + AV_COOLDOWN_MS);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setDocUploading(false);
    }
  };

  const onSubmitKyc = async () => {
    if (!restaurantId) return;
    const nextErrors: typeof fieldErrors = {};
    if (!legalName.trim()) {
      nextErrors.legalName = "La raison sociale est obligatoire.";
    }
    if (!registrationNumber.trim()) {
      nextErrors.registrationNumber = "Le n° d’immatriculation est obligatoire.";
    }
    setFieldErrors(nextErrors);
    if (nextErrors.legalName || nextErrors.registrationNumber) {
      setError("Complétez les champs obligatoires ci-dessus.");
      return;
    }
    if (!docRef) {
      setError("Ajoutez un justificatif (registre, patente ou pièce équivalente).");
      return;
    }
    if (cooldownLeft > 0) {
      setError(`Scan du document en cours. Réessayez dans ${cooldownLeft} s.`);
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await submitRestaurantKyc(restaurantId, {
        legal_name: legalName.trim(),
        registration_number: registrationNumber.trim(),
        tax_id: taxId.trim() || "N/A",
        document_refs: [docRef],
      });
      const next = await getRestaurantProfile(restaurantId);
      applyProfile(next, result.status);
      setKycEditorOpen(false);
      setNotice(
        "Dossier envoyé. Menu, horaires et adresse restent modifiables sans nouvel envoi."
      );
    } catch (err) {
      if (
        err instanceof ApiError &&
        err.problem.code === "restaurant_kyc_document_invalid"
      ) {
        setAvReadyAt(Date.now() + AV_COOLDOWN_MS);
        setError(
          "Document encore en scan antivirus. Réessayez dans quelques secondes."
        );
      } else if (
        err instanceof ApiError &&
        err.problem.code === "restaurant_kyc_invalid"
      ) {
        setError(
          "Dossier incomplet : vérifiez les champs et qu’au moins un document est joint."
        );
      } else {
        setError(getErrorMessage(err));
      }
    } finally {
      setBusy(false);
    }
  };

  const onUseCurrentLocation = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        setLat(coords.lat);
        setLng(coords.lng);
        return;
      }
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      setLat(pos.coords.latitude);
      setLng(pos.coords.longitude);
    } catch {
      setLat(coords.lat);
      setLng(coords.lng);
    }
  };

  const saveLocationAt = async (
    nextLat: number,
    nextLng: number,
    nextAddress: string
  ) => {
    if (!restaurantId) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const next = await patchRestaurantLocation(restaurantId, {
        lat: nextLat,
        lng: nextLng,
        address: nextAddress,
      });
      lastKnown.current = {
        lat: nextLat,
        lng: nextLng,
        address: nextAddress,
      };
      applyProfile(next);
      if (next.status === "active") {
        setNotice("Adresse confirmée — le restaurant est maintenant visible.");
      } else if (next.location_set) {
        setNotice(
          "Adresse enregistrée. Le restaurant reste invisible tant que le dossier n’est pas validé."
        );
      }
    } catch (err) {
      if (
        err instanceof ApiError &&
        (err.problem.code === "restaurant_outside_zone" ||
          err.problem.code === "outside_zone")
      ) {
        setError(
          "Cette position n’est pas encore desservie. Choisissez une adresse dans une zone couverte (ex. Yaoundé)."
        );
      } else {
        setError(getErrorMessage(err));
      }
    } finally {
      setBusy(false);
    }
  };

  const onSaveLocation = async () => {
    if (!address.trim()) {
      setFieldErrors((current) => ({
        ...current,
        address: "Indiquez l’adresse du restaurant.",
      }));
      setError("Indiquez l’adresse du restaurant.");
      return;
    }
    await saveLocationAt(lat, lng, address.trim());
  };

  /** Contract §5.5 — replaying PATCH location triggers paused→active after admin KYC. */
  const onReconfirmLocation = async () => {
    const known = lastKnown.current;
    const nextAddress =
      known?.address || address.trim() || profile?.address || "Adresse restaurant";
    const nextLat = known?.lat ?? profile?.lat ?? lat;
    const nextLng = known?.lng ?? profile?.lng ?? lng;
    if (!nextLat || !nextLng) {
      setTab("location");
      setError("Enregistrez d’abord une adresse dans une zone couverte.");
      return;
    }
    await saveLocationAt(nextLat, nextLng, nextAddress);
  };

  const onSaveHours = async () => {
    if (!restaurantId) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const hours = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
        weekday,
        opens_at: "08:00",
        closes_at: "22:00",
      }));
      await putRestaurantHours(restaurantId, hours);
      setHoursSaved(true);
      setNotice("Horaires enregistrés (tous les jours 08:00–22:00).");
    } catch (err) {
      if (
        err instanceof ApiError &&
        err.problem.code === "restaurant_hours_invalid"
      ) {
        setError("Horaires invalides. Vérifiez les créneaux.");
      } else {
        setError(getErrorMessage(err));
      }
    } finally {
      setBusy(false);
    }
  };

  const resetMenuForm = () => {
    setEditingItemId(null);
    setMenuName("");
    setMenuPrice("3500");
    setMenuDescription("");
    setImageRef(null);
    setImagePreview(null);
    setImageAvReadyAt(null);
    setImageCooldown(0);
  };

  const beginEditItem = (item: MenuItem) => {
    setEditingItemId(item.id);
    setMenuName(item.name);
    setMenuPrice(String(item.price));
    setMenuDescription(item.description ?? "");
    setImageRef(null);
    setImagePreview(item.image_urls?.[0] ?? null);
    setImageAvReadyAt(null);
    setImageCooldown(0);
    setError("");
    setNotice("");
  };

  const onUploadMenuImage = async () => {
    if (!restaurantId) return;
    if (Platform.OS !== "web") {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("Permission requise", "Autorisez l’accès à vos photos.");
        return;
      }
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.85,
    });
    if (result.canceled || !result.assets[0]?.uri) return;
    const asset = result.assets[0];
    setImagePreview(asset.uri);
    setBusy(true);
    setError("");
    try {
      const uploaded = await uploadRestaurantImage(restaurantId, {
        fileUri: asset.uri,
        mimeType: asset.mimeType ?? "image/jpeg",
        fileName: asset.fileName ?? "plat.jpg",
      });
      setImageRef(uploaded.ref);
      setImageAvReadyAt(Date.now() + AV_COOLDOWN_MS);
    } catch (err) {
      setImageRef(null);
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const onSaveMenuItem = async () => {
    if (!restaurantId) return;
    const price = Number(menuPrice);
    if (!menuName.trim() || !Number.isFinite(price) || price < 0) {
      setFieldErrors((current) => ({
        ...current,
        menuName: !menuName.trim() ? "Indiquez le nom du plat." : undefined,
      }));
      setError("Nom et prix du plat requis.");
      return;
    }
    if (imageRef && imageCooldown > 0) {
      setError(`Scan de la photo en cours. Réessayez dans ${imageCooldown} s.`);
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const wasEditing = !!editingItemId;
      const itemId = editingItemId ?? `ITEM-${newIdempotencyKey()}`;
      const existing = menuItems.find((item) => item.id === itemId);
      await upsertMenuItem(restaurantId, itemId, {
        name: menuName.trim(),
        description: menuDescription.trim() || undefined,
        price,
        category: existing?.category || "plats",
        available: existing?.available ?? true,
        position: existing
          ? menuItems.findIndex((item) => item.id === itemId) + 1
          : menuItems.length + 1,
        image_refs: imageRef ? [imageRef] : undefined,
      });
      const menu = await getOwnRestaurantMenu(restaurantId).catch(() => null);
      if (menu?.items) setMenuItems(menu.items);
      resetMenuForm();
      setNotice(
        wasEditing
          ? "Plat mis à jour."
          : "Plat publié. Vous pouvez en ajouter d’autres tout de suite."
      );
    } catch (err) {
      if (err instanceof ApiError && err.problem.code === "menu_image_pending") {
        setImageAvReadyAt(Date.now() + AV_COOLDOWN_MS);
        setError("Image encore en scan. Réessayez dans quelques secondes.");
      } else if (
        err instanceof ApiError &&
        err.problem.code === "menu_image_invalid"
      ) {
        setError("Photo invalide. Renvoyez une image avec le bouton photo.");
      } else if (
        err instanceof ApiError &&
        err.problem.code === "menu_item_invalid"
      ) {
        setError("Article invalide. Vérifiez le nom et indiquez un prix positif.");
      } else {
        setError(getErrorMessage(err));
      }
    } finally {
      setBusy(false);
    }
  };

  const onLogout = async () => {
    setBusy(true);
    try {
      await logout();
      router.replace(authRoutes().login as never);
    } finally {
      setBusy(false);
    }
  };

  const scanning = cooldownLeft > 0;
  const kycFormReady =
    !!legalName.trim() && !!registrationNumber.trim() && !!docRef;
  const canSubmitKyc = kycFormReady && !scanning && !docUploading && !busy;
  const isActive = profile?.status === "active";
  const locationSet = !!profile?.location_set;
  const kycSubmitted =
    kycStatus === "submitted" ||
    kycStatus === "validated";

  if (!hydrated) {
    return (
      <View className="flex-1 items-center justify-center bg-cream-bg">
        <ActivityIndicator color="#EE5A24" size="large" />
        <Text className="mt-3 text-[16px] font-semibold text-ink-muted">
          Chargement du profil restaurant…
        </Text>
      </View>
    );
  }

  if (!restaurantId) {
    return (
      <View className="flex-1 bg-cream-bg">
        <SafeAreaView className="flex-1 items-center justify-center px-8">
          <Text className="mb-2 text-center text-[22px] font-extrabold text-ink">
            Restaurant introuvable
          </Text>
          <Text className="mb-6 text-center text-[16px] text-ink-muted">
            Votre session ne contient pas d’identifiant restaurant.
            Reconnectez-vous ou contactez le support.
          </Text>
          <Button label="Se déconnecter" variant="outline" onPress={onLogout} />
        </SafeAreaView>
      </View>
    );
  }

  return (
    <View className="flex-1 bg-cream-bg">
      <SafeAreaView className="flex-1" edges={["top", "bottom"]}>
        <KeyboardAvoidingView
          className="flex-1"
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View className="px-[22px] pb-2 pt-2">
            <View className="flex-row items-center gap-3">
              <View className="h-11 w-11 items-center justify-center rounded-[14px] bg-brand">
                <Logo size={26} />
              </View>
              <View className="min-w-0 flex-1">
                <Text className="text-[20px] font-extrabold tracking-tight text-ink">
                  Console restaurant
                </Text>
                <Text
                  className="mt-0.5 text-[15px] font-semibold text-ink-soft"
                  numberOfLines={1}
                >
                  {profile?.name ?? "Nouvel établissement"}
                </Text>
              </View>
            </View>
            <View className="mt-3 flex-row flex-wrap gap-1.5">
              {profile?.status ? (
                <StatusChip
                  label={profileStatusLabel(profile.status)}
                  tone={isActive ? "success" : "warn"}
                />
              ) : null}
              {kycStatus ? (
                <StatusChip
                  label={kycStatusLabel(kycStatus)}
                  tone={
                    kycStatus === "validated"
                      ? "success"
                      : kycStatus === "rejected"
                        ? "warn"
                        : "brand"
                  }
                />
              ) : null}
            </View>
          </View>

          <ActivationBanner
            status={profile?.status}
            kycStatus={kycStatus}
            locationSet={locationSet}
            busy={busy}
            onRefresh={() => void loadProfile()}
            onReconfirm={() => void onReconfirmLocation()}
            onOpenKyc={() => setTab("kyc")}
            onOpenLocation={() => setTab("location")}
          />

          <View className="flex-row flex-wrap gap-1.5 px-[22px] pb-3">
            {TABS.map((item) => {
              const selected = tab === item.key;
              return (
                <Pressable
                  key={item.key}
                  onPress={() => {
                    setError("");
                    setTab(item.key);
                  }}
                  className={`items-center rounded-full px-3.5 py-2.5 ${
                    selected ? "bg-ink" : "border border-cream-borderStrong bg-white"
                  }`}
                >
                  <Text
                    className={`text-[14px] font-bold ${
                      selected ? "text-white" : "text-ink-soft"
                    }`}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <ScrollView
            className="flex-1"
            contentContainerStyle={{
              paddingHorizontal: 22,
              paddingBottom: 20,
              gap: 16,
            }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {error ? (
              <View className="rounded-[16px] border border-red-200 bg-red-50 px-4 py-3">
                <Text className="text-[15px] font-semibold leading-5 text-red-600">
                  {error}
                </Text>
              </View>
            ) : null}
            {notice ? (
              <View className="rounded-[16px] border border-success/25 bg-success/10 px-4 py-3">
                <Text className="text-[15px] font-semibold leading-5 text-success">
                  {notice}
                </Text>
              </View>
            ) : null}

            {tab === "orders" ? (
              restaurantId ? (
                <RestaurantOrdersPanel
                  restaurantId={restaurantId}
                  defaultPrepSec={profile?.prep_time_sec}
                />
              ) : (
                <View className="rounded-[22px] border border-cream-border bg-white p-5">
                  <Text className="text-[16px] font-extrabold text-ink">
                    Compte restaurant introuvable
                  </Text>
                  <Text className="mt-1 text-[15px] font-medium text-ink-soft">
                    Reconnectez-vous avec votre compte restaurant pour valider
                    les commandes.
                  </Text>
                </View>
              )
            ) : null}

            {tab === "reviews" && restaurantId ? (
              <RestaurantReviewsPanel restaurantId={restaurantId} />
            ) : null}

            {tab === "manage" && restaurantId ? (
              <RestaurantManagementTab
                restaurantId={restaurantId}
                currentAccountId={session?.accountId}
              />
            ) : null}

            {tab === "kyc" ? (
              <StepCard
                step={1}
                title="Dossier KYB / KYC"
                subtitle={
                  kycStatus === "validated"
                    ? "Déjà validé. Menu, horaires et adresse se changent dans leurs onglets, sans renvoyer ce dossier."
                    : kycStatus === "submitted"
                      ? "Déjà transmis. Vous pouvez avancer sur le menu et l’adresse pendant la revue."
                      : "Obligatoire pour la visibilité publique. Un justificatif (registre, patente…) est requis."
                }
              >
                <View className="gap-4">
                  {kycSubmitted && !kycEditorOpen ? (
                    <>
                      <View className="gap-2 rounded-[16px] bg-cream-bg px-3.5 py-3">
                        <KycReadonlyRow
                          label="Raison sociale"
                          value={legalName || profile?.name || "—"}
                        />
                        {registrationNumber ? (
                          <KycReadonlyRow
                            label="Immatriculation"
                            value={registrationNumber}
                          />
                        ) : null}
                        {taxId ? (
                          <KycReadonlyRow label="N° fiscal" value={taxId} />
                        ) : null}
                        <KycReadonlyRow
                          label="Justificatif"
                          value={
                            docRef
                              ? "Document déjà transmis"
                              : "Aucun fichier en mémoire locale"
                          }
                        />
                      </View>
                      <Text className="text-[14px] font-medium leading-4 text-ink-soft">
                        {kycStatus === "validated"
                          ? "Pour changer un plat, une photo, les horaires ou l’adresse, ouvrez l’onglet correspondant — le dossier validé n’est pas renvoyé."
                          : "La revue est en cours. Menu, horaires et adresse restent éditables tout de suite."}
                      </Text>
                      <View className="flex-row flex-wrap gap-2">
                        <Button
                          label="Modifier le menu"
                          onPress={() => setTab("menu")}
                        />
                        <Button
                          label="Adresse / horaires"
                          variant="outline"
                          onPress={() => setTab("location")}
                        />
                      </View>
                      {kycStatus !== "validated" ? (
                        <Button
                          label="Remplacer les pièces"
                          variant="outline"
                          onPress={() => setKycEditorOpen(true)}
                        />
                      ) : (
                        <Text className="text-center text-[14px] font-medium leading-4 text-ink-muted">
                          Un changement d’identité légale (raison sociale,
                          registre) passe par le support — pas par un nouvel
                          envoi ici.
                        </Text>
                      )}
                    </>
                  ) : (
                    <>
                  <TextField
                    label="Raison sociale *"
                    value={legalName}
                    onChangeText={(value) => {
                      setLegalName(value);
                      if (fieldErrors.legalName) {
                        setFieldErrors((current) => ({
                          ...current,
                          legalName: undefined,
                        }));
                      }
                    }}
                    placeholder="Le Palmier SARL"
                    error={fieldErrors.legalName}
                  />
                  <TextField
                    label="N° d’immatriculation *"
                    value={registrationNumber}
                    onChangeText={(value) => {
                      setRegistrationNumber(value);
                      if (fieldErrors.registrationNumber) {
                        setFieldErrors((current) => ({
                          ...current,
                          registrationNumber: undefined,
                        }));
                      }
                    }}
                    placeholder="RC / NIU"
                    autoCapitalize="characters"
                    error={fieldErrors.registrationNumber}
                  />
                  <TextField
                    label="N° fiscal (optionnel)"
                    value={taxId}
                    onChangeText={setTaxId}
                    placeholder="M0…"
                    autoCapitalize="characters"
                  />

                  <View>
                    <Text className="mb-1.5 text-[15px] font-bold text-ink">
                      Justificatif *
                    </Text>
                    <Pressable
                      onPress={() => void onUploadKyb()}
                      disabled={docUploading || busy}
                      className={`flex-row items-center gap-3 rounded-[18px] border-[1.5px] p-4 active:opacity-90 ${
                        docRef
                          ? scanning
                            ? "border-amber/40 bg-amber/10"
                            : "border-success/30 bg-success/10"
                          : "border-brand/35 bg-brand-tint"
                      }`}
                    >
                      <View
                        className={`h-12 w-12 items-center justify-center rounded-[14px] ${
                          docRef && !scanning ? "bg-success/15" : "bg-white"
                        }`}
                      >
                        {docUploading ? (
                          <ActivityIndicator color="#EE5A24" />
                        ) : docRef && !scanning ? (
                          <CheckCircle size={22} color="#17B877" />
                        ) : (
                          <FileText size={22} color="#EE5A24" />
                        )}
                      </View>
                      <View className="min-w-0 flex-1">
                        <Text className="text-[16px] font-extrabold text-ink">
                          {docUploading
                            ? "Envoi en cours…"
                            : docRef
                              ? "Document ajouté"
                              : "Ajouter un document"}
                        </Text>
                        <Text className="mt-0.5 text-[14px] font-medium leading-4 text-ink-soft">
                          {docRef
                            ? scanning
                              ? "Vérification antivirus en cours"
                              : "Vous pouvez le remplacer si besoin"
                            : "Registre de commerce, patente ou pièce équivalente"}
                        </Text>
                      </View>
                      <Text className="text-[15px] font-bold text-brand">
                        {docRef ? "Remplacer" : "Choisir"}
                      </Text>
                    </Pressable>
                    {scanning ? (
                      <View className="mt-3 rounded-[14px] bg-amber/15 px-3.5 py-3">
                        <Text className="text-[15px] font-extrabold text-ink">
                          Vérification du fichier
                        </Text>
                        <Text className="mt-0.5 text-[14px] font-medium leading-4 text-ink-soft">
                          Scan antivirus en cours. La soumission s’activera dans{" "}
                          {cooldownLeft} s.
                        </Text>
                        <View className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-white">
                          <View
                            className="h-full rounded-full bg-amber"
                            style={{
                              width: `${Math.min(
                                100,
                                ((AV_COOLDOWN_MS / 1000 - cooldownLeft) /
                                  (AV_COOLDOWN_MS / 1000)) *
                                  100
                              )}%`,
                            }}
                          />
                        </View>
                      </View>
                    ) : docRef ? (
                      <Text className="mt-2.5 text-[14px] font-semibold text-success">
                        Document prêt — vous pouvez envoyer le dossier.
                      </Text>
                    ) : null}
                  </View>

                  {!kycFormReady && !scanning ? (
                    <Text className="text-center text-[14px] font-medium leading-4 text-ink-muted">
                      Raison sociale, immatriculation et justificatif sont requis.
                    </Text>
                  ) : null}
                  <Button
                    label={
                      scanning
                        ? `Scan du document… ${cooldownLeft} s`
                        : kycSubmitted
                          ? "Resoumettre le dossier"
                          : "Soumettre le dossier"
                    }
                    onPress={() => void onSubmitKyc()}
                    loading={busy}
                    disabled={!canSubmitKyc}
                  />
                  {kycEditorOpen ? (
                    <Button
                      label="Annuler"
                      variant="outline"
                      onPress={() => setKycEditorOpen(false)}
                    />
                  ) : null}
                    </>
                  )}
                </View>
              </StepCard>
            ) : null}

            {tab === "location" ? (
              <StepCard
                step={2}
                title="Localisation"
                subtitle="Indépendante du KYC. Une adresse hors zone couverte est refusée. Même après validation, reconfirmez l’adresse pour activer le restaurant."
              >
                <View className="gap-4">
                  <TextField
                    label="Adresse *"
                    value={address}
                    onChangeText={(value) => {
                      setAddress(value);
                      if (fieldErrors.address) {
                        setFieldErrors((current) => ({
                          ...current,
                          address: undefined,
                        }));
                      }
                    }}
                    placeholder="Avenue Bastos, Yaoundé"
                    error={fieldErrors.address}
                  />
                  <View className="flex-row items-start gap-2.5 rounded-[16px] bg-cream-bg px-3.5 py-3">
                    <MapPin size={18} color="#EE5A24" />
                    <Text className="flex-1 text-[14px] font-medium leading-4 text-ink-soft">
                      {lat.toFixed(5)}, {lng.toFixed(5)}
                      {zone && !zone.covered
                        ? " — cette zone n’est peut-être pas encore couverte."
                        : " — position utilisée pour la carte."}
                    </Text>
                  </View>
                  <Button
                    label="Utiliser ma position"
                    variant="outline"
                    onPress={() => void onUseCurrentLocation()}
                  />
                  <Button
                    label="Enregistrer l’adresse"
                    onPress={() => void onSaveLocation()}
                    loading={busy}
                  />
                  {locationSet && !isActive ? (
                    <Button
                      label="Reconfirmer l’adresse"
                      variant="outline"
                      onPress={() => void onReconfirmLocation()}
                      loading={busy}
                    />
                  ) : null}
                </View>
              </StepCard>
            ) : null}

            {tab === "hours" ? (
              <StepCard
                step={3}
                title="Horaires d’ouverture"
                subtitle="Accessible tout de suite — aucune condition de dossier ni de statut. L’enregistrement remplace toute la semaine."
              >
                <View className="gap-3">
                  <View className="rounded-[16px] bg-cream-bg px-3.5 py-3">
                    <Text className="text-[16px] font-extrabold text-ink">
                      Tous les jours · 08:00 – 22:00
                    </Text>
                    <Text className="mt-1 text-[14px] font-medium leading-4 text-ink-soft">
                      7 jours sur 7, pour que le restaurant accepte les commandes.
                    </Text>
                  </View>
                  {hoursSaved ? (
                    <Text className="text-[14px] font-semibold text-success">
                      Horaires déjà enregistrés sur cette session.
                    </Text>
                  ) : null}
                  <Button
                    label="Enregistrer ces horaires"
                    onPress={() => void onSaveHours()}
                    loading={busy}
                  />
                </View>
              </StepCard>
            ) : null}

            {tab === "menu" ? (
              <StepCard
                step={4}
                title="Menu"
                subtitle="Accessible tout de suite, même avant validation. L’identifiant de chaque plat est généré ici."
              >
                <View className="gap-4">
                  {menuItems.length ? (
                    <View className="gap-2">
                      {menuItems.map((item) => {
                        const photo = item.image_urls?.[0];
                        const selected = editingItemId === item.id;
                        return (
                          <Pressable
                            key={item.id}
                            onPress={() => beginEditItem(item)}
                            className={`flex-row items-center gap-3 rounded-[16px] border px-3 py-2.5 active:opacity-80 ${
                              selected
                                ? "border-brand bg-brand-tint"
                                : "border-cream-border bg-cream-bg"
                            }`}
                          >
                            {photo ? (
                              <Image
                                source={{ uri: photo }}
                                style={{ width: 52, height: 52, borderRadius: 12 }}
                                contentFit="cover"
                              />
                            ) : (
                              <View className="h-[52px] w-[52px] items-center justify-center rounded-[12px] bg-white">
                                <Text className="text-[13px] font-bold text-ink-faint">
                                  Photo
                                </Text>
                              </View>
                            )}
                            <View className="min-w-0 flex-1">
                              <Text className="text-[16px] font-extrabold text-ink">
                                {item.name}
                              </Text>
                              <Text className="mt-0.5 text-[14px] font-medium text-ink-soft">
                                {item.price.toLocaleString("fr-FR")} FCFA
                                {item.available === false
                                  ? " · indisponible"
                                  : ""}
                              </Text>
                            </View>
                            <Text className="text-[14px] font-bold text-brand">
                              Modifier
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  ) : (
                    <Text className="text-[15px] font-medium leading-5 text-ink-soft">
                      Aucun plat pour l’instant. Ajoutez-en un — il restera privé
                      tant que le restaurant n’est pas visible.
                    </Text>
                  )}
                  <Text className="text-[15px] font-extrabold text-ink">
                    {editingItemId ? "Modifier le plat" : "Nouveau plat"}
                  </Text>
                  <TextField
                    label="Nom du plat"
                    value={menuName}
                    onChangeText={(value) => {
                      setMenuName(value);
                      if (fieldErrors.menuName) {
                        setFieldErrors((current) => ({
                          ...current,
                          menuName: undefined,
                        }));
                      }
                    }}
                    placeholder="Ndolé complet"
                    error={fieldErrors.menuName}
                  />
                  <TextField
                    label="Description (optionnel)"
                    value={menuDescription}
                    onChangeText={setMenuDescription}
                    placeholder="Accompagné de plantain…"
                  />
                  <TextField
                    label="Prix (FCFA)"
                    value={menuPrice}
                    onChangeText={setMenuPrice}
                    keyboardType="numeric"
                  />
                  {imagePreview ? (
                    <Image
                      source={{ uri: imagePreview }}
                      style={{
                        width: "100%",
                        height: 160,
                        borderRadius: 16,
                      }}
                      contentFit="cover"
                    />
                  ) : null}
                  <Button
                    label={
                      imageCooldown > 0
                        ? `Photo en scan… ${imageCooldown} s`
                        : imagePreview
                          ? "Changer la photo"
                          : "Ajouter une photo"
                    }
                    variant="outline"
                    onPress={() => void onUploadMenuImage()}
                    disabled={busy}
                  />
                  <Button
                    label={editingItemId ? "Enregistrer le plat" : "Publier le plat"}
                    onPress={() => void onSaveMenuItem()}
                    loading={busy}
                    disabled={!!(imageRef && imageCooldown > 0)}
                  />
                  {editingItemId ? (
                    <Button
                      label="Annuler"
                      variant="outline"
                      onPress={resetMenuForm}
                    />
                  ) : null}
                </View>
              </StepCard>
            ) : null}
          </ScrollView>

          <View className="border-t border-cream-border bg-cream-bg px-[22px]">
            <Pressable
              onPress={() => void onLogout()}
              disabled={busy}
              hitSlop={8}
              className="items-center py-3.5 active:opacity-60"
            >
              <Text className="text-[16px] font-semibold text-ink-muted">
                Se déconnecter
              </Text>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

function ActivationBanner({
  status,
  kycStatus,
  locationSet,
  busy,
  onRefresh,
  onReconfirm,
  onOpenKyc,
  onOpenLocation,
}: {
  status?: string;
  kycStatus: string;
  locationSet: boolean;
  busy: boolean;
  onRefresh: () => void;
  onReconfirm: () => void;
  onOpenKyc: () => void;
  onOpenLocation: () => void;
}) {
  if (status === "active") return null;

  const validatedWaitingFlip = kycStatus === "validated" && locationSet;
  const inReview = kycStatus === "submitted" && locationSet;
  const rejected = kycStatus === "rejected";

  const title = rejected
    ? "Dossier refusé"
    : validatedWaitingFlip
      ? "Presque visible"
      : inReview
        ? "Dossier en revue"
        : "Pas encore visible";
  const body = rejected
    ? "Corrigez vos pièces puis renvoyez le dossier. Horaires et menu restent accessibles."
    : validatedWaitingFlip
      ? "Le dossier est validé. Reconfirmez l’adresse pour activer le restaurant."
      : inReview
        ? "L’équipe vérifie vos pièces. Horaires et menu restent accessibles — votre restaurant n’est pas encore visible."
        : "Envoyez le dossier et l’adresse pour apparaître. Vous pouvez déjà régler horaires et menu.";

  return (
    <View className="mx-[22px] mb-3 rounded-[18px] border border-amber/35 bg-amber/12 px-4 py-3.5">
      <Text className="text-[16px] font-extrabold text-ink">{title}</Text>
      <Text className="mt-1 text-[14px] font-medium leading-4 text-ink-soft">
        {body}
      </Text>
      <View className="mt-3 flex-row flex-wrap gap-2">
        {rejected ? (
          <BannerAction label="Ouvrir le dossier" onPress={onOpenKyc} />
        ) : null}
        {!locationSet ? (
          <BannerAction label="Ajouter l’adresse" onPress={onOpenLocation} />
        ) : null}
        {kycStatus === "pending" ? (
          <BannerAction label="Compléter le dossier" onPress={onOpenKyc} />
        ) : null}
        {locationSet ? (
          <BannerAction
            label="Reconfirmer l’adresse"
            onPress={onReconfirm}
            disabled={busy}
          />
        ) : null}
        <BannerAction label="Actualiser" onPress={onRefresh} disabled={busy} />
      </View>
    </View>
  );
}

function BannerAction({
  label,
  onPress,
  disabled,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      className="rounded-full bg-white px-3 py-1.5 active:opacity-70"
    >
      <Text className="text-[14px] font-bold text-brand-dark">{label}</Text>
    </Pressable>
  );
}

function KycReadonlyRow({ label, value }: { label: string; value: string }) {
  return (
    <View>
      <Text className="text-[13px] font-bold uppercase tracking-wide text-ink-faint">
        {label}
      </Text>
      <Text className="mt-0.5 text-[16px] font-extrabold text-ink">{value}</Text>
    </View>
  );
}

function StatusChip({
  label,
  tone = "neutral",
}: {
  label: string;
  tone?: "neutral" | "brand" | "success" | "warn";
}) {
  const surface = {
    neutral: "border-cream-borderStrong bg-white",
    brand: "border-brand/20 bg-brand-tint",
    success: "border-success/25 bg-success/10",
    warn: "border-amber/35 bg-amber/15",
  }[tone];
  const text = {
    neutral: "text-ink-soft",
    brand: "text-brand-dark",
    success: "text-success",
    warn: "text-brand-dark",
  }[tone];
  return (
    <View className={`rounded-full border px-2.5 py-1 ${surface}`}>
      <Text className={`text-[13px] font-bold ${text}`}>{label}</Text>
    </View>
  );
}

function StepCard({
  step,
  title,
  subtitle,
  children,
}: {
  step: number;
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <View className="rounded-[22px] border border-cream-border bg-white p-5">
      <View className="mb-5 flex-row items-start gap-3">
        <View className="mt-0.5 h-8 w-8 items-center justify-center rounded-full bg-brand">
          <Text className="text-[15px] font-extrabold text-white">{step}</Text>
        </View>
        <View className="min-w-0 flex-1">
          <Text className="text-[18px] font-extrabold text-ink">{title}</Text>
          <Text className="mt-1 text-[15px] font-medium leading-5 text-ink-soft">
            {subtitle}
          </Text>
        </View>
      </View>
      {children}
    </View>
  );
}
