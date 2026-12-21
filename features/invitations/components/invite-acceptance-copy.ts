import type { AcceptanceOutcomeCode } from "@/features/invitations/domain/invitation";
import type { MessageKey } from "@/lib/i18n/message-key";

// One owner per acceptance outcome's copy, shared by the invite page and the
// accept form so their titles and bodies cannot drift.
export const OUTCOME_TITLE_KEYS: Record<AcceptanceOutcomeCode, MessageKey> = {
  expired: "InviteAcceptance.outcomes.expired.title",
  revoked: "InviteAcceptance.outcomes.revoked.title",
  "already-accepted": "InviteAcceptance.outcomes.already-accepted.title",
  "role-conflict": "InviteAcceptance.outcomes.role-conflict.title",
  "assigned-tickets": "InviteAcceptance.outcomes.assigned-tickets.title",
};

export const OUTCOME_BODY_KEYS: Record<AcceptanceOutcomeCode, MessageKey> = {
  expired: "InviteAcceptance.outcomes.expired.body",
  revoked: "InviteAcceptance.outcomes.revoked.body",
  "already-accepted": "InviteAcceptance.outcomes.already-accepted.body",
  "role-conflict": "InviteAcceptance.outcomes.role-conflict.body",
  "assigned-tickets": "InviteAcceptance.outcomes.assigned-tickets.body",
};
