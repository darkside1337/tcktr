import { bindings, defineConfig, defineWorker, triggers } from "cf/config";

// Phase 2 is local-only: no Hyperdrive configuration has been provisioned and
// no account ID is committed. Phase 3 replaces this placeholder with the
// cache-disabled Hyperdrive configuration ID after creating it with `cf`.
const HYPERDRIVE_ID_PLACEHOLDER = "local-only-hyperdrive-unprovisioned";

export default defineConfig(({ mode }) => {
  const isDemo = mode === "demo";
  const isProduction = mode === "production";

  return {
    worker: defineWorker({
      name: isDemo ? "tcktr-demo" : "tcktr",
      entrypoint: "./worker/index.ts",
      compatibilityDate: "2026-12-27",
      compatibilityFlags: ["nodejs_compat"],
      assets: {
        htmlHandling: "none",
        notFoundHandling: "none",
        runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
      },
      triggers: [
        triggers.scheduled({ schedule: "0 3 * * *" }),
        ...(isDemo ? [triggers.scheduled({ schedule: "*/10 * * * *" })] : []),
      ],
      // Placement is intentionally unset until Phase 3 confirms the hosted
      // Supabase project region; scheduled() handlers ignore placement anyway.
      observability: {
        enabled: true,
        redactQueryString: true,
        logs: {
          enabled: true,
          headSamplingRate: 0.1,
          invocationLogs: false,
        },
        traces: {
          enabled: true,
          headSamplingRate: 0.05,
        },
        issues: {
          enabled: true,
        },
      },
      env: {
        ASSETS: bindings.assets(),
        HYPERDRIVE: bindings.hyperdrive({
          id: process.env.CLOUDFLARE_HYPERDRIVE_ID ?? HYPERDRIVE_ID_PLACEHOLDER,
        }),
        CRON_SECRET: bindings.secret(),
        SUPABASE_SECRET_KEY: bindings.secret(),
        DEMO_ENABLED: bindings.text(isDemo ? "1" : "0"),
        DEMO_UPLOADS_ENABLED: bindings.text("0"),
        DEMO_SIGN_IN_URL: bindings.text(process.env.DEMO_SIGN_IN_URL ?? ""),
        I18N_ARABIC_ENABLED: bindings.text(isDemo || isProduction ? "0" : "1"),
        NEXT_PUBLIC_SUPABASE_URL: bindings.text(
          process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
        ),
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: bindings.text(
          process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
        ),
        NEXT_PUBLIC_APP_URL: bindings.text(
          process.env.NEXT_PUBLIC_APP_URL ?? "",
        ),
      },
    }),
  };
});
