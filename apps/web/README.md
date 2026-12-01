# @team-builder/web

Vue 3 + Vite + TypeScript frontend. See [`CLAUDE.md`](./CLAUDE.md) for stack
details and [`DESIGN.md`](./DESIGN.md) before touching any UI.

Part of the [nba-central](../../README.md) monorepo — run commands from the
repo root with `bun run --filter @team-builder/web <script>`, or `cd` here and drop the filter.

```bash
bun run start        # dev server on :3000
bun run build
bun run type-check
bun run test
bun run check:styles # design-system guard
bun run test:visual  # Playwright screenshots of every route
```

Deployed to S3 + CloudFront at `nba.yusufaf.dev` — see `apps/cdk`'s
`TeamBuilderWeb` construct.
