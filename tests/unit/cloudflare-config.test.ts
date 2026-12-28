import { afterEach, describe, expect, it } from "vitest";

import rawConfig from "@/cloudflare.config";

type Binding = {
  type?: string;
  value?: string;
  id?: string;
};
type WorkerShape = {
  name: string;
  compatibilityDate: string;
  compatibilityFlags: string[];
  workersDev?: boolean;
  placement?: { mode?: string; region?: string };
  triggers?: Array<{ type?: string; schedule?: string }>;
  env: Record<string, Binding>;
};
type ConfigShape = { worker: WorkerShape };
type ConfigFactory = (context: {
  mode?: string;
  isPreview: boolean;
}) => ConfigShape;

const configFor = rawConfig as unknown as ConfigFactory;

const originalEnv = { ...process.env };

afterEach(() => {
  for (const key of Object.keys(process.env)) {
    if (!(key in originalEnv)) delete process.env[key];
  }
  Object.assign(process.env, originalEnv);
});

describe("cloudflare.config.ts", () => {
  it("configures the normal production Worker with the hosted origin and Hyperdrive", () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_example";
    process.env.NEXT_PUBLIC_APP_URL = "https://tcktr.darkside1337.workers.dev";
    process.env.DEMO_SIGN_IN_URL = "";
    const worker = configFor({ mode: "production", isPreview: false }).worker;

    expect(worker.name).toBe("tcktr");
    expect(worker.compatibilityDate).toBe("2026-12-28");
    expect(worker.compatibilityFlags).toEqual(["nodejs_compat"]);
    expect(worker.workersDev).toBe(true);
    expect(worker.placement).toEqual({
      mode: "targeted",
      region: "aws:eu-central-1",
    });
    expect(worker.triggers).toEqual([
      { type: "scheduled", schedule: "0 3 * * *" },
    ]);
    expect(worker.env.HYPERDRIVE).toEqual({
      type: "hyperdrive",
      id: "9ef4823a21fc43fd90849ad9d52ad133",
    });
    expect(worker.env.DEMO_ENABLED?.value).toBe("0");
    expect(worker.env.DEMO_UPLOADS_ENABLED?.value).toBe("0");
    expect(worker.env.I18N_ARABIC_ENABLED?.value).toBe("0");
    expect(worker.env.NEXT_PUBLIC_SUPABASE_URL?.value).toBe(
      "https://example.supabase.co",
    );
    expect(worker.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.value).toBe(
      "sb_publishable_example",
    );
    expect(worker.env.NEXT_PUBLIC_APP_URL?.value).toBe(
      "https://tcktr.darkside1337.workers.dev",
    );
    expect(worker.env.CRON_SECRET).toEqual({ type: "secret" });
    expect(worker.env.SUPABASE_SECRET_KEY).toEqual({ type: "secret" });
  });

  it("configures a separate demo Worker with both cron triggers", () => {
    process.env.CLOUDFLARE_DEMO_HYPERDRIVE_ID = "demo-hyperdrive-id";
    process.env.NEXT_PUBLIC_APP_URL =
      "https://tcktr-demo.darkside1337.workers.dev";
    process.env.DEMO_SIGN_IN_URL =
      "https://tcktr.darkside1337.workers.dev/login";
    const worker = configFor({ mode: "demo", isPreview: false }).worker;

    expect(worker.name).toBe("tcktr-demo");
    expect(worker.env.HYPERDRIVE).toEqual({
      type: "hyperdrive",
      id: "demo-hyperdrive-id",
    });
    expect(worker.triggers).toEqual([
      { type: "scheduled", schedule: "0 3 * * *" },
      { type: "scheduled", schedule: "*/10 * * * *" },
    ]);
    expect(worker.env.DEMO_ENABLED?.value).toBe("1");
    expect(worker.env.DEMO_UPLOADS_ENABLED?.value).toBe("0");
    expect(worker.env.DEMO_SIGN_IN_URL?.value).toBe(
      "https://tcktr.darkside1337.workers.dev/login",
    );
    expect(worker.env.I18N_ARABIC_ENABLED?.value).toBe("0");
  });

  it("allows Arabic only outside demo/production and keeps the demo placeholder explicit", () => {
    delete process.env.CLOUDFLARE_DEMO_HYPERDRIVE_ID;
    const preview = configFor({ mode: "preview", isPreview: false }).worker;
    expect(preview.name).toBe("tcktr");
    expect(preview.env.I18N_ARABIC_ENABLED?.value).toBe("1");

    const demo = configFor({ mode: "demo", isPreview: false }).worker;
    expect(demo.env.HYPERDRIVE).toEqual({
      type: "hyperdrive",
      id: "tcktr-demo-hyperdrive-unprovisioned",
    });
  });
});
