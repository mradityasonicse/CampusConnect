# CampusConnect — Text, Color & Animation Design Spec

> **Scope**: Typography (text), color tokens, gradients, and animations/motion only. **No layout, grid, or component-placement rules are included.**
>
> **Source of truth**: Extracted directly from `frontend/src/app/layout.tsx`, `frontend/src/app/globals.css`, `frontend/src/components/TrueFocus.jsx`, `frontend/src/components/TrueFocus.css`, `frontend/src/components/Navbar.tsx`, and `frontend/src/components/PetalBackground.tsx`.

---

## 1. Typography (Text)

### Font Families
Loaded via `next/font/google` in `layout.tsx` and mapped in Tailwind v4 `@theme`:

| Role | Font Family | Weights & Styles | CSS Variable | Fallback Stack |
| :--- | :--- | :--- | :--- | :--- |
| **Display / Headings** | `Instrument Serif` | `400` (`normal`, `italic`) | `--font-serif-nyc` (`--font-serif`, `--font-display`) | `Georgia, "Times New Roman", serif` |
| **UI / Body** | `DM Sans` | `400`, `500`, `600`, `700` | `--font-sans-nyc` (`--font-sans`) | `"Helvetica Neue", Arial, sans-serif` |
| **Mono / Badges / Meta** | `Space Mono` | `400`, `700` | `--font-space-mono` (`--font-mono`) | `ui-monospace, monospace` |

### Type Rules
- **Headings (`h1`, `h2`, `h3`)**: `Instrument Serif`, weight `400` (regular, never synthetic bold), `letter-spacing: -0.015em`, `line-height: 1.08`, color `#0f2920`.
- **Hero Headline**: `42px` (mobile) to `72px` (`text-7xl`), `line-height: 1.08`, `letter-spacing: -0.02em`.
- **Subheadings (`h4`)**: `DM Sans`, weight `600`, `line-height: 1.25`, color `#0f2920`.
- **Body Text**: `DM Sans`, `line-height: 1.5`, color `#22372f`, antialiased (`-webkit-font-smoothing: antialiased`).
- **Lead / Hero Paragraph**: `16px`–`18px`, `leading-relaxed`, strong emphasis in `#0f2920` (primary) and `#4338ca` (accent highlight).
- **Mono Eyebrows / Pills / Metadata**: `Space Mono`, `10px`–`11px`, `uppercase`, `letter-spacing: 0.05em`–`0.12em`.

```css
/* Ready-to-use CSS variables */
--font-serif: "Instrument Serif", Georgia, "Times New Roman", serif;
--font-sans: "DM Sans", "Helvetica Neue", Arial, sans-serif;
--font-mono: "Space Mono", ui-monospace, monospace;
```

---

## 2. Color System

### Core Neutrals & Surfaces
| Token | Value | Usage |
| :--- | :--- | :--- |
| `--nyc-paper` / `--bg-canvas` | `#eef6ff` | Base canvas background |
| `--nyc-paper-soft` | `#f0f9f5` | Soft mint-tinted surface |
| `--nyc-card` | `rgba(255, 255, 255, 0.84)` | Frosted surface base |
| `.editorial-card` fill | `rgba(255, 255, 255, 0.78)` | Glass surface (`backdrop-filter: blur(14px)`) |
| `.editorial-card:hover` fill | `rgba(255, 255, 255, 0.90)` | Elevated glass hover fill |
| `--nyc-card-pure` | `#ffffff` | Pure white highlight / pill base |
| `--nyc-sage` | `#dff1ea` | Subtle tinted surface |
| `--at-cream` | `#f4f9ff` | Cool ice tint |

### Ink & Text Colors
| Token | Value | Usage |
| :--- | :--- | :--- |
| `--nyc-ink` / `--ink-primary` | `#0f2920` | Headings & high-contrast ink |
| `--nyc-text` / `--at-body` | `#22372f` | Default body copy |
| `--ink-secondary` | `#2c433a` | Secondary card copy |
| `--nyc-muted` / `--ink-muted` | `#4b6158` | Captions, mono metadata |
| `--ink-placeholder` | `#64748b` | Input placeholders |

### Brand & Portal Accents
| Token | Value | Usage |
| :--- | :--- | :--- |
| `--nyc-green` / `--at-primary` | `#14523e` | Rungta forest green (primary brand) |
| `--nyc-deep` / `--at-primary-active` | `#0b241c` | Deep forest (active/hover anchor) |
| `--nyc-mid` | `#1d6f56` | Mid forest border/accent |
| `--nyc-rust` / `--cc-rungta-red` | `#c81e2b` | Rungta crimson (admin/accent) |
| `--cc-indigo` | `#4f46e5` | Focus bracket, focus ring, interactive accent |
| `--accent-cobalt` | `#4338ca` | Owner/highlight indigo |
| `--accent-emerald` | `#0f766e` | Teal-emerald bridge accent |
| `--nyc-emerald` | `#10b981` | Success / student accent |
| `--cc-sky` | `#0284c7` | Info / sky blue accent |
| `--nyc-lime` | `#c8e65e` | High-energy highlight lime (`#d4f070` bright, `#b7d94a` hover) |
| `--cc-amber` | `#d97706` | Amber warning/owner accent |
| `--at-mustard` | `#d9a441` | Secondary warm gold |
| `--at-peach` | `#fdba74` | Soft peach tint |
| `--at-mint` | `#d1fae5` | Soft mint tint |
| `--at-link` | `#1d4ed8` | Standard link (`#1e3a8a` active) |

### Borders & Focus Rings
| Token | Value | Usage |
| :--- | :--- | :--- |
| `--nyc-line` / `--border-hairline` | `rgba(20, 82, 62, 0.16)` | Subtle hairline divider |
| `--nyc-border-strong` | `#94b5a6` | Emphasized divider |
| `--border-input` | `#b8cdd6` | Default input border |
| Hover border accent | `rgba(79, 70, 229, 0.35)` | Interactive hover rim |
| Focus outline | `#4f46e5` (`2px solid`) + `0 0 0 4px rgba(99, 102, 241, 0.28)` | Accessible keyboard focus |
| Input focus ring | `#4f46e5` + `0 0 0 3px rgba(99, 102, 241, 0.22)` | Input focus state |

### Signature Gradients
```css
/* Primary CTA gradient (.sv-btn-primary) */
background: linear-gradient(135deg, #14523e 0%, #0f766e 55%, #4338ca 100%);
/* Primary CTA hover */
background: linear-gradient(135deg, #0b241c 0%, #115e59 55%, #3730a3 100%);

/* Active pill gradient */
background: linear-gradient(90deg, #14523e, #0f766e, #4338ca);

/* Footer dark atmosphere gradient */
background: linear-gradient(90deg, #0b241c, #133b4a, #232056);

/* Accent badge pill gradient */
background: linear-gradient(90deg, #c8e65e, #6ee7b7);

/* Ambient multi-hue aurora (.cc-colorful-aurora) */
background:
  radial-gradient(65% 55% at 8% 8%, rgba(56, 189, 248, 0.34), transparent 62%),
  radial-gradient(58% 50% at 92% 10%, rgba(244, 63, 94, 0.20), transparent 62%),
  radial-gradient(55% 55% at 82% 88%, rgba(251, 191, 36, 0.24), transparent 64%),
  radial-gradient(62% 52% at 15% 86%, rgba(16, 185, 129, 0.28), transparent 64%),
  radial-gradient(48% 42% at 52% 48%, rgba(129, 140, 248, 0.20), transparent 68%),
  linear-gradient(135deg, #e0f2fe 0%, #ede9fe 32%, #ecfdf5 68%, #fef3c7 100%);
background-size: 140% 140%;
```

### Wire Network Node & Pulse Colors
```ts
const NODE_COLORS = [
  "rgba(14, 165, 233, 0.85)", // Sky / Cyan
  "rgba(99, 102, 241, 0.85)", // Indigo
  "rgba(16, 185, 129, 0.85)", // Emerald
  "rgba(200, 30, 43, 0.78)",  // Rungta Crimson
  "rgba(245, 158, 11, 0.82)", // Amber
];

const PULSE_COLORS = ["#0ea5e9", "#6366f1", "#10b981", "#c81e2b", "#f59e0b"];
```

---

## 3. Animation & Motion System

### Easing Curves & Springs
| Name | Value | Duration | Usage |
| :--- | :--- | :--- | :--- |
| **Editorial Ease-Out** | `cubic-bezier(0.22, 1, 0.36, 1)` | `120ms`–`320ms` | Card enter, hover lift, button press |
| **TrueFocus Smooth** | `cubic-bezier(0.65, 0, 0.35, 1)` | `500ms` | Focus brackets, blur reveal |
| **TrueFocus Spring CSS** | `cubic-bezier(0.34, 1.56, 0.64, 1)` | `500ms` | Optional spring word transition |
| **Nav Active Pill Spring** | `{ type: "spring", stiffness: 380, damping: 30 }` | Physics | Sliding active pill indicator |
| **Nav Hover Pill Spring** | `{ type: "spring", stiffness: 420, damping: 32 }` | Physics | Sliding hover pill indicator |
| **Input Transition** | `ease` | `150ms` | Border, shadow, background transitions |

### CSS Keyframes
| Animation | Class | Parameters | Motion |
| :--- | :--- | :--- | :--- |
| `auroraShift` | `.cc-colorful-aurora` | `22s ease-in-out infinite alternate` | `background-position: 0% 0% → 55% 35% → 100% 100%` |
| `orbFloatA` | `.cc-orb-a` | `16s ease-in-out infinite` | `translate3d(42px, 28px, 0) scale(1.08)` |
| `orbFloatB` | `.cc-orb-b` | `19s ease-in-out infinite` | `translate3d(-36px, 38px, 0) scale(1.06)` |
| `orbFloatC` | `.cc-orb-c` | `18s ease-in-out infinite` | `translate3d(34px, -32px, 0) scale(1.07)` |
| `orbFloatD` | `.cc-orb-d` | `21s ease-in-out infinite` | `translate3d(-28px, -24px, 0) scale(1.05)` |
| `cardEnter` | `.card-enter` | `320ms cubic-bezier(0.22, 1, 0.36, 1) both` | `opacity: 0→1`, `translateY(10px→0)` |

### Micro-Interactions
- **Interactive Hover Lift** (`.editorial-card-interactive:hover`): `transform: translateY(-2px)`, elevated shadow `0 22px 42px -20px rgba(67, 56, 202, 0.26)`, indigo rim `rgba(79, 70, 229, 0.35)`.
- **Button Press** (`.btn-press:active:not(:disabled)`): `transform: scale(0.985)` over `120ms cubic-bezier(0.22, 1, 0.36, 1)`.

### `TrueFocus` Headline Word Animation
- **Defaults used on CampusConnect hero**:
  - `focusStyle`: `"brackets"` (also supports `"box"`, `"underline"`, `"highlight"`)
  - `order`: `"sequential"` (also supports `"random"` or hover `manualMode`)
  - `blurAmount`: `5px` on inactive words, `0px` on active word
  - `borderColor`: `#4f46e5`, `borderWidth`: `3px`, `cornerSize`: `16px`, `FRAME_GAP`: `10px`
  - `animationDuration`: `0.5s`, `pauseBetweenAnimations`: `1s`

### `PetalBackground` Ambient Motion
- **Assets**: Six pastel glass petal PNGs served from `frontend/public/bg/` (`blue-1..3.png`, `peach-1..3.png`) layered with `mix-blend-multiply` on a pure white fixed canvas
- **Animations**: `.cc-petal-float-a` (`12s`), `.cc-petal-float-b` (`15s`), `.cc-petal-float-c` (`13s`) infinite ease-in-out loops

### Accessibility: Reduced Motion
```css
@media (prefers-reduced-motion: reduce) {
  .card-enter,
  .cc-colorful-aurora,
  .cc-orb-a,
  .cc-orb-b,
  .cc-orb-c,
  .cc-orb-d,
  .cc-petal-float-a,
  .cc-petal-float-b,
  .cc-petal-float-c {
    animation: none;
  }
}
```
Both `TrueFocus` (`useReducedMotion()`) and `PetalBackground` (`prefers-reduced-motion: reduce`) freeze motion cleanly when the user prefers reduced motion.
