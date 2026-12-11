import { existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const E2E_EMAIL = /^e2e\+[a-z0-9._-]+@example\.test$/i;

export default async function globalTeardown() {
  if (existsSync(".env.test")) {
    process.loadEnvFile(".env.test");
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!supabaseUrl || !secretKey) {
    return;
  }

  const host = new URL(supabaseUrl).hostname;
  if (!["localhost", "127.0.0.1", "::1"].includes(host)) {
    console.warn("Refusing to delete e2e users outside the local stack");
    return;
  }

  const admin = createClient(supabaseUrl, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const ids: string[] = [];
  for (let page = 1; ; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({
      page,
      perPage: 200,
    });
    if (error || !data?.users.length) {
      break;
    }
    for (const user of data.users) {
      if (user.email && E2E_EMAIL.test(user.email)) {
        ids.push(user.id);
      }
    }
    if (data.users.length < 200) {
      break;
    }
  }

  for (const id of ids) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) {
      console.warn(`Could not delete e2e user ${id}: ${error.message}`);
    }
  }
}
