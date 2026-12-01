# @team-builder/cdk

AWS CDK (TypeScript) infrastructure: API Gateway, Lambda, DynamoDB, S3,
CloudFront. See [`CLAUDE.md`](./CLAUDE.md) for the esbuild hoisting gotcha and
required `.env` vars before running anything here.

Part of the [TeamBuilder](../../README.md) monorepo — run commands from the
repo root with `bun run --filter @team-builder/cdk <script>`, or `cd` here and drop the filter.

```bash
bun run build
bun run test
bunx cdk synth        # generate CloudFormation
bunx cdk diff         # compare with deployed
bunx cdk deploy       # deploy to AWS

bun run refresh-arenas # rewrite apps/web's static data from source
bun run refresh-coaches
bun run refresh-execs
```
