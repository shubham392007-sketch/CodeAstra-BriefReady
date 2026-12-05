import type { Config } from "tailwindcss";
import animate from "tailwindcss-animate";

const config: Config = {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        cream: "#F4F0E8",
        "cream-2": "#EEE5DB",
        taupe: "#D8CFC7",
        ink: "#231F20",
        "ink-2": "#3A3536",
        haldi: "#F2DF3F",
        kesari: "#FA5A00",
        mor: "#8FCDEE",
        rani: "#F37EE5",
        neem: "#22D36C",
        jamun: "#5B4EF0",
        border: "hsl(var(--border))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
      },
      fontFamily: {
        display: ["Anton", "Teko", "Impact", "sans-serif"],
        body: ['"Montserrat Alternates"', "Montserrat", "system-ui", "sans-serif"],
        ui: ["Inter", "system-ui", "sans-serif"],
        deva: ["Teko", '"Baloo 2"', '"Noto Sans Devanagari"', "sans-serif"],
        mono: ['"JetBrains Mono"', "ui-monospace", "monospace"],
      },
      borderRadius: {
        sm: "6px",
        md: "12px",
        lg: "16px",
        xl: "28px",
        section: "clamp(48px, 7vw, 120px)",
      },
      boxShadow: {
        btn: "3px 3px 0 0 #231F20",
        "btn-lg": "4px 4px 0 0 #231F20",
        "btn-soft": "3px 3px 0 0 #6B6768",
        sticker: "2px 2px 0 0 #231F20",
        card: "6px 6px 0 0 #231F20",
        frame: "8px 8px 0 0 #F37EE5",
        "frame-neem": "8px 8px 0 0 #22D36C",
        "frame-haldi": "8px 8px 0 0 #F2DF3F",
      },
      keyframes: {
        marq: { to: { transform: "translateX(-50%)" } },
        spinSlow: { to: { transform: "rotate(360deg)" } },
        float: { "50%": { transform: "translateY(-6px)" } },
      },
      animation: {
        marq: "marq 40s linear infinite",
        spin14: "spinSlow 14s linear infinite",
        float: "float 6s ease-in-out infinite",
      },
    },
  },
  plugins: [animate],
};

export default config;
