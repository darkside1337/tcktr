import { bindings, defineConfig, defineWorker, triggers } from "cf/config";

// Phase 3 created this cache-disabled, verify-full Hyperdrive configuration
// against the normal hosted Supabase Direct endpoint. The demo project and its
// Hyperdrive are provisioned in Phase 6; until then only the demo placeholder
// is used when evaluating demo builds.
const NORMAL_HYPERDRIVE_ID = "9ef4823a21fc43fd90849ad9d52ad133";
const DEMO_HYPERDRIVE_ID_PLACEHOLDER = "tcktr-demo-hyperdrive-unprovisioned";
const SUPABASE_ORIGIN_REGION = "aws:eu-central-1";

export default defineConfig(({ mode }) => {
  const isDemo = mode === "demo";
  const isProduction = mode === "production";
  const hyperdriveId = isDemo
    ? (process.env.CLOUDFLARE_DEMO_HYPERDRIVE_ID ??
      DEMO_HYPERDRIVE_ID_PLACEHOLDER)
    : NORMAL_HYPERDRIVE_ID;

  return {
    worker: defineWorker({
      name: isDemo ? "tcktr-demo" : "tcktr",
      entrypoint: "./worker/index.ts",
      compatibilityDate: "2026-12-28",
      compatibilityFlags: ["nodejs_compat"],
      workersDev: true,
      assets: {
        htmlHandling: "none",
        notFoundHandling: "none",
        runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
      },
      triggers: [
        triggers.scheduled({ schedule: "0 3 * * *" }),
        ...(isDemo ? [triggers.scheduled({ schedule: "*/10 * * * *" })] : []),
      ],
      // The normal hosted Supabase project is in eu-central-1 (AWS). Re-check
      // the demo project's region in Phase 6 if it differs.
      placement: {
        mode: "targeted",
        region: SUPABASE_ORIGIN_REGION,
      },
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
        HYPERDRIVE: bindings.hyperdrive({ id: hyperdriveId }),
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
