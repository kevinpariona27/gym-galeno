# Gym Galeno — current system

Source of truth: `apps/web/src/theme.css`. The generated dist CSS repeats these values. This snapshot documents the existing light theme, not the editorial hero proposal.

## Base and semantic colors

| Token | Value | Source |
| --- | --- | --- |
| `--background` | `#fffbf5` | `apps/web/src/theme.css` |
| `--sand` | `#f0e5d5` | `apps/web/src/theme.css` |
| `--foreground` | `#202324` | `apps/web/src/theme.css` |
| `--muted-foreground` | `#5e5e5e` | `apps/web/src/theme.css` |
| `--divider` | `#ddd3c4` | `apps/web/src/theme.css` |
| `--hover` | `#f7efe3` | `apps/web/src/theme.css` |
| `--brand` | `#a3213b` | `apps/web/src/theme.css` |
| `--success` | `#1f6f3f` | `apps/web/src/theme.css` |
| `--success-soft` | `#e3f0e2` | `apps/web/src/theme.css` |
| `--warning` | `#7a4b00` | `apps/web/src/theme.css` |
| `--warning-soft` | `#fbe7b8` | `apps/web/src/theme.css` |
| `--destructive` | `#cf2118` | `apps/web/src/theme.css` |
| `--destructive-soft` | `#fde6e1` | `apps/web/src/theme.css` |

## Density and staff overrides

| Token | Value | Source |
| --- | --- | --- |
| `--control` | `2.75rem` | `apps/web/src/theme.css` |
| `--control` | `2.5rem` | `apps/web/src/theme.css` |
| `--staff-surface` | `#fff` | `apps/web/src/theme.css` |
| `--staff-border` | `#e5e2dc` | `apps/web/src/theme.css` |
| `--staff-action` | `#18181b` | `apps/web/src/theme.css` |
| `--divider` | `var(--staff-border)` | `apps/web/src/theme.css` |
| `--foreground` | `var(--staff-action)` | `apps/web/src/theme.css` |
| `--control` | `2.5rem` | `apps/web/src/theme.css` |

## Typography, radii and Tailwind aliases

| Token | Value | Source |
| --- | --- | --- |
| `--font-sans` | `"Work Sans Variable", system-ui, sans-serif` | `apps/web/src/theme.css` |
| `--font-display` | `"Barlow Condensed", "Arial Narrow", sans-serif` | `apps/web/src/theme.css` |
| `--radius-sm` | `8px` | `apps/web/src/theme.css` |
| `--radius-md` | `12px` | `apps/web/src/theme.css` |
| `--radius-lg` | `12px` | `apps/web/src/theme.css` |
| `--radius-xl` | `16px` | `apps/web/src/theme.css` |
| `--color-background` | `var(--background)` | `apps/web/src/theme.css` |
| `--color-sand` | `var(--sand)` | `apps/web/src/theme.css` |
| `--color-foreground` | `var(--foreground)` | `apps/web/src/theme.css` |
| `--color-divider` | `var(--divider)` | `apps/web/src/theme.css` |
| `--color-brand` | `var(--brand)` | `apps/web/src/theme.css` |
| `--color-success` | `var(--success)` | `apps/web/src/theme.css` |
| `--color-success-soft` | `var(--success-soft)` | `apps/web/src/theme.css` |
| `--color-warning` | `var(--warning)` | `apps/web/src/theme.css` |
| `--color-warning-soft` | `var(--warning-soft)` | `apps/web/src/theme.css` |
| `--color-destructive` | `var(--destructive)` | `apps/web/src/theme.css` |
| `--color-destructive-soft` | `var(--destructive-soft)` | `apps/web/src/theme.css` |
| `--color-card` | `var(--background)` | `apps/web/src/theme.css` |
| `--color-card-foreground` | `var(--foreground)` | `apps/web/src/theme.css` |
| `--color-popover` | `var(--background)` | `apps/web/src/theme.css` |
| `--color-popover-foreground` | `var(--foreground)` | `apps/web/src/theme.css` |
| `--color-primary` | `var(--foreground)` | `apps/web/src/theme.css` |
| `--color-primary-foreground` | `var(--background)` | `apps/web/src/theme.css` |
| `--color-secondary` | `var(--sand)` | `apps/web/src/theme.css` |
| `--color-secondary-foreground` | `var(--foreground)` | `apps/web/src/theme.css` |
| `--color-muted` | `var(--hover)` | `apps/web/src/theme.css` |
| `--color-muted-foreground` | `var(--muted-foreground)` | `apps/web/src/theme.css` |
| `--color-accent` | `var(--hover)` | `apps/web/src/theme.css` |
| `--color-accent-foreground` | `var(--foreground)` | `apps/web/src/theme.css` |
| `--color-border` | `var(--foreground)` | `apps/web/src/theme.css` |
| `--color-input` | `var(--foreground)` | `apps/web/src/theme.css` |
| `--color-ring` | `var(--foreground)` | `apps/web/src/theme.css` |

## Component rules

The default control height is 2.75rem; compact density and staff controls use 2.5rem. Staff cards and dialogs use the staff surface and border. Public typography uses the display family at weight 600 for headings and the sans family for body text. The preview uses system fallbacks; it does not load the fonts. Keyboard focus uses the foreground color with a 2px offset. Source: `apps/web/src/theme.css`.
