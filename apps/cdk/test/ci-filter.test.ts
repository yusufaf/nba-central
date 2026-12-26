import { readdirSync, readFileSync, statSync } from "node:fs";
import { posix, resolve } from "node:path";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../../..");
const read = (path: string) => readFileSync(resolve(ROOT, path), "utf8");
const isFile = (path: string) => statSync(resolve(ROOT, path), { throwIfNoEntry: false })?.isFile() ?? false;

// Every apps/web file the cdk tests import, directly or through another file,
// or open by path. A path has to be a plain string literal to be seen, written
// from the test's folder or from apps/web.
const webFilesRead = async (): Promise<string[]> => {
	const tests = readdirSync(resolve(ROOT, "apps/cdk/test"), { recursive: true, encoding: "utf8" })
		.filter((file) => file.endsWith(".test.ts"))
		.map((file) => posix.join("apps/cdk/test", file.replaceAll("\\", "/")));
	const { metafile } = await build({
		absWorkingDir: ROOT,
		entryPoints: tests,
		bundle: true,
		metafile: true,
		write: false,
		outdir: "unused",
		platform: "node",
		// Some tests use top-level await, which the default cjs output rejects.
		format: "esm",
		packages: "external",
		logLevel: "silent",
	});
	const loaded = Object.keys(metafile.inputs);
	const opened = loaded
		.filter((file) => file.startsWith("apps/cdk/test/"))
		.flatMap((file) =>
			[...read(file).matchAll(/["'`]([\w@./-]+)["'`]/g)].flatMap(([, literal]) => [
				posix.join(posix.dirname(file), literal),
				posix.join("apps/web", literal),
			]),
		)
		.filter(isFile);
	return [...new Set([...loaded, ...opened])].filter((file) => file.startsWith("apps/web/")).sort();
};

// Read as text: the filter is a flat list of quoted paths, and an entry
// written any other way counts as missing, so the test fails, not passes.
const cdkFilter = (): string[] => {
	const block = /^ {12}cdk:\n((?: {14}.*\n)+)/m.exec(read(".github/workflows/ci.yml").replaceAll("\r\n", "\n"));
	expect(block, "no cdk filter found in ci.yml").not.toBeNull();
	return [...block![1].matchAll(/^ +- '([^']+)'$/gm)].map(([, pattern]) => pattern);
};

describe("ci.yml's cdk filter", () => {
	it("covers every apps/web file the cdk tests read", async () => {
		const files = await webFilesRead();
		// One per way of reading a file, so a collector that stops seeing one fails.
		expect(files).toEqual(
			expect.arrayContaining([
				"apps/web/src/utils/season.ts", // imported
				"apps/web/src/utils/gameClock.ts", // imported by an imported file
				"apps/web/index.html", // opened by its whole path
				"apps/web/src/i18n/locales/en/game.json", // opened from the apps/web root
			]),
		);

		const filter = cdkFilter();
		const missing = files.filter((file) => !filter.some((pattern) => posix.matchesGlob(file, pattern)));
		expect(missing, "add these to the cdk filter in .github/workflows/ci.yml").toEqual([]);
	});
});
