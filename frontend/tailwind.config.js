/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "#101114",
        sidebar: "#15161A",
        card: "#1B1D22",
        accent: "#A78BFA",
        secondary: "#7DAAFF",
        primary: "#F4F2EE",
        muted: "#92939D",
        border: "#303139"
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "sans-serif"],
        editorial: ["DM Serif Display", "Georgia", "serif"]
      }
    }
  },
  plugins: []
};
