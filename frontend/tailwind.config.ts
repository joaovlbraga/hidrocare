import type { Config } from "tailwindcss";

export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          "var(--font-sans)",
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "ui-sans-serif",
          "system-ui",
          "sans-serif",
        ],
        mono: [
          "var(--font-mono)",
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "Monaco",
          "Consolas",
          "monospace",
        ],
      },
      colors: {
        canvas: "#F5F7FA",
        hospital: {
          50: "#eef5fa",
          100: "#d7e7f4",
          200: "#b3d1ea",
          300: "#7fb0dc",
          400: "#4789c7",
          500: "#1e67ab",
          600: "#145996",
          700: "#0F4C81",
          800: "#0c3d68",
          900: "#0b2f50",
          950: "#071e35",
        },
        status: {
          stable: { bg: "#ecfdf5", fg: "#065f46", border: "#a7f3d0", solid: "#059669" },
          warning: { bg: "#fffbeb", fg: "#92400e", border: "#fde68a", solid: "#d97706" },
          critical: { bg: "#fef2f2", fg: "#991b1b", border: "#fecaca", solid: "#dc2626" },
        },
      },
      borderRadius: {
        xl: "0.875rem",
        "2xl": "1.125rem",
      },
      boxShadow: {
        card: "0 1px 2px rgba(15, 23, 42, 0.04), 0 4px 12px rgba(15, 23, 42, 0.02)",
        "card-hover": "0 4px 12px -2px rgba(15, 23, 42, 0.07), 0 2px 6px -2px rgba(15, 23, 42, 0.04)",
      },
      keyframes: {
        "fade-in": { from: { opacity: "0", transform: "translateY(4px)" }, to: { opacity: "1", transform: "translateY(0)" } },
        "pulse-soft": { "0%, 100%": { opacity: "1" }, "50%": { opacity: "0.5" } },
      },
      animation: {
        "fade-in": "fade-in 0.22s ease-out",
        "pulse-soft": "pulse-soft 1.8s ease-in-out infinite",
      },
    },
  },
  plugins: [],
} satisfies Config;
