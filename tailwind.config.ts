import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        paper: {
          50: "#ffffff",
          100: "#f7f5f0",
          200: "#efeae0",
          300: "#e4ddd0",
        },
        rule: {
          DEFAULT: "#d4cec2",
          strong: "#b8b0a0",
        },
        ink: {
          DEFAULT: "#141614",
          muted: "#4d524c",
          subtle: "#737870",
        },
        turf: {
          DEFAULT: "#166534",
          dark: "#114d28",
          soft: "#e7f2eb",
          mid: "#2d7d4c",
        },
        ochre: {
          DEFAULT: "#9a5404",
          soft: "#f7eee1",
        },
        clay: {
          DEFAULT: "#9f2f24",
          soft: "#f6e7e5",
        },
      },
      fontFamily: {
        serif: [
          "Georgia",
          '"Iowan Old Style"',
          '"Palatino Linotype"',
          '"Book Antiqua"',
          "serif",
        ],
        sans: [
          '"Helvetica Neue"',
          "Helvetica",
          "Arial",
          "-apple-system",
          "BlinkMacSystemFont",
          "sans-serif",
        ],
        mono: [
          '"SF Mono"',
          "ui-monospace",
          "Menlo",
          "Monaco",
          "Consolas",
          "monospace",
        ],
      },
    },
  },
  plugins: [],
};

export default config;
