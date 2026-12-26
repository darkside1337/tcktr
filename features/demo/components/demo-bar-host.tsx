"use client";

import { useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

import { DemoBar, type DemoBarPersona } from "@/components/showcase/demo-bar";
import {
  DEMO_PERSONAS,
  type DemoAssignmentSummary,
  type DemoPersonaKey,
} from "@/features/demo/domain";
import type { TourStep } from "@/features/demo/components/guide-state";
import { setDemoTourModeAction } from "@/features/demo/server/tour-actions";
import {
  demoBarPersonaFor,
  demoPersonaForUser,
  demoResumeRouteMatches,
  formatDemoRemaining,
} from "./demo-bar-state";
import { useDemoSession } from "./demo-session";

export type DemoTourResume = {
  readonly cookieFree: boolean;
  readonly resumeStep: TourStep | null;
};

export type DemoBarHostProps = {
  assignment: DemoAssignmentSummary;
  currentUserId: string;
  tourResume?: DemoTourResume;
  canResume?: boolean;
};

const SWITCH_KEY: Record<DemoBarPersona, DemoPersonaKey> = {
  maya: "customer",
  jordan: "agent",
  priya: "owner",
};

export async function resumeDemoTour(
  reload: () => void = () => window.location.reload(),
): Promise<boolean> {
  const result = await setDemoTourModeAction("resume");
  if (!result.ok) {
    return false;
  }
  reload();
  return true;
}

export function DemoBarHost({
  assignment,
  currentUserId,
  tourResume,
  canResume = false,
}: DemoBarHostProps) {
  const t = useTranslations();
  const pathname = usePathname();
  const { remainingSeconds, expired } = useDemoSession();
  const [pending, setPending] = useState(false);
  const switchForms = useRef<
    Partial<Record<DemoPersonaKey, HTMLFormElement | null>>
  >({});
  const resetForm = useRef<HTMLFormElement>(null);
  const exitForm = useRef<HTMLFormElement>(null);

  const persona = demoPersonaForUser(assignment.personaUserIds, currentUserId);
  const barPersona = demoBarPersonaFor(persona);
  const resumeAvailable = tourResume
    ? tourResume.cookieFree &&
      tourResume.resumeStep !== null &&
      demoResumeRouteMatches(persona, assignment.organizationSlug, pathname)
    : canResume;
  const people = {
    maya: {
      name: t("Demo.personas.maya.name"),
      role: t("Demo.personas.maya.role"),
    },
    jordan: {
      name: t("Demo.personas.jordan.name"),
      role: t("Demo.personas.jordan.role"),
    },
    priya: {
      name: t("Demo.personas.priya.name"),
      role: t("Demo.personas.priya.role"),
    },
  } as const;
  const { time, timeIso } = formatDemoRemaining(remainingSeconds);

  function submit(form: HTMLFormElement | null) {
    if (pending || expired || !form) {
      return;
    }
    setPending(true);
    form.requestSubmit();
  }

  async function handleResume() {
    if (pending || expired) {
      return;
    }
    setPending(true);
    let ok = false;
    try {
      ok = await resumeDemoTour();
    } catch {
      ok = false;
    }
    if (!ok) {
      setPending(false);
    }
  }

  return (
    <>
      <DemoBar
        persona={barPersona}
        mayaPressed={persona === "customer"}
        jordanPressed={persona === "agent"}
        priyaPressed={persona === "owner"}
        time={time}
        timeIso={timeIso}
        viewer={people[barPersona].name}
        role={people[barPersona].role}
        pending={pending}
        expired={expired}
        canResume={resumeAvailable}
        onSwitchPersona={(next) =>
          submit(switchForms.current[SWITCH_KEY[next]] ?? null)
        }
        onResume={() => {
          void handleResume();
        }}
        onReset={() => submit(resetForm.current)}
        onExit={() => submit(exitForm.current)}
      />
      {DEMO_PERSONAS.map((key) => (
        <form
          key={key}
          ref={(element) => {
            switchForms.current[key] = element;
          }}
          action="/api/demo/switch"
          method="post"
          hidden
        >
          <input type="hidden" name="persona" value={key} />
        </form>
      ))}
      <form ref={resetForm} action="/api/demo/reset" method="post" hidden />
      <form ref={exitForm} action="/api/demo/exit" method="post" hidden />
    </>
  );
}
