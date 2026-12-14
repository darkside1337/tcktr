import type { ChangeEvent, FocusEvent, KeyboardEvent } from "react";
import { ChevronDown } from "lucide-react";
import { InlineNotice } from "../../../components/shared/inline-notice";
import { canChangeAssignee } from "../../../lib/permissions/matrix";
import type { StaffRole } from "../../../lib/permissions/roles";
import {
  ASSIGNEE_UNASSIGNED,
  type AssigneeOption,
  type AssignmentNotice,
} from "../../tickets/schemas";

// P-10's assignee select. It is the pure half: options, the agent hold, the
// notices and the polite status, with no hooks, no state and no server action.
// AssigneeControlLive supplies the controlled value and the submission rules.
const CONTROL =
  "h-9 w-full min-w-0 appearance-none rounded-md border border-control bg-card px-2 pr-8 text-[13px] leading-5 font-medium text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:text-disabled [@media(pointer:coarse)]:h-11";

const NOTICE_LINK =
  "font-medium text-foreground underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

const AGENT_REASON =
  "Only owners and admins can reassign another teammate's ticket.";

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
  onChange?: (event: ChangeEvent<HTMLSelectElement>) => void;
  onBlur?: (event: FocusEvent<HTMLSelectElement>) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLSelectElement>) => void;
};

// The eligible list is the active staff the page already loaded. An assignee
// who is not on it can only stay as a disabled selected option, and a failed
// list keeps the current value rather than calling the person ineligible.
function choicesFor({
  role,
  currentUserId,
  currentAssignee,
  assignableStaff,
  staffListFailed,
  canAssign,
}: {
  role: StaffRole;
  currentUserId: string;
  currentAssignee: AssigneeOption | null;
  assignableStaff: AssigneeOption[];
  staffListFailed: boolean;
  canAssign: boolean;
}): Choice[] {
  const unassigned: Choice = {
    value: ASSIGNEE_UNASSIGNED,
    label: "Unassigned",
  };
  const currentChoice: Choice | null = currentAssignee
    ? { value: currentAssignee.userId, label: currentAssignee.displayName }
    : null;

  if (staffListFailed || !canAssign) {
    return currentChoice ? [currentChoice] : [unassigned];
  }

  if (role === "agent") {
    const self = assignableStaff.find(
      (member) => member.userId === currentUserId,
    );
    const selfName =
      self?.displayName ??
      (currentAssignee?.userId === currentUserId
        ? currentAssignee.displayName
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
            label: currentAssignee.displayName,
            disabled: true,
          },
        ]
      : [];

  return [
    unassigned,
    ...assignableStaff.map((member) => ({
      value: member.userId,
      label: member.displayName,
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
  const choices = choicesFor({
    role,
    currentUserId,
    currentAssignee,
    assignableStaff,
    staffListFailed,
    canAssign,
  });

  return (
    <div data-assignee-control>
      <div className="relative flex w-full items-center">
        <select
          name="assigneeUserId"
          aria-labelledby={labelId}
          aria-describedby={
            showReason ? `${idPrefix}-assignee-reason` : undefined
          }
          aria-busy={pending || undefined}
          disabled={held || undefined}
          value={value}
          onChange={onChange}
          onBlur={onBlur}
          onKeyDown={onKeyDown}
          className={CONTROL}
        >
          {choices.map((choice) => (
            <option
              key={choice.value}
              value={choice.value}
              disabled={choice.disabled || undefined}
            >
              {choice.label}
            </option>
          ))}
        </select>
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute right-3 size-3 text-muted-foreground"
        />
      </div>

      {showReason ? (
        <p
          id={`${idPrefix}-assignee-reason`}
          className="mt-1 text-[13px] leading-5 text-muted-foreground"
        >
          {AGENT_REASON}
        </p>
      ) : null}

      {staffListFailed ? (
        <div className="mt-2">
          <InlineNotice title="The staff list could not be loaded">
            Nothing has changed. Try again.{" "}
            <a href={reviewHref} className={NOTICE_LINK}>
              Try again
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
                Review the latest
              </a>
            ) : null}
            {error.action === "sign-in" ? (
              <a href={signInHref} className={NOTICE_LINK}>
                Sign in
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
