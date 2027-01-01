# DESIGN.md — Antigravity / Pixel Design System (Material 3 Expressive)

Use this file as the reusable visual design system for apps that should feel like the **Google Antigravity mobile app** and modern Google Pixel (Material 3 Expressive) apps. It defines look and tokens only — user flows, screen lists, navigation paths, and Empty/Loading/Error behaviors belong in each project's PRD.

## 1. Visual Principles

- **Tonal Containment over Drop Shadows:** Separate cards, sheets, and sections with subtle surface tint steps (`surface` -> `surfaceContainerLow` -> `surfaceContainer` -> `surfaceContainerHigh`) instead of heavy shadows.
- **High Scannability & Whitespace:** Generous internal padding (16px–24px) and clear visual hierarchy so information is readable one-handed on mobile.
- **Pill & Large-Radius Geometry:** Use rounded cards (20px–28px) and pill-shaped actions/chips (full radius) rather than sharp corners.
- **Semantic Color Roles Only:** Never hardcode hex values inside components; always reference semantic roles so light and dark themes switch automatically.
- **Brand Seed Hex Color & Dynamic Tonal Roles:** The brand seed hex color is decided in the project's PRD during ideation; all dynamic tonal roles (`primary`, `primaryContainer`, `secondaryContainer`, etc.) should be derived from that seed hex rather than hardcoded randomly.

## 2. Semantic Color Tokens (Material 3 Roles)

### Dark Theme (Primary Antigravity Feel)

- `background` / `surface`: `#111318`
- `surfaceContainerLow`: `#191C20`
- `surfaceContainer`: `#1D2024`
- `surfaceContainerHigh`: `#282A2F`
- `surfaceContainerHighest`: `#33353A`
- `primary`: `#A8C7FA` (active states, primary buttons, key highlights)
- `onPrimary`: `#062E6F`
- `primaryContainer`: `#0842A0`
- `onPrimaryContainer`: `#D3E3FD`
- `secondaryContainer`: `#3A485B` (selected navigation pills, active chips)
- `onSecondaryContainer`: `#D3E3FD`
- `onSurface`: `#E2E2E9` (primary text)
- `onSurfaceVariant`: `#C4C6D0` (secondary text, timestamps, metadata)
- `outlineVariant`: `#44474E` (hairline dividers, subtle card borders)
- `error`: `#FFB4AB` / `errorContainer`: `#93000A`

### Light Theme (Pixel Daytime Default)

- `background` / `surface`: `#F8F9FF`
- `surfaceContainerLow`: `#F2F3FA`
- `surfaceContainer`: `#ECEEF4`
- `surfaceContainerHigh`: `#E6E8EE`
- `surfaceContainerHighest`: `#E0E2E8`
- `primary`: `#0B57D0`
- `onPrimary`: `#FFFFFF`
- `primaryContainer`: `#D3E3FD`
- `onPrimaryContainer`: `#041E49`
- `secondaryContainer`: `#C2E7FF`
- `onSecondaryContainer`: `#001D35`
- `onSurface`: `#191C20`
- `onSurfaceVariant`: `#44474E`
- `outlineVariant`: `#C4C6D0`
- `error`: `#B3261E` / `errorContainer`: `#F9DEDC`

## 3. Typography Scale

- **Font Family:** `Google Sans Flex`, `Google Sans`, `Inter`, or `Roboto` (fallback system sans-serif); `JetBrains Mono` / `Roboto Mono` for code, branches, logs, and diff views.
- **Display / Page Title:** `28px`, weight `600`, line-height `34px`, letter-spacing `-0.02em`
- **Section Heading (`titleLarge`):** `20px`, weight `600`, line-height `26px`
- **Card Title (`titleMedium`):** `16px`, weight `600`, line-height `22px`
- **Body (`bodyMedium`):** `14px–15px`, weight `400`, line-height `22px`
- **Label / Chip (`labelMedium`):** `12px–13px`, weight `500`, letter-spacing `0.01em`
- **Mono / Code:** `13px`, line-height `20px`

## 4. Shape, Spacing & Elevation

- **Base Spacing Grid:** `4px` increments (`4`, `8`, `12`, `16`, `20`, `24`, `32`).
- **Corner Radii:**
  - Cards & grouped panels: `20px`–`24px`
  - Bottom sheets & dialogs: `28px` top corners
  - Buttons, search bars, status chips, & nav indicators: `9999px` (full pill)
  - Code blocks / inline diffs: `12px`–`16px`
- **Touch Targets:** Minimum `48px x 48px` for all interactive mobile controls.
- **Screen Gutters:** `16px` horizontal padding on mobile; max-width centered container (`720px`–`960px`) on tablet/desktop split views.

## 5. Core Component Patterns

- **Top App Bar:** Minimal, transparent over `surface`, transitions to `surfaceContainer` on scroll; page title left-aligned, max 2 icon actions right-aligned.
- **Status Cards (Dashboard / Queue):** Rounded `20px` on `surfaceContainer`, 1-line title, 1-line muted metadata (`onSurfaceVariant`), and a compact status pill (`Needs you`, `Running`, `Done`, `Failed`).
- **Bottom Navigation Bar:** 3–5 concise destinations; active item highlighted with a rounded pill indicator (`secondaryContainer`).
- **Composer / Action Bar:** Floating pill-shaped input container pinned to bottom safe area (`surfaceContainerHigh`), clear send button on right (`primary`).
- **Bottom Sheets:** Used for confirmations, quick approvals, filters, and secondary actions instead of full page reloads.
- **Diffs & Code Blocks:** Monospace font on `surfaceContainerLow` with subtle green/red tinted line backgrounds rather than harsh neon colors.

## 6. Agent Implementation Rules

When referencing this file during `/tech-plan` or `/autonomous-builder`:

1. Read the project's PRD first for the **Brand Seed Hex Color**, theme name, and light/dark default. Map all derived color, typography, and radius tokens into the project's theme file **first** (e.g., CSS variables / Tailwind `@theme` for web, or Material 3 `ColorScheme` / `Typography` for Android) before building screens.
2. Follow the PRD's User Flow & Screen States for all navigation, Empty, Loading, and Error states.
3. Verify visually via rendered screenshots on both mobile (`~390px`) and desktop/tablet widths before marking the build `done`.

## 7. Web / React Implementation Stack Rules

- **Do NOT default to generic Material UI (`@mui/material`) styling.** Standard MUI defaults to older Material Design 2 aesthetics (sharper corners, drop-shadow elevation, tighter controls) rather than modern Google Pixel / Antigravity UI.
- **No official Google React library for Material 3 Expressive:** Google's official M3 Expressive components target Jetpack Compose on Android, and `@material/web` ships Web Components rather than native React components.
- **Recommended Web/React Stack:** Use **Tailwind CSS** (paired with headless accessible primitives such as Radix UI, Base UI, or shadcn/ui) and map all Material 3 Expressive semantic color roles, tonal surface tiers, pill radii, and typography directly into CSS variables / Tailwind `@theme`.
- **Android / Native:** Use Jetpack Compose with Material 3 (`androidx.compose.material3`).
