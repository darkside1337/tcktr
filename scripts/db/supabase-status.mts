import { spawnSync } from "node:child_process";

export function parseSupabaseStatus(output: string): Record<string, string> {
  const status: Record<string, string> = {};
  for (const line of output.split("\n")) {
    const match = /^([A-Z0-9_]+)="(.*)"$/.exec(line.trim());
    if (match) status[match[1]] = match[2];
  }
  return status;
}

export function readSupabaseStatus(
  prefix: string,
  requiredKeys: readonly string[],
  unavailableHint = "",
): Record<string, string> {
  const envOutput = spawnSync(
    "pnpm",
    ["exec", "supabase", "status", "-o", "env"],
    { encoding: "utf8" },
  );

  if (envOutput.status !== 0) {
    process.stderr.write(envOutput.stderr ?? "");
    console.error(
      `${prefix}: could not read \`supabase status -o env\`${unavailableHint}`,
    );
    process.exit(1);
  }

  const status = parseSupabaseStatus(envOutput.stdout);
  for (const key of requiredKeys) {
    if (!status[key]) {
      console.error(`${prefix}: missing ${key} in supabase status output`);
      process.exit(1);
    }
  }
  return status;
}
