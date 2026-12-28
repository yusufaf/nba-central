import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";
import { PUBLIC_ROUTES } from "../../service/team-builder-stack/team-builder-api-routes";

const lambdaNames = [...new Set(PUBLIC_ROUTES.map((route) => route.lambdaName))];

describe("public route Lambdas", () => {
	// It scales with traffic, and a signed-in visitor's event has their token.
	it.each(lambdaNames)("%s doesn't log the event", (name) => {
		const source = readFileSync(
			join(__dirname, `../../service/lambdas/${name}/src/${name}.ts`),
			"utf8",
		);
		expect(source).not.toMatch(/console\.log\(\s*JSON\.stringify\(\s*\{\s*event/);
	});
});
