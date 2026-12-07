# Librika Design System & Style Guide
**Version:** 2.0.0 (Phase 4 UI Modernization)  
**Author:** Librika Engineering  
**Stylesheet:** `/static/librika-design-system.css`

---

## 1. Principles & Vision
Librika is an enterprise-grade School Library & EdTech platform. Its visual language reflects:
1. **Clarity & Trust:** Crisp typography, generous whitespace, structured data hierarchies.
2. **Speed & Ergonomics:** High visual affordances, minimum 44px touch targets on mobile/tablet, and sub-150ms transitions.
3. **Role Focus:** Contextual colors and metrics tailored to Super Admins, School Admins, Librarians, Students, Parents, and Personal Users.
4. **Resilience:** Graceful empty states, clear validation feedback, and robust offline/reconnection indicators.

---

## 2. Design Tokens

### 2.1 Color Tokens
| Token | Value | Description |
|---|---|---|
| `--lib-primary` | `#0056D2` | Main brand royal blue |
| `--lib-primary-hover` | `#0041A3` | Primary interactive hover |
| `--lib-primary-light` | `#E8F0FE` | Soft blue background tint for badges & icons |
| `--lib-accent` | `#6366F1` | Indigo accent for secondary workflows & studio |
| `--lib-surface` | `#FFFFFF` | Default card & container background |
| `--lib-surface-alt` | `#F8FAFC` | Table headers, secondary cards, muted panels |
| `--lib-bg-page` | `#F1F5F9` | Global canvas background |
| `--lib-border` | `#E2E8F0` | Standard border color |
| `--lib-text-primary` | `#0F172A` | Deep navy-black for headings & primary text |
| `--lib-text-secondary` | `#475569` | Slate grey for body text & metadata |
| `--lib-text-muted` | `#94A3B8` | Subtle grey for timestamps & secondary labels |
| `--lib-success` | `#10B981` | Emerald green for success, passes, returns |
| `--lib-warning` | `#F59E0B` | Amber for warnings, pending items, dues |
| `--lib-danger` | `#EF4444` | Crimson red for overdue fines, rejections, bans |

### 2.2 Typography Scale
- **Font Sans:** `'Inter', 'Plus Jakarta Sans', -apple-system, sans-serif`
- **Font Mono:** `ui-monospace, SFMono-Regular, Menlo, monospace`
- **Hierarchy:**
  - `XL Heading`: `2.0rem` / `700` (`.lib-heading-xl`)
  - `LG Heading`: `1.5rem` / `700` (`.lib-heading-lg`)
  - `MD Heading`: `1.25rem` / `600` (`.lib-heading-md`)
  - `SM Heading`: `1.0rem` / `600` (`.lib-heading-sm`)
  - `Body Regular`: `0.9375rem` / `400` (`.lib-text-body`)
  - `Caption / Muted`: `0.8125rem` / `500` (`.lib-text-muted`)

### 2.3 Spacing & Layout Grid
- Base unit: `4px`
- Scale: `4px`, `8px`, `12px`, `16px`, `20px`, `24px`, `32px`, `40px`, `48px`
- Containers: Max width `1280px` desktop, full width on mobile with `16px` padding.
- Grid: `.lib-grid-2`, `.lib-grid-3`, `.lib-grid-4` (collapses gracefully on `<1024px` and `<640px`).

---

## 3. Reusable UI Components

### 3.1 Buttons (`.lib-btn`)
- `.lib-btn-primary`: Royal blue solid button for primary calls to action.
- `.lib-btn-secondary`: Crisp white border button for secondary actions.
- `.lib-btn-outline`: Transparent background with colored border.
- `.lib-btn-ghost`: Borderless button for inline table and card actions.
- `.lib-btn-danger`: Red action button for irreversible operations (cancellations, deletions).
- Sizing modifiers: `.lib-btn-sm` (34px height), `.lib-btn-lg` (48px height).

### 3.2 Stat Cards (`.lib-stat-card`)
A modular card featuring:
- A colored icon badge (`.lib-stat-icon-wrapper`)
- An uppercase micro-label (`.lib-stat-label`)
- A bold numerical metric (`.lib-stat-value`)
- A contextual subtext or trend indicator (`.lib-stat-subtext`)

### 3.3 Data Tables (`.lib-table-container`)
- Encapsulated in horizontal scrollable containers for zero mobile overflow.
- Distinct sticky/shaded header row (`th`).
- Hover state for interactive rows (`.lib-table tbody tr:hover`).
- Integrated status pills and quick action buttons.

### 3.4 Empty, Loading & Error States
- `.lib-empty-state`: Clean centered illustration, friendly title, descriptive helper text, and a primary CTA.
- `.lib-skeleton`: Shimmering gradient animation for asynchronous data loads.
- `.lib-error-banner`: Inline alert with high contrast for form errors and API timeouts.

---

## 4. Mobile & Responsive Standards
- **Minimum Touch Target:** All interactive controls maintain $\ge 44 \times 44\text{ px}$.
- **Form Inputs:** Font size set to `16px` on mobile screens to prevent iOS Safari auto-zoom.
- **Sidebars & Navigation:** Collapses into a bottom navigation bar or sliding drawer on viewports $<768\text{px}$.
- **Capacitor Mobile:** Complies with safe-area insets (`padding-top: env(safe-area-inset-top)`).
