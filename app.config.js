const path = require("path");
const fs = require("fs");

const isCourier = process.env.EXPO_PUBLIC_APP_VARIANT === "courier";

const EAS_OWNER = "shakemill";

const EAS_PROJECT_IDS = {
  consumer: "35e27224-2705-4d69-a652-1245abc4e18b",
  courier: "e68d5010-774c-4894-b04d-8894ca3a7c37",
};

const COURIER_LOCATION_TEXT =
  "Quick Serve Coursier utilise votre position pour vous proposer des courses à proximité.";

const COURIER_BG_LOCATION_TEXT =
  "Quick Serve Coursier utilise votre position en arrière-plan pour rester visible pendant votre service et recevoir des offres.";

function courierPlugin(plugin) {
  const name = Array.isArray(plugin) ? plugin[0] : plugin;
  if (name === "expo-location") {
    return [
      "expo-location",
      {
        ...(typeof plugin[1] === "object" && plugin[1] ? plugin[1] : {}),
        locationWhenInUsePermission: COURIER_LOCATION_TEXT,
        locationAlwaysAndWhenInUsePermission: COURIER_BG_LOCATION_TEXT,
        locationAlwaysPermission: COURIER_BG_LOCATION_TEXT,
        isIosBackgroundLocationEnabled: true,
        isAndroidBackgroundLocationEnabled: true,
        isAndroidForegroundServiceEnabled: true,
      },
    ];
  }
  if (name === "expo-image-picker") {
    return [
      "expo-image-picker",
      {
        photosPermission:
          "Quick Serve Coursier a besoin d’accéder à vos photos pour vos documents et votre photo de profil.",
        cameraPermission:
          "Quick Serve Coursier utilise l’appareil photo pour la preuve de livraison et vos documents.",
        microphonePermission: false,
      },
    ];
  }
  return plugin;
}

function firebaseRel(fileName) {
  const rel = path.join("firebase", isCourier ? "courier" : "consumer", fileName);
  return fs.existsSync(path.join(__dirname, rel)) ? `./${rel.replace(/\\/g, "/")}` : undefined;
}

module.exports = ({ config }) => {
  const { NSSupportsLiveActivities, NSSupportsLiveActivitiesFrequentUpdates, ...baseInfoPlist } =
    config.ios.infoPlist;

  const bundleIdentifier = isCourier
    ? "com.hrskills.quickservecourier"
    : "com.hrskills.quickserve";

  const iosGoogle = firebaseRel("GoogleService-Info.plist");
  const androidGoogle = firebaseRel("google-services.json");

  const basePlugins = isCourier
    ? config.plugins.filter((plugin) => plugin !== "expo-live-activity").map(courierPlugin)
    : config.plugins;

  const plugins = [
    ...basePlugins.map((plugin) => {
      if (!isCourier) return plugin;
      const name = Array.isArray(plugin) ? plugin[0] : plugin;
      if (name !== "expo-splash-screen") return plugin;
      return [
        "expo-splash-screen",
        {
          ...(typeof plugin[1] === "object" && plugin[1] ? plugin[1] : {}),
          backgroundColor: "#0E0C0B",
          image: "./assets/courier/splash-icon.png",
        },
      ];
    }),
    "@react-native-firebase/app",
    "@react-native-firebase/messaging",
    // RN Firebase v27 (SPM) requires dynamic frameworks on iOS.
    [
      "expo-build-properties",
      {
        ios: {
          useFrameworks: "dynamic",
        },
      },
    ],
    "expo-task-manager",
    // Scan du QR code de remise : réservé au coursier. Le client n'a pas à
    // demander la caméra (voir blockedPermissions plus bas).
    ...(isCourier
      ? [
          [
            "expo-camera",
            {
              cameraPermission:
                "Quick Serve Coursier utilise l’appareil photo pour scanner le QR code de remise du client.",
              microphonePermission: false,
              recordAudioAndroid: false,
            },
          ],
        ]
      : []),
  ];

  const courierInfoPlist = {
    ...baseInfoPlist,
    NSLocationWhenInUseUsageDescription: COURIER_LOCATION_TEXT,
    NSLocationAlwaysAndWhenInUseUsageDescription: COURIER_BG_LOCATION_TEXT,
    NSLocationAlwaysUsageDescription: COURIER_BG_LOCATION_TEXT,
    NSMotionUsageDescription:
      "Quick Serve Coursier utilise les capteurs de mouvement pour affiner votre position pendant les courses.",
    UIBackgroundModes: ["location", "remote-notification", "fetch"],
  };

  return {
    ...config,
    name: isCourier ? "Quick Serve Coursier" : "Quick Serve Main",
    slug: isCourier ? "quickserve-courier" : "quickserve",
    scheme: isCourier ? "quickservecourier" : "quickserve",
    owner: EAS_OWNER,
    ...(isCourier
      ? {
          icon: "./assets/courier/icon.png",
        }
      : {}),
    ios: {
      ...config.ios,
      bundleIdentifier,
      ...(iosGoogle ? { googleServicesFile: iosGoogle } : {}),
      infoPlist: isCourier ? courierInfoPlist : config.ios.infoPlist,
    },
    android: {
      ...config.android,
      package: bundleIdentifier,
      ...(androidGoogle ? { googleServicesFile: androidGoogle } : {}),
      ...(isCourier
        ? {
            adaptiveIcon: {
              ...(config.android?.adaptiveIcon ?? {}),
              backgroundColor: "#0E0C0B",
              foregroundImage: "./assets/courier/android-icon-foreground.png",
              backgroundImage: "./assets/courier/android-icon-background.png",
              monochromeImage: "./assets/courier/android-icon-monochrome.png",
            },
          }
        : {}),
      // expo-camera est lié aux deux builds et son manifeste ajoute CAMERA :
      // l'app client ne s'en sert pas, elle ne doit pas la demander.
      ...(isCourier
        ? {}
        : {
            blockedPermissions: [
              "android.permission.CAMERA",
              "android.permission.RECORD_AUDIO",
            ],
          }),
      permissions: [
        ...new Set([
          ...(config.android?.permissions ?? []),
          "ACCESS_COARSE_LOCATION",
          "ACCESS_FINE_LOCATION",
          "POST_NOTIFICATIONS",
          ...(isCourier
            ? [
                "ACCESS_BACKGROUND_LOCATION",
                "FOREGROUND_SERVICE",
                "FOREGROUND_SERVICE_LOCATION",
              ]
            : []),
        ]),
      ],
    },
    plugins,
    extra: {
      ...(config.extra ?? {}),
      appVariant: isCourier ? "courier" : "consumer",
      eas: {
        ...(config.extra?.eas ?? {}),
        projectId: EAS_PROJECT_IDS[isCourier ? "courier" : "consumer"],
        build: {
          ...(config.extra?.eas?.build ?? {}),
          experimental: {
            ...(config.extra?.eas?.build?.experimental ?? {}),
            ios: {
              ...(config.extra?.eas?.build?.experimental?.ios ?? {}),
              appExtensions: isCourier
                ? []
                : [
                    {
                      targetName: "LiveActivity",
                      bundleIdentifier: `${bundleIdentifier}.LiveActivity`,
                    },
                  ],
            },
          },
        },
      },
    },
  };
};
