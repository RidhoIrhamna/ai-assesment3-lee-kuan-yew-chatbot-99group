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
        paper: "var(--color-background)",
        folio: "var(--color-surface)",
        dossier: "var(--color-surface-subtle)",
        ink: {
          primary: "var(--color-ink-primary)",
          secondary: "var(--color-ink-secondary)",
          muted: "var(--color-ink-muted)",
        },
        crimson: {
          DEFAULT: "var(--color-accent-primary)",
          hover: "var(--color-accent-hover)",
          soft: "var(--color-accent-soft)",
        },
        rule: {
          subtle: "var(--color-border-subtle)",
          strong: "var(--color-border-strong)",
        },
        status: {
          ok: "var(--color-status-ok)",
          warn: "var(--color-status-warn)",
        },
      },
      fontFamily: {
        display: ["var(--font-newsreader)", "Georgia", "serif"],
        sans: ["var(--font-plex-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-plex-mono)", "monospace"],
      },
      borderRadius: {
        editorial: "2px",
        folio: "4px",
        card: "6px",
      },
    },
  },
  plugins: [],
};

export default config;
