import nextVitals from "eslint-config-next/core-web-vitals";
import i18next from "eslint-plugin-i18next";

// Slice-1 directories only (D6: app/design-system stays excluded). Broader
// globs avoid extglob/character-class collisions with route groups like
// (auth) and dynamic segments like [token].
const sliceOneFiles = [
  "app/layout.tsx",
  "app/error.tsx",
  "app/not-found.tsx",
  "app/p21-title.tsx",
  "app/**/login/**/*.{ts,tsx}",
  "app/invite/**/*.{ts,tsx}",
  "features/auth/components/**/*.{ts,tsx}",
  "features/invitations/components/accept-invitation.tsx",
  "features/invitations/components/invite-acceptance-copy.ts",
  "features/notifications/components/notification-bell.tsx",
  "features/notifications/components/notification-panel.tsx",
  "features/notifications/components/notification-item.tsx",
  "components/shared/account-line.tsx",
  "components/shared/auth-card.tsx",
  "components/shared/auth-shell.tsx",
  "components/shared/google-button.tsx",
  "components/shared/inline-notice.tsx",
  "components/shared/invite-details.tsx",
  "components/shared/state-surface.tsx",
];

// Slice 2: organisations screens plus the shared chrome and vocabulary they
// are the first to render. Broader globs keep bracket segments matchable.
const sliceTwoFiles = [
  "app/organisations/**/*.{ts,tsx}",
  "app/o/**/settings/**/*.{ts,tsx}",
  "app/o/**/layout.tsx",
  "features/organizations/components/**/*.{ts,tsx}",
  "components/shared/app-header.tsx",
  "components/shared/sidebar-nav.tsx",
  "components/shared/header-actions.tsx",
  "components/shared/customer-header.tsx",
  "components/shared/customer-requests-link.tsx",
  "components/ui/sheet.tsx",
];

// Slice 3: the attachment field, rows, notices and upload hook.
const sliceThreeFiles = ["features/attachments/components/**/*.{ts,tsx}"];

// Slice 4: customer request surfaces plus the shared list controls and reply
// pieces they are the first to render. Staff queue/thread files are excluded;
// slice 7 owns them.
const sliceFourFiles = [
  "features/tickets/components/request-*.{ts,tsx}",
  "features/tickets/components/back-to-requests.tsx",
  "features/tickets/components/create-ticket-form.tsx",
  "features/tickets/components/customer-thread.tsx",
  "features/tickets/components/joined-notice.tsx",
  "features/tickets/components/resolved-warning.tsx",
  "features/tickets/components/ticket-head.tsx",
  "features/tickets/components/queue-pagination.tsx",
  "features/tickets/components/search-field.tsx",
  "features/tickets/components/filter-select.tsx",
  "features/conversations/components/message-entry.tsx",
  "features/conversations/components/reply-composer.tsx",
  "features/conversations/components/reply-composer-live.tsx",
  "features/conversations/components/reply-composer-saved.tsx",
  "features/conversations/components/use-thread-pagination.ts",
];

// Slice 5: the whole notification client surface, including the title, live
// announcement and refresh state the bell owns.
const sliceFiveFiles = ["features/notifications/components/**/*.{ts,tsx}"];

// Slice 6: the account screens and their sections, including the live profile,
// theme and deletion islands.
const sliceSixFiles = [
  "app/account/**/*.{ts,tsx}",
  "features/account/components/**/*.{ts,tsx}",
];

// Slice 7: the staff queue and ticket surfaces, the conversation thread and
// its assignee/status/priority controls. Shared chrome they render
// (PageHeader, RowMenu, QuietAction) takes its copy as props and is unchanged,
// so it is not listed here.
const sliceSevenFiles = [
  "app/o/**/tickets/**/*.{ts,tsx}",
  "features/tickets/components/queue-*.{ts,tsx}",
  "features/conversations/components/staff-*.{ts,tsx}",
  "features/conversations/components/ticket-details*.{ts,tsx}",
  "features/conversations/components/assignee-control*.{ts,tsx}",
  "features/conversations/components/status-control*.{ts,tsx}",
  "features/conversations/components/priority-control*.{ts,tsx}",
  "features/conversations/components/back-to-queue.tsx",
  "features/conversations/components/ticket-mutation-notice.tsx",
  "features/conversations/components/status-action-live.tsx",
];

// Slice 8: the dashboard landing page and its count, queue, freshness and
// state components. `app/o/*/page.tsx` is the dashboard root only; deeper
// pages are owned by their own slices' scopes.
const sliceEightFiles = [
  "app/o/*/page.tsx",
  "features/dashboard/components/**/*.{ts,tsx}",
];

// Slice 9: the members and invitations admin screens, their feature surfaces
// and the shared copy field the one-time invitation link is the first to use.
const sliceNineFiles = [
  "app/o/**/members/**/*.{ts,tsx}",
  "app/o/**/invitations/**/*.{ts,tsx}",
  "features/members/components/**/*.{ts,tsx}",
  "features/invitations/components/invitation-*.{ts,tsx}",
  "features/invitations/components/invitations-*.{ts,tsx}",
  "features/invitations/components/resend-invitation-button.tsx",
  "features/invitations/components/revoke-invitation-*.tsx",
  "components/shared/copy-field.tsx",
  "components/shared/row-menu.tsx",
];

// Slice 10: the audit log page and every audit view, including the ticket
// event line the customer and staff threads render.
const sliceTenFiles = [
  "app/o/**/audit/**/*.{ts,tsx}",
  "features/audit/components/**/*.{ts,tsx}",
];

const config = [
  {
    ignores: [
      ".next/**",
      ".next-prod/**",
      ".next-rtl/**",
      "node_modules/**",
      "coverage/**",
      "drizzle/migrations/**",
      "supabase/**",
      "next-env.d.ts",
      "playwright-report/**",
      "test-results/**",
      "test-reports/**",
      ".test-runs/**",
    ],
  },
  ...nextVitals,
  {
    // Replaces the source-scan assertion that used to live in
    // features/organizations/tests/actions.test.ts ("never calls
    // revalidateTag"): the single-argument revalidateTag is deprecated and
    // does nothing without tagged data (PORTING §5).
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "CallExpression[callee.name='revalidateTag']",
          message:
            "Do not call revalidateTag; use revalidatePath for the affected paths.",
        },
      ],
      // The syntax rule cannot see aliased imports or cache.revalidateTag.
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "next/cache",
              importNames: ["revalidateTag"],
              message:
                "Do not import revalidateTag; use revalidatePath for the affected paths.",
            },
          ],
        },
      ],
    },
  },
  {
    // Evaluated in slice 1: eslint-plugin-i18next is flat-config compatible
    // and, in jsx-only mode, checks JSX text plus the attributes below.
    files: [
      ...sliceOneFiles,
      ...sliceTwoFiles,
      ...sliceThreeFiles,
      ...sliceFourFiles,
      ...sliceFiveFiles,
      ...sliceSixFiles,
      ...sliceSevenFiles,
      ...sliceEightFiles,
      ...sliceNineFiles,
      ...sliceTenFiles,
    ],
    plugins: { i18next },
    rules: {
      "i18next/no-literal-string": [
        "error",
        {
          mode: "jsx-only",
          "jsx-attributes": {
            include: ["title", "aria-label", "placeholder", "alt", "label"],
          },
          // t.rich's first argument is a message key, like t's.
          callees: { exclude: ["t", "t.rich"] },
          message: "User-facing copy must come from messages/en.json",
        },
      ],
    },
  },
];

export default config;
