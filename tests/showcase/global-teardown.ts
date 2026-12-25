import { restoreShowcaseGeneratedFiles } from "../support/showcase-harness";

// Next build rewrites the tracked next-env.d.ts/tsconfig.json with the
// showcase dist path; restore the runner's snapshot after every run.
export default async function globalTeardown(): Promise<void> {
  restoreShowcaseGeneratedFiles();
}
