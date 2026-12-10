# LEURA 0.30 implementation plan

Branch: `feat/leura-ui-redesign-030`

## Work sequence
1. Baseline and regression tests: add Playwright acceptance coverage for four-item nav, dedicated mode screen, six modes, shop sub-tabs, rating/profile tabs, local background editor, mobile and desktop.
2. Navigation and mode flow: move the six existing mode cards into a dedicated screen, route from the arena, return after selection, and map Cases into the Shop sub-navigation. Reuse the existing `selectedArena` state.
3. Visual system: add an isolated 0.30 stylesheet using the approved navy/cyan palette; do not rewrite gameplay or server logic.
4. Arena screen: refine rink hero, match CTA, training/friend shortcuts, season showcase and rating/collection shortcuts.
5. Modes screen: responsive six-card selection grid, clear ranked/casual/arcade grouping and one selected state.
6. Shop screen: expose Items / Cases / Currency / Gifts; improve category chips, item cards, balance and rarity; keep local training shop distinct from Telegram server shop.
7. Rating and profile: restyle existing leader, match, league, cup, passport, titles, training and wardrobe panels without changing their data.
8. Background editor: make the existing local editor feel like the sixth full-screen mobile page; preserve image compression, crop, local storage, renderer hook and reset behavior.
9. Verification: build standalone HTML, run unit and Playwright tests at mobile/desktop sizes, save screenshots, inspect manifest and diffs, then merge and manually deploy on the existing Render Free service.

## Safety boundaries
- Do not edit database schema, server match rules, physics, player IDs, ranks, balances, inventory, purchase/reward APIs or Telegram authentication.
- Do not delete additional assets beyond the previously removed animated backgrounds.
- Do not deploy an unverified commit. Render auto-deploy is disabled; deployment is a deliberate final step after CI passes.


## Current implementation status
- Dedicated modes screen, four-item primary navigation, four shop categories, cyan/navy visual system, and mobile full-screen background editor have been implemented on the feature branch.
- First browser run exposed a frontend startup syntax error (`Unexpected token ')'`). A syntax-check step and browser stack diagnostics are now in CI; do not merge or deploy until the exact source error and all browser tests are resolved.

- Draft review opened as PR #2; CI must be green before the PR is marked ready or merged.

## Release verification — 2026-12-10
- All npm unit tests passed.
- All frontend JavaScript files passed `node --check`.
- Standalone build completed successfully.
- Motion, custom-background, and six-screen Playwright suites passed at 390px and 1360px.
- Standalone HTML and manifest are published as the `leura-030-standalone-release` workflow artifact; screenshots are in `leura-030-ui-screenshots`.
- CI no longer pushes generated files back into the source branch, avoiding the previous non-fast-forward race.
