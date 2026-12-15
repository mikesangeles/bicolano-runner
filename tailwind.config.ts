import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}"
  ],
  theme: {
    extend: {
      colors: {
        chili: {
          DEFAULT: "#D1161B",
          hover: "#EF2329"
        },
        flame: {
          orange: "#F97316",
          gold: "#E2B812"
        },
        sili: {
          green: "#16A34A"
        }
      }
    }
  },
  plugins: []
};

export default config;
