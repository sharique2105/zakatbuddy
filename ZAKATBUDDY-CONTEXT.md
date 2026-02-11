# ZakatBuddy — Complete Project Context

> **Purpose of this document:** This is the single source of truth for any developer or AI assistant working on ZakatBuddy. It captures all requirements, architecture decisions, features, bug fixes, and known limitations. Read this before making any code changes.

---

## 1. What Is ZakatBuddy?

ZakatBuddy is a free, single-page React web app that helps Muslims calculate their annual Zakat (obligatory charitable giving). It guides users through a 10-step wizard (step 0 = welcome, steps 1–8 = data entry, step 9 = results) covering all asset categories, supports 4 Islamic schools of jurisprudence, 12 currencies, and provides a downloadable PDF report.

- **Domain:** zakatbuddy.com
- **Target launch:** Before Ramadan 2026 (starts ~Feb 17, 2026)
- **Stack:** React (Vite), Recharts, PapaParse. Single-component artifact (`App.jsx`, ~1178 lines)
- **Monetization:** "Pay What You Feel" donation buttons (Ko-fi integration planned)
- **Audience:** English-speaking Muslims worldwide, especially those who find existing Zakat calculators confusing or incomplete

---

## 2. Architecture

### Single-Component Design
The entire app is one React component (`ZakatBuddy`) in one file. This is intentional — it was originally built as a Claude artifact and keeping it in one file makes it easy to deploy, share, and maintain. All styles are inline via a `s` (styles) object. Responsive CSS is injected via a `<style>` tag in a `useEffect`.

### Key Files
```
zakatbuddy/
├── src/
│   └── App.jsx          ← The entire app (1178 lines)
├── package.json
├── ZAKATBUDDY-CONTEXT.md ← This file
├── DEPLOY.md             ← Deployment instructions
└── SKILL.md              ← Claude Skill definition
```

### State Management
All state lives in the main component via `useState`. No external state management. Key state variables:

| Variable | Type | Purpose |
|----------|------|---------|
| `step` | number (0-9) | Current wizard step |
| `madhab` | string | Selected school of jurisprudence |
| `currency` | string | Selected currency code |
| `nisabStd` | "gold" \| "silver" | Nisab calculation standard |
| `customNisab` | number \| null | Manual Nisab override (null = auto) |
| `goldPrice` / `silverPrice` | number | Metal prices in USD per gram |
| `priceSource` | "live" \| "fallback" | Whether live API succeeded |
| `balMode` | null \| "manual" \| "upload" | Balance entry method |
| `calType` | "hijri" \| "gregorian" | Calendar type for balance tracker |
| `balType` | "minimum" \| "closing" \| "average" | Which balance metric to use |
| `mBal` | number[12] | Monthly balances |
| `a` | object | All asset values (22 fields) |
| `csvBalances` | object \| null | Auto-calculated balances from CSV upload |
| `csvRaw` / `csvHeaders` / `csvMapping` / `csvPreview` / `csvError` | various | CSV upload state |

### Derived Values (not state)
```js
const curObj = CURRENCIES.find(c => c.c === currency) || CURRENCIES[0];
const sym = curObj.s;          // Currency symbol
const fxRate = curObj.r || 1;  // USD→local exchange rate
const goldLocal = Math.round(goldPrice * fxRate * 100) / 100;   // Gold price in local currency
const silverLocal = Math.round(silverPrice * fxRate * 100) / 100; // Silver price in local currency
```

### Core Calculation (`calc` useMemo)
Dependencies: `[a, mBal, madhab, nisabStd, goldLocal, silverLocal, customNisab]`

Key logic:
- **Nisab** = `NISAB_GOLD × goldLocal` or `NISAB_SILVER × silverLocal` (or custom override)
- **Crops excluded** from 2.5% pool — they have their own rate (5% irrigated / 10% rain-fed)
- **`grossStd`** = cash + gold + investments + business + livestock (NO crops)
- **`gross`** = grossStd + crops
- **`netStd`** = grossStd − deductions
- **`net`** = gross − deductions
- **`eff`** (effective zakatable) = netStd, adjusted downward if min balance tracking shows cash dropped during the year
- **Min balance adjustment**: replaces cash component with `min(cash, minTrackedBalance)`
- **Hawl check**: estimates total wealth at the minimum balance point; if below Nisab, hawl is broken
- **Zakat** = `eff × 0.025` + `crops × (irrigated ? 0.05 : 0.10)`, but only if `meetsNisab && !hawlBroken`

---

## 3. Features (All Complete)

### Step 0 — Welcome Screen
- Ramadan countdown (days/hours until Feb 17, 2026, updates every 60 seconds)
- Live gold/silver prices with status indicator (green dot = live, yellow = fallback)
- Prices shown in selected currency
- "Begin Calculation" button

### Step 1 — Settings
- **Madhab selector**: Hanafi, Shafi'i, Maliki, Hanbali (affects jewelry exemption)
- **Currency selector**: 12 currencies with symbols and exchange rates
- **Nisab standard**: Gold or Silver (with live price and calculated threshold)
- **Custom Nisab override**: checkbox to manually enter Nisab in local currency
- **FX rate warning**: shown for non-USD currencies with note about approximate conversion

### Step 2 — 12-Month Balance Tracker
- **Calendar toggle**: Gregorian (Mar 2025 → Feb 2026) or Hijri (Muharram → Dhul Hijjah)
- **Balance type selector**: Minimum / Closing / Average (with explanations)
- **Manual entry**: 12 input fields with chart visualization
- **CSV upload**: drag-and-drop or file picker
  - Smart column mapper (auto-detects date/balance columns)
  - Supports various date formats
  - Auto-calculates min, closing, and average for each month
  - CSV month mapping: `(calMonth - 2 + 12) % 12` (March = index 0)
  - Handles negative balances (skips them with count tracking)
  - File type validation, empty file detection, parse error handling
- **Chart**: LineChart with Nisab reference line, highlights lowest month

### Steps 3–8 — Asset Entry
Each step has categorized input fields with tooltips:

| Step | Category | Fields |
|------|----------|--------|
| 3 | Cash & Savings | Cash on hand, bank accounts, foreign currency, fixed deposits |
| 4 | Gold & Silver | Jewelry (madhab-dependent), gold bars, silver |
| 5 | Investments | Stocks, crypto, retirement, sukuk, mutual funds |
| 6 | Business | Inventory, receivables, business cash, rental income |
| 7 | Agriculture | Crops (with irrigated/rain-fed toggle), livestock |
| 8 | Deductions | Debts owed to you, business liabilities, taxes owed, personal debts |

- All fields use `Field` component with currency prefix
- Validation: `isNaN(v) || v < 0 ? 0 : v` (rejects negatives)
- Each step shows category total

### Step 9 — Results
- **Zakat result**: amount due (or "Below Nisab" / "Hawl Not Complete")
- **Adjustment explainer**: shown when `eff ≠ net`, explains crops separation and/or min balance adjustment
- **Wealth summary**: gross, deductions, net (3-column grid)
- **Breakdown chart**: horizontal bar chart by category
- **Calculation details**: madhab, nisab standard (shows "Custom override" when applicable), threshold, rate, currency, jewelry rule
- **Asnaf guide**: 8 categories of Zakat recipients from Quran 9:60
- **Donation prompt**: "Pay What You Feel" with amounts scaled to local currency
- **Disclaimer**: dynamic (reflects live vs approximate prices, mentions FX for non-USD)
- **Actions**: Recalculate, Download PDF Report, Start New Calculation

### PDF Export
- Opens printable HTML report in new window
- Fallback: downloads as HTML file if popup blocked
- Contains: result, wealth summary, adjustment explainer, breakdown table, calculation settings (gold/silver prices in local currency with FX note), 12-month balance table, disclaimer
- All `URL.createObjectURL` calls have matching `revokeObjectURL`

### "Start New" Reset
Resets ALL state variables: step, assets, balances, CSV state, custom Nisab, balance mode, calendar type. Preserves: madhab, currency, prices (these are preferences, not data).

---

## 4. Currencies & Exchange Rates

```
USD  $    1        GBP  £    0.79     EUR  €    0.92
CAD  C$   1.36     AED  د.إ  3.67     SAR  ﷼    3.75
PKR  ₨    278      INR  ₹    83.5     MYR  RM   4.47
BDT  ৳    110      IDR  Rp   15800    TRY  ₺    32
```

- Rates are approximate (updated Jan 2026), hardcoded in CURRENCIES array
- Used ONLY for converting USD gold/silver prices to local Nisab
- Users enter all asset values in their own currency directly
- Non-USD users see a warning with the FX rate and option to override Nisab manually
- Donation buttons scale amounts using FX rate with nice rounding

---

## 5. Bug Fixes Applied (All Verified)

### Critical — Currency Conversion (would have affected 83% of users)
**Problem:** Gold/silver prices fetched in USD were used directly for all currencies. PKR user saw Nisab of ₨8,310 instead of ₨2,310,347 (270x error).
**Fix:** Added `r` (rate) field to CURRENCIES. Derived `goldLocal`/`silverLocal` by multiplying USD prices by FX rate. Updated all display points (5 locations) and calculation to use local prices.

### Critical — Zakat Display Showed Wrong Base
**Problem:** Results said "on net zakatable wealth of X" using `calc.net`, but Zakat was calculated on `calc.eff` (adjusted for min balance, excluding crops).
**Fix:** Changed display to show `calc.eff` in both PDF and results screen. Added adjustment explainer when `eff ≠ net`.

### Important — CSV Month Mapping
**Problem:** CSV dates were mapped to wrong months.
**Fix:** `(calMonth - 2 + 12) % 12` correctly maps March=0, April=1, etc.

### Important — Agriculture Double-Counting
**Problem:** Crops were included in both the 2.5% standard pool and the 5%/10% agricultural pool.
**Fix:** `grossStd` excludes crops. `agrZ` calculated separately.

### Important — Hawl Total Wealth Check
**Problem:** Hawl check only used bank balance, ignoring other assets.
**Fix:** `minTotalWealth = minBal + nonCash` (gold + investments + business + agr − deductions).

### Polish — Negative Balance Handling
**Fix:** CSV processing skips negative balances with count tracking and user notification.

### Polish — Results Disclaimer
**Fix:** Now dynamic — reflects "fetched live" vs "approximate" prices, mentions FX rate for non-USD.

### Polish — Donation Buttons
**Fix:** Amounts scale to local currency (PKR shows ₨830/₨1,400/₨2,800 not $3/$5/$10).

### Polish — Custom Nisab in Results Details
**Fix:** Results "Calculation Details" now shows "Custom override" when manual Nisab is set, matching the PDF.

### Polish — Adjustment Explainer (F1)
**Fix:** When `eff ≠ net`, both PDF and results screen show an info box explaining why the Zakat base differs from net wealth (crops taxed separately, cash adjusted to min balance).

---

## 6. Known Limitations (Accepted for MVP)

| Item | Detail | Mitigation |
|------|--------|------------|
| Demo API key | `api_key=demo` on metalpriceapi.com, ~100 calls/month | Falls back to hardcoded prices silently. Replace with real key at scale. |
| Hardcoded Ramadan date | `2026-02-17` — breaks after Ramadan 2026 | Update annually. Could be made dynamic in future. |
| Static FX rates | Hardcoded in CURRENCIES array, can drift | UI warning + manual override option. Rates noted "updated Jan 2026". |
| Zero displays as empty | `value={value||""}` — `0` shows as empty field | Harmless for asset fields. Edge case for custom Nisab (0 is nonsensical). |
| processCSV not memoized | Recreated every render, referenced inside memoized handleFile | Correct but fragile. Only called infrequently (on file upload). |
| Ko-fi not integrated | Donation buttons have no links yet | Wire up after Ko-fi account created. |
| Gregorian months hardcoded | "Mar 2025 – Feb 2026" for this Ramadan cycle | Update for next year's cycle. |

---

## 7. Design System

### Colors (Dark Theme)
```js
bg: "#0F1A14"       // App background
bgS: "#1A2B22"      // Card/section background
surf: "#1E3328"     // Surface elements
em: "#10B981"       // Primary emerald
emL: "#34D399"      // Light emerald (text highlights)
emD: "#065F46"      // Dark emerald (backgrounds)
gold: "#F59E0B"     // Gold accent
goldL: "#FBBF24"    // Light gold (headings, amounts)
goldD: "#92400E"    // Dark gold (subtle backgrounds)
txt: "#F0FDF4"      // Primary text
txtS: "#A7C4B5"     // Secondary text
txtM: "#5E8A72"     // Muted text
brd: "#2D4F3E"      // Borders
err: "#EF4444"      // Error/warning red
```

### Layout
- Container max-width: **1100px**, centered
- Cards: `background: surf, border: 1px solid brd, borderRadius: 12px, padding: 24px`
- Responsive breakpoints: 600px and 400px (via injected CSS)
- Grid classes: `zb-g2` (2-col → 1-col), `zb-g3-sm` (3-col → 1-col), `zb-ctr` (container padding)

### Typography
- Headings: goldL color, fontWeight 700-800
- Body: txt or txtS, fontSize 13-14
- Muted/labels: txtM, fontSize 11-12

---

## 8. Constants

```js
NISAB_GOLD = 87.48      // grams
NISAB_SILVER = 612.36   // grams
FALLBACK_GOLD = 95.0    // USD per gram
FALLBACK_SILVER = 1.05  // USD per gram
RAMADAN_START = new Date("2026-02-17T00:00:00")
```

---

## 9. External Dependencies

| Package | Version | Purpose |
|---------|---------|---------|
| react | 18+ | UI framework |
| recharts | any | BarChart, LineChart on results/balance screens |
| papaparse | any | CSV parsing for bank statement upload |

### External APIs (called on mount)
1. **metalpriceapi.com** — primary gold/silver prices (demo key)
2. **data-asg.goldprice.org** — fallback gold/silver prices
3. Both return USD prices per troy ounce, converted to per-gram in code

---

## 10. Testing Checklist

Before any release, verify:

- [ ] All 12 currencies show correct Nisab (not USD value with wrong symbol)
- [ ] Nisab dropdown shows formatted local price for gold and silver options
- [ ] Settings page shows FX rate badge for non-USD currencies
- [ ] Non-USD warning appears with correct rate
- [ ] PDF export shows local gold/silver prices with "converted from USD" note
- [ ] Results disclaimer reflects live vs approximate prices
- [ ] CSV upload: test with various date formats and negative balances
- [ ] CSV month mapping: March data lands in index 0
- [ ] Custom Nisab override works and shows "Custom override" in results details
- [ ] Balance tracker: switching between min/closing/average updates chart and calculation
- [ ] Shafi'i/Maliki: jewelry should be exempt from Zakat
- [ ] Crops: 5% irrigated, 10% rain-fed, excluded from 2.5% pool
- [ ] Hawl broken: if min total wealth < Nisab, should show "Hawl Not Complete"
- [ ] "Start New" resets all data but preserves madhab/currency/prices
- [ ] Donation buttons show amounts in selected currency
- [ ] Adjustment explainer appears when eff ≠ net
- [ ] PDF opens (or downloads as fallback if popup blocked)
- [ ] Ramadan countdown shows correct days/hours

---

## 11. Roadmap (Post-Launch)

- [ ] Replace demo API key with production key
- [ ] Wire Ko-fi links to donation buttons
- [ ] Live exchange rates (API call instead of hardcoded)
- [ ] Dynamic Ramadan date calculation (Hijri calendar library)
- [ ] Update Gregorian months for next Ramadan cycle
- [ ] Persistent storage (localStorage for draft calculations)
- [ ] Multi-language support (Arabic, Urdu, Malay, Bengali, Turkish)
- [ ] Claude Skill marketplace submission
- [ ] Mobile app wrapper (Capacitor or React Native)

---

## 12. Deployment

See `DEPLOY.md` for full instructions. Quick summary:

```bash
npm create vite@latest zakatbuddy -- --template react
cd zakatbuddy
npm install recharts papaparse
# Copy zakatbuddy.jsx content into src/App.jsx
# Delete src/App.css
npx vercel
```

Domain: zakatbuddy.com → point DNS to Vercel nameservers.
