import { defineConfig } from "react-doctor/api";

export default defineConfig({
  ignore: {
    files: [
      ".next/**",
      ".next-prod/**",
      ".next-rtl/**",
      ".test-runs/**",
      "playwright-report/**",
      "test-results/**",
      "test-reports/**",
      "coverage/**",
      "dist/**",
    ],
    overrides: [
      // Public locale preference action: allowlisted locale, Arabic flag check,
      // HttpOnly cookie, and no redirect.
      {
        files: ["lib/i18n/actions.ts"],
        rules: ["react-doctor/server-auth-actions"],
      },
      // Cleanup exists for the realtime subscription at the end of the effect;
      // flushSync is deliberate for repeated live-region announcements.
      {
        files: ["features/notifications/components/use-notifications.ts"],
        rules: [
          "react-doctor/effect-needs-cleanup",
          "react-doctor/no-flush-sync",
        ],
      },
      // Explicit ARIA table/row roles are the documented P-17 UI/FLOWS contract
      // and are pinned by tests.
      {
        files: [
          "features/audit/components/audit-log-table.tsx",
          "features/audit/components/audit-row.tsx",
        ],
        rules: [
          "react-doctor/no-redundant-roles",
          "react-doctor/no-interactive-element-to-noninteractive-role",
        ],
      },
      // next goes through resolveNextPath, the invite return cookie is
      // schema-validated, and frame headers are set globally.
      {
        files: ["app/auth/callback/route.ts"],
        rules: [
          "react-doctor/url-prefilled-privileged-action",
          "react-doctor/clickjacking-redirect-risk",
        ],
      },
      // Base UI Button render={<a />} supplies children, and the fragment
      // target ids are generated from SECTIONS.
      {
        files: ["app/design-system/_components/screens.tsx"],
        rules: [
          "react-doctor/anchor-has-content",
          "react-doctor/anchor-target-exists",
        ],
      },
      // Intentional hash-anchor interception; modified/middle clicks and the
      // href fallback remain.
      {
        files: ["app/design-system/_components/section-nav.tsx"],
        rules: ["react-doctor/no-prevent-default"],
      },
      // Wrapper only delegates close-on-click; children are real
      // keyboard-accessible controls.
      {
        files: ["components/shared/row-menu.tsx"],
        rules: [
          "react-doctor/click-events-have-key-events",
          "react-doctor/no-static-element-interactions",
        ],
      },
      // Bounded deadline/meter/ordered background work or the 3-persona
      // fail-fast sequence; parallelizing breaks semantics. auth-users.ts is
      // accepted as sequential.
      {
        files: [
          "features/attachments/maintenance.ts",
          "features/attachments/mutations.ts",
          "features/demo/server/auth-users.ts",
          "features/demo/server/purge.ts",
          "features/demo/server/service.ts",
        ],
        rules: ["react-doctor/async-await-in-loop"],
      },
      // One transaction connection; revision/count ordering is intentional and
      // cannot overlap.
      {
        files: ["features/dashboard/queries.ts"],
        rules: [
          "react-doctor/async-parallel",
          "react-doctor/server-sequential-independent-await",
        ],
      },
      // Await runs after validation early returns and is required for every
      // later branch.
      {
        files: ["features/conversations/actions.ts"],
        rules: ["react-doctor/async-defer-await"],
      },
      // One-shot action-sent cleanup and mount-time draft restore, not derived
      // prop state.
      {
        files: ["features/conversations/components/reply-composer-live.tsx"],
        rules: ["react-doctor/no-adjust-state-on-prop-change"],
      },
      // Intentional announcement/focus and live-region transition handling;
      // server values stay authoritative.
      {
        files: [
          "features/conversations/components/use-ticket-status-action.ts",
        ],
        rules: [
          "react-doctor/no-adjust-state-on-prop-change",
          "react-doctor/no-derived-state",
          "react-doctor/no-derived-state-effect",
        ],
      },
      // Guarded optimistic radio state needed for pending/conflict/Escape
      // behavior.
      {
        files: ["features/conversations/components/use-ticket-select-live.ts"],
        rules: [
          "react-doctor/no-derived-state",
          "react-doctor/no-derived-state-effect",
        ],
      },
      // One-shot cleanup of uploads, draft and focus after send.
      {
        files: ["features/tickets/components/request-composer-live.tsx"],
        rules: ["react-doctor/no-adjust-state-on-prop-change"],
      },
      // Stateless regex split of immutable text; no reorder or stateful
      // children.
      {
        files: ["lib/i18n/bidi.tsx"],
        rules: ["react-doctor/no-array-index-as-key"],
      },
      // Root layout is force-dynamic; build and hydration tests cover behavior.
      {
        files: ["app/layout.tsx"],
        rules: ["react-doctor/nextjs-no-use-search-params-without-suspense"],
      },
      // Test fixture only; all product Sheet call sites include SheetTitle.
      {
        files: ["tests/unit/sheet-direction.test.tsx"],
        rules: ["react-doctor/shadcn-dialog-content-requires-title"],
      },
    ],
  },
});
