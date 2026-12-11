import { defineConfig } from "drizzle-kit";

// Drizzle owns the schema. `drizzle/migrations` is the single source of truth:
// `drizzle-kit generate` authors it and `drizzle-kit migrate` applies it.
// The Supabase CLI only manages the local stack; `supabase/migrations` stays
// empty so no second SQL runner can apply schema.
const localDirectUrl =
  "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

export default defineConfig({
  dialect: "postgresql",
  schema: "./drizzle/schema.ts",
  out: "./drizzle/migrations",
  dbCredentials: {
    url: process.env.DIRECT_DATABASE_URL ?? localDirectUrl,
  },
});
