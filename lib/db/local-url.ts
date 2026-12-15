// Local-only guard shared by the test bootstrap and the DB scripts: a
// shell-exported hosted URL must never silently win over .env.test.
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

function assertLocalHost(name: string, host: string) {
  // WHATWG keeps IPv6 brackets in hostname, so "[::1]" must match "::1".
  const normalized = host.replace(/^\[|\]$/g, "").toLowerCase();
  if (!LOCAL_HOSTS.has(normalized)) {
    throw new Error(
      `${name} points at ${host}. Only the local Supabase stack (localhost, 127.0.0.1 or ::1) may be targeted; refusing to run so DDL, truncation or fixture writes cannot reach another database.`,
    );
  }
}

export function assertLocalValue(name: string, value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} is not a valid URL; refusing to run`);
  }

  assertLocalHost(name, url.hostname);

  // pg accepts a host override in the query string, which would silently
  // redirect the connection away from the hostname we just checked.
  for (const key of ["host", "hostaddr"]) {
    for (const override of url.searchParams.getAll(key)) {
      if (override) assertLocalHost(`${name} (${key})`, override);
    }
  }
}
