import type { Config } from "tailwindcss";

const role = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-poppins)", "system-ui", "sans-serif"],
      },
      // Colour roles; values live in src/app/globals.css.
      colors: {
        page: role("page"),
        card: role("card"),
        ink: role("ink"),
        soft: role("soft"),
        muted: role("muted"),
        line: role("line"),
        fill: role("fill"),
        field: role("field"),
        btn: { DEFAULT: role("btn"), hover: role("btn-hover"), ink: role("btn-ink") },
        ok: role("ok"),
        warn: role("warn"),
        bad: role("bad"),
        qr: role("qr"),
      },
    },
  },
  plugins: [],
};

export default config;
