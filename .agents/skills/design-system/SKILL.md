---
name: design-system
description: Material 3 Expressive (Antigravity / Pixel) visual design system tokens, typography scale, tonal surface containment, shape geometry, and React/web implementation guidelines.
---
# Skill: Design System (`/design-system`)

## Purpose

Apply the **Antigravity / Pixel Material 3 Expressive** visual design system defined in [`DESIGN.md`](./DESIGN.md) consistently across all frontend views, components, and themes.

## Workflow

1. Read [`DESIGN.md`](./DESIGN.md) in full before authoring or updating any UI tokens or components.
2. Determine the project's **Brand Seed Hex Color** and default theme from the project's PRD or `memory/decisions.md`, then derive all Material 3 semantic color roles (`surface`, `surfaceContainerLow`/`High`/`Highest`, `primary`, `primaryContainer`, `secondaryContainer`, `onSurface`, `onSurfaceVariant`, `outlineVariant`, `error`, etc.) for both Light and Dark themes.
3. Map all color, typography, spacing (`4px` grid), and radius (`20px–24px` cards, `28px` sheets, `9999px` pills) tokens into the theme file first — never hardcode raw hex values in components.
4. Enforce `48px x 48px` minimum mobile touch targets, tonal containment over heavy drop shadows, pill nav indicators, and responsive tablet/desktop container widths (`720px–960px`).
5. Verify visually with rendered screenshots at both mobile (`~390px`) and desktop/tablet widths before completing work.
