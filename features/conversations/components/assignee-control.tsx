import type { ChangeEvent, FocusEvent, KeyboardEvent } from "react";
import { useTranslations } from "next-intl";
import { InlineNotice } from "@/components/shared/inline-notice";
import { canChangeAssignee } from "@/lib/permissions/matrix";
import type { StaffRole } from "@/lib/permissions/roles";
import {
  ASSIGNEE_UNASSIGNED,
  type AssigneeOption,
  type AssignmentNotice,
} from "@/features/tickets/schemas";
import { DetailChoice, DetailChoiceGroup } from "./detail-choice";
import { personLabel } from "./person-label";

// P-10's assignee radiogroup. It is the pure half: tiles, the agent hold, the
// notices and the polite status, with no hooks, no state and no server
// action. AssigneeControlLive supplies the controlled value and the
// submission rules.
const NOTICE_LINK =
  "font-medium text-foreground underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

type Choice = { value: string; label: string; disabled?: boolean };

export type AssigneeControlProps = {
  idPrefix: string;
  value: string;
  currentAssignee: AssigneeOption | null;
  assignableStaff: AssigneeOption[];
  staffListFailed?: boolean;
  currentUserId: string;
  role: StaffRole;
  pending?: boolean;
  error?: AssignmentNotice | null;
  reviewHref: string;
  signInHref: string;
  announcement?: string;
  onChange?: (event: ChangeEvent<HTMLInputElement>) => void;
  onBlur?: (event: FocusEvent<HTMLInputElement>) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
};

// The eligible list is the active staff the page already loaded. An assignee
// who is not on it can only stay as a disabled checked tile, and a failed
// list keeps the current value rather than calling the person ineligible.
function choicesFor({
  role,
  currentUserId,
  currentAssignee,
  assignableStaff,
  staffListFailed,
  canAssign,
  unassignedLabel,
  deletedLabel,
}: {
  role: StaffRole;
  currentUserId: string;
  currentAssignee: AssigneeOption | null;
  assignableStaff: AssigneeOption[];
  staffListFailed: boolean;
  canAssign: boolean;
  unassignedLabel: string;
  deletedLabel: string;
}): Choice[] {
  const nameOf = (member: AssigneeOption) => personLabel(member, deletedLabel);
  const unassigned: Choice = {
    value: ASSIGNEE_UNASSIGNED,
    label: unassignedLabel,
  };
  const currentChoice: Choice | null = currentAssignee
    ? { value: currentAssignee.userId, label: nameOf(currentAssignee) }
    : null;

  if (staffListFailed || !canAssign) {
    return currentChoice ? [currentChoice] : [unassigned];
  }

  if (role === "agent") {
    const self = assignableStaff.find(
      (member) => member.userId === currentUserId,
    );
    const selfName =
      (self ? nameOf(self) : null) ??
      (currentAssignee?.userId === currentUserId
        ? nameOf(currentAssignee)
        : null);

    return selfName
      ? [unassigned, { value: currentUserId, label: selfName }]
      : [unassigned];
  }

  const ineligibleCurrent =
    currentAssignee &&
    !assignableStaff.some((member) => member.userId === currentAssignee.userId)
      ? [
          {
            value: currentAssignee.userId,
            label: nameOf(currentAssignee),
            disabled: true,
          },
        ]
      : [];

  return [
    unassigned,
    ...assignableStaff.map((member) => ({
      value: member.userId,
      label: nameOf(member),
    })),
    ...ineligibleCurrent,
  ];
}

export function AssigneeControl({
  idPrefix,
  value,
  currentAssignee,
  assignableStaff,
  staffListFailed = false,
  currentUserId,
  role,
  pending = false,
  error = null,
  reviewHref,
  signInHref,
  announcement = "",
  onChange,
  onBlur,
  onKeyDown,
}: AssigneeControlProps) {
  const t = useTranslations();
  const labelId = `${idPrefix}-assignee-label`;

  // The agent self-only rule lives in the capability matrix; asking it with no
  // target tells us whether this ticket is theirs to change at all.
  const canAssign = canChangeAssignee({
    actor: { userId: currentUserId, role, status: "active" },
    currentAssigneeUserId: currentAssignee?.userId ?? null,
    targetAssigneeUserId: null,
  });
  const showReason = !canAssign && currentAssignee !== null;
  const conflict = error?.action === "review-latest";
  const held = staffListFailed || !canAssign || conflict;
  const reasonId = `${idPrefix}-assignee-reason`;
  const choices = choicesFor({
    role,
    currentUserId,
    currentAssignee,
    assignableStaff,
    staffListFailed,
    canAssign,
    unassignedLabel: t("Common.assignee.unassigned"),
    deletedLabel: t("Common.deletedUser"),
  });

  return (
    <div data-assignee-control>
      <DetailChoiceGroup
        field="assigneeUserId"
        labelledBy={labelId}
        describedBy={showReason ? reasonId : undefined}
        pending={pending}
      >
        {choices.map((choice) => (
          <DetailChoice
            key={choice.value}
            name="assigneeUserId"
            value={choice.value}
            label={choice.label}
            checked={choice.value === value}
            disabled={held || choice.disabled}
            describedBy={showReason ? reasonId : undefined}
            onChange={onChange}
            onBlur={onBlur}
            onKeyDown={onKeyDown}
          />
        ))}
      </DetailChoiceGroup>

      {showReason ? (
        <p
          id={reasonId}
          className="mt-1 text-[13px] leading-5 text-muted-foreground"
        >
          {t("Conversations.staff.controls.agentReason")}
        </p>
      ) : null}

      {staffListFailed ? (
        <div className="mt-2">
          <InlineNotice
            title={t("Conversations.staff.controls.staffListFailedTitle")}
          >
            {t("Conversations.staff.controls.staffListFailedBody")}{" "}
            <a href={reviewHref} className={NOTICE_LINK}>
              {t("Common.actions.tryAgain")}
            </a>
          </InlineNotice>
        </div>
      ) : null}

      {error ? (
        <div className="mt-2">
          <InlineNotice title={error.title}>
            {error.body ? `${error.body} ` : null}
            {error.action === "review-latest" ? (
              <a data-assignee-review href={reviewHref} className={NOTICE_LINK}>
                {t("Conversations.composer.reviewLatest")}
              </a>
            ) : null}
            {error.action === "sign-in" ? (
              <a href={signInHref} className={NOTICE_LINK}>
                {t("Common.actions.signIn")}
              </a>
            ) : null}
          </InlineNotice>
        </div>
      ) : null}

      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}
