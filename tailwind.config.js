/**
 * A Broadcast token holds a finished color (`#F87171`, `rgba(255,255,255,.06)`),
 * not the bare channels Tailwind needs to build `rgb(... / <alpha>)`. Handed
 * `var(--bad)` on its own, Tailwind cannot apply an opacity modifier and emits
 * no rule at all, so `bg-bad/15` used to vanish silently instead of failing.
 *
 * Mixing toward `transparent` keeps the modifier working without touching the
 * tokens themselves, so the ~28 places that read `var(--bad)` directly still
 * resolve. With no modifier Tailwind substitutes 1, giving `100%` of the token
 * — the same color the old config produced, byte for byte.
 */
const withAlpha = token => `color-mix(in srgb, var(${token}) calc(<alpha-value> * 100%), transparent)`;

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ["class", '[data-theme="dark"]'],
  content: [
    "./index.html",
    "./src/**/*.{js,jsx}",
  ],
  theme: {
    extend: {
      colors: {
        // ---------- Existing shadcn HSL color tokens ----------
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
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
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },

        // ---------- Broadcast Scoreboard tokens ----------
        // All through withAlpha, so `/N` works on every one of them.
        bg:        withAlpha("--bg"),
        "bg-1":    withAlpha("--bg-1"),
        "bg-2":    withAlpha("--bg-2"),
        "bg-3":    withAlpha("--bg-3"),
        text:      withAlpha("--text"),
        "text-dim":  withAlpha("--text-dim"),
        "text-mute": withAlpha("--text-mute"),
        line:        withAlpha("--line"),
        "line-strong": withAlpha("--line-strong"),
        // Renamed from "accent" / "accent-2" to avoid shadcn collision
        signal:    withAlpha("--signal"),
        "signal-2":withAlpha("--signal-2"),
        ink:       withAlpha("--ink"),
        good:      withAlpha("--good"),
        bad:       withAlpha("--bad"),
        warn:      withAlpha("--warn"),
        live:      withAlpha("--live"),
      },
      textColor: {
        signal: withAlpha("--signal-text"),
        'signal-2': withAlpha("--signal-2-text"),
        good: withAlpha("--good-text"),
        bad: withAlpha("--bad-text"),
        warn: withAlpha("--warn-text"),
      },
      fontFamily: {
        sans:    ["var(--font-sans)"],
        display: ["var(--font-display)"],
        mono:    ["var(--font-mono)"],
      },
      fontSize: {
        // Only add sizes that don't collide with Tailwind defaults.
        // Broadcast-specific overrides (text-base 13px, text-4xl 44px etc.) would
        // shrink text on every existing un-reskinned page. Re-skin commits use
        // arbitrary values (e.g. text-[13px], text-[44px]) for hero numbers.
        "2xs": "var(--text-2xs)", // 10px — caps eyebrows / column headers
        md:    "var(--text-md)",  // 14px — card titles
      },
      letterSpacing: {
        tight:  "var(--tracking-tight)",
        snug:   "var(--tracking-snug)",
        wide:   "var(--tracking-wide)",
        wider:  "var(--tracking-wider)",
      },
      borderRadius: {
        // shadcn radii (preserved)
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
        // broadcast radii additions
        xl:   "var(--radius-xl)",
        "2xl": "var(--radius-2xl)",
      },
      boxShadow: {
        card: "var(--shadow-card)",
        pop:  "var(--shadow-pop)",
        "glow-signal": "var(--glow-signal)",
        "glow-live":   "var(--glow-live)",
      },
      transitionTimingFunction: {
        out:      "var(--ease-out)",
        "in-out": "var(--ease-in-out)",
      },
      transitionDuration: {
        fast: "120ms",
        base: "200ms",
        slow: "400ms",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        "fade-in": {
          "0%": { opacity: "0" },
          "100%": { opacity: "1" },
        },
        "slide-up": {
          "0%": { transform: "translateY(10px)", opacity: "0" },
          "100%": { transform: "translateY(0)", opacity: "1" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "fade-in": "fade-in 0.3s ease-out",
        "slide-up": "slide-up 0.4s ease-out",
      },
    },
  },
  plugins: [],
}
