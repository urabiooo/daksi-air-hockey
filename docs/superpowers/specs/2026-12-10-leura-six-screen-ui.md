# LEURA 0.30 — six-screen visual redesign

## Approved source of truth
- Primary visual reference: Library image **«Неоновый интерфейс LEURA: шесть экранов.png»**.
- Supporting reference: **LEURA_Kontsepty.pdf**, 20 pages. Use its match-flow, shop, rating, profile, settings and mobile layouts where the six-screen image is not explicit.
- Direction: dark navy / near-black surfaces, crisp blue-cyan edge light, restrained violet accents, clear red/blue team identity, readable compact Russian labels. Avoid the previous green/paper palette and decorative clutter.

## Six screens
1. **Арена** — player identity and level, balance, rink preview, selected format, prominent matchmaking action, practice/friend actions, season and rating shortcuts.
2. **Режимы** — dedicated screen with all six existing modes: ranked 1×1, ranked 2×2, casual 1×1, casual 2×2, Ricochet 1×1, team Ricochet 2×2. Selection updates the same existing match state; no duplicate mode state.
3. **Магазин** — clear category navigation for items, cases, currency and gifts; retain training and server-account shop distinction; preserve prices, inventory and purchase APIs.
4. **Рейтинг** — leaders, matches, leagues and cup; show authenticated player's current rank and progress without changing ranking rules.
5. **Профиль** — Telegram identity, level/rank, competitive statistics, titles, training history and wardrobe; retain account/privacy actions.
6. **Свой фон** — full-screen mobile editor with rink preview, image upload, crop/zoom, position, dimming, apply/remove. Image stays local to the device and is never sent to the game server.

## Navigation and invariants
- Four primary destinations only: **Арена / Магазин / Рейтинг / Профиль**. Cases become a store sub-section, not a fifth primary destination.
- Desktop: persistent left navigation. Mobile: fixed four-item bottom navigation with safe-area padding.
- Existing six game modes, friend rooms, drills, server APIs, Telegram auth, player records, ratings, balances, purchases, rewards and physics remain unchanged.
- Keep training-only local progress separate from server-account progress.
- Preserve keyboard focus, button labels, selected states, reduced-motion support and no horizontal overflow at 360–430 px.
- No new paid dependency, database migration or paid hosting.

## Acceptance criteria
- All six screens are reachable and visually consistent at 390 px mobile and 1360 px desktop.
- Four primary nav items; cases reachable from the shop; all six modes selectable from the dedicated mode screen and reflected back on the arena screen.
- Shop tabs switch existing items/cases/wallet/gifts panels; rating and profile tabs switch their existing panels.
- Custom background upload, persistence, renderer painting, reset and local-only behavior continue to pass.
- Browser screenshots are captured for all six screens; automated checks pass before merging or deploying.
