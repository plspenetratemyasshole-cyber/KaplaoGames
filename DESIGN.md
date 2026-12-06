# KAPLAO GAMES — UI/UX DESIGN SYSTEM (`DESIGN.md`)

> **Mandatory Rule for All Contributors & AI Agents:**
> Read this entire document before creating or modifying ANY UI in Unity (`Assets/Scripts/UI/*`, `Assets/Scenes/*`) or the Website (`KaplaoGamesWebsite/src/*`).
> Every screen, modal, button, and list row must look like it was crafted by a human indie game designer for a chaotic, high-energy arcade game — **NEVER** like a generic SaaS dashboard or AI-generated template.

---

## 1. Creative Direction: "Arcade Neo-Brutalism"

Kaplao Games is loud, chaotic, meme-driven, and tactile. Its UI must match that energy:
* **Visual Metaphor:** Arcade cabinets, street zines, comic panels, and chunky physical switches.
* **Core Feeling:** Punchy, unapologetic, crisp, and immediately readable at a glance.
* **Key Principle:** High contrast through **solid ink borders + hard offset shadows + flat bold colors**, NOT through blur, glow, transparency, or gradients.

---

## 2. The Anti-Slop Ban List (STRICTLY FORBIDDEN)

Never use any of the following — they immediately flag the UI as generic AI slop:

1. **NO Tailwind Slate / Indigo / Cyan defaults:**
   * Banned colors: `#0F172A`, `#1E293B`, `#334155`, `#38BDF8`, `#06B6D4`, `#6366F1`, `#8B5CF6` (purple-blue gradients).
2. **NO Glassmorphism or Soft Glows:**
   * No blurred semi-transparent panels (`backdrop-filter: blur`), no neon outer glows, no subtle top-edge header glows (`withHeaderGlow` must be removed/disabled).
3. **NO Soft Diffused Drop Shadows:**
   * Never use blurry shadows like `0 10px 25px rgba(0,0,0,0.4)`. Every shadow must be **100% solid, 0px blur**, offset sharply down-right (`4px 4px 0px #000000`).
4. **NO Pill Shapes (`border-radius: 9999px` / `KaplaoUiSprites.Pill()`):**
   * Banned on buttons, balance counters, rarity tags, and tabs. Use sharp rectangles (`0px`–`4px` radius) or angled/chunky tags.
5. **NO Nested Cards ("Card inside a Card inside a Panel"):**
   * Maximum **1 level** of bordered container. Lists inside a modal should use clean horizontal divider lines (`2px solid #1C1C1E`) or alternating flat rows — NOT 15 rounded bordered mini-cards stacked inside a bordered scrollview inside a bordered modal.
6. **NO Left-Edge Colored Rarity Stripes:**
   * Do not put a `5px` vertical colored bar on the left edge of every list row. Use a compact sharp uppercase tag or item frame instead.
7. **NO Unicode Emojis in UI:**
   * Never use `🔒`, `✓`, `🔥`, `💰`, `⚡`, `🎉` in Unity or Web UI. Use crisp vector/pixel icons or clean text (`[LOCKED]`, `OK`, `KC`).
8. **NO Center-Aligning Everything:**
   * Left-align all lists, descriptions, form labels, and table data. Center-align only short button labels and modal titles when appropriate.

---

## 3. Color System (Exact Tokens)

Use **ONLY** these tokens. Do not invent random hex colors per screen.

### 3.1 Core Surfaces & Ink
| Token | Hex | Usage |
| :--- | :--- | :--- |
| `--bg-void` | `#111113` | Deepest backdrop / website page background (warm charcoal-black, NOT blue-slate) |
| `--surface-panel` | `#1A1A1E` | Primary modal & window background |
| `--surface-raised` | `#242429` | Hover state for rows, input backgrounds, secondary headers |
| `--surface-paper` | `#F4F1EA` | High-contrast "sticker" / featured callout surface (use sparingly with `#09090B` text) |
| `--ink-border` | `#000000` | Primary hard borders (`2px`–`4px`) and hard offset shadows |
| `--ink-divider` | `#2E2E36` | Subtle internal structural dividers (1–2px) |

### 3.2 Text
| Token | Hex | Usage |
| :--- | :--- | :--- |
| `--text-primary` | `#FAF9F6` | Main readable text on dark surfaces (off-white, easier on eyes than `#FFFFFF`) |
| `--text-muted` | `#9E9EA8` | Secondary metadata, timestamps, subtitles |
| `--text-on-accent` | `#09090B` | **Mandatory** text color on Yellow, Lime, or Paper buttons/tags (never white on yellow!) |

### 3.3 Brand & Action Accents (1 Primary + Semantic Only)
| Token | Hex | Usage |
| :--- | :--- | :--- |
| `--accent-primary` | `#FFE600` | **Primary CTA** (Play, Buy, Confirm, Active Tab, KapCoins). Loud arcade yellow. |
| `--accent-primary-hover` | `#FFF04D` | Primary button hover |
| `--accent-danger` | `#FF3B30` | Destructive actions (Delete, Cancel Trade, Kick/Ban, Error) |
| `--accent-success` | `#22C55E` | Positive confirmation (Trade Confirmed, Claim Reward, Online dot) |
| `--accent-secondary` | `#2A2A32` | Neutral secondary buttons (Back, Close, Cancel) with `#FAF9F6` text |

### 3.4 Item Rarity Palette (Flat, High-Contrast)
Used ONLY on rarity tags and item icon frames — never tint the entire card background.
* **Common:** `#A1A1AA` (Concrete Gray)
* **Rare:** `#3B82F6` (Arcade Blue)
* **Epic:** `#D946EF` (Hot Magenta)
* **Legendary:** `#FF9500` (Tangerine Gold)
* **Mythic:** `#FF2D55` (Crimson Red)

---

## 4. Typography & Hierarchy

### 4.1 Font Pairing
* **Display / Headings / Buttons:** Bold, blocky, high-character sans-serif with full **Latin + Cyrillic** support (e.g., `Rubik Black/Bold`, `Unbounded Bold`, or `Montserrat Black` in uppercase for headers).
* **Body / Lists / Numbers:** Clean geometric or grotesque sans-serif (`Golos Text`, `PT Root UI`, or `Manrope` — **NOT** default `Inter` or `Arial`).
* **Monospace (Prices, IDs, Timers, Coordinates):** `JetBrains Mono` / `IBM Plex Mono` (`tabular-nums` enabled so countdowns and KC balances never jitter).

### 4.2 Strict 4-Step Type Scale
Do not invent arbitrary font sizes like `13.5f`, `14.5f`, `16.5f`. Pick strictly from these 4 levels:
1. **Title (H1 / Modal Header):** `24px` (Unity `24f`), Bold/Black, `UPPERCASE`, tracking `+0.04em`.
2. **Section / Item Name (H2):** `16px` (Unity `16f`), Bold.
3. **Body / Button Label:** `14px` (Unity `14f`), SemiBold/Bold.
4. **Caption / Tag / Metadata:** `12px` (Unity `12f`), Medium, `--text-muted`.

---

## 5. Geometry: Borders, Corners & Hard Shadows

* **Corner Radius:**
  * Panels / Modals: `4px` (nearly sharp).
  * Buttons / Inputs: `2px`–`4px`.
  * Tags / Badges: `0px` (sharp rectangle).
* **Border Thickness:**
  * Main Modal / Window: `3px solid #000000` (optional `1px` inner highlight `#3A3A44` on top/left edge for dark-on-dark separation).
  * Buttons & Inputs: `2px solid #000000`.
  * Dividers: `2px solid #2E2E36`.
* **Hard Offset Shadows (Zero Blur):**
  * Main Modal: `8px 8px 0px #000000`.
  * Primary / Secondary Button (idle): `4px 4px 0px #000000`.
  * Primary / Secondary Button (pressed): `0px 0px 0px #000000` (button translates `+4px, +4px` into its shadow).
  * Tags / Small elements: `2px 2px 0px #000000` or none.

---

## 6. Spacing, Layout & Visual Air

* **8px Base Grid:** All padding, gaps, and margins must be multiples of `4px` or `8px` (`8`, `12`, `16`, `24`, `32`).
* **Proximity Rule:** Space between a heading and its content (`4px`–`8px`) must be at least **2x smaller** than the space between separate sections (`20px`–`32px`).
* **One Primary Action Per View:** Every modal or screen gets **at most ONE** `#FFE600` (Primary) button visible at a time. All other buttons in the same view use `--accent-secondary` or `--accent-danger`.
* **Breathing Room:** Modals must have at least `20px`–`24px` internal padding. Never cram text within `4px` of a border.

---

## 7. Component Blueprints

### 7.1 Buttons
* **Primary (`KaplaoButtonVariant.Primary`):** Background `#FFE600`, Text `#09090B` (Bold, Uppercase), Border `2px solid #000000`, Hard Shadow `4px 4px 0 #000000`.
* **Secondary (`KaplaoButtonVariant.Secondary`):** Background `#2A2A32`, Text `#FAF9F6`, Border `2px solid #000000`, Hard Shadow `4px 4px 0 #000000`.
* **Danger (`KaplaoButtonVariant.Danger`):** Background `#FF3B30`, Text `#FAF9F6`, Border `2px solid #000000`, Hard Shadow `4px 4px 0 #000000`.
* **Success (`KaplaoButtonVariant.Success`):** Background `#22C55E`, Text `#09090B`, Border `2px solid #000000`, Hard Shadow `4px 4px 0 #000000`.
* **Ghost / Disabled:** Background `#16161A`, Text `#64646E`, Border `2px solid #2E2E36`, **No shadow**.
* **Tactile Interaction:**
  * Hover: Shift `-1px, -1px`, shadow grows to `5px 5px 0 #000000`.
  * Click/Active: Shift `+4px, +4px`, shadow collapses to `0px`.

### 7.2 Windows & Modals
* Backdrop: Flat `#09090B` at `78%` opacity (no blur).
* Panel: `#1A1A1E`, `3px solid #000000` border, `8px 8px 0 #000000` shadow.
* Header bar: Solid `#111113` top strip separated by a `2px solid #000000` bottom line, left-aligned uppercase Title, right-aligned Close `[X]` square button (`36x36px`, Danger or Secondary).

### 7.3 Tabs
* Horizontal segmented bar with `2px solid #000000` borders, `0px` gap or `8px` gap.
* Active tab: `#FFE600` background, `#09090B` bold text, no bottom border (connects into content) or `4px` hard shadow.
* Inactive tab: `#111113` background, `#9E9EA8` text.

### 7.4 List Rows (Shop, Inventory, Market, Trade, Player List)
* **DO NOT** wrap every row in a floating rounded card.
* Use flat full-width rows (`height: 64px–72px`) inside the scroll container, separated by a `2px solid #2E2E36` bottom border.
* Hovering a row shifts background from `#1A1A1E` to `#242429`.
* Layout: `[Rarity Tag / Icon]` → `[Item Name (16px Bold) + 1-line Subtitle (12px Muted)]` → `[Monospace Price (14px Bold #FFE600)]` → `[Single Action Button]`.

### 7.5 Inputs (`TMP_InputField` / `<input>`)
* Background: `#111113`, Border: `2px solid #3A3A44`, Radius: `2px`.
* Focus state: Border turns `2px solid #FFE600` (no soft blue focus ring).

### 7.6 Toasts & Notifications
* Sharp rectangle (`2px` radius), `2px solid #000000` border, `4px 4px 0 #000000` shadow.
* Background matches semantic color (`#22C55E` with black text for success, `#FF3B30` with white text for error, `#FFE600` with black text for warning, `#1A1A1E` with white text for info).

---

## 8. Motion & Tactile Feedback ("Game Juice")

* **Speed:** Fast and snappy. Panels open in `0.12s–0.16s` (never sluggish `0.3s+` SaaS fades).
* **Curves:** Sharp `EaseOutBack` (slight overshoot `1.02x`) or linear 2-frame snap — avoid floaty sine fades.
* **No Stagger Spam:** Do not animate 20 list rows one-by-one with `AnimateListStagger` every time a tab switches — it feels laggy. Show lists immediately.
* **Click Feel:** Every button press must visually depress into its hard shadow (and trigger a crisp UI click SFX in Unity when available).

---

## 9. Platform Implementation Notes

### 9.1 Unity (`Assets/Scripts/UI/Theme/`)
* **`KaplaoUiSprites.cs`:** Provide a sharp `Rect(2)` / `Rect(4)` sprite and a `HardShadow` helper. Deprecate `Pill()` across Shop, ProfileBadge, and Trade UI.
* **`KaplaoUiStyler.cs`:**
  * Update all `KaplaoButtonVariant` colors to Section 3.3 tokens (ensure `#09090B` dark text on Primary `#FFE600` and Success `#22C55E` buttons!).
  * Replace soft `Shadow`/`Outline` with a crisp `4px, -4px` solid black offset `Shadow` component (zero alpha fade, `effectColor = Color.black`).
  * Disable `withHeaderGlow` in `StylePanel`.
* **`UiButtonLeanScale.cs`:** Replace generic hover scaling with a physical `anchoredPosition` press offset (`+3px, -3px` on pointer down) for tactile neo-brutalist feel.

### 9.2 Website (`KaplaoGamesWebsite/`)
* Define CSS variables from Section 3 in `globals.css`.
* Use utility classes `.kaplao-panel`, `.kaplao-btn`, `.kaplao-btn-primary`, `.kaplao-tag` with `border: 2px solid #000; box-shadow: 4px 4px 0 #000; border-radius: 2px;` and `:active { transform: translate(4px, 4px); box-shadow: 0 0 0 #000; }`.
* Apply consistently across `/shop`, `/market`, `/account`, and `/admin` (`EconomyTab.tsx`).

---

## 10. Pre-Commit Anti-Slop Checklist

Before finishing any UI task, verify every item:
- [ ] Zero `#0F172A` / `#1E293B` / `#38BDF8` / purple-blue gradients anywhere in touched files.
- [ ] Zero `Pill()` shapes or `border-radius > 4px` on buttons, badges, or modals.
- [ ] Zero blurry drop shadows or glassmorphism (`backdrop-blur`).
- [ ] Zero nested bordered cards (lists use flat rows + dividers).
- [ ] Zero Unicode emojis in UI strings.
- [ ] Maximum ONE `#FFE600` primary button per modal/view, with `#09090B` dark text on it.
- [ ] All text uses the 4-step type scale (`24 / 16 / 14 / 12`) and supports both EN & RU via `LocalizationTable`.