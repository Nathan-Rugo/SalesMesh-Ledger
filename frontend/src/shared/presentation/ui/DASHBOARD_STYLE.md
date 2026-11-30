# Dashboard style guide (admin + agent pages)

The shell already gives every page the counter backdrop (faint dot grid and green glow, fading out
down the page), the frosted rail and mobile header, and the content width: `max-w-4xl` for agent,
`max-w-6xl` for admin. Pages only compose the pieces below. Visual layer only: keep every string,
role, `aria-*` and DOM order that tests query.

## Page skeleton

```tsx
<>
  <PageHeader title="Decision log" purpose="One plain sentence." /> {/* rises in once, ends in a dashed rule */}
  <div className="sm-enter flex flex-col gap-6">
    <section>…</section>
    <section>…</section>
  </div>
</>
```

Vertical rhythm: `gap-6` between sections, `gap-4` inside a section, `gap-3` between grid tiles.

## Surfaces

| Use | Pick |
| --- | --- |
| Anything with money, a payout, a slip, a statement | `<Receipt>` (torn edge) + `<ReceiptRule>`, `<ReceiptRow>` in a `<dl>`, `<ReceiptEyebrow>` |
| Empty state | `<ReceiptEmpty>` |
| Lists, tables, settings, KPI tiles | `<Card className="p-5 sm:p-6">`; `interactive` for clickable tiles (hover lift + press) |
| One hero figure or slip to spotlight (e.g. balance) | wrap it in `<div className="sm-stage p-4 sm:p-8">` |
| Nested well inside a card | `rounded-xl bg-inset p-4` |

Never stack a Card inside a Card. Do not invent new shadows or radii: `shadow-soft` (cards),
`shadow-lift` (hover / featured), `rounded-2xl` cards, `rounded-xl` inner wells and buttons.

## Type

- Page title: `PageHeader` only (one `h1` per page).
- Section heading: `className="sm-h2"` on the `h2`.
- Figure label above a number: `sm-label` (mono, tracked caps). Use sparingly, for data labels only,
  not above every heading.
- Numbers: currency always `<Money cents={…} />` (never set `roll` on polled data). Counts,
  percentages, codes, phone numbers, hashes: `sm-figure`. Big KPI: `sm-figure text-3xl font-semibold text-ink`.
- Body: `text-[15px] text-ink-muted leading-relaxed`, max `max-w-[60ch]`.

## Tables

`<Card className="overflow-x-auto p-0">` wrapping `<table className="w-full text-left text-[14px]">`;
header cells `px-4 py-3 text-[13px] font-medium text-ink-muted`; rows `border-t border-line`,
cells `px-4 py-3`; numeric columns `text-right sm-figure`. Optional row hover: `hover:bg-inset/60`.

## Status

`<StatusPill status=…>` for escrow states. Other states: colour plus text, never colour alone.

## Motion

- `sm-enter` on a wrapper: its direct children fade and rise in, staggered 60 ms (up to 7).
- `sm-enter-self`: just that element.
- Mount only. Put it on wrappers that stay mounted across the 15 s poll (not on an element that a
  loading / data swap re-creates, or it will replay). Reduced motion turns it off.
- No GSAP, no hover animations on every tile, no `Money roll` on refreshing figures.

## Colour

Use tokens only (`text-ink`, `text-ink-muted`, `text-link`, `bg-surface`, `bg-inset`, `border-line`,
`border-line-strong`, `bg-accent`/`text-on-accent`, `text-danger`, escrow tones). They switch to the
night set inside the admin shell automatically. Never put `text-accent` text on the canvas (under
7:1); use `text-link`. No raw hex, no Tailwind palette colours (`slate-*`, `green-*`).

## Don't

- Don't say "smart contract".
- Don't add borders, eyebrows or numbered markers that carry no information.
- Don't remove focus rings (the global `:focus-visible` ring is the standard).
- Don't add more than 5 items to the mobile tab bar.
