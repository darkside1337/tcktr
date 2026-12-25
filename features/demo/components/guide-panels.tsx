import Link from "next/link";
import { useTranslations } from "next-intl";

import { Button, buttonVariants } from "@/components/ui/button";
import { DoneStep } from "@/components/showcase/done-step";
import { EvidenceRow } from "@/components/showcase/evidence-row";
import { RevealCard } from "@/components/showcase/reveal-card";
import { TourGuide } from "@/components/showcase/tour-guide";
import { DEMO_MISSION_TICKET } from "@/features/demo/domain";

type SwitchPersonaFormProps = {
  persona: "customer" | "agent" | "owner";
  label: string;
  fullWidthOnPhone?: boolean;
};

function SwitchPersonaForm({
  persona,
  label,
  fullWidthOnPhone = false,
}: SwitchPersonaFormProps) {
  return (
    <form
      action="/api/demo/switch"
      method="post"
      className={fullWidthOnPhone ? "max-[720px]:w-full" : undefined}
    >
      <input type="hidden" name="persona" value={persona} />
      <Button
        type="submit"
        variant="secondary"
        className={
          fullWidthOnPhone
            ? "h-11 border-control max-[720px]:w-full"
            : "h-11 border-control"
        }
      >
        {label}
      </Button>
    </form>
  );
}

function QuietLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-11 items-center rounded-md px-2 text-[13px] leading-5 font-medium text-on-surface-variant underline-offset-4 hover:text-on-surface hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      {label}
    </Link>
  );
}

export function Step1Guide({ tourFreeHref }: { tourFreeHref: string }) {
  const t = useTranslations();

  return (
    <TourGuide
      step={1}
      stepLabel={t("Demo.tour.steps.replyDone.label")}
      title={t("Demo.tour.steps.replyDone.title")}
      body={t("Demo.tour.steps.replyDone.body")}
      aside={<QuietLink href={tourFreeHref} label={t("Demo.tour.skip")} />}
      action={
        <SwitchPersonaForm
          persona="agent"
          label={t("Demo.tour.continueAsJordan")}
        />
      }
    />
  );
}

export function Step2Guide({ tourFreeHref }: { tourFreeHref: string }) {
  const t = useTranslations();

  return (
    <TourGuide
      step={2}
      stepLabel={t("Demo.tour.steps.supportDone.label")}
      title={t("Demo.tour.steps.supportDone.title")}
      body={t("Demo.tour.steps.supportDone.body")}
      aside={<QuietLink href={tourFreeHref} label={t("Demo.tour.skip")} />}
      checklist={
        <ol className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0">
          <DoneStep
            label={t("Demo.tour.steps.supportDone.checklist.assigned")}
          />
          <DoneStep
            label={t("Demo.tour.steps.supportDone.checklist.replied")}
          />
          <DoneStep label={t("Demo.tour.steps.supportDone.checklist.noted")} />
        </ol>
      }
      action={
        <SwitchPersonaForm
          persona="customer"
          label={t("Demo.tour.continueAsMaya")}
        />
      }
    />
  );
}

export function Step3Reveal() {
  const t = useTranslations();

  return (
    <RevealCard
      action={
        <SwitchPersonaForm
          persona="owner"
          label={t("Demo.tour.continueAsPriya")}
          fullWidthOnPhone
        />
      }
    />
  );
}

export function Step4Guide({ assignmentSlug }: { assignmentSlug: string }) {
  const t = useTranslations();
  const historyHref = `/o/${assignmentSlug}/tickets/${DEMO_MISSION_TICKET.number}`;
  const exploreHref = `/o/${assignmentSlug}?tour=free`;

  return (
    <TourGuide
      step={4}
      stepLabel={t("Demo.tour.steps.owner.label")}
      title={t("Demo.tour.steps.owner.title")}
      body={t("Demo.tour.steps.owner.body")}
      aside={
        <QuietLink href={historyHref} label={t("Demo.tour.openHistory")} />
      }
      checklist={
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          <EvidenceRow
            source={t("Demo.tour.steps.owner.evidence.history.source")}
            detail={t("Demo.tour.steps.owner.evidence.history.detail")}
            when={t("Demo.tour.steps.owner.evidence.history.when")}
          />
          <EvidenceRow
            source={t("Demo.tour.steps.owner.evidence.conversation.source")}
            detail={t("Demo.tour.steps.owner.evidence.conversation.detail")}
            when={t("Demo.tour.steps.owner.evidence.conversation.when")}
          />
          <EvidenceRow
            source={t("Demo.tour.steps.owner.evidence.note.source")}
            detail={t("Demo.tour.steps.owner.evidence.note.detail")}
            when={t("Demo.tour.steps.owner.evidence.note.when")}
          />
        </ul>
      }
      action={
        <Link
          href={exploreHref}
          className={buttonVariants({
            className: "h-11 max-[720px]:w-full",
          })}
        >
          {t("Demo.tour.exploreFreely")}
        </Link>
      }
    />
  );
}
