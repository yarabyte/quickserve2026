/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./app/**/*.{js,jsx,ts,tsx}", "./components/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      fontFamily: {
        sans: ["PlusJakartaSans_400Regular"],
        medium: ["PlusJakartaSans_500Medium"],
        semibold: ["PlusJakartaSans_600SemiBold"],
        bold: ["PlusJakartaSans_700Bold"],
        extrabold: ["PlusJakartaSans_800ExtraBold"],
      },
      colors: {
        // Customer app — warm cream / orange theme
        cream: {
          bg: "#F2EBE1",
          card: "#FBF6EF",
          border: "#EFE7DC",
          borderStrong: "#D8CFC2",
        },
        ink: {
          DEFAULT: "#211C18",
          soft: "#4A423B",
          muted: "#8C8279",
          faint: "#A79C8D",
          hint: "#B0A594",
        },
        brand: {
          DEFAULT: "#EE5A24",
          dark: "#C9410F",
          tint: "#FCE9E1",
        },
        // Courier app — dark theme
        night: {
          // Courier app. Neutral near-black, not brown (decided 2026-12-15).
          bg: "#0B0C0E",
          card: "#16181B",
          cardAlt: "#111214",
          border: "#26292E",
          borderAlt: "#1E2024",
          well: "#202328",
          wellBrand: "#2C1A12",
        },
        cloud: {
          DEFAULT: "#F4F4F5",
          muted: "#A3A3AD",
          faint: "#8A8A94",
        },
        amber: "#F79256",
        success: "#17B877",
      },
      // Keep in sync with lib/design/tokens.ts (a test checks it).
      fontSize: {
        micro: "12px",
        caption: "13px",
        small: "14px",
        body: "15px",
        bodyLg: "16px",
        lead: "17px",
        title: "18px",
        titleLg: "20px",
        heading: "22px",
        headingLg: "24px",
        display: "28px",
        displayLg: "34px",
        hero: "40px",
      },
      borderRadius: {
        chip: "12px",
        control: "16px",
        tile: "18px",
        row: "20px",
        card: "22px",
        sheet: "28px",
      },
      spacing: {
        screen: "22px",
      },
    },
  },
  plugins: [],
};
