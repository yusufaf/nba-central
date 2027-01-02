# CLAUDE.md — apps/cdk

Guidance for Claude Code working in this package. This file is the authority
for the infrastructure/backend; the root CLAUDE.md covers the whole monorepo
(this package and `apps/web`) and the release/milestone convention.

## Commands

Run from the repo root with `bun run --filter @team-builder/cdk <script>`, or `cd apps/cdk` and
drop the filter — both work, the workspace has one lockfile.

```bash
bun run build              # tsc
bun run watch              # tsc -w
bun run test               # vitest
bun run cdk synth         # generate CloudFormation
bun run cdk diff          # compare with deployed
bun run cdk deploy        # deploy to AWS

bun run refresh-arenas         # rewrite apps/web's arenas.json from Wikipedia
bun run refresh-coaches        # rewrite coaches.json from Basketball-Reference
bun run refresh-execs          # rewrite execs.json from Basketball-Reference
bun run refresh-historical-logos # rewrite historicalLogos.json, upload images to S3/CloudFront
bun run refresh-historical-jerseys # rewrite historicalJerseys.json, upload images to S3/CloudFront
bun run refresh-current-logos  # rewrite currentTeamLogos.json, upload images to S3/CloudFront
bun run refresh-daily-era      # crop Daily Era puzzle images, append them to the puzzle list
bun run refresh-bank-shot      # append 30 days of Bank Shot questions to apps/web's bankShotPuzzles.json (--cache DIR keeps the fetched pages)
bun run refresh-team-seasons   # publish finished seasons' rosters to S3 (only seasons not yet published)
bun run refresh-league-env     # publish finished seasons' league averages to static-data, for the game sim
bun run refresh-team-ratings   # publish finished seasons' team records and ratings to static-data, for the game sim
bun run calibrate-sim          # play real seasons with apps/web's sim engine, compare with real standings (read-only)
bun run refresh-team-seasons --only NBA-1996      # re-publish just these seasons
bun run refresh-daily-era --check      # build the images and contact sheet, upload nothing
bun run refresh-<name> --check      # validate against the live source, write nothing
bun run upload-hero-video       # upload apps/web's hero clip, rewrite heroMedia.json
bun run upload-hero-video --check      # validate the local file, upload nothing
```

`refresh-historical-logos --check`, `refresh-historical-jerseys --check`,
`refresh-current-logos --check`, `refresh-daily-era --check`, `refresh-team-seasons --check`, `refresh-league-env --check` and `upload-hero-video --check` need no AWS
access - they only fetch/parse. A real (non-`--check`) run of any of them but
`refresh-league-env` uploads to the `assets` S3 bucket and needs `TeamBuilderAssetsCdn` already
deployed (`cdk deploy`) plus AWS credentials able to write to that bucket.
`refresh-bank-shot` uploads nothing and never needs AWS.
Those uploaders share that upload/CloudFront-lookup logic via
`scripts/lib/assetsCdn.ts`. `refresh-daily-era` also reads and writes
`daily-era-puzzles.json` in the `static-data` bucket. `refresh-league-env`
writes only `sim/league-env.json` there, so it needs no CDN, just
credentials for that bucket. `refresh-team-ratings` writes only
`sim/team-ratings.json` there, but reads each season's team-season file
from the assets bucket for its rosters, so even its `--check` needs AWS
credentials, and the seasons published first.

`calibrate-sim` imports apps/web's engine (`apps/web/src/sim`, relative
imports only), so it runs through an esbuild bundle in `cdk.out/`: apps/web
is an ES module package and this package is CommonJS. It reads
the sim files, rosters, `players.json` and the stats snapshot, writes
nothing, and prints how far the sim's standings are from the real ones.
Rerun it after any change to the engine or to `utilities/sim-profiles.ts`.

Requires a `.env` file with: `account`, `region`, `appName`, `deploymentType`.
`deploymentType` (`"development"` or `"production"`) is not optional for a
correct synth — some constructs (e.g. `TeamBuilderLambda`) branch on it to
decide whether to create a Lambda's IAM role or look one up via the
`resources/roles` registry, and the registry only gets populated on the
`"production"`-adjacent code path in `team-builder-api.ts`. Omitting it (or
running `cdk synth` with only `account`/`region`/`appName` set, as the CI
dummy-env pattern might tempt you to abbreviate) fails with `Role not in the
lookup` deep in Lambda construction — set all four env vars, always.

## esbuild hoisting gotcha

`aws-cdk-lib` resolves `esbuild` from its own package location to decide
whether it can bundle Lambdas locally. Under an isolated `node_modules` (Bun's
default for workspaces, as pnpm's was), it can't see this package's `esbuild`,
silently falls back to Docker bundling, and every Lambda fails with
`Could not resolve "<package>"` because the symlinked deps don't resolve inside
that Docker context either. The root `bunfig.toml`'s
`publicHoistPattern = ["esbuild"]` is what keeps bundling local and fast; if
`cdk synth` starts failing that way, check that line survived whatever change
you're reviewing. The root `trustedDependencies: [esbuild, vue-demi]` is the
second half of this: Bun runs no dependency install scripts outside that list,
so without it `esbuild` never runs its postinstall.

The third half is the root `overrides` entry for `esbuild`. Hoisting only
picks one version, so it is only well-defined while the tree holds one; the
override is what enforces that. This tree previously carried both 0.20.2 (this
package's pin) and 0.21.5 (via the old `vitest@2` → `vite@5` chain), and synth
kept working only because the install happened to hoist the right one. Bump the
override and this package's `esbuild` together, never one alone.

## SES (sendFeedback)

`sendFeedback` sends via a verified identity (`auth.yusufaf.dev`) in
**us-east-1**, chosen because that's the only region with SES production
access on this account today — the stack itself deploys to us-west-2, which
is still SES sandbox. Addresses/region live in `constants/index.ts`
(`FEEDBACK_SES_REGION`, `FEEDBACK_FROM_ADDRESS`, `FEEDBACK_TO_ADDRESS`), and
the shared `main-lambda-role` carries a scoped `ses:SendEmail` grant on that
one identity ARN.

None of the identity's setup is IaC: verification, DKIM, the custom MAIL FROM
domain (`mail.auth.yusufaf.dev`), and DMARC were all done by hand (AWS
console/API calls plus Porkbun DNS records), shared with the Logto deployment
that also sends from this identity. A fresh AWS account would not have any of
this — `cdk deploy` alone will not recreate a working sender, and `cdk synth`
does not validate that the identity actually exists.

## Architecture

See the root `CLAUDE.md` for the full stack list (constructs, Lambda
inventory, DynamoDB schema, S3 buckets, and the Logto auth flow) — it's not
duplicated here to avoid the two drifting apart.

### live/ (setSeasonContextData)

`live/` in the assets bucket holds files the web fetches as they are:
`standings.json`, `schedule.json`, `headshots.json`, the mirrored
`headshots/{espnId}.png` and `injuries.json`. A second rule runs the same
Lambda every 15 minutes (`cron(2/15 * * * ? *)`, so never with the hourly :07
run) with the input `{"dataset":"injuries"}`, which skips everything else and
writes only `injuries.json`: ESPN's injuries report, keyed by BBRef id through
the ESPN ids in `headshots.json`. ESPN's report has no athlete id field, so
the id is read from the athlete's link and headshot URLs. That run keeps the
previous file when it can't read `headshots.json`, when ESPN's response fails
validation or lists no one, or when under half of ten or more injured athletes
join. To invoke it by hand, pass that input.

For the hourly files, a response that fails validation, a previous file S3
fails to return, or a big drop in games or matched players keeps the previous
file, and the run's summary log says why. A previous file of the wrong shape is
replaced, like a first run. The JSON goes out with
`Cache-Control: public, max-age=300, stale-while-revalidate=60,
stale-if-error=86400`; the `live/*` cache policy's max TTL has to stay at least
the `stale-if-error` value, since CloudFront serves stale content only up to the
smaller of the two. The Lambda is production-only (`deployToTypes`), so nothing
appears until a `cdk deploy`, and its first data until the first hourly run or a
manual invoke. The headshot backfill takes about five runs.

### /api/scores/* (getScoreboardDay, getScoreboardMonth, getGameSummary)

`/scores`, its calendar counts and `/game/:id` read
`/api/scores/day/{YYYYMMDD}`, `/api/scores/month/{YYYYMM}` and
`/api/scores/game/{id}`. Each Lambda fetches ESPN server-side, and the
`/api/scores/*` CloudFront behavior (ahead of `/api/*`) caches the answer for
as long as its `Cache-Control` says, which follows game state
(`utilities/scores-cache.ts`): 10 s while a game is on or about to tip,
60 s otherwise (an empty past day included), a day once a past ET day has
games and all are final, an hour for the current month or an empty past
one, and 60 s for an unknown game (410). An empty answer is never cached for
a day, in case it's an ESPN glitch. `stale-if-error` is an
hour; the cache policy's max TTL (a day) has to cover it and every max-age. The day and game bodies are
ESPN's as sent (`plays` and `winprobability` included); the month is cut to
`{ events: [{ date }] }`, since ESPN's is ~3 MB against Lambda's 6 MB limit.
Params are validated and range-bounded before any ESPN call, and refusals
are 400/410/502, never 403/404 (see the distribution's error pages).

The web polls live games every 15 s (`LIVE_SCORES_POLL_MS` in apps/web), so a
viewer is at most ~25 s behind ESPN; change it and the 10 s live max-age
together. The web auto-deploys on merge, so a change here that the web
depends on has to be `cdk deploy`ed first, or `/api/scores/*` falls through to
`/api/*` and the SPA's `index.html`.

### Caching /api/data/* and /t/*

CloudFront honours the `Cache-Control` of the public data Lambdas
(`getPlayers`, `getPlayerStats`, `getSimProfiles`) and of `getPublicTeamPage`.
The lifetimes live in `utilities/public-cache.ts`, which also sets the cache
policies' max TTLs: data is held an hour at the edge and 5 minutes in a
browser, a published team's page 5 minutes and 1 minute. So an unpublished,
deleted or edited team's old link preview can last about 5 minutes; the app
itself reads `/api/teams/public/*`, which isn't cached.

- Build data responses with `dataResponse`, which defaults to `no-store`. An
  answer missing something a later request may have (ratings that failed to
  load, a player the career snapshot hasn't reached) gets
  `DATA_PARTIAL_CACHE_CONTROL`, a minute.
- A new data route needs HEAD as well as GET, and a `cdk deploy` before the web
  that calls it. Otherwise it 404s, and CloudFront can keep `index.html` for it
  until the next `/*` invalidation.
- To see a data change at once, invalidate `/api/data/*`.
- HEAD answers `no-store`, so check `x-cache` with a GET
  (`curl -s -o /dev/null -D - <url>`), not `curl -I`.

Lambdas behind `PUBLIC_ROUTES` don't log their event: it scales with traffic,
and a signed-in visitor's carries their `Authorization` header. The API access
log has each request's method, path, status and IP.

## Monitoring

Scheduled Lambdas pass `monitor` to `TeamBuilderLambda`. Each gets an
`<prefix>-<name>-errors` alarm on its `Errors` metric that emails
`ALERTS_TO_ADDRESS` through the `<prefix>-alerts` topic (`TeamBuilderAlerts`),
and an event that fails every async retry lands in `<prefix>-failed-events`
(SQS, kept 14 days) instead of being emailed. The email subscription stays
pending until its confirmation link is clicked, once per stage after the
first deploy; until then alarms go nowhere. An alarm fires on one failing
5-minute period in the last 24 (two hours), or three for `fetchNewsCron`,
whose single timeouts recover on the next run. `fetchNewsCron` fails a run
only when every source fails or a DynamoDB write fails. One source that fails
with an error or a non-ok response (a renamed Bluesky handle, a retired feed)
logs `<source> Fetch Error` and the run succeeds, so it can't hold the alarm
in ALARM. A source that hangs past the 30 s Lambda timeout still fails the
run (the fetches have no timeout of their own). `monitor.softFailurePattern`
counts matching log events in the `TeamBuilder/SoftFailures` metric named
after the function (one custom metric per filter). fetchNewsCron's has no
alarm, so check that metric or search the logs for `Fetch Error` to find a
source that stays dead.

`monitor.softFailureAlarm` adds a `<prefix>-<name>-soft-failures` alarm on
that metric (hourly Sum of at least 1 in `hoursToAlarm` of the last `hours`),
separate from the errors alarm so a soft failure that lasts can't hide a
crash. Its filter reports 0 for every minute with logs but no match, so each
hour with a run counts. `setPlayerStatsData` emails when BBRef stops two runs
(`stoppedBy` `blocked` or `failures` in the run summary) within 28 hours: a
block that outlasts its day-long pause, or a failure streak that keeps coming
back. `setSeasonContextData` emails when a `Kept the previous …` line appears
in three of the last four hours; the spare hour stops a dataset that fails
once an hour from flapping the alarm, since the hourly windows slide by the
minute. A rosters failure logs once a day, so it never trips that alarm and
shows only in the logs. A block that never clears re-emails about once a day
(each day-long pause leaves one stop in the 28-hour window, so the alarm drops
back to OK silently between stops), while a failure streak or a kept ESPN
dataset holds the alarm in ALARM until it clears.

There is no OK email, and CloudWatch emails only on a state change, so an
alarm that stays in ALARM sends nothing new until it clears. Eight alarms in
production and four in development, two past the free tier's 10 ($0.20 a
month); four custom metrics of the free 10. Another monitored Lambda costs
$0.10 a month.

Every `TeamBuilderLambda` logs to its own CDK-managed log group with 30-day
retention (`LAMBDA_LOG_RETENTION`), not Lambda's auto-created
`/aws/lambda/<name>`, so `aws logs tail /aws/lambda/<name>` shows nothing new
after the deploy that moved it; the function's `LoggingConfig` names the
group. The old auto-created groups keep their history and had no retention,
so cap them once after deploying a stage:
`aws logs put-retention-policy --log-group-name <group> --retention-in-days 30`
for each `/aws/lambda/team-builder-*` group. The API access-log group keeps
its own (731-day) retention.

The API's `$default` stage (CloudFront's origin) has a default route throttle
of 50 requests a second, 100 burst (`api-throttle.ts`). Each route gets its
own bucket, so it caps one hammered endpoint, not the API's total rate and
not any one client; above it, API Gateway answers 429 before a Lambda runs.
The named `<deploymentType>` stage has no deployment and serves nothing.

## Testing

Vitest, colocated in `test/`, mirroring `service/`. Stack tests
(`test/stack/*.test.ts`) synth a real `Stack` and assert on the CloudFormation
template via `aws-cdk-lib/assertions`; Lambda tests mock the AWS SDK clients
and assert on handler behavior directly.
