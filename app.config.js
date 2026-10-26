const isCourier = process.env.EXPO_PUBLIC_APP_VARIANT === "courier";

const EAS_OWNER = "shakemill";

const EAS_PROJECT_IDS = {
  consumer: "35e27224-2705-4d69-a652-1245abc4e18b",
  courier: "e68d5010-774c-4894-b04d-8894ca3a7c37",
};

const COURIER_LOCATION_TEXT =
  "Quick Serve Coursier utilise ta position pour te proposer des courses à proximité.";

function courierPlugin(plugin) {
  const name = Array.isArray(plugin) ? plugin[0] : plugin;
  if (name === "expo-location") {
    return ["expo-location", { ...plugin[1], locationWhenInUsePermission: COURIER_LOCATION_TEXT }];
  }
  if (name === "expo-image-picker") {
    return [
      "expo-image-picker",
      {
        photosPermission:
          "Quick Serve Coursier a besoin d’accéder à tes photos pour tes documents et ta photo de profil.",
        cameraPermission:
          "Quick Serve Coursier utilise l’appareil photo pour la preuve de livraison et tes documents.",
        microphonePermission: false,
      },
    ];
  }
  return plugin;
}

module.exports = ({ config }) => {
  const { NSSupportsLiveActivities, NSSupportsLiveActivitiesFrequentUpdates, ...baseInfoPlist } =
    config.ios.infoPlist;

  return {
    ...config,
    name: isCourier ? "Quick Serve Coursier" : "Quick Serve",
    slug: isCourier ? "quickserve-courier" : "quickserve",
    scheme: isCourier ? "quickservecourier" : "quickserve",
    owner: EAS_OWNER,
    ios: {
      ...config.ios,
      bundleIdentifier: isCourier ? "com.quickserve.courier" : "com.quickserve.app",
      infoPlist: isCourier
        ? { ...baseInfoPlist, NSLocationWhenInUseUsageDescription: COURIER_LOCATION_TEXT }
        : config.ios.infoPlist,
    },
    android: {
      ...config.android,
      package: isCourier ? "com.quickserve.courier" : "com.quickserve.app",
    },
    // Live Activities (Dynamic Island) only exist for customer order tracking.
    plugins: isCourier
      ? config.plugins.filter((plugin) => plugin !== "expo-live-activity").map(courierPlugin)
      : config.plugins,
    extra: {
      ...(config.extra ?? {}),
      appVariant: isCourier ? "courier" : "consumer",
      eas: { projectId: EAS_PROJECT_IDS[isCourier ? "courier" : "consumer"] },
    },
  };
};
