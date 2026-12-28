const { heroui } = require("@heroui/react");

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
    "./node_modules/@heroui/react/node_modules/@heroui/theme/dist/**/*.{js,mjs,ts,jsx,tsx}",
    "./node_modules/@heroui/theme/dist/**/*.{js,mjs,ts,jsx,tsx}",
  ],
  darkMode: "class",
  theme: {
    extend: {
      fontFamily: {
        sans: [
          "Inter",
          "Segoe UI",
          "PingFang SC",
          "Hiragino Sans GB",
          "Microsoft YaHei",
          "Noto Sans SC",
          "system-ui",
          "sans-serif",
        ],
        mono: ["JetBrains Mono", "Cascadia Code", "Consolas", "ui-monospace", "monospace"],
      },
      boxShadow: {
        glass: "0 18px 50px -24px rgba(8, 10, 24, 0.45)",
      },
    },
  },
  plugins: [
    heroui({
      layout: {
        radius: { small: "8px", medium: "12px", large: "16px" },
        borderWidth: { small: "1px", medium: "1px", large: "2px" },
      },
      themes: {
        light: {
          colors: {
            background: "#f5f6fb",
            foreground: "#14162a",
            focus: "#4f46e5",
            primary: {
              50: "#eef2ff",
              100: "#e0e7ff",
              200: "#c7d2fe",
              300: "#a5b4fc",
              400: "#818cf8",
              500: "#6366f1",
              600: "#4f46e5",
              700: "#4338ca",
              800: "#3730a3",
              900: "#312e81",
              DEFAULT: "#4f46e5",
              foreground: "#ffffff",
            },
            success: {
              DEFAULT: "#0d9488",
              foreground: "#ffffff",
            },
            warning: {
              DEFAULT: "#d97706",
              foreground: "#ffffff",
            },
            danger: {
              DEFAULT: "#e11d48",
              foreground: "#ffffff",
            },
          },
        },
        dark: {
          colors: {
            background: "#0a0c14",
            foreground: "#eef0f8",
            focus: "#818cf8",
            content1: "#12151f",
            content2: "#181c2a",
            content3: "#202537",
            content4: "#2a3046",
            primary: {
              50: "#1e1b4b",
              100: "#312e81",
              200: "#3730a3",
              300: "#4338ca",
              400: "#6366f1",
              500: "#818cf8",
              600: "#a5b4fc",
              700: "#c7d2fe",
              800: "#e0e7ff",
              900: "#eef2ff",
              DEFAULT: "#818cf8",
              foreground: "#0b0d1a",
            },
            success: {
              DEFAULT: "#2dd4bf",
              foreground: "#042f2e",
            },
            warning: {
              DEFAULT: "#fbbf24",
              foreground: "#451a03",
            },
            danger: {
              DEFAULT: "#fb7185",
              foreground: "#4c0519",
            },
          },
        },
      },
    }),
  ],
};
