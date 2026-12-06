---
name: "Archival Statesman Broadsheet"
theme: "Editorial Archival Broadsheet"
version: "1.0.0"
colors:
  background: "#F6F2EA"
  surface: "#FCFBF8"
  surface_subtle: "#EFE9DC"
  ink_primary: "#181715"
  ink_secondary: "#47433D"
  ink_muted: "#746E64"
  accent_primary: "#8B1E1E"
  accent_hover: "#6E1616"
  accent_soft: "#F6E9E7"
  border_subtle: "#E2DACB"
  border_strong: "#C7BCA9"
  status_ok: "#1F5E3B"
  status_warn: "#9A5B13"
typography:
  display: "Newsreader"
  body: "IBM Plex Sans"
  mono: "IBM Plex Mono"
  scale:
    masthead: "1.75rem"
    h1: "1.5rem"
    h2: "1.125rem"
    body_prose: "1.0625rem"
    body_ui: "0.9375rem"
    label_caps: "0.6875rem"
spacing:
  base: "4px"
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
  "2xl": "48px"
radius:
  sm: "2px"
  md: "4px"
  lg: "6px"
  full: "9999px"
elevation:
  card: "0 1px 2px rgba(24, 23, 21, 0.04)"
  composer: "0 4px 16px rgba(24, 23, 21, 0.06)"
---

# Archival Statesman Broadsheet (`DESIGN.md`)

## Visual Theme & Atmosphere
This interface is designed as an **Archival Statesman Broadsheet**: calm, authoritative, ink-on-paper, and intellectually rigorous. Rather than resembling a generic consumer messaging app, the workspace evokes an editorial reading folio from a national archive—warm parchment stock, crisp hairline rules, deliberate serif typography for Lee Kuan Yew's prose, and restrained Singapore archival crimson accents reserved strictly for citations, active markers, and primary calls to action.

## Color Palette & Roles
- **Warm Archival Paper (`#F6F2EA`):** Primary canvas background providing low-glare reading comfort.
- **Clean Folio Surface (`#FCFBF8`):** Primary card, citation folio, and composer container background.
- **Subtle Dossier Inset (`#EFE9DC`):** Secondary background for biographical metadata, archival filters, and retrieval trace strips.
- **Archival Charcoal Ink (`#181715`) & Secondary Ink (`#47433D`):** High-contrast editorial text hierarchy; muted ink (`#746E64`) is reserved for timestamps, years, and provenance tags.
- **Archival Crimson (`#8B1E1E` / Soft `#F6E9E7`):** Used sparingly for inline `[n]` citation chips, active left border rules on user inquiries, active navigation underlines, and primary submit controls.
- **Hairline Rules (`#E2DACB`, `#C7BCA9`):** Structural separation replaces heavy drop shadows and thick borders.

## Component Stylings
1. **Masthead:** Full-width top archival bar with uppercase micro-kicker (`THE LKY ARCHIVE • 1923–2015`), `Newsreader` title, subtle live status pill (`Hybrid RAG` or `BM25 Fallback` / `API Key Required`), and sharp bottom-rule tab navigation (`Dialogue`, `Archival Corpus`, `Eval & Architecture`).
2. **Sidebar Dossier:** Fixed-width archival column on desktop (collapsible drawer on mobile) containing a concise biographical dossier, categorized one-click starter inquiries, a retrieval trace toggle, and corpus index telemetry.
3. **Editorial Dialogue Stream:** Wide, comfortable reading column (`max-w-3xl`).
   - *User Inquiry:* Styled as an archival prompt block with a `2px` solid crimson left rule and clean `IBM Plex Sans` typography.
   - *LKY Response:* Rendered in `Newsreader` serif (`17px`, generous `1.7` line-height) with crisp paragraphs and clickable `[n]` inline crimson monospace citation badges.
4. **Citation & Source Excerpt Folio:** Expandable below each response. Clicking an inline `[n]` badge expands and highlights the exact matching source card showing Document Title, Year, Source Type, Provenance, RRF Relevance Score, and verbatim retrieved excerpt.
5. **Evaluation Scoreboard & Architecture View:** Clean tabular metrics grid in `IBM Plex Mono` paired with a crisp horizontal RAG pipeline diagram using hairline connectors.

## Layout Principles & Density
- Generous breathing room (`24px`–`32px` section spacing) so long-form historical and geopolitical answers read like essays rather than chat bubbles.
- Single clear primary focal point per tab; metadata stays subordinate in monospace small-caps.
- Sticky bottom composer separated by a subtle top rule, always leaving clear space above for reading.

## Responsive Behavior
- **Desktop (`>= 1024px`):** Two-column folio layout (`320px` Sidebar Dossier + fluid main reading column).
- **Tablet & Mobile (`< 1024px`):** Sidebar collapses into a clean toggleable drawer above the dialogue stream; citation cards stack single-column with full touch targets (`>= 40px`).

## Do's and Don'ts
- **DO** use crisp `1px` hairline borders, warm paper tones, and serif prose for LKY's voice.
- **DO** make every citation interactive and verifiable against the retrieved excerpt.
- **DON'T** use purple/indigo gradients, neon glows, glassmorphism blurs, or rounded messenger chat bubbles.
- **DON'T** clutter responses with emojis, decorative icons inside prose, or arbitrary badges.
