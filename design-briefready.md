# DESIGN.md — BriefReady ("Bold, Playful, India-First Requirement Intelligence")

> UI/UX specification for the BriefReady marketing site **and** web app, reverse-engineered from the visual language of **jamiewindell.com** (20 screenshots + live page structure) and adapted to BriefReady's product brief and to an **India-first** identity.

---

## 0. READ THIS FIRST

### 0.1 What was analysed
| Input | Used for | Confidence |
|---|---|---|
| 20 screenshots (PDF) of jamiewindell.com | Colours, shapes, rotations, shadows, typography look, component anatomy, section composition | Medium (measured by eye; hex = close approximations) |
| Live page text/structure (site is built in **Framer**) | Section order, labels, copy patterns, footer links, case-study modal anatomy, duplicated headings (= responsive variants), per-letter circular text | High for structure and copy, none for CSS |
| BriefReady product brief | Screens, modules, four-state classification, interactions, stack | High |

> Note: your message mentioned sarvam.ai, but the PDF you attached is **jamiewindell.com**, so that is what this document follows. The earlier sarvam-based spec was saved separately as `design.md`; this one is `design-briefready.md` so nothing is overwritten.

**Rule:** every hex, px and ms value is a token you own. Verify against DevTools (Computed styles) on the reference site and overwrite tokens in §2 if you want pixel-exact values. Animation behaviour marked *(inferred)* was deduced from screenshots + typical Framer patterns.

### 0.2 Legal / originality
- Copy the **design language** (shape, colour logic, type pairing, motion), not the content: no Jamie photos, wordmark, copy, case studies, testimonials, KHULA branding or illustrated sticker artwork. Draw your own stickers.
- Fonts below are open-source (OFL) look-alikes; confirm licences before shipping.
- India's State Emblem and the National Flag are legally protected; use *inspired* motifs (truck-art, rangoli/kolam, marigold, lotus, chai, rickshaw). A tiny respectful flag/pin chip in the footer clock is acceptable; never the emblem.
- Never present fake AI output or invented user activity as real. All demo data must carry a visible **SAMPLE DATA** sticker (§6.12).

### 0.3 Design in one sentence
**A warm cream canvas where huge condensed black headlines, sticker-like tilted labels, chunky pill buttons with hard offset shadows, colour-blocked tilted cards and endless marquee ribbons make serious work feel human, confident and a little cheeky.**

### 0.4 Two intensity levels (important for BriefReady)
The reference is a *marketing* site. BriefReady also needs a calm *productivity app* ("prioritise clarity and productivity over decoration").

| Dial | Marketing site (`data-intensity="loud"`) | App (`data-intensity="calm"`) |
|---|---|---|
| Rotation | cards ±1–2°, stickers ±3–6° | **0°** for data surfaces; stickers/empty states ±3° only |
| Colour | full-saturation colour blocks, big bands | colour only on status chips, primary buttons, accents; surfaces stay cream/white/taupe |
| Shadows | hard offset 3–6px black | hard offset **only** on primary buttons & selected card; otherwise 1px black border |
| Type | Anton display up to 120px | Anton only for page titles (32–40px) and big numbers; body/UI = Montserrat Alternates / Inter |
| Motion | marquees, wobble, scroll-driven | 150–250ms fades/slides only; no loops except loading |

---

## 1. DESIGN DNA

1. **Cream, not white.** Page background is warm off-white; pure white is rarely used.
2. **Ink-black outlines and ink-black type.** Warm near-black, never pure `#000` for text.
3. **Colour is a sticker.** Orange, yellow, blue, pink, green, purple appear as flat blocks (cards, bands, tags, circles) — no gradients anywhere.
4. **Hard shadows.** Buttons and stickers use solid offset shadows (no blur) — a printed "pop-art" look.
5. **Tilt = personality.** Small rotations make cards, chips and photos feel hand-placed.
6. **Huge condensed uppercase headings** + soft rounded geometric body text.
7. **Stickers label sections:** a small tilted tag ("FOR SOLOPRENEURS", "AI + JUDGMENT", "CASE STUDIES", "FAQS") perched on the top-left of the heading.
8. **Illustrated icon tiles/badges** float around content (smiley, cursor, megaphone, star, bulb) with black outline.
9. **Photos are cut-outs** over flat coloured blobs/circles, or tilted rounded frames with a coloured offset border.
10. **Dark blocks for dense information** (chat panel, pricing cards, FAQ rows, footer) — dark `#231F20` with cream text and yellow accents.
11. **Playful but honest copy** — short, conversational, direct.

---

## 2. DESIGN TOKENS

### 2.1 Reference palette (approximate)
| Role in reference | Hex | Where |
|---|---|---|
| Cream (page) | `#F3F0EB` | page background |
| Cream-pink (panel) | `#EFE6DF` | big rounded section panels (case studies, "I look beyond…") |
| Taupe (cards/chips) | `#D6CDC6` | "I need a hand with…" chips, "Why branding matters" cards |
| Ink | `#231F20` | all text, outlines, dark panels, footer |
| Ink-soft | `#3A3536` | secondary dark surfaces (chat input fields) |
| Yellow | `#F0DE41` | primary buttons, section stickers, "READ MORE" badge, FAQ plus, labels on dark cards |
| Orange | `#FA5A00` | cards, circle badges, blobs behind portraits |
| Blue | `#8FCDEE` | cards, stickers, secondary CTA, check icons |
| Pink | `#F37EE5` | cards, circles, video frame offset, play button |
| Green | `#22D36C` | marquee band, checks, CTA, smiley badge |
| Purple | `#5B4EF0` | small icon tiles (puzzle, cursor, bulb), plus-dots |
| Cream text on dark | `#F3F0EB` | footer links, FAQ text |

### 2.2 BriefReady brand mapping (India names, same hues)
| Token | Hex | India-flavoured name | Use in BriefReady |
|---|---|---|---|
| `--cream` | `#F4F0E8` | *Kulhad cream* | page bg |
| `--cream-2` | `#EEE5DB` | *Chai milk* | large panels |
| `--taupe` | `#D8CFC7` | *Mitti* (clay) | chips, secondary cards |
| `--ink` | `#231F20` | *Kajal* | text, borders, dark surfaces |
| `--ink-2` | `#3A3536` | | dark inputs |
| `--haldi` | `#F2DF3F` | turmeric yellow | primary CTA, stickers, highlighter |
| `--kesari` | `#FA5A00` | saffron-orange | alert/conflict, badges, blobs |
| `--mor` | `#8FCDEE` | peacock-sky blue | info/missing, secondary CTA |
| `--rani` | `#F0449A`→ softened `#F37EE5` | rani pink | accent cards, play buttons |
| `--neem` | `#22D36C` | neem/mehendi green | success/confirmed |
| `--jamun` | `#5B4EF0` | jamun-indigo | small icon tiles, focus ring |
| `--white` | `#FFFFFF` | | only inside editor "paper" (Brief Studio) |

### 2.3 Requirement status colours (core product semantics)
Colour is never the only signal; each state has an **icon + label + pattern**.

| State | Fill | Border/Text | Icon (Lucide) | Meaning | Pattern cue |
|---|---|---|---|---|---|
| **Confirmed** | `--neem` `#22D36C` (tint `#D7F7E3`) | ink | `CheckCircle2` | stated and evidenced | solid chip |
| **Unclear** | `--haldi` `#F2DF3F` (tint `#FBF3B5`) | ink | `HelpCircle` | mentioned, under-defined | solid chip, wavy underline in text |
| **Missing** | `--mor` `#8FCDEE` (tint `#DDF0FA`) | ink | `CircleDashed` | decision never provided | **dashed** border chip |
| **Conflicting** | `--kesari` `#FA5A00` (tint `#FFD9C2`) | ink (white text only on solid ≥ 18px bold) | `GitCompareArrows` / `Zap` | sources contradict | solid chip + split-diagonal icon |

Evidence highlight in source text (marker-pen look): `background: linear-gradient(transparent 55%, <tint> 55%)` + 2px solid underline in state colour. Conflicting passages get a second dashed connector between the two sources.

### 2.4 shadcn/ui variable mapping (HSL, put in `index.css`)
```css
:root{
  --background: 40 33% 94%;        /* cream */
  --foreground: 345 8% 13%;        /* ink */
  --card: 40 33% 97%;
  --card-foreground: 345 8% 13%;
  --popover: 40 33% 97%;
  --popover-foreground: 345 8% 13%;
  --primary: 54 87% 58%;           /* haldi */
  --primary-foreground: 345 8% 13%;
  --secondary: 203 69% 76%;        /* mor blue */
  --secondary-foreground: 345 8% 13%;
  --muted: 28 22% 83%;             /* taupe */
  --muted-foreground: 345 5% 30%;
  --accent: 304 83% 73%;           /* rani */
  --accent-foreground: 345 8% 13%;
  --destructive: 21 100% 49%;      /* kesari */
  --destructive-foreground: 345 8% 13%;
  --success: 144 74% 48%;          /* neem */
  --border: 345 8% 13%;            /* ink: borders are black */
  --input: 345 8% 13%;
  --ring: 244 85% 61%;             /* jamun */
  --radius: 0.875rem;              /* 14px */
}
```

### 2.5 Radii
| Token | px | Use |
|---|---|---|
| `--r-sm` | 6 | sticker tags (almost square), tooltips |
| `--r-md` | 12 | FAQ rows, inputs, dark cards, table wrapper |
| `--r-lg` | 16 | colour-blocked cards, chat panel, modal |
| `--r-xl` | 28 | photo frames |
| `--r-section` | `clamp(48px,7vw,120px)` | big cream-2 panel corners (top and bottom) |
| `--r-pill` | 999 | buttons, chips, case-study pills, status badges |
| `--r-blob` | organic | portrait blob shape (SVG clip) |

### 2.6 Borders & shadows
```css
--bw: 1.5px;                              /* default outline */
--bw-strong: 2px;                         /* sticker icons, selected */
--sh-btn:    3px 3px 0 0 var(--ink);      /* yellow pill button */
--sh-btn-lg: 4px 4px 0 0 var(--ink);
--sh-btn-soft: 3px 3px 0 0 #6B6768;       /* green/blue CTA on dark: grey offset */
--sh-sticker: 2px 2px 0 0 var(--ink);
--sh-card:   6px 6px 0 0 var(--ink);      /* selected / hovered card (app) */
--sh-frame:  8px 8px 0 0 var(--rani);     /* photo/video frame offset colour */
```
No blurred drop shadows anywhere. Focus ring: `outline: 3px solid var(--jamun); outline-offset: 3px`.

### 2.7 Spacing & rotation scale
- Spacing (4px base): `4 8 12 16 20 24 32 40 48 64 80 96 120 160`.
- Rotation tokens: `--rot-1: 1deg; --rot-2: 2deg; --rot-3: 3deg; --rot-sticker: -4deg`; random sets use ± these values, alternating sign by index (`i % 2 ? +r : -r`).

---

## 3. TYPOGRAPHY

### 3.1 Families (identified by eye)
| Role | Reference look | Use | Fallback |
|---|---|---|---|
| **Display** | Ultra-condensed heavy grotesque, uppercase, tight (the headlines, wordmark, card titles, FREE/MONTHLY) | **Anton** (Latin) · **Teko 600/700** for Devanagari + Latin pairing | `Impact, "Arial Narrow Bold", sans-serif` |
| **Body / UI / nav** | Soft geometric sans with distinctive alternate letterforms (open-bottom *a*, curly *w*, "ʎ" *y*); medium–semibold | **Montserrat Alternates 500/600/700** | `Montserrat, system-ui, sans-serif` |
| **Button label** | Small neutral grotesque, uppercase, ~13px | **Inter 600**, uppercase, `letter-spacing: .02em` | `system-ui` |
| **Devanagari body** | — | **Baloo 2** (friendly, rounded) or **Hind** | `Noto Sans Devanagari` |
| **Other Indic** | — | Noto Sans Tamil / Telugu / Bengali / Gujarati / Kannada / Malayalam / Gurmukhi | — |
| **Mono (evidence quotes, IDs, code)** | — | **JetBrains Mono** 13px | `ui-monospace` |
| **Brief Studio document body** | professional paper | **Source Serif 4** or **Inter**; headings Anton at 28px | `Georgia` |

### 3.2 Scale
| Style | Desktop | Mobile | Font / weight | Line-height | Tracking | Notes |
|---|---|---|---|---|---|---|
| **H1 hero** | `clamp(3.5rem, 8.2vw, 7.5rem)` (≈ 110px @1440) | 56px | Anton 400 | 0.95 | -0.005em | UPPERCASE, centred, max 3 lines |
| **H2 section** | `clamp(2.5rem, 5.2vw, 4.75rem)` (≈ 72px) | 40px | Anton | 0.98 | 0 | UPPERCASE |
| **H3 card title** | 40–44px | 32px | Anton | 1.0 | 0 | UPPERCASE, 2 lines |
| **Card title (small)** | 28px | 24px | Anton | 1.05 | 0 | |
| **Quote (testimonial)** | `clamp(1.5rem, 2.8vw, 2.4rem)` | 22px | Montserrat Alternates 700 | 1.25 | -0.01em | centred |
| **Body L** | 18–20px | 17px | M. Alternates 600 | 1.4 | 0 | hero sub, tilted card copy |
| **Body** | 16px | 15px | M. Alternates 500 | 1.5 | 0 | |
| **Small / meta** | 13px | 12px | 500 | 1.4 | 0 | |
| **Sticker label** | 12–13px | 11px | M. Alternates 600, UPPERCASE | 1 | .02em | |
| **Nav link** | 13px | 13px | M. Alternates 600 UPPERCASE | 1 | .03em | |
| **Button** | 13px | 13px | Inter 600 UPPERCASE | 1 | .02em | |
| **Marquee text** | 18–22px | 16px | Anton, UPPERCASE | 1 | .01em | with `•` separators |
| **Stat number** | 56–72px | 44px | Anton | 1 | 0 | |
| **App page title** | 36px | 28px | Anton | 1 | 0 | |
| **App UI text** | 14px | 14px | Inter 500 *(calm mode)* | 1.45 | 0 | tables, forms |

### 3.3 Rules
- Display type is **always uppercase** (`text-transform: uppercase`), never bold-synthesised (Anton has one weight).
- Headings may contain an **inline round avatar/icon** replacing a space ("HI, I'M JAMIE, (photo) FRACTIONAL BRANDING…") — adopt as an inline `20–28px` illustrated circle inside H2.
- Headings set with `text-wrap: balance`; centred in marketing, left in cards.
- Hindi/Devanagari display: Teko 700, uppercase not applicable; add `line-height: 1.05` and extra top padding (matras clip).
- Use real typographic quotes “ ” and apostrophes ’.

---

## 4. LAYOUT SYSTEM

### 4.1 Page skeleton (reference → BriefReady)
```
Sticky header (logo wordmark | nav | yellow CTA)
Hero  (3-line H1 + sticker + 2 tilted photos/screens + rotating badge + CTA)
Marquee ribbons ×2 (green + blue, tilted opposite)
Split section (cut-out portrait on coloured circle | H2 + paragraph + CTA)
Split section (huge H2 | "I need a hand with…" tilted chip stack)
Big rounded cream-2 panel: H2 + CTA + 5 tilted colour cards (horizontal scroll)
Statement section (sticker + H2 + paragraph + CTA)
Case-studies panel: floating pills + portrait blob + detail card + modal
Intro/about + dark "Ask" chat panel
Testimonials (big quote, avatar, sticker) + video testimonial
"Why it matters" 3 taupe cards
Pricing: left heading + 2 dark cards
FAQ: left heading + dark accordion rows
Closing CTA (H2 + tilted photo + sticker icons)
Dark footer (4 link columns, clock) + giant cream wordmark phrase with peeking cut-out
```

### 4.2 Container & grid
- Max width **1440px**; side padding **40px** desktop, 24px tablet, 16px mobile (logo sits ~40px from the left edge).
- Content blocks 12-col, 24px gutter. Split sections are 5/7 or 6/6.
- Section vertical padding: 120–160px desktop, 72px mobile.
- Hero H1 occupies ~64% of width, centred; supporting photos sit at the lower-left and lower-right, partially cropped by the next section.

### 4.3 Breakpoints
`sm 640 · md 768 · lg 1024 · xl 1280 · 2xl 1536`. (Framer ships 3 duplicated heading variants → use **one** heading with fluid `clamp()` sizing instead.)

### 4.4 Header (exact anatomy)
- **Height** 72px (≈ 52px in screenshot scale), full width, sticky top, background = page cream `--cream`, no border, no shadow (it simply sits on the cream; content scrolls beneath and is clipped by the opaque bar).
- **Left:** wordmark in Anton uppercase 26–28px, ink, link to `/`.
- **Right:** nav links `ASK ABOUT ME · CASE STUDIES · REVIEWS` (13px, M. Alternates 600 uppercase, 28px gap, ink) + **yellow pill button** `BOOK A CALL →` (§6.1).
- **Smart behaviour *(inferred from screenshots)*:** nav links **hide when scrolling down** (only wordmark + CTA remain) and **return when scrolling up / near top**; the CTA never hides. Transition 200ms slide/fade.
- **Mobile:** wordmark + CTA only (nav → hamburger opening a full-screen cream sheet with huge Anton links, 48px, and a close "X" button).
- **App header** (calm mode): same cream bar, wordmark left, project switcher pill, search, "New brief" yellow button, avatar circle (36px, 1.5px ink border, green fill).

### 4.5 Footer (exact anatomy)
- Full-width **ink** (`#231F20`) block, padding 40px.
- **Row 1:** wordmark in **white/cream** Anton at left (≈ 24px); then 4 link columns (Explore · Case Studies · Featured In Podcasts · Connect). Column heading: Montserrat Alternates 700 14px cream; links 14px cream, 12px vertical gap; hover → yellow + underline.
- **Row 2:** left `© 2026 Windell & Co. Built by KHULA®` (13px cream/70%); right: small **flag chip + live local clock** (`BC 16:42 PST` — city code + HH:MM + timezone) updating every minute.
- **Row 3 (giant phrase):** "I'M YOUR GUY" in cream Anton, scaled so the text spans the **full container width** (≈ 20vw font-size), cropped at the bottom edge of the page; a **cut-out portrait** (transparent PNG) peeks up between the letters (centre, behind the "O"/"U" counter) and rises into view on scroll.
- BriefReady version: "AB PEHLE BRIEF" / "BRIEF READY?" (see §13), clock `PUNE 22:12 IST`.

---

## 5. THE INDIA LAYER

The reference is playful/illustrative, so India enters through **pop-art folk motifs**, **language**, **colour**, and **texture** rather than formal ornament.

### 5.1 Colour = Indian by nature
The six accent hues map directly to Indian everyday palette (marigold-saffron, turmeric, neem, peacock-sky, rani pink, jamun). Name your CSS variables this way (§2.2) and describe them in brand guidelines.

### 5.2 Illustrated sticker set (draw these as 2px-ink-outline, flat-colour SVGs with a 2px offset shadow)
| Sticker | Replaces (reference) | Use |
|---|---|---|
| **Chai kulhad** with steam | coffee cup photo / smiley | hero, empty states ("Chai break while we read your documents") |
| **Auto-rickshaw** (yellow-green) | cursor / megaphone icon | marquee separator, loading animation (rides across a progress line) |
| **Lotus** | puzzle icon | primary brand mark accent, success state |
| **Diya** | bulb icon | "Insight / suggestion" tips |
| **Marigold toran (garland)** | — | thin decorative border at top of cards / modal header |
| **Rangoli/kolam dot-flower** | smiley | background pattern at 6% opacity, divider ornaments |
| **Patang (kite)** | star | success/approved toast |
| **Tabla/dhol** | megaphone | announcement bar |
| **Mehndi hand** | — | feature illustration (human-in-the-loop) |
| **Truck-art frame** (zig-zag scalloped border, "Horn OK Please" style lettering) | marquee band | decorative border for one hero band and the pricing card |
| **₹ coin** | $ | pricing |
| **Ashtapadi/jaali tile** | — | 4% pattern on dark surfaces |
| **Tricolour-inspired micro-ribbon** (3px saffron/cream/green bar) | — | under header on scroll, optional |

### 5.3 Rotating circular text badge
Reference: yellow/orange circle with black dot centre, text around "CHIEF OF GETTING THINGS DONE •" rotating slowly. BriefReady:
- Latin: `FROM VAGUE TO VERIFIED • FROM VAGUE TO VERIFIED •`
- Devanagari: `अस्पष्ट से स्पष्ट • अस्पष्ट से स्पष्ट •` (Teko 700)
- Colour: kesari circle (hero), haldi circle (pricing). Spin 14s linear infinite; reverse on hover.

### 5.4 Marquee ribbons (India edition)
Two tilted bands (green `--neem` tilted −2°, blue `--mor` tilted −1.5° opposite direction). Items in Anton uppercase separated by `•` or a tiny rickshaw sticker. Example copy:
- Band 1: `NO REQUIREMENT WITHOUT EVIDENCE • EVERY CLAIM TRACED TO ITS SOURCE • FOUR STATES. ZERO GUESSWORK • BUILT FOR INDIAN FREELANCERS & AGENCIES`
- Band 2: `WHATSAPP CHATS → CLEAR BRIEFS • PDFs, DOCX, SCREENSHOTS, TXT • HINDI, TAMIL, MARATHI & MORE (roadmap) • ₹ PRICING, GST INVOICE`
Only claim features that really exist; mark roadmap items as such.

### 5.5 Language & locale
- Header/footer **language switcher**: `EN · हिं` pill toggling `lang` and copy (UI strings via i18n; Hinglish allowed for marketing).
- Add scripts to marquee/greeting chips: नमस्ते · வணக்கம் · నమస్కారం · ನಮಸ್ಕಾರ · നമസ്കാരം · નમસ્તે · ਸਤ ਸ੍ਰੀ ਅਕਾਲ · নমস্কার · ନମସ୍କାର · नमस्कार.
- Formatting: `Intl.NumberFormat('en-IN')` (₹1,25,000), IST dates (`04 Dec 2026, 10:42 IST`), GST-ready invoices, DPDP-aware privacy copy.
- Sample persona names/clients are Indian (see §13) and always flagged *sample*.
- Source-channel icons relevant to India: **WhatsApp**, Email, PDF, DOCX, Screenshot, Call notes (the brief's "WhatsApp conversations" use-case).

### 5.6 Backgrounds & texture
- Page: flat cream with a 3% paper-grain noise PNG (optional).
- Dark panels: 4% jaali (lattice) or kolam dot pattern in `#F3F0EB`.
- Big cream-2 panel: add a very faint marigold-petal scatter (≤ 6% opacity) at its edges.

### 5.7 Footer / clock
`© 2026 BriefReady. Built in India.` + `PUNE · 22:12 IST` with a small pin icon (or a tiny respectfully-rendered tricolour chip). Giant phrase: `AB PEHLE BRIEF` (Teko/Anton, cream) with a cut-out illustrated mascot (see §6.13) peeking up.

---

## 6. COMPONENT LIBRARY

### 6.1 Buttons
| Variant | Spec |
|---|---|
| **Primary (haldi pill)** | `bg #F2DF3F; color ink; border 1.5px solid ink; border-radius 999; padding 10px 20px; height 40px (lg 48px); font Inter 600 13px uppercase; box-shadow 3px 3px 0 ink; gap 8px; trailing arrow icon (Lucide ArrowRight, 16px, stroke 2)` |
| **Hover** | translate(1px,1px) + shadow 2px; arrow shifts +3px (120ms) |
| **Active/pressed** | translate(3px,3px), shadow 0 (button "sits" into page) |
| **Secondary (mor/blue)** | same shape, `bg #8FCDEE`; shadow `3px 3px 0 #6B6768` when on dark |
| **Success (neem/green)** | same, `bg #22D36C` |
| **Ghost** | transparent, 1.5px ink border, no shadow |
| **Dark** | `bg ink; color cream` for use on cream-2 panels |
| **Icon round** | 44px circle, `bg ink-2`, cream icon (mic button in chat); yellow 28px circle with `+` for FAQ |
| **Disabled** | `opacity .5; shadow none; cursor not-allowed` |
Labels are uppercase and short: `BOOK A CALL →`, `LET'S TEAM UP →`, `ASK MY AI BOT ABOUT ME →`. BriefReady: `START A BRIEF →`, `UPLOAD SOURCES →`, `GENERATE BRIEF →`.

### 6.2 Sticker tag (section label)
- Rectangle (radius 4–6), padding 6×10, Montserrat Alternates 600 12px uppercase, ink text.
- Rotated −4° (random ±2–6°), positioned overlapping the **top-left** of the heading (`position:absolute; top:-18px; left:-6px`).
- Colours rotate by section: blue (`FOR SOLOPRENEURS`), pink (`AI + JUDGMENT`), green (`CASE STUDIES`), yellow (`BRANDING 101`, `FAQS` blue, `FOR BUSY FOUNDERS` blue).
- Entrance: scale .6→1 with 6° overshoot rotation, 350ms spring.

### 6.3 Chips ("I need a hand with…")
- Taupe `#D8CFC7`, 1.5px ink border, radius 14 (pill-rect), padding 8×16, 14px M. Alternates 600, ink.
- Stacked in a column right side, each **rotated −2°…+2° and offset ±12px horizontally**, 10px vertical gap; chips overlap slightly.
- Hover: lift (translateY −3px), rotate to 0°, bg → haldi; click → selects (BriefReady: pre-fills a filter or sample source).
- A header line above in 14px: `I need a hand with...`.

### 6.4 Colour-blocked cards (tilted strip)
- Size ≈ 440×300 desktop (clamp 320–460px wide), radius 16, padding 32, no border, flat fill (kesari / haldi / mor / rani), **rotate ±1.5°** alternating, 24px gap, horizontal row **wider than viewport** (cards cropped at screen edges).
- Title: Anton 40px, ink, top-left, 2 lines; body: Montserrat Alternates 600 16px ink, bottom-left, 4–5 lines.
- Each card's text may be **rotated with the card** (reference shows text skewed slightly inside the first card: body rotated ~-3° vs card) — optional flourish.
- Scroll behaviour *(inferred)*: section pins; vertical scroll drives horizontal translation of the strip.

### 6.5 Dark information cards (pricing / chat / FAQ rows)
- `bg #231F20`, radius 12 (cards) / 16 (chat), padding 28–32; text cream.
- Eyebrow 11px uppercase M. Alternates (cream/60%), big Anton title (56px) white, subtitle 15px bold cream, 1px divider `rgba(243,240,235,.2)`, small label `WHAT YOU'LL WALK AWAY WITH:` uppercase 11px, **check list** (circle icon 18px, green `#22D36C` or blue `#8FCDEE` with ink tick, text 14px cream), CTA pill at bottom (green/blue with grey offset shadow).
- Bottom micro-copy like `3-MONTH MINIMUM` in Anton with 13px subtext.

### 6.6 Accordion (FAQ)
- Rows: ink bg, radius 12, padding 16×20, gap 8px, text cream M. Alternates 600 16px; right: 24px **yellow circle with ink "+"**.
- Open: row grows (height auto, 300ms ease), plus rotates 45° to "×", answer text 14px cream/90%, padding-bottom 20px.
- Left column (sticky): sticker `FAQS`, H2 Anton 72px 4 lines ("GOT QUESTIONS? SO DOES CHATGPT"), yellow CTA below.

### 6.7 Floating pills (case-study / project pills)
- Dark pill (`#231F20`, radius 999, padding 10×18), cream M. Alternates 600 15px, leading **coloured plus-circle** 22px (green, purple, pink, orange, blue; ink "+" glyph).
- Scattered around a centre portrait, rotated −8°…+8°, slow **float** (translateY ±6px, 5–7s ease-in-out, staggered).
- Hover: pill scales 1.06, rotates to 0°, shows the **detail card** (see 6.8) and swaps centre portrait.

### 6.8 Detail card (on dark)
- Dark `#231F20`, radius 14, rotated 3–5°, width ≈ 300px, padding 20; title Anton 28px cream; **yellow circle "READ MORE"** badge (64px, Anton 14px, 2 lines) top-right overlapping the corner; field labels (Industry / Engagement / Work) in **haldi** 14px, values cream 15px.
- Two little black semicircle notches on left/right edges (ticket look).

### 6.9 Portrait cut-out frames
- Option A: person cut-out over a flat coloured **circle** (pink) or **organic blob** (orange) — clipped bottom by section edge.
- Option B: rectangular photo, radius 24, rotated 3–5°, with a coloured **offset border** (green/pink) on one side, plus a sticker icon on a corner (purple rounded-square tile with pink bulb; orange circle with blue megaphone).
- BriefReady equivalent: **product screenshot in a tilted frame** with offset colour border (real UI screenshots — not fake data) and cut-out *mascot illustration* instead of a founder photo.

### 6.10 Marquee ribbons
```css
.ribbon{height:56px;display:flex;align-items:center;overflow:hidden;width:110vw;margin-left:-5vw}
.ribbon--green{background:#22D36C;transform:rotate(-2deg)}
.ribbon--blue{background:#8FCDEE;transform:rotate(-1.5deg);margin-top:-6px}
.ribbon__track{display:flex;gap:40px;white-space:nowrap;font:400 20px/1 Anton;text-transform:uppercase;animation:marq 40s linear infinite}
.ribbon--blue .ribbon__track{animation-direction:reverse}
.ribbon__track span::after{content:"•";margin-left:40px}
@keyframes marq{to{transform:translateX(-50%)}}   /* duplicate list twice in DOM */
```
Bands overlap and cross slightly; reduced-motion = static wrapped.

### 6.11 Rotating circular text
```tsx
// per-letter placement on a circle
<div className="badge"><svg viewBox="0 0 120 120"><defs><path id="c" d="M60,60 m-44,0 a44,44 0 1,1 88,0 a44,44 0 1,1 -88,0"/></defs>
<text><textPath href="#c" startOffset="0">FROM VAGUE TO VERIFIED • FROM VAGUE TO VERIFIED •</textPath></text></svg><i/></div>
```
`.badge{width:96px;height:96px;border-radius:50%;background:var(--kesari);border:0}` ; `svg{animation:spin 14s linear infinite}`; centre dot 14px ink.

### 6.12 Utility stickers
- **SAMPLE DATA sticker:** pink tag rotated −3°, `SAMPLE DATA`, always shown on prototype data (brief requirement).
- **AI badge:** purple pill `AI-SUGGESTED` vs ink pill `FROM SOURCE` vs haldi pill `USER-APPROVED` (provenance, §8.3).
- Icon tiles: 44–56px rounded-square (r 12) or circle, flat fill, 2px ink border, offset shadow, glyph in ink; slight rotation.

### 6.13 Mascot
Create one friendly illustrated mascot (e.g., a smiling **kulhad/brief-folder with a pencil-moustache** or a **lotus-headed clip-board**) in ink outline + flat colours, delivered as transparent PNG/SVG in 6 poses: waving, thinking, reading, thumbs-up, confused (?), alert. Used for empty/loading/error/success and the footer peek.

### 6.14 Inputs
- Light: cream-white `#FBF8F2`, 1.5px ink border, radius 12, padding 12×16, 15px; focus: border ink + `box-shadow: 3px 3px 0 var(--jamun)`.
- Dark (chat): `#3A3536` bg, no border, radius 10, placeholder cream/50%; round mic button 44px `#3A3536` with cream glyph.
- Suggestion chips on dark: transparent, 1px cream/30% border, pill, 14px cream; horizontally scrollable, last one clipped.

### 6.15 Tables (app)
- Wrapper: 1.5px ink border, radius 12, bg `#FBF8F2`; header row `bg cream-2`, Inter 600 12px uppercase; rows 52px, bottom hairline `rgba(35,31,32,.15)`; hover row `bg #FFF8CC` (haldi tint) with 3px left bar in ink.
- Selected row: `bg #FBF3B5` + 3px ink left border + `--sh-card` is *not* used on rows.

### 6.16 Dialog / drawer (case-study modal pattern → requirement detail)
Reference modal anatomy: top-right `X CLOSE`; person card (photo, name, role); `engagement` label+value; flag + location; `website` + "Visit website →"; hero image + secondary image; project title (lowercase); story paragraph; "What I helped with & more:"; **3 big stats** (↑ number in Anton, caption); final image; **"their words" quote**.
BriefReady uses this layout for the **Requirement Detail drawer** (§8.3).
Motion: modal slides up from bottom 24px + fade, backdrop cream/70% (no blur); content sections reveal in sequence (60ms stagger).

### 6.17 Toasts, tooltips
Toast: ink bg, cream text, left coloured 28px icon tile, radius 12, `--sh-btn` offset in haldi; auto-dismiss 4s. Tooltip: ink, cream text, radius 6, 12px.

### 6.18 Loading / empty / error / success (required by brief)
| State | Visual |
|---|---|
| **Loading (analysis running)** | Rickshaw sticker rides a dashed road line; step list ("Reading sources → Extracting → Classifying → Checking evidence") with a rotating circular badge; skeleton rows as taupe bars with a slow cream shimmer (1.4s) |
| **Empty** | Mascot (thinking) tilted −4°, Anton 32px "NOTHING HERE YET", one-line help, haldi CTA |
| **Error** | Kesari card, mascot (alert), Anton "THAT DIDN'T WORK", plain-language message, ghost "TRY AGAIN" + "COPY DETAILS" |
| **Success** | Neem toast + kite/lotus sticker pop-in (scale .5→1, rotate −8→0) |

---

## 7. MARKETING SITE — SECTION SPECS (BriefReady)

Each block lists *reference anatomy → BriefReady content*. Marketing uses `data-intensity="loud"`.

### 7.1 Hero
- **Reference:** cream bg; sticker `FOR SOLOPRENEURS` (blue, −4°) on the H1's top-left; H1 3 lines Anton ~110px centred ("FOUNDERS, YOUR BEST IDEAS DESERVE BETTER THAN A NOTES APP"); paragraph (Montserrat Alternates 600 ~18px, 3 lines, max 620px, centred); yellow CTA; lower-left a tilted **portrait photo** (rotated −3°, radius 16) with a pink circular **play** button overlapping its bottom-left; lower-right a tilted photo (+4°) with an **orange rotating text badge** overlapping its top-right.
- **BriefReady:** sticker `FOR FREELANCERS & AGENCIES`; H1 `VAGUE REQUESTS DESERVE BETTER THAN A GUESS` (alt: `YOUR CLIENT SAID "JUST MAKE IT POP". NOW WHAT?`); sub: "BriefReady turns messy WhatsApp chats, PDFs and emails into clear, evidence-backed project briefs. Extract what's stated. Expose what's uncertain. Never invent what's missing."; CTA `START A BRIEF →` + ghost `WATCH 60-SEC DEMO`; left tilted frame = real screenshot of the Workspace; right tilted frame = screenshot of Brief Studio; kesari rotating badge `FROM VAGUE TO VERIFIED`.
- Load animation: headline words rise 24px + fade (stagger 60ms), sticker pops (spring), photos slide in from edges with rotation settling (600ms), badge begins spinning.

### 7.2 Ribbon pair — see §6.10 (place right under hero, overlapping the section boundary).

### 7.3 Split: "You're the expert…" 
- **Reference:** left portrait on a big pink circle with floating purple puzzle-icon tile; right H2 (4 lines) + paragraph + yellow CTA (`I'M YOUR GO TO GUY →`).
- **BriefReady:** left = mascot on a big rani circle with a floating jamun tile (diya icon); right H2 `CLIENTS KNOW THEIR BUSINESS. REQUIREMENTS? NOT SO MUCH` + paragraph about the problem (misunderstood expectations, missing requirements, rework) + CTA `SEE HOW IT WORKS →`.

### 7.4 Split: "Good ideas are only the beginning" + chip stack
- **Reference:** giant 3-line H2 left-aligned with a stagger (line 3 indented), small orange tile icon on blue square at top-left, green smiley circle overlapping a letter; right column chip stack "I need a hand with…".
- **BriefReady:** H2 `GOOD BRIEFS ARE ONLY THE BEGINNING`; chips: `Turning a WhatsApp chat into a brief`, `Finding what the client forgot to say`, `Spotting contradictions across documents`, `Asking the right questions first`, `Getting scope approved`, `Proving where each requirement came from`, `Exporting a clean brief (PDF/DOCX)`. Click a chip → scrolls to / highlights the matching feature section.

### 7.5 Big rounded panel + tilted colour cards
- **Reference:** `--cream-2` panel, huge corner radius, centred H2 (2 lines) with a purple/orange cursor icon above, dark CTA (`ASK MY AI BOT ABOUT ME →`), then a horizontal strip of 5 colour cards (orange, yellow, blue, pink…).
- **BriefReady cards (the 4 states + human):** 
  1. **kesari** `WE FLAG CONFLICTS` — "When one message says Friday and another says next month, we show both."
  2. **haldi** `WE QUESTION VAGUE WORDS` — "'Modern and clean' is a starting point, not a requirement."
  3. **mor** `WE SPOT WHAT'S MISSING` — "Payment gateway? Hosting? Nobody said. We ask."
  4. **neem** `WE CONFIRM WITH EVIDENCE` — "Every confirmed requirement links to the exact sentence."
  5. **rani** `YOU STAY IN CHARGE` — "Edit, approve or reject every AI interpretation."
- Dark CTA: `TRY THE WORKSPACE →`.

### 7.6 Statement section ("AI can execute. It can't interpret.")
- Sticker (pink) `AI + JUDGMENT` + one-line H2 + 6-line centred paragraph + yellow CTA.
- BriefReady: sticker `HUMAN IN THE LOOP`; H2 `AI CAN SUMMARISE. IT SHOULDN'T GUESS.`; paragraph about the evidence-first philosophy; CTA `SEE EVIDENCE TRACING →`.

### 7.7 "Proof is in the pudding" → **Sample projects**
- Reference: sticker `CASE STUDIES`, H2 2 lines, floating dark pills around a central orange-blob portrait, detail card to the right, sub-paragraph + yellow CTA, bottom of the cream-2 panel curves.
- BriefReady: sticker `SAMPLE PROJECTS`; pills = sample requests (all flagged **SAMPLE DATA**): `Kirana delivery app`, `Wedding-planner website`, `Clinic booking portal`, `D2C jewellery store`, `School ERP`. Hover shows detail card: **Source** (WhatsApp + PDF), **Requirements** (24), **Status** (14 confirmed · 5 unclear · 3 missing · 2 conflicting). Click opens a read-only demo workspace.

### 7.8 About / intro + dark chat ("Ask Jamie…")
- **Reference intro:** H2 with inline avatar circle; paragraph; yellow CTA; centred meta line of personality tags (13px grey).
- **Dark chat panel:** full-width ink block radius 16, sticker `SAY HI TO JAMIE.BOT` (blue, +5°) on top-right corner; title `ASK JAMIE...` (Anton 48px cream); transcript area with grey greeting; suggestion chips row; input + mic; footnote "I'm an AI. Chats and clicks are saved anonymously to improve answers."
- **BriefReady:** `ASK YOUR BRIEF...` — a live mini-demo where visitors paste a vague client message and watch classification chips appear (clearly labelled demo, runs on a bundled sample, not fake production output). Footnote: "Demo uses sample text. Your real documents never leave your workspace without consent."

### 7.9 Testimonials
- Reference: avatar circle (green fill, 1.5px ink border, 64px), huge centred quote (Montserrat Alternates 700, ~36px, 4 lines), name 15px bold + company/country 12px, sticker icon tile bottom-right (orange tile with green star book, rotated 12°). Carousel (8 quotes) auto-advances; plus a **video testimonial** frame with pink offset border and pink play button on the centre-left.
- BriefReady: do **not** invent testimonials; ship with a "Be our first story" card (mascot + CTA) until real quotes exist; keep layout ready.

### 7.10 "Why X matters" 3 cards
- Taupe cards, 1.5px ink border, radius 16, rotated ±1°, title Anton 36px, body 15px. Sticker `BRANDING 101` (yellow).
- BriefReady: sticker `WHY BRIEFS MATTER`; cards `FEWER REVISIONS` / `CLEARER SCOPE` / `HAPPIER CLIENTS`.

### 7.11 Pricing / engagement
- Reference: left column — sticker `FOR BUSY FOUNDERS`, H2 `TELL ME WHAT'S STUCK` with yellow rotating badge next to it, paragraph, 3 check bullets (ink check circles); right — two dark cards (FREE / MONTHLY) with green and blue CTAs.
- BriefReady: left `START FREE. SCALE WHEN READY.`; cards **FREE** (₹0 — "Try 3 briefs a month", local-model option) and **PRO** (₹ per month — unlimited projects, cloud models, exports, priority). Any real prices are placeholders until set; show `₹` with `en-IN` formatting and "GST extra" note.

### 7.12 FAQ — §6.6. Questions: *What is BriefReady? How is it different from a summariser? What does "Confirmed / Unclear / Missing / Conflicting" mean? Can it run locally? Does it silently switch to cloud? Which files are supported? Is my data safe (DPDP)? Can I export?*

### 7.13 Closing CTA
- Reference: left H2 `LESS TALKING ABOUT IT. MORE MAKING IT HAPPEN!` (4 lines, Anton ~96px), paragraph + yellow CTA below; right tilted photo (rot +4°, green offset border) with purple bulb tile (top-right) and orange circle with blue megaphone (bottom-left).
- BriefReady: `LESS GUESSING. MORE BUILDING.` + tilted product screenshot, diya tile, tabla/megaphone circle.

### 7.14 Footer — §4.5.

---

## 8. THE BRIEFREADY APP (calm intensity)

### 8.1 Shell
```
┌───────────────────────────────────────────────────────────────┐
│ Top bar (72→56px): wordmark · project switcher · search · New  │
├───────────┬───────────────────────────────────────────────────┤
│ Sidebar   │ Page header (Anton title + sticker + actions)       │
│ 232px     │ Content                                             │
│ ink border│                                                     │
└───────────┴───────────────────────────────────────────────────┘
```
- Background cream; sidebar `#EEE5DB` with 1.5px ink right border; nav items 44px, radius 12, icon (Lucide 18px, stroke 2) + label 14px/600; **active item = haldi fill + 1.5px ink border + `--sh-sticker`**; hover = taupe.
- Sidebar items: Dashboard · Projects · Sources · Requirements · Clarifications · Briefs · Settings; footer: language switch `EN/हिं`, help, mascot pill "Need a hand?".
- Page header: title Anton 36px uppercase left; context sticker (e.g., `PROJECT: KIRANA APP`); right: secondary + primary buttons.
- Mobile: sidebar → bottom tab bar (5 icons) + sheet.

### 8.2 Screen 1 — Dashboard
Layout (12-col):
1. **Greeting strip** (full width): `NAMASTE, SHUBHAM` (name from profile) in Anton 40px + one line status ("3 projects need clarification"); right: primary `NEW BRIEF →`.
2. **KPI cards row (4):** *Active projects*, *Ready for execution*, *Open questions*, *Needs attention* — card: bg `#FBF8F2`, 1.5px ink border, radius 16, Anton 56px number, 13px label, tiny status icon tile; the number-tile for "Needs attention" is kesari; hover → `--sh-card`.
3. **Projects table/cards (8 cols):** columns Project · Sources · Requirements (stacked 4-colour bar) · Readiness (progress pill with %) · Open questions · Updated. Readiness bar: 12px high pill, ink border, fill neem; text `72% READY`. Row click → Workspace.
4. **Right rail (4 cols):** *Outstanding questions* (top 5, priority dot, "Resolve →"), *Requirements needing attention* (conflicting first), *Recent activity* timeline (icon tile + sentence + IST time).
5. **Quick actions** (row of 3 sticker tiles): `Paste text`, `Upload files`, `Import chat export`.
- Empty state: mascot + `START YOUR FIRST BRIEF`.
- All sample data carries `SAMPLE DATA` sticker.

### 8.3 Screen 2 — Requirement Intelligence Workspace (hero of the product)
**Three-panel layout** (desktop ≥ 1280): `[Sources 300px] [Requirements flex] [Details 380px]`, panels separated by 1.5px ink borders, each with sticky header; resizable (drag handle = 8px dotted grip).

| Panel | Content |
|---|---|
| **A. Sources** | Search; source list items (icon by type: WhatsApp / PDF / DOCX / TXT / image / email; filename; word count; extraction method chip `PARSED` or `OCR`; count of linked requirements). Selecting a source scrolls the viewer below. **Source viewer**: original text, monospace-free readable sans 14px/1.6, paragraphs with **evidence highlights** (colour = status of the requirement it supports); hover highlight → connector line to the requirement card; line numbers/paragraph IDs `¶12`. Add-source button (dashed haldi border dropzone). |
| **B. Requirement Intelligence** | Header: counts as **four filter chips** — `ALL 24` · `✓ CONFIRMED 14` · `? UNCLEAR 5` · `◌ MISSING 3` · `⚡ CONFLICTING 2` (chip = state fill, 1.5px ink border; active = ink border 2px + offset shadow). Controls: group by (Type / Status / Source), search, sort (impact). List of **requirement cards**: left 6px state-colour bar; title (Inter 600 15px); 2-line description; footer: status badge, type tag (Functional, Non-functional, Deliverable, Deadline, Constraint…), source chips (`WhatsApp ¶4`), provenance badge (`FROM SOURCE` ink / `AI-INTERPRETATION` jamun / `USER-APPROVED` haldi), confidence meter *(only where meaningful)*: 5-segment bar. Selected card: 2px ink border + `--sh-card` + connector to source highlight. Missing items render as **dashed-border ghost cards** ("No source — decision needed") with `ASK CLIENT →`. Conflicting items render as a **split card** with two quoted statements (A vs B) side by side. Multi-select toolbar: Approve, Mark unclear, Merge, Delete. |
| **C. Details** | Tabs: `EVIDENCE · DETAILS · HISTORY`. **Evidence tab:** each supporting passage in a quote block (cream-white, 1.5px ink border, left bar state colour, mono ID `src-02 ¶7`), sentence highlighted, `OPEN SOURCE ↗` (jumps and flashes the passage twice), **Compare** toggle: *Extracted wording* vs *Original statement* side-by-side with diff highlighting of any words not in source (red-orange underline = "unsupported interpretation"). **Details tab:** editable title, description (autosave), type, status override dropdown, owner, linked clarification questions, `APPROVE` (green) / `REJECT` (ghost) / `SEND TO CLARIFY` (mor). **History:** timeline of AI vs user edits. |

- **Evidence traceability visual:** when a requirement is selected, an **SVG path** (2px ink, dashed for AI-interpretation, solid for direct quote) animates (stroke-dashoffset 400ms) from the requirement card to the highlighted passage in the Sources panel; the passage pulses with a haldi flash. On narrow screens the connector is replaced by the passage inline.
- **Analyse flow:** `START ANALYSIS` button → loading state (§6.18) with stage list and per-source progress; results stream in with 80ms stagger; success toast `24 REQUIREMENTS EXTRACTED`.
- **Local vs cloud indicator** (brief requirement): top-bar chip `LOCAL · QWEN3 8B` (neem) or `CLOUD · GEMINI` (jamun); changing mode requires an explicit confirm dialog; never switches silently.
- Tablet: panels become tabs (Sources / Requirements / Details); mobile: stacked drawers.

### 8.4 Screen 3 — Clarification Centre
- **Header:** sticker `CLARIFY BEFORE YOU BUILD`; summary stats (Open · Resolved · High priority).
- **Left filter rail (240px):** by state (Missing / Unclear / Conflicting), by priority (High/Med/Low = kesari / haldi / taupe dots), by status (Open / Resolved), by related requirement.
- **Main list:** question cards — priority dot + number, question text (editable inline), type badge, **impact line** ("Affects scope, payments, timeline"), related requirement chips, actions: `EDIT`, `COPY`, `MARK RESOLVED` (check circle), `ADD ANSWER`. Resolved cards fade to 60%, strike-through number, neem tick sticker.
- **Right panel "Draft message to client":** compose box that bundles selected questions into a WhatsApp/email-ready message (copy button, `COPIED ✓` state), numbered, polite template; language toggle EN/हिं (only if translation feature exists — else hide).
- **Conflict resolver card:** Statement A vs Statement B with source chips, buttons `A IS CORRECT`, `B IS CORRECT`, `ASK CLIENT` — resolution recorded as *user-approved assumption*, never as client-confirmed.
- Bulk: select all → copy as list.

### 8.5 Screen 4 — Brief Studio
- **Layout:** left **outline panel** (260px: 12 sections draggable via grip, each with status dot: complete/needs info; add section) · centre **paper editor** · right **inspector** (320px: section settings, source links, "Insert approved requirements", assumptions, export).
- **Paper:** white `#FFFFFF` page 794px wide (A4 feel), 1.5px ink border, `--sh-card` offset shadow (ink), padding 64px; Doc heading Anton 36px; section H2 Anton 24px with a 4px haldi underline bar; body Source Serif 4 / Inter 16px/1.7. Rich-text editing (TipTap): bold/italic, lists, tables, links, slash menu.
- **Provenance in the document:** each statement carries a subtle left-margin marker: ● neem = confirmed from source, ◐ jamun = AI-interpretation pending approval, ◆ haldi = user-approved assumption, ◌ mor = open question. Toggle `SHOW PROVENANCE`. Unresolved content rendered in the final section "Open Questions and Unresolved Decisions" and as inline `[TBD]` haldi highlight.
- **12 sections** exactly as in the brief (Project Overview … Open Questions).
- **Toolbar (sticky):** Save status chip (`SAVED · 10:42 IST` / `SAVING…`), Undo/Redo, Regenerate section (`✨` sparkle replaced with lotus icon), Approve section, Export `PDF · DOCX · MARKDOWN`, Share.
- Generate flow: `GENERATE BRIEF` → progress with section-by-section fill (each section's skeleton resolves in order); success toast with kite sticker.
- Export dialog: format radio chips, include-provenance toggle, include-open-questions toggle, `DOWNLOAD →`.

### 8.6 Other screens (same system, lower complexity)
| Screen | Notes |
|---|---|
| **Sign-in / sign-up** | Split: left cream form card (1.5px ink border, radius 16, offset shadow), Anton `WELCOME BACK`; right colour block (kesari) with mascot + rotating badge. Google + email options. |
| **Create project modal** | Dialog, fields: name, client, description, language; `CREATE →` haldi. |
| **Add sources** | Large dashed dropzone (haldi dashed 2px, tilted −1° sticker "DROP FILES"), tabs `PASTE · UPLOAD · IMPORT CHAT`, supported types chips (PDF, DOCX, TXT, PNG/JPG), list of uploaded files with extraction preview drawer (shows extracted text + method; warns on low OCR confidence). |
| **Settings** | Model mode (local/cloud), data retention, language, export defaults. |

### 8.7 Interaction checklist (brief §8 → UI behaviour)
Create project → modal + optimistic list add · Add sources → drag/drop + progress bars · Upload files → type/size validation, error chip · Start analysis → staged loader · View requirements → staggered list · Filter classifications → chip toggles, URL-synced · Select requirement → evidence connector · Edit requirement → inline autosave with undo toast · Review questions → card actions · Mark resolved → tick animation + counters update · Generate brief → section fill · Edit sections → TipTap · Save/export → status chip + download.

---

## 9. MOTION CATALOGUE

### 9.1 Tokens
```css
--ease-out: cubic-bezier(.22,1,.36,1);
--ease-spring: cubic-bezier(.34,1.56,.64,1);   /* sticker overshoot */
--dur-fast:120ms; --dur-base:220ms; --dur-slow:500ms; --dur-hero:700ms;
```

### 9.2 Catalogue
| # | Element | Trigger | Motion | Mode |
|---|---|---|---|---|
| 1 | Header links | scroll direction | hide on down, show on up (translateY / opacity, 200ms) *(inferred)* | both |
| 2 | Primary button | hover / press | nudge 1px + shadow shrink / sink 3px, shadow 0 (120ms) | both |
| 3 | Hero headline | load | words rise 24px + fade, 60ms stagger | loud |
| 4 | Sticker tags | in view | pop: scale .6→1 + rotate overshoot (spring 350ms) | loud |
| 5 | Hero photos | load | slide from edges + rotation settles (600ms) | loud |
| 6 | Rotating badge | always | rotate 360°/14s linear; reverse on hover | loud |
| 7 | Marquee ribbons | always | translateX loop 40s; opposite directions; pause on hover | loud |
| 8 | Floating pills | always | translateY ±6px, 5–7s ease-in-out, offset delays | loud |
| 9 | Chip stack | in view | pop-in staggered 70ms; hover untilt + lift | loud |
| 10 | Colour-card strip | scroll | pinned section, vertical scroll → horizontal translate; cards keep tilt, settle toward 0° at centre *(inferred)* | loud |
| 11 | Case pill hover | hover | scale 1.06 + untilt; swap portrait (crossfade 200ms); detail card swings in (rotate 8°→4°, 300ms) | loud |
| 12 | Accordion | click | height auto 300ms; plus → × rotate 45° | both |
| 13 | Chat typing | in view | caret blink, typed reply at 25ms/char | loud |
| 14 | Testimonial carousel | auto 6s | crossfade + 12px rise; sticker icon wobble ±6° | loud |
| 15 | Modal | open | slide-up 24px + fade, sections stagger 60ms | both |
| 16 | Footer giant phrase | in view | translateY 60→0; mascot rises 80px from below the baseline | loud |
| 17 | Evidence connector | select requirement | stroke-dashoffset draw 400ms + passage flash (haldi → transparent, 900ms) | calm |
| 18 | Status change | user action | chip colour crossfade 200ms + tiny scale pulse 1→1.08→1 | calm |
| 19 | Resolve question | click | tick draws (200ms), card fades to 60% (300ms), counter ticks | calm |
| 20 | Skeleton shimmer | loading | cream→light gradient sweep 1.4s | calm |
| 21 | Toasts | event | slide from bottom-right 24px, 4s life | calm |

**Reduced motion:** disable 6–10, 13, 14, 16; keep ≤150ms opacity changes. **No parallax** and no animation above 2 loops in calm mode.

### 9.3 Snippets
```css
/* button */
.btn{display:inline-flex;align-items:center;gap:8px;height:40px;padding:0 20px;border:1.5px solid var(--ink);border-radius:999px;
  background:var(--haldi);color:var(--ink);font:600 13px/1 Inter,system-ui;text-transform:uppercase;letter-spacing:.02em;
  box-shadow:3px 3px 0 var(--ink);transition:transform .12s var(--ease-out),box-shadow .12s var(--ease-out)}
.btn:hover{transform:translate(1px,1px);box-shadow:2px 2px 0 var(--ink)}
.btn:active{transform:translate(3px,3px);box-shadow:0 0 0 var(--ink)}
.btn svg{transition:transform .12s}.btn:hover svg{transform:translateX(3px)}

/* sticker */
.sticker{position:absolute;top:-16px;left:-8px;padding:6px 10px;border-radius:5px;background:var(--mor);
  font:600 12px/1 "Montserrat Alternates";text-transform:uppercase;transform:rotate(-4deg);box-shadow:var(--sh-sticker)}

/* tilted card strip */
.strip{display:flex;gap:24px;width:max-content;padding-inline:5vw}
.strip>.card:nth-child(odd){transform:rotate(-1.5deg)}.strip>.card:nth-child(even){transform:rotate(1.5deg)}

/* float */
@keyframes float{50%{transform:translateY(-6px) rotate(var(--r))}}
.pill{--r:-6deg;transform:rotate(var(--r));animation:float 6s ease-in-out infinite}

/* big rounded panel */
.panel{background:var(--cream-2);border-radius:var(--r-section);padding:clamp(72px,10vw,160px) 0}

/* evidence marker */
mark.ev{background:linear-gradient(transparent 55%,var(--tint) 55%);border-bottom:2px solid var(--state);color:inherit}
mark.ev[data-state="unclear"]{text-decoration:underline wavy var(--state) 1px;border-bottom:0}
mark.ev[data-state="missing"]{border-bottom-style:dashed}
```

---

## 10. RESPONSIVE BEHAVIOUR
| Area | ≥1280 | 768–1279 | <768 |
|---|---|---|---|
| Header | wordmark, nav, CTA | wordmark, CTA (nav hidden/auto-hide) | wordmark + CTA, hamburger sheet |
| Hero H1 | 110px, 3 lines | 80px | 52px, 4 lines; photos shrink 60%, one hidden |
| Colour cards | strip, pinned scroll | strip, free horizontal scroll | snap-scroll carousel, 80vw cards |
| Chip stack | right column | below H2, 2 columns | below H2, single column, reduced tilt (±1°) |
| Pricing cards | side by side | side by side | stacked |
| FAQ | 2 columns | 2 columns | stacked, heading above |
| Footer | 4 columns + giant phrase | 2 columns | 1–2 columns, phrase scales to full width |
| App sidebar | 232px | collapsed 72px icons | bottom tab bar |
| Workspace | 3 panels | tabbed panels | stacked drawers |
| Brief Studio | outline + paper + inspector | paper + slide-over panels | paper only, toolbar becomes bottom sheet |
- Tilts reduce by 50% under 640px; touch replaces hover (tap to preview pills).

---

## 11. ACCESSIBILITY & PERFORMANCE
- Contrast: ink on cream ≈ 15:1; ink on haldi ≈ 12:1; ink on kesari ≈ 6:1 (keep large/bold); **white text on kesari/neem is prohibited**.
- Status never colour-only (icon + label + border style).
- Focus ring 3px jamun everywhere; all hover reveals available by focus; tilted elements don't break reading order.
- Huge Anton headings must remain real `<h1>/<h2>` with `aria-label` where letters are split; circular badge text `aria-hidden` with accessible label; marquees `aria-hidden` on duplicate track.
- Keyboard: filters = toggle buttons with `aria-pressed`; panels resizable via arrow keys; accordion per WAI-ARIA; modal traps focus and returns it.
- `lang` on all Indic text; subset fonts (`unicode-range`), `font-display: swap`; preload Anton + Montserrat Alternates 600.
- Images: AVIF/WebP, intrinsic sizes, lazy; cut-outs as transparent WebP/SVG.
- Animation via `transform`/`opacity` only; `will-change` limited; `prefers-reduced-motion` honoured; `data-intensity` toggled by route (marketing = loud, app = calm).
- Targets: LCP < 2.0s, CLS < 0.05, marketing JS < 200 KB gz.

---

## 12. IMPLEMENTATION (React + TS + Vite + Tailwind + shadcn/ui + Lucide)

### 12.1 Extra libraries
`motion` (Framer Motion) for pinned horizontal scroll, springs, layout animations · `lenis` (optional smooth scroll, marketing only) · `@tiptap/react` (Brief Studio) · `react-resizable-panels` (Workspace) · `@dnd-kit/core` (section reorder) · `i18next` (EN/हिं) · `@fontsource/anton`, `@fontsource-variable/montserrat-alternates` *(or fontsource static)*, `@fontsource/teko`, `@fontsource/baloo-2`, `@fontsource-variable/inter`, `@fontsource/jetbrains-mono`.

### 12.2 `tailwind.config.ts` essentials
```ts
export default {
  darkMode: ["class"],
  content: ["./index.html","./src/**/*.{ts,tsx}"],
  theme: { extend: {
    colors: {
      cream:"#F4F0E8","cream-2":"#EEE5DB",taupe:"#D8CFC7",ink:"#231F20","ink-2":"#3A3536",
      haldi:"#F2DF3F",kesari:"#FA5A00",mor:"#8FCDEE",rani:"#F37EE5",neem:"#22D36C",jamun:"#5B4EF0",
      border:"hsl(var(--border))",background:"hsl(var(--background))",foreground:"hsl(var(--foreground))",
      primary:{DEFAULT:"hsl(var(--primary))",foreground:"hsl(var(--primary-foreground))"},
      secondary:{DEFAULT:"hsl(var(--secondary))",foreground:"hsl(var(--secondary-foreground))"},
      muted:{DEFAULT:"hsl(var(--muted))",foreground:"hsl(var(--muted-foreground))"},
      accent:{DEFAULT:"hsl(var(--accent))",foreground:"hsl(var(--accent-foreground))"},
      destructive:{DEFAULT:"hsl(var(--destructive))",foreground:"hsl(var(--destructive-foreground))"},
    },
    fontFamily: {
      display:['Anton','Teko','Impact','sans-serif'],
      body:['"Montserrat Alternates"','Montserrat','system-ui','sans-serif'],
      ui:['Inter','system-ui','sans-serif'],
      deva:['Teko','"Baloo 2"','"Noto Sans Devanagari"','sans-serif'],
      mono:['"JetBrains Mono"','ui-monospace','monospace'],
    },
    borderRadius:{ sm:"6px", md:"12px", lg:"16px", xl:"28px", section:"clamp(48px,7vw,120px)" },
    boxShadow:{ btn:"3px 3px 0 0 #231F20","btn-lg":"4px 4px 0 0 #231F20","btn-soft":"3px 3px 0 0 #6B6768",
                sticker:"2px 2px 0 0 #231F20", card:"6px 6px 0 0 #231F20", frame:"8px 8px 0 0 #F37EE5" },
    keyframes:{ marq:{to:{transform:"translateX(-50%)"}}, spin:{to:{transform:"rotate(360deg)"}},
                float:{"50%":{transform:"translateY(-6px)"}} },
    animation:{ marq:"marq 40s linear infinite", spin14:"spin 14s linear infinite", float:"float 6s ease-in-out infinite" },
  }},
  plugins:[require("tailwindcss-animate")],
};
```

### 12.3 Key components (TSX skeletons)
```tsx
// StatusBadge.tsx — four-state classification
const STATE = {
  confirmed:  { label:"Confirmed",   icon:CheckCircle2,   cls:"bg-neem   border-ink" },
  unclear:    { label:"Unclear",     icon:HelpCircle,     cls:"bg-haldi  border-ink" },
  missing:    { label:"Missing",     icon:CircleDashed,   cls:"bg-mor    border-ink border-dashed" },
  conflicting:{ label:"Conflicting", icon:GitCompareArrows, cls:"bg-kesari border-ink" },
} as const;
export function StatusBadge({state}:{state:keyof typeof STATE}){
  const {label,icon:Icon,cls}=STATE[state];
  return <span className={`inline-flex items-center gap-1.5 rounded-full border-[1.5px] px-2.5 py-1 font-ui text-[12px] font-semibold uppercase tracking-wide text-ink ${cls}`}>
    <Icon size={14} strokeWidth={2.25} aria-hidden/>{label}</span>;
}

// Sticker.tsx
export const Sticker=({children,color="bg-mor",rot=-4}:{children:React.ReactNode;color?:string;rot?:number})=>(
  <span style={{transform:`rotate(${rot}deg)`}} className={`absolute -top-4 -left-2 rounded-[5px] px-2.5 py-1.5 font-body text-xs font-semibold uppercase shadow-sticker ${color}`}>{children}</span>);

// PrimaryButton → extend shadcn Button variants with: "haldi" | "mor" | "neem" | "dark" | "ghost"
// Marquee.tsx → duplicate children, className="animate-marq", pause on hover (group-hover:[animation-play-state:paused])
// RotatingBadge.tsx → SVG textPath + animate-spin14
// TiltCard.tsx → style={{rotate: index%2? "1.5deg":"-1.5deg"}} + motion whileHover={{rotate:0,y:-4}}
```

### 12.4 Folder layout
```
src/
  styles/{tokens.css,fonts.css,index.css}
  components/ui/            // shadcn + overrides (button, badge, dialog, tabs, accordion, input, toast)
  components/brand/         // Sticker, RotatingBadge, Marquee, Mascot, Toran, KolamPattern
  components/marketing/     // Hero, Ribbons, ChipStack, ColourStrip, SampleProjects, AskDemo, Pricing, Faq, Footer
  components/app/           // Shell, KpiCard, ProjectTable, SourcePanel, RequirementCard, EvidencePanel,
                            // ClarificationCard, ConflictResolver, BriefEditor, ProvenanceGutter
  features/{projects,sources,analysis,requirements,clarifications,briefs}/
  lib/{i18n.ts,format.ts (en-IN),api.ts}
  assets/{stickers/*.svg,mascot/*.webp,textures/*.webp}
```

### 12.5 Data-contract note (UI ↔ backend)
Requirement object the UI expects (matches Pydantic model): `{id,title,description,state,type,sources:[{sourceId,paragraphId,quote,startChar,endChar}],provenance:"source"|"ai"|"user",confidence?:0-1,approved:boolean,history:[…]}`. UI must **refuse to render a `confirmed` badge when `sources` is empty** (show Unclear + warning) — enforces "never invent what is missing". Mode indicator reads `inference.mode: "local"|"cloud"` and never auto-changes.

---

## 13. COPY DECK (EN + Hinglish)

| Slot | English | Hinglish / हिन्दी |
|---|---|---|
| Wordmark | BRIEFREADY | — |
| Header nav | HOW IT WORKS · SAMPLE PROJECTS · PRICING · FAQ | कैसे काम करता है · सैंपल · प्राइसिंग |
| Header CTA | START A BRIEF → | शुरू करें → |
| Hero sticker | FOR FREELANCERS & AGENCIES | फ्रीलांसर्स और एजेंसियों के लिए |
| H1 | VAGUE REQUESTS DESERVE BETTER THAN A GUESS | धुंधली रिक्वेस्ट? अब अंदाज़ा नहीं, ब्रीफ़ |
| Sub | Turn messy WhatsApp chats, PDFs and emails into clear, evidence-backed project briefs. | मैसी WhatsApp चैट और PDFs को बदलें साफ़, सबूत-आधारित प्रोजेक्ट ब्रीफ़ में। |
| Philosophy strip | EXTRACT WHAT'S STATED. EXPOSE WHAT'S UNCERTAIN. NEVER INVENT WHAT'S MISSING. | जो कहा गया वो निकालें। जो साफ़ नहीं वो दिखाएँ। जो नहीं कहा वो गढ़ें नहीं। |
| Chat footnote | Demo runs on sample text. | डेमो सैंपल टेक्स्ट पर चलता है। |
| Rotating badge | FROM VAGUE TO VERIFIED | अस्पष्ट से स्पष्ट |
| Empty (projects) | NOTHING HERE YET — start with a pasted message. | अभी कुछ नहीं — एक मैसेज पेस्ट करके शुरू करें। |
| Footer phrase | BRIEF READY? | अब पहले ब्रीफ़ |
| Footer legal | © 2026 BriefReady. Built in India. | भारत में बना |
| Status labels | Confirmed · Unclear · Missing · Conflicting | पुष्ट · अस्पष्ट · अनुपलब्ध · विरोधाभासी |
| Sample projects (flag as sample) | Kirana delivery app · Wedding-planner site · Clinic booking portal · D2C jewellery store · School ERP | — |
| Sample people (flag as sample) | Priya S., Pune · Arjun K., Bengaluru · Meera D., Jaipur | — |

Tone: short, direct, a little cheeky, never hype; avoid claiming metrics you don't have.

---

## 14. BUILD CHECKLIST
- [ ] Tokens (§2) + shadcn variables; fonts loaded incl. Devanagari subset
- [ ] `data-intensity` switch (loud marketing / calm app)
- [ ] Header with auto-hide links + yellow offset-shadow CTA; footer with live IST clock + giant phrase + peeking mascot
- [ ] Hero: sticker, 3-line Anton H1, tilted product frames, rotating badge, ribbons
- [ ] Chip stack, tilted colour strip (pinned horizontal scroll), floating sample-project pills + detail card + modal
- [ ] Dark "Ask your brief" demo, testimonials placeholder, "why it matters" cards, pricing cards (₹, en-IN), FAQ accordion, closing CTA
- [ ] India layer: kulhad/rickshaw/lotus/diya/kite/kolam stickers, truck-art band, Hinglish toggle, ₹ + IST formatting, jaali/kolam textures
- [ ] App shell + Dashboard (KPI, project table, rail, activity) with SAMPLE DATA stickers
- [ ] Workspace: three resizable panels, four-state filter chips, requirement cards, evidence viewer with connector + compare/diff, local/cloud indicator
- [ ] Clarification Centre: filters, question cards, conflict resolver, draft-message composer
- [ ] Brief Studio: outline, paper editor (TipTap), provenance gutter, 12 sections, export dialog (PDF/DOCX/MD), save status
- [ ] Loading / empty / error / success states with mascot for every screen
- [ ] A11y pass: contrast, focus, keyboard, aria, reduced-motion
- [ ] Replace every reference-site asset, photo, wordmark and copy with your own originals

---
*End of design-briefready.md*
