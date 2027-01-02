# CLAUDE.md — apps/web

Guidance for Claude Code working in this package. This file is the authority
for the frontend; the root CLAUDE.md covers the whole monorepo (both this
package and `apps/cdk`) and the release/milestone convention.

## Stack

Vue 3 + Vite + TypeScript, Pinia, Vue Router, Axios.

UI is **Tailwind v4 + reka-ui primitives wrapped by shadcn-vue components** in
`src/components/ui/`.

- **There is no Quasar.** It was removed after `6ff4e75`. No dependency, no
  config, no `<q-*>` component anywhere. If something tells you otherwise, it is
  out of date.
- Tailwind v4 is CSS-first: no `tailwind.config.*`. Configuration is `@theme
  inline` in `src/assets/main.css`.
- Auth is **Logto** (`@logto/vue`). Clerk was removed in `9e98308`.

## Commands

Run from the repo root with `bun run --filter @team-builder/web <script>`, or `cd apps/web` and
drop the filter — both work, the workspace has one lockfile.

```bash
bun run start        # dev server on :3000
bun run build
bun run type-check   # vue-tsc
bun run test         # vitest
bun run check:styles # design-system guard
bun run test:visual  # Playwright screenshots of every route
bun run render:og    # re-render the link previews, public/og-image-home.jpg + og-image-daily.png + og-image-cap-five.png
bun run prune-locales # drop keys en no longer has from every locale (--check: list only)
```

`bun run lint` works and is gated in CI. The config is flat
(`eslint.config.mjs`); `bun run lint` checks and `bun run lint:fix` writes.

Two things it deliberately does not fail on:

- `@typescript-eslint/no-explicit-any` is a warning, not an error. 135
  occurrences remain, each needing a type chosen by hand — see #43.
  `src/models/`, `src/network/`, `src/stores/`, `tests/stores/`, and
  `useTeamPersistence.ts` are already at zero and ratcheted to `error`
  per-directory in `eslint.config.mjs`; the
  rest flip the same way as their own slice lands.
- `vue/multi-word-component-names` is off for `src/components/ui/**` (vendored
  shadcn-vue) and `src/views/**` (route components), where single-word names
  are the convention.

`@intlify/vue-i18n/no-raw-text` is an error on `src/**/*.vue` (#361), and
today's hits are frozen in `eslint-suppressions.json`. New template text fails
lint, and so does a suppression that no longer matches: after extracting
strings, run `bun run lint --prune-suppressions` and commit the smaller file.
Never use `--suppress-rule` or `--suppress-all` to silence new text. ESLint
doesn't notice the entry of a deleted or renamed file; `tests/eslintRawText.test.ts`
does, and `--prune-suppressions` removes it. For a pure rename or move with no
new text, run `bun run lint --suppress-rule @intlify/vue-i18n/no-raw-text`,
then `bun run lint --prune-suppressions` (ESLint refuses the two flags
together), and check that the diff only moves the key. The rule can't see
strings in `<script>` blocks or `.ts` files.

Two earlier breakages are both fixed and worth not reintroducing: the `ajv`
override that crashed ESLint before it parsed a file, and the
`brace-expansion` override that did the same through `minimatch` (#42). A
blanket entry in root `overrides` is applied to every transitive
dependency — check the declared range before adding one.

The pre-commit hook runs `type-check` and `check:styles`. Commits use
conventional-commit messages (`commitlint`).

## Styling

**Read `DESIGN.md` before changing any UI.** It carries the tokens, the type
scale, the layout rules and the seven rules `check:styles` enforces.

The short version:

- Style the component — a CVA variant in `src/components/ui/<name>/index.ts`, or
  its `class` prop. Never add a global rule.
- Colour tokens are bare HSL channels: `hsl(var(--primary) / 0.3)`. Writing
  `hsla(var(--primary), 0.3)` is invalid and silently drops the declaration.
- Tailwind classes must be real. `px-1rem` compiles to nothing; use `px-4` or
  `px-[1rem]`.
- No `!important`, no styling by `[role=...]`, no raw hex, `rem` not `px`.
- Page width and gutters come from `PageShell`, never from a view.

`src/assets/main.css` is a token file. It was once an 836-line override sheet
with 235 `!important`; it is now 373 lines with none. Keep it that way.

`src/assets/vendor-overrides.css` is the one place for third-party theming
(vue-sonner, v-calendar, portalled reka menus), because that markup is not ours
to put classes on.

## Architecture notes

- `src/views/` are routes, `src/components/` are features, `src/layouts/` holds
  `PageShell`.
- `src/components/ui/` is vendored shadcn-vue. It uses 2-space indent and double
  quotes, unlike the rest of the app — treat it as a library.
- `reka-ui` is imported only inside `src/components/ui/`. Views use the
  wrappers, never the primitives directly.
- User preferences (`usePlayerStatsPreferences`, `useScoresPreferences`,
  `useTeamBuilderPreferences`, `useDisplayPreferences`) are localStorage-only when signed out.
  Signed in, `useSettingsSync` swaps them
  for the server copy (`/api/users/settings/*`), loaded once per session and
  saved per field; `App.vue` starts/stops it from the Logto session via
  `useAccountSession`. A new preference needs its key in
  `src/constants/settings.ts` *and* `apps/cdk/models/user-settings.ts` - the
  server rejects unknown keys, and a cdk test fails if the two drift.
- Display settings reach the whole app through `<html>`: `applyDisplayPreferences`
  (called once in `App.vue`) puts `.dark` on it for the dark theme (the Theme
  setting, or the OS on System), sets the root font size from Text size and
  puts `.reduce-motion` on it when motion should be off (the setting, or the
  OS on System). So:
  - The theme and text size are painted before the app loads by the inline
    script in `index.html`, from `theme` and `fontScale` in the
    `nba-display-preferences` localStorage entry. Signed in,
    `applyDisplayPreferences` copies those two synced values there too.
    Change the key or the values in one place and the other has to follow
    (`tests/indexHtml.test.ts` runs the script). JS that needs the theme (a
    third-party `theme` prop) reads `useResolvedTheme()`.
  - Show a date or time with `useDateFormat`, never `toLocale*String`
    (see Formatting under i18n).
  - Key reduced-motion styles off `:root.reduce-motion` or Tailwind's
    `motion-reduce:` variant (rebound to that class in `main.css`), never
    `@media (prefers-reduced-motion)`, which ignores the setting. JS motion
    (video, timers, smooth scroll) reads `useReducedMotion()`.
  - A breakpoint that has to follow Text size needs a container query
    (`@container` + `@min-[79rem]:`, as in `Header.vue`): a media query's
    rem is the browser default, not the root font size.
- Live season data (standings, the week's schedule, player headshots, injuries) comes
  from the files `setSeasonContextData` writes under `live/` on the assets
  CDN (`LIVE_DATA_BASE_URL`, `src/network/liveData.ts`), never from ESPN in
  the browser. `/standings` reads standings and schedule; `PlayerSlot` shows
  a headshot through `useHeadshots`, keeping the initials until it loads, and
  an injury status through `useInjuries` (`injuries.json`, rewritten every 15
  minutes and refetched by an open tab on the same cadence,
  `INJURIES_REFRESH_MS`), hidden once the file is over 12 hours old
  (`INJURIES_MAX_AGE_MS`). The `/scores` score card tooltip
  (`TeamDetailsTooltip`) reads a team's standing through `useStandings`:
  standings.json is loaded when the first tooltip opens, shared by all of
  them, and refetched on the next open after `STANDINGS_REFRESH_MS`.
  They can lag live results, so the page says it is unofficial.
- Seasons at `/sim/season` are the app's only IndexedDB use
  (`src/utils/seasonStore.ts`, DB `nba-central-sim`, store `seasons`, the
  newest 20 kept), keyed by the link minus its name, `v`, `days` and
  `rounds` (a shared link's progress: the page plays that many days and
  playoff rounds, then drops both). A stored
  season whose `ENGINE_VERSION` or `SCHEDULE_VERSION` differs is shown
  read-only with a replay button, so bump `SCHEDULE_VERSION` whenever the same
  seed would schedule differently. A stored season also keeps its playoff
  games (`playoffs`, whole rounds; absent from seasons saved before them, read
  as none). Playoff formats are a per-league-season table in
  `src/sim/playoffs.ts` (`PLAYOFF_FORMATS`), seeded league-wide since the
  season files have no conferences; a stored bracket that no longer fits the
  table is dropped (the regular season is kept, and the playoffs replay from
  the Sim buttons or a link's `rounds`).
- Scores (`/scores`, its calendar counts, `/game/:id`) read `/api/scores/*`
  through `src/network/scores.ts`, which CloudFront caches by game state, so
  ESPN is never called from the browser for them. A live day or game polls
  every `LIVE_SCORES_POLL_MS` (15 s), tied to the cdk's 10 s live max-age;
  change the two together. A background poll that fails keeps the last good
  data on screen.
- `/game/:id` has two what-if links, both read by `useWhatIf`.
  `?whatif=<playId>` flips a shot and keeps every later play; it has its own
  link preview, and wins if a link has both.
  `?replay=<playId>&seed=<n>&v=<REPLAY_VERSION>` plays the rest of the game
  out again in a worker (`src/whatIf/replayRun.ts`), with the default
  preview. Bump `REPLAY_VERSION` whenever the same seed would play out
  differently, so older links can say their numbers may have changed. The
  link doesn't carry the pregame line, so numbers also move if ESPN's does.
- Static data (`arenas.json`, `coaches.json`, `execs.json`,
  `currentTeamLogos.json`, `historicalLogos.json`, `historicalJerseys.json`) is imported directly from
  `src/assets/data/` and regenerated by the `refresh-*` scripts in
  `apps/cdk`. Do not hand-edit.
- Team logos and historical jerseys are NOT checked in - `currentTeamLogos.json`'s
  and `historicalLogos.json`'s `logo` and `historicalJerseys.json`'s `jersey`
  fields are full CloudFront URLs (see root CLAUDE.md). Saved teams from before
  the logo CDN moves hold the old `/logos/historical/TEAM-YEAR.png` paths or
  ESPN's `a.espncdn.com` current-logo URLs; `resolveLegacyLogoUrl`
  (`src/utils/historicalLogoUrl.ts`) and `resolveLegacyCurrentLogoUrl`
  (`src/utils/currentLogoUrl.ts`) map them, both applied through
  `resolveSavedLogoUrl` on hydrate and on `/t/:id`.
- The Home hero's poster lives in `public/hero/`, deliberately outside
  `src/assets` so it does not pass through the bundler. The loop itself is
  NOT checked in the same way - it used to be, via Git LFS, but CI's checkout
  never fetched LFS objects and production silently served the pointer text.
  `heroMedia.json`'s `heroLoop` field is a full CDN URL, same pattern as
  `historicalJerseys.json` - see `apps/cdk/scripts/upload-hero-video.ts` and
  root CLAUDE.md.

## i18n

vue-i18n 11 (Composition API, `legacy: false`), with messages precompiled by
`@intlify/unplugin-vue-i18n` in both the build and Vitest (`build/i18n.ts`
feeds both configs, so a message that breaks the build fails a test).

- `src/i18n/languages.ts` is the import-free registry: `code`, `nativeName`,
  `dir`, `dateLocale`, `status`. `resolveLanguage(navigator.languages)` maps
  regional codes (`es-MX` to `es`, `pt` to `pt-BR`) and only ever auto-picks a
  `complete` language; `beta` ones are opt-in. Spanish is `complete` (#372),
  so a Spanish browser gets it without touching the switcher. pt-BR, fr,
  zh-CN and ja are machine-drafted `beta` locales (#373): opt-in only, and a
  missing key falls back to English.
- `playwright.config.ts` pins `locale: 'en-US'`, so the visual baselines
  don't follow the OS language. The Spanish checks in `routes.spec.ts` set
  their own `locale` with `test.use`.
- `src/i18n/index.ts` exports `i18n`, `loadLocale(code)`, `initialLanguage`,
  `chooseLanguage`, `useAreaMessages` and `syncDocumentLanguage` (called in
  `App.vue`, keeps `<html lang>` and `dir` in step). `main.ts` waits for
  `loadLocale(initialLanguage())` along with the first route, for up to 3 s,
  so a non-English visitor sees English first only on a slow load.
- The language is picked in this order: the visitor's choice in
  localStorage (`nba-language`, a beta language too), then
  `resolveLanguage(navigator.languages)`, then `en`. It is stored on this
  device only, never as a synced setting: web deploys on every push but cdk
  by hand, so a new `SETTINGS_SCHEMA` key would be rejected until cdk
  deploys, and `applyServerSettings` drops keys the server lacks.
- `loadLocale` is newest-call-wins: a slow load that finishes after a later
  call keeps its messages but doesn't switch, and resolves `false`.
  `chooseLanguage` stores a code only when its load switched.
- The switcher (`useLanguageControl`, `components/language/`) is in four
  places: the header's signed-out theme menu, the signed-in user menu, the
  mobile sheet, and Settings → Display (marked as this device only). Each
  option shows the `nativeName`, carries its own `lang`, and `beta`
  languages get a Beta chip.
- The desktop nav's breakpoint is per language (`NAV_BREAKPOINTS` in
  `Header.vue`): longer labels need a wider header before the nav fits on one
  line. A new locale measures its own entry, signed in with a username at its
  10rem truncation, and the record type makes it add one.
- Messages live in `src/i18n/locales/<code>/<area>.json`. Each file has one
  top-level key named after its area (`{"home": {...}}`), so keys read
  `home.getStarted` and areas can't collide. Only `en/common.json` is eager:
  keys a shared component (header, footer, `PageTitle`) uses go there. A route
  view imports its own area's `en` file and calls `useAreaMessages(homeEn)`, so
  English rides in the view's chunk. Other locales load on demand. A component
  used by views of different areas calls `useAreaMessages` with an area of its
  own (`RealTeamPicker`, on the builder and the sim game page; `QuarterScores`
  and `PlayerStatsTable`, `boxScore`, on the game page and the sim).
- The daily games use one area, `daily`: `daily.*` for copy they share
  (states, archive, stats, the share buttons and toasts), `daily.era.*`,
  `daily.capFive.*` and `daily.bankShot.*` for their own. Their share text
  (`dailyEraShareText`, `capFiveShareText`, `bankShotShareText`) stays language-neutral: brand name, score and emoji.
  The downloaded result card follows the player's language, so the views key
  the share block by language too; the link-preview cards (`*PreviewCard.vue`,
  `render:og`) stay English and keep their suppressions.
- The sim (`/sim/game`, `/sim/season`) uses one area, `sim`. `src/sim` keeps
  English ids, since it is bundled into workers: the default names
  (`DEFAULT_TEAM_NAME`, `CUSTOM_PLAYER_NAME`, rotation's `Reserve n`), round
  names (`RoundName`), `playoffNote` ids and leader stats. `utils/simText.ts`
  translates them where they're shown, so a season saved in English shows
  Spanish names when reopened in Spanish. Unlike the daily games, its share
  text follows the sharer's language.
- Settings (`/settings` and `components/Settings/`) uses the `settings` area.
  Its save-failed toast is `common.settingsSaveFailed`, since a synced setting
  can be saved from any page (the header's theme menu). The delete
  confirmation phrase is a message too, so it's typed in the app language.
- The 3D view's shared UI (`TeamScene3D`, `Scene3DLoading`,
  `Scene3DUnavailable`, the builder's `TeamScene3DDialog`, `PRESET_LABELS`,
  `sceneLabel`) uses the `scene3d` area. Each component merges it;
  `PublicTeam` merges it too, because its own computed calls `sceneLabel`.
  Text drawn into the 3D textures is the user's and isn't translated.
- Period labels (`Q1`, `OT`, `OT2`) are `common.period.*`, built by
  `periodLabel` (`utils/winProbability.ts`) for the game page and the box
  score tables. The score card keeps its own column labels (`OT` alone,
  else `1OT`, `2OT`; `T`) as `scores.card.*`.
- Non-`en` plural branches follow the language's `Intl.PluralRules`
  categories in CLDR order, not vue-i18n's default 2-branch rule: es, fr and
  pt-BR have `one | many | other`, and ja and zh-CN no `|` at all. A browser
  with CLDR older than 42 (2022) has no `many` for those three.
- `tests/i18n/locales.test.ts` checks every locale against `en`
  (`tests/helpers/localeParity.ts`): each registered language has a folder
  and every area file; no extra keys, empty strings or non-strings; every
  message compiles with `@intlify/message-compiler` (raw `@`, `|`, `{` and
  HTML fail); named and list placeholders match `en` (literals like
  `{'@'}` and `@:linked` refs don't count); a plural message has as many
  branches as the language has plural categories; and a `complete` language
  has every key. `@intlify/message-compiler` is pinned to `vue-i18n`'s
  version: bump them together.

Formatting (#364):

- User-visible numbers, percentages, ordinals and name sorts go through
  `src/i18n/format.ts`, and dates and relative times through `utils/date.ts`
  (via `useDateFormat`). Never `toFixed`, `toLocale*String` or a bare
  `localeCompare` for text a person reads. Each helper takes an optional
  language that defaults to `i18n.global.locale`, so a computed or template
  that calls one re-renders on a language switch.
- Numbers use the language code, dates the registry's `dateLocale`: `es-419`
  writes `.` decimals, and Spanish here writes `,` (`formatRate(0.512)` is
  `.512`, es `,512`). English numbers are pinned to `en` (`1,234` on any
  browser), matching the `.` decimals already shown everywhere.
- English dates and sorts keep the browser's locale, as before languages
  existed, except the formats that write words (the long date, the weekday,
  the game header), which stay en-US. Every other language uses its
  `dateLocale` for every date.
- `formatFixed` and `formatPercent` round with `toFixed` first: Intl rounds
  decimal ties differently (0.15 to 0.2), which would change English output.
  `formatPercent` takes a 0-1 fraction, `formatPercentValue` a value already
  out of 100 (ESPN's percentages, the font scale).
- `formatList` joins names into a sentence (`city and country`, es `ciudad y
  país`), never `join(' and ')`.
- Ordinals pick a `common.ordinal.*` message by `Intl.PluralRules(lng, {
  type: 'ordinal' })`; a language without that category uses `other`.
  vue-i18n has no ordinal support.
- Machine-facing formats stay fixed: ESPN's Eastern-time day, the replay
  site's search date (`replaySearchDate`), SVG coordinates. `/standings`
  shows a game's weekday (`espnGameWeekday`) in the app language, still on
  its Eastern date.
- Nothing under `src/sim/**` imports `@/i18n`: those modules are bundled into
  web workers. Return numbers and let the component format them
  (`leaderRows`' `perGame`).

Conventions:

- New user-facing copy goes through `t()`, with keys in `en` and `es`.
  Beta locales may lag. After removing or renaming a key in `en`, run
  `bun run prune-locales` so no locale keeps the old key.
- A language's `teamBuilder.remix.title` is `<prefix>{team}`, and the prefix
  goes in `REMIX_PREFIXES` (`useTeamPersistence.ts`); the remix test fails
  otherwise.
- Constants hold keys or ids, never translated text: `ROUTES`, `DAILY_GAMES`,
  `TYPE_WRITER_WORDS`, `THEME_OPTIONS`, `PRESET_LABELS`. Never call `t()` at
  module scope.
- `appearanceOptions.ts`, `venue.ts` and `court.ts` hold keys too (swatch
  and preset `labelKey`s, label maps); their sentence and default-text
  builders (`appearanceLabel`, `newRibbon`, `newBanner`) call
  `i18n.global.t`. A default text is written in the app language when the
  part is created; from then on it's the user's own text.
- A prop whose default is text defaults to `undefined` and falls back to
  `t()` where it renders (`ConfirmDialog`, `DrawingCanvas`, `CreatorSheet`):
  `withDefaults` is hoisted out of `setup`, so a default can't call `t()`.
- Code finds elements by `data-*` hooks, never by translated text
  (`BannerDesignFields`' `data-move`).
- A translated label folded into another message is lowercased with
  `toLocaleLowerCase(locale)` (`ColourField`). Fine for the planned
  languages; a language that capitalises nouns needs its own message.
- Sentinels and stored values stay ids: `DEFAULT_TEAM_NAME`,
  `DEFAULT_TEAM_DESCRIPTION`, `'Custom player'`, and `scores.selectedView`'s
  `'Default'`/`'List'`. Translate them at display time.
- `.ts` code outside `setup` (`getApiErrorMessage`, toasts in composables)
  uses the exported `i18n.global.t`.
- `getApiErrorMessage` translates only its own messages: a 5xx is
  `common.apiError.server`, a 4xx without a backend `error` is
  `common.apiError.request`, and a request with no response is
  `common.apiError.generic`. A backend `error` passes through untranslated
  until the API returns error codes (S3 in #359).
- `useLogtoSignIn` passes the app language to Logto as `ui_locales`, so the
  hosted sign-in page matches when the tenant has that language.
- Sentences with links or emphasis use `<i18n-t>` with named slots, not
  `v-html`. Home's hero is the example: one whole sentence per word, with the
  word in a `{word}` slot.
- Never translate or match on ESPN text (`PlayByPlay.vue`, `standings.ts`).
- Vendored `components/ui` strings are overwritten if shadcn is regenerated.
- Components rendered outside the app need `app.use(i18n)` before they can
  call `t()`. `renderCardPng` does it, so a card reads the messages the page
  has loaded; `teamPhoto` doesn't.

Catching missing keys:

- `t()` accepts any string, and the `messages.d.ts` schema only gives
  autocomplete, so typed keys don't catch typos.
- `@intlify/vue-i18n/no-missing-keys` checks keys written as literals. It can't
  see keys held in constants (`t(route.labelKey)`). Its locale files are
  listed in `eslint.config.mjs` by hand, because the plugin's glob 10 matches
  nothing under the root `minimatch` ^11 override; drop that once the plugin
  moves off glob 10.
- The Vitest setup (`tests/setup/i18n.ts`) installs `i18n` into every mount,
  and its missing handler throws, so a test that renders a missing English key
  fails. `tests/i18n/keys.test.ts` checks the keys held in constants.
- A component test mounts below the view that loads the area, so it merges the
  area with `mergeEnglish` (`tests/helpers/i18n.ts`). A view test must not: a
  missing key there means the view forgot its `useAreaMessages`.
- A test that imports a locale JSON gets compiled message ASTs, not strings:
  assert through `t()`.

## Verifying UI work

Run `bun run test:visual` and look at the app. `check:styles` catches classes that
compile to nothing and tokens used wrongly, but it cannot tell you whether a
layout reads correctly — only a screenshot can. If a visual diff is intended,
`bun run test:visual:update` accepts it; review the new images before committing.
