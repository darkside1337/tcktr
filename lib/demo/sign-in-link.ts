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

function isLoopbackHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost")) {
    return true;
  }

  if (/^127\./.test(host)) {
    return true;
  }

  const bare =
    host.startsWith("[") && host.endsWith("]") ? host.slice(1, -1) : host;

  if (bare === "::1" || bare === "::") {
    return true;
  }

  // URL normalizes IPv4-mapped IPv6 literals to hex groups (e.g. ::ffff:7f00:1).
  const groups = bare.split(":");
  if (groups.includes("ffff") && groups.length >= 2) {
    const high = Number.parseInt(groups[groups.length - 2], 16);
    if (Number.isFinite(high) && high >> 8 === 0x7f) {
      return true;
    }
  }

  return false;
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

    let resolved: URL;
    try {
      resolved = new URL(trimmed, appOrigin);
    } catch {
      return invalid("value is not a valid relative URL");
    }

    if (resolved.origin !== appOrigin.origin) {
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

  if (destination.origin === appOrigin.origin) {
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
