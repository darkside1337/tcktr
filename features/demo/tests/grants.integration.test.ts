import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createIntegrationRun } from "@/tests/support/integration-run";
import { requiredEnv } from "@/tests/support/env";

const directDatabaseUrl = requiredEnv("DIRECT_DATABASE_URL");
const run = createIntegrationRun("demo-grants");

const NEW_FUNCTIONS = [
  "private.current_user_can_read()",
  "private.current_user_is_real()",
  "private.demo_begin_purge(uuid)",
  "private.demo_claim_slot(text,text)",
  "private.demo_complete_purge(uuid)",
  "private.demo_current_identity()",
  "private.demo_finish_storage_reconciliation(uuid)",
  "private.demo_list_due_assignments(integer)",
  "private.demo_purge_domain(uuid)",
  "private.demo_purge_preflight(uuid)",
  "private.demo_reap_stale_provisioning(integer)",
  "private.demo_register_persona_identity(uuid,text,uuid)",
  "private.demo_resolve_assignment(text,boolean)",
  "private.demo_retire_assignment(text)",
  "private.demo_seed_activate(uuid,uuid,uuid,uuid)",
  "private.enforce_demo_attachment_upload()",
  "private.enforce_demo_invitation_scope()",
  "private.enforce_demo_membership_scope()",
  "private.enforce_demo_profile_avatar()",
  "private.is_demo_organization(uuid)",
  "private.membership_scope_visible(uuid,uuid)",
  "private.my_accessible_profile_ids()",
  "private.my_real_admin_or_owner_org_ids()",
];
const INTERNAL_IDENTITY_FUNCTIONS = [
  "private.demo_identity_status(uuid)",
  "private.demo_persona_marker_valid(uuid,uuid,text)",
  "private.demo_provisioning_pair_ok(uuid,uuid)",
  "private.is_demo_user(uuid)",
  "private.user_org_scope_ok(uuid,uuid)",
];

let postgres: pg.Client;

async function expectSqlState(
  role: string,
  statement: string,
  params: unknown[] = [],
): Promise<string | undefined> {
  try {
    await postgres.query("begin");
    await postgres.query(`set local role ${role}`);
    await postgres.query(statement, params);
    await postgres.query("rollback");
    return undefined;
  } catch (error) {
    await postgres.query("rollback");
    return (error as { code?: string }).code;
  }
}

beforeAll(async () => {
  postgres = new pg.Client({ connectionString: directDatabaseUrl });
  await postgres.connect();
});

afterAll(async () => {
  await run.cleanup();
  await postgres?.end();
});

describe("showcase private schema protection", () => {
  it("creates both private registry tables with RLS, FORCE RLS and no policies", async () => {
    const tables = await postgres.query<{
      relname: string;
      relrowsecurity: boolean;
      relforcerowsecurity: boolean;
      owner: string;
    }>(
      `select c.relname, c.relrowsecurity, c.relforcerowsecurity,
              c.relowner::regrole::text as owner
         from pg_class c
         join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'private'
          and c.relname in ('demo_assignments', 'demo_issuance')
        order by 1`,
    );
    expect(tables.rows).toEqual([
      {
        relname: "demo_assignments",
        relrowsecurity: true,
        relforcerowsecurity: true,
        owner: "postgres",
      },
      {
        relname: "demo_issuance",
        relrowsecurity: true,
        relforcerowsecurity: true,
        owner: "postgres",
      },
    ]);

    const policies = await postgres.query(
      `select 1 from pg_policies
        where schemaname = 'private'
          and tablename in ('demo_assignments', 'demo_issuance')`,
    );
    expect(policies.rowCount).toBe(0);
  });

  it("grants no direct table privilege to any API or app role", async () => {
    for (const table of ["private.demo_assignments", "private.demo_issuance"]) {
      for (const role of [
        "anon",
        "authenticated",
        "service_role",
        "tcktr_app",
        "tcktr_login",
      ]) {
        const result = await postgres.query<{ allowed: boolean }>(
          "select has_table_privilege($1, $2, 'select,insert,update,delete') as allowed",
          [role, table],
        );
        expect(result.rows[0]?.allowed, `${role} on ${table}`).toBe(false);
      }
    }
  });

  it("grants EXECUTE on every new definer only to tcktr_app", async () => {
    for (const signature of NEW_FUNCTIONS) {
      for (const role of ["anon", "authenticated", "service_role"]) {
        const result = await postgres.query<{ allowed: boolean }>(
          "select has_function_privilege($1, $2, 'execute') as allowed",
          [role, signature],
        );
        expect(result.rows[0]?.allowed, `${role} on ${signature}`).toBe(false);
      }
      const app = await postgres.query<{ allowed: boolean }>(
        "select has_function_privilege('tcktr_app', $1, 'execute') as allowed",
        [signature],
      );
      expect(app.rows[0]?.allowed, `tcktr_app on ${signature}`).toBe(true);

      const definer = await postgres.query<{
        security_definer: boolean;
        owner: string;
        config: string[] | null;
      }>(
        `select p.prosecdef as security_definer,
                p.proowner::regrole::text as owner,
                p.proconfig as config
           from pg_proc p
          where p.oid = $1::regprocedure`,
        [signature],
      );
      expect(definer.rows[0]?.security_definer, signature).toBe(true);
      expect(definer.rows[0]?.owner, signature).toBe("postgres");
      expect(
        definer.rows[0]?.config?.some((entry) =>
          /search_path=(""|'')?$/.test(entry.replace(/\s+/g, "")),
        ),
        signature,
      ).toBe(true);
    }
  });

  it("keeps internal identity classification helpers ungranted to app and API roles", async () => {
    for (const signature of INTERNAL_IDENTITY_FUNCTIONS) {
      for (const role of [
        "anon",
        "authenticated",
        "service_role",
        "tcktr_app",
        "tcktr_login",
      ]) {
        const result = await postgres.query<{ allowed: boolean }>(
          "select has_function_privilege($1, $2, 'execute') as allowed",
          [role, signature],
        );
        expect(result.rows[0]?.allowed, `${role} on ${signature}`).toBe(false);
      }
    }
  });

  it("denies authenticated and anon direct table reads and definer calls", async () => {
    for (const role of ["authenticated", "anon"]) {
      expect(
        await expectSqlState(role, "select * from private.demo_assignments"),
      ).toBe("42501");
      expect(
        await expectSqlState(role, "select * from private.demo_issuance"),
      ).toBe("42501");
      expect(
        await expectSqlState(
          role,
          "select * from private.demo_claim_slot($1, $2)",
          ["a".repeat(64), "b".repeat(64)],
        ),
      ).toBe("42501");
    }
  });

  it("denies tcktr_app direct table access while allowing definer EXECUTE", async () => {
    expect(
      await expectSqlState(
        "tcktr_app",
        "select * from private.demo_assignments",
      ),
    ).toBe("42501");
    expect(
      await expectSqlState("tcktr_app", "select * from private.demo_issuance"),
    ).toBe("42501");
  });
});
