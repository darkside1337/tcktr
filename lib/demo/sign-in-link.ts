export type DemoSignInLinkInput = {
  demoEnabled: string | undefined;
  signInUrl: string | undefined;
  appUrl: string | undefined;
};

export type DemoSignInLinkResolution =
  | { status: "hidden" }
  | { status: "link"; href: string }
  | { status: "invalid"; reason: string };

const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;
const SCHEME_PREFIX = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;

function invalid(reason: string): DemoSignInLinkResolution {
  return { status: "invalid", reason };
}

function parseIpv4Octets(host: string): number[] | null {
  const parts = host.split(".");
  if (parts.length !== 4) {
    return null;
  }
  const octets: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) {
      return null;
    }
    const value = Number(part);
    if (value > 255) {
      return null;
    }
    octets.push(value);
  }
  return octets;
}

function parseIpv6Groups(bare: string): number[] | null {
  const halves = bare.split("::");
  if (halves.length > 2) {
    return null;
  }

  const parseHalf = (half: string): number[] | null => {
    if (half === "") {
      return [];
    }
    const groups: number[] = [];
    for (const group of half.split(":")) {
      if (!/^[0-9a-f]{1,4}$/.test(group)) {
        return null;
      }
      groups.push(Number.parseInt(group, 16));
    }
    return groups;
  };

  if (halves.length === 1) {
    const groups = parseHalf(halves[0]);
    return groups && groups.length === 8 ? groups : null;
  }

  const left = parseHalf(halves[0]);
  const right = parseHalf(halves[1]);
  if (!left || !right) {
    return null;
  }
  const missing = 8 - left.length - right.length;
  if (missing < 1) {
    return null;
  }
  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

function canonicalHostname(hostname: string): string {
  return hostname.toLowerCase().replace(/\.+$/, "");
}

function canonicalOrigin(url: URL): string {
  // URL already lowercases the scheme/host, strips default ports and keeps
  // IPv6 brackets, but preserves trailing dots in hostnames.
  return `${url.protocol}//${canonicalHostname(url.hostname)}:${url.port}`;
}

function isLoopbackHostname(hostname: string): boolean {
  const host = canonicalHostname(hostname);
  if (host === "localhost" || host.endsWith(".localhost")) {
    return true;
  }

  const ipv4 = parseIpv4Octets(host);
  if (ipv4) {
    return ipv4[0] === 127;
  }

  const bare =
    host.startsWith("[") && host.endsWith("]") ? host.slice(1, -1) : host;

  if (bare === "::1" || bare === "::") {
    return true;
  }

  // URL normalizes IPv4-mapped IPv6 literals to compressed hex groups
  // (e.g. ::ffff:7f00:1); only 0:0:0:0:0:ffff:7fxx:xxxx is loopback.
  const groups = parseIpv6Groups(bare);
  if (!groups) {
    return false;
  }
  return (
    groups.slice(0, 5).every((group) => group === 0) &&
    groups[5] === 0xffff &&
    groups[6] >> 8 === 0x7f
  );
}

function parseHttpUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return null;
    }
    return url;
  } catch {
    return null;
  }
}

function hasCredentials(value: string, url: URL): boolean {
  if (url.username !== "" || url.password !== "") {
    return true;
  }
  // URL drops empty userinfo ("https://:@host"), so inspect the authority.
  const afterScheme = value.slice(value.indexOf(":") + 1);
  const authority = afterScheme.replace(/^\/\//, "").split(/[/?#]/, 1)[0];
  return authority.includes("@");
}

export function resolveDemoSignInLink(
  input: DemoSignInLinkInput,
): DemoSignInLinkResolution {
  if (input.demoEnabled !== "1") {
    return { status: "hidden" };
  }

  if (input.signInUrl === undefined || input.signInUrl === "") {
    return { status: "hidden" };
  }

  const raw = input.signInUrl;
  const trimmed = raw.trim();

  if (trimmed === "") {
    return invalid("value must not be whitespace-only");
  }

  if (CONTROL_CHARACTERS.test(raw)) {
    return invalid("value must not contain control characters");
  }

  if (raw.includes("\\")) {
    return invalid("value must not contain backslashes");
  }

  if (trimmed.startsWith("//")) {
    return invalid("value must not be protocol-relative");
  }

  const appOrigin = input.appUrl ? parseHttpUrl(input.appUrl) : null;
  if (!appOrigin) {
    return invalid(
      "NEXT_PUBLIC_APP_URL must be a valid http(s) URL to validate the destination",
    );
  }

  const appIsLoopback = isLoopbackHostname(appOrigin.hostname);
  const isAbsolute = SCHEME_PREFIX.test(trimmed);

  if (!isAbsolute) {
    if (!appIsLoopback) {
      return invalid("a hosted app requires an absolute https destination");
    }

    if (!trimmed.startsWith("/")) {
      return invalid("relative destination must start with /");
    }

    let resolved: URL;
    try {
      resolved = new URL(trimmed, appOrigin);
    } catch {
      return invalid("value is not a valid relative URL");
    }

    if (canonicalOrigin(resolved) !== canonicalOrigin(appOrigin)) {
      return invalid("relative destination must stay same-origin");
    }

    if (resolved.pathname.startsWith("//")) {
      return invalid("destination path must not resolve to //");
    }

    return { status: "link", href: trimmed };
  }

  let destination: URL;
  try {
    destination = new URL(trimmed);
  } catch {
    return invalid("value is not a valid absolute URL");
  }

  if (destination.protocol !== "http:" && destination.protocol !== "https:") {
    return invalid("destination must use http or https");
  }

  if (hasCredentials(trimmed, destination)) {
    return invalid("destination must not contain embedded credentials");
  }

  if (appIsLoopback) {
    if (!isLoopbackHostname(destination.hostname)) {
      return invalid("a local app only allows loopback destinations");
    }
    return { status: "link", href: destination.href };
  }

  if (destination.protocol !== "https:") {
    return invalid("a hosted app requires an https destination");
  }

  if (isLoopbackHostname(destination.hostname)) {
    return invalid("a hosted app must not target a loopback destination");
  }

  if (canonicalOrigin(destination) === canonicalOrigin(appOrigin)) {
    return invalid("destination must use a different origin from the app");
  }

  return { status: "link", href: destination.href };
}

export function demoSignInLinkFromEnv(
  env: Record<string, string | undefined> = process.env,
): DemoSignInLinkResolution {
  return resolveDemoSignInLink({
    demoEnabled: env.DEMO_ENABLED,
    signInUrl: env.DEMO_SIGN_IN_URL,
    appUrl: env.NEXT_PUBLIC_APP_URL,
  });
}

export function getDemoSignInHref(
  env: Record<string, string | undefined> = process.env,
): string | null {
  const resolution = demoSignInLinkFromEnv(env);
  if (resolution.status === "hidden") {
    return null;
  }
  if (resolution.status === "invalid") {
    throw new Error(`Invalid DEMO_SIGN_IN_URL: ${resolution.reason}`);
  }
  return resolution.href;
}
