import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, it } from "vitest";

import { selectedWebServers } from "@/tests/support/playwright-invocation";

type PlaywrightConfig = Awaited<typeof import("../../playwright.config")>;
type ProductionConfig = Awaited<typeof import("../../playwright.prod.config")>;

let config: PlaywrightConfig;
let prodConfig: ProductionConfig;
let originalEnv: NodeJS.ProcessEnv;

beforeAll(async () => {
  originalEnv = { ...process.env };
  process.env.PW_DRIFT_UNRELATED_3101 = "unrelated-3101";
  config = await import("../../playwright.config");
  prodConfig = await import("../../playwright.prod.config");
});

afterAll(() => {
  for (const key of Object.keys(process.env)) {
    if (!(key in originalEnv)) delete process.env[key];
  }
  Object.assign(process.env, originalEnv);
});

function fail(rule: string, detail: string): never {
  throw new Error(`Playwright config drift [${rule}]: ${detail}`);
}

function assertRule(rule: string, condition: boolean, detail: string): void {
  if (!condition) fail(rule, detail);
}

function regexPatterns(
  value: string | RegExp | Array<string | RegExp> | undefined,
  label: string,
): RegExp[] {
  if (value === undefined) return [];
  const values = Array.isArray(value) ? value : [value];
  return values.map((pattern) => {
    if (pattern instanceof RegExp) return pattern;
    throw new Error(
      `Playwright config drift [project patterns]: ${label} must use RegExp patterns (found ${JSON.stringify(pattern)})`,
    );
  });
}

function matches(pattern: RegExp, file: string): boolean {
  pattern.lastIndex = 0;
  return pattern.test(file);
}

function projects(): Map<
  string,
  { testMatch: RegExp[]; testIgnore: RegExp[]; baseURL: string | undefined }
> {
  const projects = config.default.projects ?? [];
  return new Map(
    projects.map((project) => [
      project.name ?? "",
      {
        testMatch: regexPatterns(
          project.testMatch,
          `projects[${project.name}].testMatch`,
        ),
        testIgnore: regexPatterns(
          project.testIgnore,
          `projects[${project.name}].testIgnore`,
        ),
        baseURL: project.use?.baseURL ?? config.default.use?.baseURL,
      },
    ]),
  );
}

function effectiveProjects(file: string): string[] {
  const result: string[] = [];
  for (const [name, project] of projects()) {
    const included = project.testMatch.some((pattern) =>
      matches(pattern, file),
    );
    const ignored = project.testIgnore.some((pattern) =>
      matches(pattern, file),
    );
    if (included && !ignored) result.push(name);
  }
  return result.sort();
}

function portOf(url: string | undefined, label: string): string {
  assertRule(label, Boolean(url), "web server URL is missing");
  return new URL(url as string).port;
}

type ProductionWebServerFields = {
  command?: unknown;
  url?: unknown;
  port?: unknown;
  env?: { NEXT_DIST_DIR?: unknown };
};

function rtlDevReferences(server: ProductionWebServerFields): string[] {
  const references: string[] = [];
  const command = typeof server.command === "string" ? server.command : "";
  if (/\bnext\s+dev\b|3101/.test(command)) {
    references.push(`command=${JSON.stringify(server.command)}`);
  }
  const url = typeof server.url === "string" ? server.url : "";
  if (url.includes("3101")) {
    references.push(`url=${JSON.stringify(server.url)}`);
  }
  if (server.port === 3101 || server.port === "3101") {
    references.push(`port=${JSON.stringify(server.port)}`);
  }
  const distDir = server.env?.NEXT_DIST_DIR;
  if (
    typeof distDir === "string" &&
    (distDir === ".next-rtl" || distDir.includes("3101"))
  ) {
    references.push(`env.NEXT_DIST_DIR=${JSON.stringify(distDir)}`);
  }
  return references;
}

describe("Playwright config drift guard", () => {
  it("forced-RTL specs appear only in chromium-rtl and mobile-rtl", () => {
    const i18nRtl = effectiveProjects("tests/e2e/i18n-rtl.spec.ts");
    assertRule(
      "forced-RTL spec ownership",
      JSON.stringify(i18nRtl) === JSON.stringify(["chromium-rtl"]),
      `tests/e2e/i18n-rtl.spec.ts must run only in chromium-rtl; found [${i18nRtl.join(", ")}]`,
    );

    const mobileRtl = effectiveProjects("tests/e2e/mobile-i18n-rtl.spec.ts");
    assertRule(
      "forced-RTL spec ownership",
      JSON.stringify(mobileRtl) === JSON.stringify(["mobile-rtl"]),
      `tests/e2e/mobile-i18n-rtl.spec.ts must run only in mobile-rtl; found [${mobileRtl.join(", ")}]`,
    );
  });

  it("chromium and mobile-smoke exclude forced-RTL specs", () => {
    for (const projectName of ["chromium", "mobile-smoke"]) {
      const project = projects().get(projectName);
      assertRule(
        "forced-RTL exclusion",
        Boolean(project),
        `project ${projectName} is missing`,
      );
      if (!project) continue;
      for (const file of [
        "tests/e2e/i18n-rtl.spec.ts",
        "tests/e2e/mobile-i18n-rtl.spec.ts",
      ]) {
        const included = project.testMatch.some((pattern) =>
          matches(pattern, file),
        );
        const ignored = project.testIgnore.some((pattern) =>
          matches(pattern, file),
        );
        assertRule(
          "forced-RTL exclusion",
          !(included && !ignored),
          `${projectName} must exclude ${file}`,
        );
      }
    }
  });

  it("i18n-locale.spec.ts runs only in production-backed projects", () => {
    const owners = effectiveProjects("tests/e2e/i18n-locale.spec.ts");
    assertRule(
      "i18n-locale production ownership",
      JSON.stringify(owners) === JSON.stringify(["chromium"]),
      `tests/e2e/i18n-locale.spec.ts must run only in production project chromium; found [${owners.join(", ")}]`,
    );
    for (const owner of owners) {
      const project = projects().get(owner);
      assertRule(
        "i18n-locale production ownership",
        Boolean(project),
        `project ${owner} is missing`,
      );
      if (!project) continue;
      const port = portOf(project.baseURL, "i18n-locale production ownership");
      assertRule(
        "i18n-locale production ownership",
        port === "3100",
        `${owner} must use the production base URL on port 3100; found port ${port}`,
      );
    }
  });

  it("prodWebServer uses port 3100 and .next-prod", () => {
    const server = config.prodWebServer;
    assertRule(
      "prodWebServer port",
      portOf(server.url, "prodWebServer port") === "3100",
      `prodWebServer.url must use port 3100; found ${server.url}`,
    );
    assertRule(
      "prodWebServer dist dir",
      server.env?.NEXT_DIST_DIR === ".next-prod",
      `prodWebServer NEXT_DIST_DIR must be .next-prod; found ${String(server.env?.NEXT_DIST_DIR)}`,
    );
    const expectedCommand =
      "pnpm run build && pnpm exec next start --port 3100";
    assertRule(
      "prodWebServer command",
      server.command === expectedCommand,
      `prodWebServer command must be exactly "${expectedCommand}"; found ${server.command}`,
    );
  });

  it("build script runs next build", () => {
    const packageJson = JSON.parse(
      readFileSync(join(process.cwd(), "package.json"), "utf8"),
    ) as { scripts?: Record<string, string> };
    const build = packageJson.scripts?.build;
    assertRule(
      "build script",
      build === "next build",
      `package.json build script must run "next build"; found ${JSON.stringify(build)}`,
    );
  });

  it("rtlWebServer uses port 3101 and .next-rtl", () => {
    const server = config.rtlWebServer;
    assertRule(
      "rtlWebServer port",
      portOf(server.url, "rtlWebServer port") === "3101",
      `rtlWebServer.url must use port 3101; found ${server.url}`,
    );
    assertRule(
      "rtlWebServer dist dir",
      server.env?.NEXT_DIST_DIR === ".next-rtl",
      `rtlWebServer NEXT_DIST_DIR must be .next-rtl; found ${String(server.env?.NEXT_DIST_DIR)}`,
    );
    assertRule(
      "rtlWebServer command",
      server.command.includes("next dev --port 3101") &&
        server.env?.NODE_ENV === "development",
      `rtlWebServer command must be next dev on port 3101 with NODE_ENV=development; found ${server.command}`,
    );
  });

  it("the production-only config starts only the production server", () => {
    const webServer = prodConfig.default.webServer;
    assertRule(
      "production-only web server",
      Boolean(webServer) && !Array.isArray(webServer),
      "playwright.prod.config.ts must define exactly one production web server",
    );
    const references = rtlDevReferences(webServer as ProductionWebServerFields);
    assertRule(
      "production-only web server",
      references.length === 0,
      `playwright.prod.config.ts must not start or reference the RTL dev server; found ${references.join(", ")}`,
    );
    assertRule(
      "production-only web server",
      (webServer as ProductionWebServerFields).env?.NEXT_DIST_DIR ===
        ".next-prod",
      "playwright.prod.config.ts production web server must explicitly use NEXT_DIST_DIR=.next-prod",
    );
  });

  it("flags RTL dev references in production server fields", () => {
    const production = {
      command: "pnpm run build && pnpm exec next start --port 3100",
      url: "http://localhost:3100",
      port: 3100,
      env: { NEXT_DIST_DIR: ".next-prod" },
    };
    for (const override of [
      { command: "pnpm exec next dev --port 3101" },
      { command: "pnpm exec next start --port 3101" },
      { url: "http://localhost:3101" },
      { port: 3101 },
      { env: { NEXT_DIST_DIR: ".next-rtl" } },
    ] satisfies ProductionWebServerFields[]) {
      assertRule(
        "RTL reference fixture",
        rtlDevReferences({ ...production, ...override }).length > 0,
        `expected RTL reference to be flagged for ${JSON.stringify(override)}`,
      );
    }
    assertRule(
      "production server fixture",
      rtlDevReferences(production).length === 0,
      "the clean production server must not be flagged",
    );
  });

  it("selects only the server a targeted or full invocation needs", () => {
    assertRule(
      "web server selection",
      selectedWebServers([
        "node",
        "playwright",
        "test",
        "tests/e2e/i18n-locale.spec.ts",
      ]) === "production",
      "a production-only spec must select only the production server",
    );
    assertRule(
      "web server selection",
      selectedWebServers([
        "node",
        "playwright",
        "test",
        "tests/e2e/i18n-rtl.spec.ts",
      ]) === "rtl",
      "a forced-RTL spec must select only the RTL server",
    );
    assertRule(
      "web server selection",
      selectedWebServers(["node", "playwright", "test"]) === "both",
      "an unfiltered full run must select both servers",
    );
    assertRule(
      "web server selection",
      selectedWebServers([
        "node",
        "playwright",
        "test",
        "--project",
        "chromium",
      ]) === "production",
      "--project chromium must select only the production server",
    );
    assertRule(
      "web server selection",
      selectedWebServers([
        "node",
        "playwright",
        "test",
        "--project",
        "chromium-rtl",
      ]) === "rtl",
      "--project chromium-rtl must select only the RTL server",
    );
  });
});

describe("generated output hygiene", () => {
  it("ignores .next-rtl in git, ESLint and Prettier", () => {
    for (const file of [".gitignore", "eslint.config.mjs", ".prettierignore"]) {
      const content = readFileSync(join(process.cwd(), file), "utf8");
      assertRule(
        "generated output ignore",
        content.includes(".next-rtl"),
        `${file} must ignore .next-rtl`,
      );
    }
  });

  it("tracked next-env.d.ts and tsconfig.json stay on the default .next paths", () => {
    for (const file of ["next-env.d.ts", "tsconfig.json"]) {
      const content = readFileSync(join(process.cwd(), file), "utf8");
      assertRule(
        "generated tracked files",
        !content.includes(".next-rtl") && !content.includes(".next-prod"),
        `${file} must not commit generated .next-rtl or .next-prod paths`,
      );
    }
  });
});
