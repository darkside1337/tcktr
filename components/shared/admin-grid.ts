import type { CSSProperties } from "react";

export const ADMIN_GRID = {
  gridTemplateColumns: "var(--admin-grid)",
} as CSSProperties;

// DESIGN §Admin tables: the six-column grid is set per table, never assumed.
export const ADMIN_GRID_VARIABLE = {
  "--admin-grid": "minmax(0, 1fr) 148px 132px 112px 128px 56px",
} as CSSProperties;
