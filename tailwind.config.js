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
          bg: "#17120E",
          card: "#241D16",
          cardAlt: "#1E1712",
          border: "#34291F",
          borderAlt: "#2E241B",
          well: "#3A2E22",
          wellBrand: "#3A1D10",
        },
        cloud: {
          DEFAULT: "#F5EFE6",
          muted: "#A99C89",
          faint: "#7C7160",
        },
        amber: "#F79256",
        success: "#17B877",
      },
      borderRadius: {
        card: "22px",
        row: "20px",
        control: "16px",
      },
    },
  },
  plugins: [],
};
