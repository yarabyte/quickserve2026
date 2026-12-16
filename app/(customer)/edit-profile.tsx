import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import {
  Alert,
  Dimensions,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  CheckCircle,
  Lock,
  Mail,
  MapPin,
  Pencil,
  Phone,
  User,
} from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { SectionLabel } from "@/components/ui/SectionLabel";
import { TextField } from "@/components/ui/TextField";
import { useProfile } from "@/context/ProfileContext";
import { ApiError } from "@/lib/api/client";
import {
  uploadProfileAvatar,
  uploadProfileKycDocument,
} from "@/lib/api/profileMedia";
import { cardShadow, softShadow } from "@/lib/shadows";

export default function EditProfile() {
  const { profile, updateProfile } = useProfile();
  const [name, setName] = useState(profile.name);
  const [email, setEmail] = useState(profile.email);
  const [phone, setPhone] = useState(profile.phone);
  const [address, setAddress] = useState(profile.address);
  const [addressDetail, setAddressDetail] = useState(profile.addressDetail);
  const [avatar, setAvatar] = useState(profile.avatar);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [keyboardOverlap, setKeyboardOverlap] = useState(0);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const showSub = Keyboard.addListener(showEvent, (event) => {
      const windowHeight = Dimensions.get("window").height;
      setKeyboardOverlap(
        Math.max(0, windowHeight - event.endCoordinates.screenY)
      );
    });
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardOverlap(0));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  useEffect(() => {
    setName(profile.name);
    setEmail(profile.email);
    setPhone(profile.phone);
    setAddress(profile.address);
    setAddressDetail(profile.addressDetail);
    setAvatar(profile.avatar);
  }, [profile]);

  const pickPhoto = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        "Permission requise",
        "Autorisez l’accès à vos photos pour changer votre photo de profil."
      );
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });

    if (!result.canceled && result.assets[0]?.uri) {
      setAvatar(result.assets[0].uri);
    }
  };

  const pickKyc = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.8,
    });
    if (result.canceled || !result.assets[0]?.uri) return;
    try {
      const uploaded = await uploadProfileKycDocument({
        fileUri: result.assets[0].uri,
        mimeType: result.assets[0].mimeType || "image/jpeg",
        fileName: result.assets[0].fileName || "kyc.jpg",
      });
      Alert.alert(
        "Document envoyé",
        uploaded.av_status
          ? `Contrôle antivirus : ${uploaded.av_status}. Aucune revue KYC n’existe pour un client.`
          : "Document stocké."
      );
    } catch {
      Alert.alert("Document", "Envoi impossible. Réessayez.");
    }
  };

  const save = async () => {
    if (!name.trim() || !address.trim()) {
      setError("Merci de renseigner au moins votre nom et votre adresse.");
      return;
    }
    if (!email.trim() && !phone.trim()) {
      setError("Ajoutez un e-mail ou un numéro de téléphone.");
      return;
    }
    if (email.trim() && !email.includes("@")) {
      setError("Merci d'entrer une adresse e-mail valide.");
      return;
    }
    setError("");
    Keyboard.dismiss();
    setSaving(true);
    try {
      let nextAvatar = /^https?:/i.test(avatar.trim())
        ? avatar.trim()
        : profile.avatar;
      if (avatar.trim() && !/^https?:/i.test(avatar.trim())) {
        try {
          const uploaded = await uploadProfileAvatar({
            fileUri: avatar,
            mimeType: "image/jpeg",
            fileName: "avatar.jpg",
          });
          if (uploaded?.url) nextAvatar = uploaded.url;
        } catch (err) {
          nextAvatar = /^https?:/i.test(profile.avatar) ? profile.avatar : "";
          setError(
            err instanceof ApiError
              ? `Photo non envoyée : ${err.problem.userMessage}`
              : "La photo n’a pas pu être envoyée. Le reste du profil est enregistré."
          );
        }
      }
      await updateProfile({
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        address: address.trim(),
        addressDetail: addressDetail.trim(),
        avatar: nextAvatar,
      });
      setShowSuccess(true);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.problem.userMessage
          : err instanceof Error && err.message
            ? err.message
            : "Impossible d’enregistrer le profil. Réessayez."
      );
    } finally {
      setSaving(false);
    }
  };

  const closeSuccess = () => {
    setShowSuccess(false);
    router.back();
  };

  return (
    <View className="flex-1 bg-cream-bg">
      <ScreenHeader title="Modifier le profil" />

      <View className="flex-1">
          <ScrollView
            className="flex-1"
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: 28 }}
          >
            <View className="items-center px-[22px] pb-2 pt-6">
              <View className="relative">
                <View
                  className="h-[100px] w-[100px] overflow-hidden rounded-full border-[3px] border-white"
                  style={styles.avatarShadow}
                >
                  <Image
                    source={{ uri: avatar }}
                    style={{ flex: 1 }}
                    contentFit="cover"
                  />
                </View>
                <Pressable
                  onPress={pickPhoto}
                  className="absolute bottom-0.5 right-0.5 h-9 w-9 items-center justify-center rounded-full bg-brand active:bg-brand-dark"
                  style={styles.badgeShadow}
                >
                  <Pencil size={15} color="#fff" />
                </Pressable>
              </View>
              <Text
                onPress={pickPhoto}
                className="mt-3 text-[15px] font-semibold text-brand"
              >
                Changer la photo
              </Text>
              <Text
                onPress={() => void pickKyc()}
                className="mt-2 text-[15px] font-semibold text-ink-muted"
              >
                Envoyer un document d’identité
              </Text>
            </View>

            <View
              className="mx-[22px] mt-5 gap-3.5 rounded-[22px] border border-cream-border bg-white p-4"
              style={cardShadow}
            >
              <SectionLabel>INFORMATIONS PERSONNELLES</SectionLabel>
              <TextField
                label="Nom complet"
                icon={<User size={20} color="#EE5A24" strokeWidth={2} />}
                placeholder="Votre nom"
                value={name}
                onChangeText={(v) => {
                  setName(v);
                  if (error) setError("");
                }}
                autoComplete="name"
              />
              <TextField
                label="E-mail"
                icon={<Mail size={20} />}
                placeholder="vous@exemple.com"
                value={email}
                onChangeText={(v) => {
                  setEmail(v);
                  if (error) setError("");
                }}
                autoCapitalize="none"
                keyboardType="email-address"
                autoComplete="email"
              />
              <TextField
                label="Téléphone"
                icon={<Phone size={20} color="#EE5A24" />}
                placeholder="06 12 34 56 78"
                value={phone}
                onChangeText={(v) => {
                  setPhone(v);
                  if (error) setError("");
                }}
                keyboardType="phone-pad"
                autoComplete="tel"
              />
            </View>

            <View
              className="mx-[22px] mt-3.5 gap-3.5 rounded-[22px] border border-cream-border bg-white p-4"
              style={cardShadow}
            >
              <SectionLabel>ADRESSE DE LIVRAISON</SectionLabel>
              <TextField
                label="Adresse"
                icon={<MapPin size={20} />}
                placeholder="Adresse de livraison"
                value={address}
                onChangeText={(v) => {
                  setAddress(v);
                  if (error) setError("");
                }}
                autoComplete="street-address"
              />
              <TextField
                label="Complément (optionnel)"
                icon={<MapPin size={20} color="#8C8279" />}
                placeholder="Étage, digicode…"
                value={addressDetail}
                onChangeText={setAddressDetail}
              />
            </View>

            <Pressable
              onPress={() => router.push("/(customer)/change-password")}
              className="mx-[22px] mt-3.5 rounded-[22px] border border-cream-border bg-white p-4 active:opacity-90"
              style={softShadow}
            >
              <View className="flex-row items-center gap-3">
                <View className="h-11 w-11 items-center justify-center rounded-[13px] bg-brand-tint">
                  <Lock size={20} color="#EE5A24" />
                </View>
                <View className="flex-1">
                  <Text className="text-[16px] font-bold text-ink">
                    Mot de passe
                  </Text>
                  <Text className="mt-0.5 text-[14px] font-medium text-ink-muted">
                    Modifier votre mot de passe
                  </Text>
                </View>
                <Text className="text-[15px] font-bold text-brand">Modifier</Text>
              </View>
            </Pressable>

            {error ? (
              <Text className="mx-[22px] mt-4 text-[15px] font-semibold text-red-500">
                {error}
              </Text>
            ) : null}
          </ScrollView>

          <View
            className="border-t border-cream-border bg-cream-card px-[22px] pt-3.5"
            style={{
              paddingBottom:
                keyboardOverlap > 0
                  ? keyboardOverlap + 12
                  : Math.max(insets.bottom, 12),
            }}
          >
            <Button label="Enregistrer" onPress={save} loading={saving} />
          </View>
      </View>

      <Modal
        visible={showSuccess}
        transparent
        animationType="fade"
        onRequestClose={closeSuccess}
      >
        <View className="flex-1 items-center justify-center bg-black/45 px-8">
          <View
            className="w-full max-w-[320px] items-center rounded-[28px] border border-cream-border bg-cream-card px-6 pb-5 pt-7"
            style={cardShadow}
          >
            <View className="mb-4 h-[68px] w-[68px] items-center justify-center rounded-full bg-success/15">
              <CheckCircle size={34} color="#17B877" strokeWidth={2.2} />
            </View>
            <Text className="text-center text-[20px] font-extrabold tracking-tight text-ink">
              Profil mis à jour
            </Text>
            <Text className="mt-2 text-center text-[16px] font-medium leading-5 text-ink-muted">
              Vos informations ont bien été enregistrées.
            </Text>
            <View className="mt-5 w-full">
              <Button label="Parfait" onPress={closeSuccess} variant="success" />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  avatarShadow: {
    ...Platform.select({
      ios: {
        shadowColor: "#211C18",
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.12,
        shadowRadius: 10,
      },
      android: { elevation: 3 },
      default: {},
    }),
  },
  badgeShadow: {
    ...Platform.select({
      ios: {
        shadowColor: "#EE5A24",
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.35,
        shadowRadius: 6,
      },
      android: { elevation: 3 },
      default: {},
    }),
  },
});
