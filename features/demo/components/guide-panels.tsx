import type { ReactNode } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";

import { DoneStep } from "@/components/showcase/done-step";
import { EvidenceRow } from "@/components/showcase/evidence-row";
import { RevealCard } from "@/components/showcase/reveal-card";
import { TourGuide } from "@/components/showcase/tour-guide";
import { DEMO_MISSION_TICKET } from "@/features/demo/domain";
import { LtrIsolateTicketKeys } from "@/lib/i18n/bidi";
import {
  workspacePath,
  type WorkspaceMode,
} from "@/lib/routing/workspace-mode";
import { isRtlLocale } from "@/lib/i18n/locale";
import type {
  OffScriptReason,
  OwnerEvidence,
  OwnerEvidenceKey,
  StaffGuideChecklist,
} from "./guide-state";
import { RecoveryActions } from "./recovery-actions";
import { TourModeButton } from "./tour-mode-button";
import { TourSwitchButton } from "./tour-switch-button";

export const TOUR_REPLY_ANCHOR_ID = "tour-reply";

const QUIET_LINK_CLASS =
  "inline-flex min-h-11 items-center rounded-md px-2 text-[13px] leading-5 font-medium text-on-surface-variant underline-offset-4 hover:text-on-surface hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

function QuietLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className={QUIET_LINK_CLASS}>
      {label}
    </Link>
  );
}

export function PreGuide() {
  const t = useTranslations();
  const label = t("Demo.tour.steps.pre.label");
  const title = t("Demo.tour.steps.pre.title");

  return (
    <TourGuide
      step={1}
      stepLabel={label}
      title={title}
      body={t("Demo.tour.steps.pre.body")}
      aside={
        <TourModeButton
          mode="free"
          variant="quiet"
          label={t("Demo.tour.skip")}
        />
      }
      action={
        <a href={`#${TOUR_REPLY_ANCHOR_ID}`} className={QUIET_LINK_CLASS}>
          {t("Demo.tour.steps.pre.replyAnchor")}
        </a>
      }
      status={`${label}. ${title}`}
    />
  );
}

export function Step1Guide() {
  const t = useTranslations();
  const label = t("Demo.tour.steps.replyDone.label");
  const title = t("Demo.tour.steps.replyDone.title");

  return (
    <TourGuide
      step={1}
      stepLabel={label}
      title={title}
      body={t("Demo.tour.steps.replyDone.body")}
      aside={
        <TourModeButton
          mode="free"
          variant="quiet"
          label={t("Demo.tour.skip")}
        />
      }
      action={
        <TourSwitchButton
          persona="agent"
          intent="mission"
          label={t("Demo.tour.continueAsJordan")}
        />
      }
      status={`${label}. ${title}`}
    />
  );
}

export function Step2Guide({
  checklist,
  blockedByMaya,
}: {
  checklist: StaffGuideChecklist;
  blockedByMaya: boolean;
}) {
  const t = useTranslations();
  const label = t("Demo.tour.steps.support.label");
  const title = blockedByMaya
    ? t("Demo.tour.steps.support.blockedTitle")
    : t("Demo.tour.steps.support.title");
  const body = blockedByMaya
    ? t("Demo.tour.steps.support.blockedBody")
    : t("Demo.tour.steps.support.body");

  const assignedDone = checklist.assignedSelf === true;
  const repliedDone = checklist.repliedPublicly === true;
  const notedDone = checklist.addedInternalNote === true;
  const doneLabel = t("Demo.tour.status.done");
  const pendingLabel = t("Demo.tour.status.pending");
  const assignedStatus = assignedDone ? doneLabel : pendingLabel;
  const repliedStatus = blockedByMaya
    ? t("Demo.tour.status.waitingForMaya")
    : repliedDone
      ? doneLabel
      : pendingLabel;
  const notedStatus = notedDone ? doneLabel : pendingLabel;
  const allDone = assignedDone && repliedDone && notedDone;

  return (
    <TourGuide
      step={2}
      stepLabel={label}
      title={title}
      body={body}
      aside={
        <TourModeButton
          mode="free"
          variant="quiet"
          label={t("Demo.tour.skip")}
        />
      }
      checklist={
        <ol className="m-0 flex list-none flex-col gap-1 p-0">
          <DoneStep
            label={t("Demo.tour.steps.support.checklist.assigned")}
            done={assignedDone}
            statusLabel={assignedStatus}
          />
          <DoneStep
            label={t("Demo.tour.steps.support.checklist.replied")}
            done={repliedDone}
            statusLabel={repliedStatus}
          />
          <DoneStep
            label={t("Demo.tour.steps.support.checklist.noted")}
            done={notedDone}
            statusLabel={notedStatus}
          />
        </ol>
      }
      action={
        <TourSwitchButton
          persona="customer"
          intent="mission"
          label={t("Demo.tour.continueAsMaya")}
          disabled={!blockedByMaya && !allDone}
        />
      }
      status={`${label}. ${title}. ${assignedStatus}. ${repliedStatus}. ${notedStatus}.`}
    />
  );
}

export function Step3Reveal() {
  const t = useTranslations();

  return (
    <RevealCard
      aside={
        <TourModeButton
          mode="free"
          variant="quiet"
          label={t("Demo.tour.skip")}
        />
      }
      action={
        <TourSwitchButton
          persona="owner"
          intent="mission"
          label={t("Demo.tour.continueAsPriya")}
          fullWidthOnPhone
        />
      }
      status={`${t("Demo.reveal.kicker")}. ${t("Demo.reveal.title")}`}
    />
  );
}

const EVIDENCE_KEYS: readonly OwnerEvidenceKey[] = [
  "history",
  "conversation",
  "note",
];

export function Step4Guide({
  assignmentSlug,
  anchorId,
  evidence,
  missingEvidence,
  mode = "real",
}: {
  assignmentSlug: string;
  anchorId: string | null;
  evidence: OwnerEvidence;
  missingEvidence: readonly OwnerEvidenceKey[];
  mode?: WorkspaceMode;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const rtl = isRtlLocale(locale);
  const historyHref = workspacePath(
    mode,
    assignmentSlug,
    `/tickets/${DEMO_MISSION_TICKET.number}`,
  );
  const ready = missingEvidence.length === 0;

  let label: string;
  let title: string;
  let body: string;
  let aside = (
    <QuietLink href={historyHref} label={t("Demo.tour.openHistory")} />
  );
  let action: ReactNode;

  if (ready) {
    label = t("Demo.tour.steps.owner.label");
    title = t("Demo.tour.steps.owner.title");
    body = t("Demo.tour.steps.owner.body");
    action = (
      <TourModeButton
        mode="free"
        variant="primary"
        label={t("Demo.tour.exploreFreely")}
        fullWidthOnPhone
      />
    );
  } else {
    label = t("Demo.tour.steps.owner.nextLabel");
    if (anchorId === null) {
      title = t("Demo.tour.steps.owner.awaitingMayaTitle");
      body = t("Demo.tour.steps.owner.awaitingMayaBody");
      action = (
        <TourSwitchButton
          persona="customer"
          intent="mission"
          label={t("Demo.tour.continueAsMaya")}
          fullWidthOnPhone
        />
      );
    } else {
      title = t("Demo.tour.steps.owner.nextTitle");
      body = `${t("Demo.tour.steps.owner.nextBody")} ${t(
        `Demo.tour.steps.owner.missing.${missingEvidence[0] ?? "history"}`,
      )}`;
      action = (
        <TourSwitchButton
          persona="agent"
          intent="mission"
          label={t("Demo.tour.continueAsJordan")}
          fullWidthOnPhone
        />
      );
    }
    aside = (
      <div className="flex flex-wrap items-center gap-3 max-[720px]:w-full max-[720px]:flex-col max-[720px]:items-stretch">
        <QuietLink href={historyHref} label={t("Demo.tour.openHistory")} />
        <TourModeButton
          mode="free"
          variant="quiet"
          label={t("Demo.tour.exploreFreely")}
        />
      </div>
    );
  }

  return (
    <TourGuide
      step={4}
      stepLabel={label}
      title={title}
      body={<LtrIsolateTicketKeys text={body} rtl={rtl} />}
      aside={aside}
      checklist={
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {EVIDENCE_KEYS.map((key) => {
            const present = evidence[key] === "present";
            return (
              <EvidenceRow
                key={key}
                source={t(`Demo.tour.steps.owner.evidence.${key}.source`)}
                detail={
                  present
                    ? t(`Demo.tour.steps.owner.evidence.${key}.detail`)
                    : t("Demo.tour.steps.owner.notAdded")
                }
                when={
                  present
                    ? t(`Demo.tour.steps.owner.evidence.${key}.when`)
                    : t("Demo.tour.status.pending")
                }
              />
            );
          })}
        </ul>
      }
      action={action}
      status={
        <>
          {`${label}. ${title}. `}
          <LtrIsolateTicketKeys text={body} rtl={rtl} />
        </>
      }
    />
  );
}

const RECOVERY_COPY_KEYS: Record<
  OffScriptReason,
  "membership" | "role" | "missing" | "closed" | "composer"
> = {
  membership_lost: "membership",
  role_lost: "role",
  ticket_missing: "missing",
  ticket_closed: "closed",
  composer_unavailable: "composer",
};

export function RecoveryPanel({ reason }: { reason: OffScriptReason }) {
  const t = useTranslations();
  const locale = useLocale();
  const rtl = isRtlLocale(locale);
  const copyKey = RECOVERY_COPY_KEYS[reason];

  return (
    <section
      aria-labelledby="tk-recovery-title"
      className="flex w-full flex-col gap-2 rounded-xl border border-border bg-surface-container px-6 py-4 font-sans text-on-surface max-[720px]:px-4"
    >
      <p className="text-[13px] leading-5 font-medium text-on-surface-variant">
        {t("Demo.tour.recovery.kicker")}
      </p>
      <h2
        id="tk-recovery-title"
        tabIndex={-1}
        className="text-base leading-6 font-semibold text-on-surface"
      >
        {t(`Demo.tour.recovery.${copyKey}.title`)}
      </h2>
      <p className="max-w-[68ch] text-base leading-6 text-on-surface-variant">
        <LtrIsolateTicketKeys
          text={t(`Demo.tour.recovery.${copyKey}.body`)}
          rtl={rtl}
        />
      </p>
      <div className="mt-1">
        <RecoveryActions />
      </div>
    </section>
  );
}
