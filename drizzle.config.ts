import { defineConfig } from "drizzle-kit";

import { LOCAL_DIRECT_URL } from "./scripts/db/local-direct-url.mts";

// Drizzle owns the schema. `drizzle/migrations` is the single source of truth:
// `drizzle-kit generate` authors it and `drizzle-kit migrate` applies it.
// The Supabase CLI only manages the local stack; `supabase/migrations` stays
// empty so no second SQL runner can apply schema.
export default defineConfig({
  dialect: "postgresql",
  schema: "./drizzle/schema.ts",
  out: "./drizzle/migrations",
  dbCredentials: {
    url: process.env.DIRECT_DATABASE_URL ?? LOCAL_DIRECT_URL,
  },
});
