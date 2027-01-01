// Browser-safe route base helpers shared by the real and demo workspaces.
export type WorkspaceMode = "real" | "demo";

export const REAL_WORKSPACE_BASE = "/o";
export const DEMO_WORKSPACE_BASE = "/demo/o";
export const DEMO_LOBBY_PATH = "/demo";

export function workspaceBasePath(mode: WorkspaceMode): string {
  return mode === "demo" ? DEMO_WORKSPACE_BASE : REAL_WORKSPACE_BASE;
}

export function workspacePath(
  mode: WorkspaceMode,
  organizationSlug: string,
  path = "",
): string {
  return `${workspaceBasePath(mode)}/${organizationSlug}${path}`;
}

export function workspaceRoutePattern(
  mode: WorkspaceMode,
  path: string,
): string {
  return mode === "demo"
    ? `${DEMO_WORKSPACE_BASE}${path}`
    : `${REAL_WORKSPACE_BASE}${path}`;
}

export function workspaceHomeHref(mode: WorkspaceMode): string {
  return mode === "demo" ? DEMO_LOBBY_PATH : "/";
}

export function workspaceApiBase(mode: WorkspaceMode): string {
  return mode === "demo" ? "/demo/api" : "/api";
}

export function demoLobbyStatePath(
  state: "busy" | "expired" | "paused",
): string {
  return `${DEMO_LOBBY_PATH}?demo=${state}`;
}

export function workspaceModeFromPathname(
  pathname: string | null | undefined,
): WorkspaceMode {
  return pathname === DEMO_LOBBY_PATH ||
    pathname?.startsWith(`${DEMO_LOBBY_PATH}/`)
    ? "demo"
    : "real";
}

// Rewrites a workspace-scoped href from its real prefix (/o/...) to the demo
// prefix (/demo/o/...) when running in the demo workspace. Non-workspace hrefs
// (auth, external, API) are returned unchanged.
export function scopeWorkspaceHref(mode: WorkspaceMode, href: string): string {
  if (mode === "real") return href;
  if (href === "/o" || href.startsWith("/o/")) {
    return `${DEMO_WORKSPACE_BASE}${href.slice(REAL_WORKSPACE_BASE.length)}`;
  }
  return href;
}
