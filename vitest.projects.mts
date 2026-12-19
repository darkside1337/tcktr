// The roots whose tests the unit and integration projects split between them.
const TEST_ROOTS = ["app", "features", "lib"] as const;
const EXTENSIONS = ["ts", "tsx"] as const;

function patterns(kind: "test" | "integration.test") {
  return TEST_ROOTS.flatMap((root) =>
    EXTENSIONS.map((extension) => `${root}/**/*.${kind}.${extension}`),
  );
}

// One source of truth for both projects: an integration file matches the
// integration include and is excluded from unit, so it can never run in zero
// projects or in both.
export const INTEGRATION_TEST_INCLUDE = patterns("integration.test");
// Global exclusion keeps hypothetical integration-named files outside the
// app/features/lib roots (for example tests/unit/) out of the unit project too.
export const UNIT_TEST_EXCLUDE = [
  ...INTEGRATION_TEST_INCLUDE,
  "**/*.integration.test.ts",
  "**/*.integration.test.tsx",
];
export const UNIT_TEST_INCLUDE = [
  ...patterns("test"),
  "tests/unit/**/*.test.ts",
  "tests/unit/**/*.test.tsx",
];
