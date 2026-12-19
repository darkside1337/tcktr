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
export const UNIT_TEST_EXCLUDE = INTEGRATION_TEST_INCLUDE;
export const UNIT_TEST_INCLUDE = [
  ...patterns("test"),
  "tests/unit/**/*.test.ts",
  "tests/unit/**/*.test.tsx",
];
