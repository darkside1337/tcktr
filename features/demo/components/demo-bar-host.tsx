"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";

import { DemoBar, type DemoBarPersona } from "@/components/showcase/demo-bar";
import {
  DEMO_PERSONAS,
  type DemoAssignmentSummary,
  type DemoPersonaKey,
} from "@/features/demo/domain";
import {
  demoBarPersonaFor,
  demoPersonaForUser,
  formatDemoRemaining,
} from "./demo-bar-state";

export type DemoBarHostProps = {
  assignment: DemoAssignmentSummary;
  currentUserId: string;
  initialRemainingSeconds: number;
};

const SWITCH_KEY: Record<DemoBarPersona, DemoPersonaKey> = {
  maya: "customer",
  jordan: "agent",
  priya: "owner",
};

export function DemoBarHost({
  assignment,
  currentUserId,
  initialRemainingSeconds,
}: DemoBarHostProps) {
  const t = useTranslations();
  const [remaining, setRemaining] = useState(
    Math.max(0, Math.floor(initialRemainingSeconds)),
  );
  const [pending, setPending] = useState(false);
  const switchForms = useRef<
    Partial<Record<DemoPersonaKey, HTMLFormElement | null>>
  >({});
  const resetForm = useRef<HTMLFormElement>(null);
  const exitForm = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setRemaining((value) => Math.max(0, value - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const persona = demoPersonaForUser(assignment.personaUserIds, currentUserId);
  const barPersona = demoBarPersonaFor(persona);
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
  const { time, timeIso } = formatDemoRemaining(remaining);

  function submit(form: HTMLFormElement | null) {
    if (pending || !form) {
      return;
    }
    setPending(true);
    form.requestSubmit();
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
        onSwitchPersona={(next) =>
          submit(switchForms.current[SWITCH_KEY[next]] ?? null)
        }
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
