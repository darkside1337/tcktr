import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/ui/alert-dialog", async () => {
  const { createElement: element } = await import("react");
  const tag =
    (name: string) =>
    ({
      children,
      ...props
    }: {
      children?: React.ReactNode;
      [key: string]: unknown;
    }) =>
      element(name, props, children);

  return {
    AlertDialog: ({
      open,
      children,
    }: {
      open?: boolean;
      children?: React.ReactNode;
    }) => (open ? element("div", { "data-alert-dialog": "" }, children) : null),
    AlertDialogContent: tag("div"),
    AlertDialogHeader: tag("div"),
    AlertDialogTitle: tag("h2"),
    AlertDialogDescription: tag("p"),
    AlertDialogFooter: tag("div"),
    AlertDialogCancel: ({
      children,
      disabled,
      variant,
      className,
    }: {
      children?: React.ReactNode;
      disabled?: boolean;
      variant?: string;
      className?: string;
    }) =>
      element(
        "button",
        { type: "button", disabled, "data-variant": variant, className },
        children,
      ),
    AlertDialogAction: ({
      children,
      disabled,
      variant,
      onClick,
      className,
    }: {
      children?: React.ReactNode;
      disabled?: boolean;
      variant?: string;
      onClick?: () => void;
      className?: string;
    }) =>
      element(
        "button",
        {
          type: "button",
          disabled,
          "data-variant": variant,
          onClick,
          className,
        },
        children,
      ),
  };
});

import { DemoBar } from "@/components/showcase/demo-bar";
import { createTestTranslator } from "@/tests/support/i18n";

const en = createTestTranslator("en-GB");

function buttonFor(html: string, text: string): string {
  const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return html.match(new RegExp(`<button[^>]*>${escaped}</button>`))?.[0] ?? "";
}

describe("DemoBar", () => {
  it("renders live status, synced time text and ISO datetime, identity and pressed persona", () => {
    const html = renderToStaticMarkup(
      <DemoBar
        persona="jordan"
        mayaPressed={false}
        jordanPressed
        priyaPressed={false}
        time="57:24"
        timeIso="PT57M24S"
        viewer="Jordan Blake"
        role="Agent"
      />,
    );

    expect(html).toContain('role="region"');
    expect(html).toContain(`aria-label="${en("Demo.bar.liveSandbox")}"`);
    expect(html).toContain('data-persona="jordan"');
    expect(html).toContain(`<time dateTime="PT57M24S" class="tabular-nums">`);
    expect(html).toMatch(
      /<time[^>]*dateTime="PT57M24S"[^>]*>[^]*?57:24[^]*?<\/time>/,
    );
    expect(html).toContain("Jordan Blake");
    expect(html).toContain("Agent");
    expect(html).toContain(en("Demo.bar.liveSandbox"));
    expect(html).toContain("View as");

    const maya = buttonFor(html, "Maya");
    const jordan = buttonFor(html, "Jordan");
    const priya = buttonFor(html, "Priya");
    expect(maya).toContain('aria-pressed="false"');
    expect(jordan).toContain('aria-pressed="true"');
    expect(priya).toContain('aria-pressed="false"');
    expect(
      html.match(
        /<button[^>]*aria-label="Switch to Maya Chen, Customer"[^>]*>/,
      ),
    ).not.toBeNull();
    expect(
      html.match(/<button[^>]*aria-label="Switch to Priya Nair, Owner"[^>]*>/),
    ).not.toBeNull();
  });

  it("derives the pressed persona from persona when explicit booleans are omitted", () => {
    const html = renderToStaticMarkup(
      <DemoBar
        persona="priya"
        time="56:10"
        timeIso="PT56M10S"
        viewer="Priya Nair"
        role="Owner"
      />,
    );

    expect(buttonFor(html, "Maya")).toContain('aria-pressed="false"');
    expect(buttonFor(html, "Jordan")).toContain('aria-pressed="false"');
    expect(buttonFor(html, "Priya")).toContain('aria-pressed="true"');
  });

  it("uses a two-row phone grid, logical spacing and 44px phone targets", () => {
    const html = renderToStaticMarkup(
      <DemoBar
        time="58:12"
        timeIso="PT58M12S"
        viewer="Maya Chen"
        role="Customer"
      />,
    );

    expect(html).toContain("max-[900px]:grid");
    expect(html).toContain("max-[900px]:grid-cols-[auto_minmax(0,1fr)_auto]");
    expect(html).toContain("max-[900px]:grid-rows-[auto_auto]");
    expect(html).not.toContain("max-[900px]:grid-rows-[auto_auto_auto]");
    expect(html).toContain("max-[900px]:contents");
    expect(html).toContain("max-[900px]:gap-x-2");
    expect(html).toContain("max-[900px]:col-start-1");
    expect(html).toContain("max-[900px]:row-start-2");
    expect(html).toContain("max-[900px]:justify-self-end");

    // The phone layout hides the "You are " prefix so the full identity and
    // role fit row 2 alongside the persona switch.
    expect(html).toMatch(/<span class="max-\[900px\]:hidden">You are <\/span>/);
    expect(html).toContain("max-[900px]:whitespace-normal");
    expect(html).toContain("min-w-0 whitespace-nowrap text-on-surface-variant");

    for (const text of ["Maya", "Jordan", "Priya", "Reset demo", "Exit demo"]) {
      const button = buttonFor(html, text);
      expect(button, text).toContain("max-[900px]:h-11");
      expect(button, text).toContain("max-[900px]:min-w-11");
      expect(button, text).toContain("pointer-coarse:h-11");
    }
    for (const text of ["Reset demo", "Exit demo"]) {
      expect(buttonFor(html, text), text).toContain("max-[900px]:px-1");
    }
  });

  it("gives Resume tour its own full-width third phone row while keeping identity and persona on row two", () => {
    const html = renderToStaticMarkup(
      <DemoBar
        canResume
        onResume={() => {}}
        time="14:59"
        timeIso="PT14M59S"
        viewer="Maya Chen"
        role="Customer"
      />,
    );

    const regionTag = html.match(/<div[^>]*role="region"[^>]*>/)?.[0] ?? "";
    expect(regionTag).toContain("max-[900px]:grid-rows-[auto_auto_auto]");
    expect(regionTag).not.toContain("max-[900px]:grid-rows-[auto_auto]");

    const resumeStart = html.indexOf(">Resume tour</button>");
    const actionsStart = html.lastIndexOf("<div", resumeStart);
    const actionsTag = html.slice(
      actionsStart,
      html.indexOf(">", actionsStart) + 1,
    );
    expect(actionsTag).toContain("max-[900px]:col-span-3");
    expect(actionsTag).toContain("max-[900px]:col-start-1");
    expect(actionsTag).toContain("max-[900px]:row-start-3");
    expect(actionsTag).toContain("max-[900px]:w-full");
    expect(actionsTag).toContain("max-[900px]:justify-between");
    expect(actionsTag).toContain("max-[900px]:border-t");
    expect(actionsTag).toContain("max-[900px]:pt-2");
    expect(actionsTag).not.toContain("max-[900px]:row-start-1");
    expect(actionsTag).not.toContain("max-[900px]:col-start-3");

    const timeTag = html.match(/<p[^>]*>(?=<time)/)?.[0] ?? "";
    expect(timeTag).toContain("whitespace-nowrap");
    expect(timeTag).toContain("max-[359px]:whitespace-normal");
    expect(timeTag).not.toContain("max-[900px]:whitespace-normal");

    expect(html).toContain(
      "max-[900px]:col-span-2 max-[900px]:col-start-1 max-[900px]:row-start-2",
    );
    expect(html).toContain(
      "gap-1 max-[900px]:col-start-3 max-[900px]:row-start-2 max-[900px]:justify-self-end max-[359px]:gap-0",
    );
  });

  it("disables controls while pending", () => {
    const html = renderToStaticMarkup(
      <DemoBar
        pending
        time="58:12"
        timeIso="PT58M12S"
        viewer="Maya Chen"
        role="Customer"
      />,
    );

    for (const text of ["Maya", "Jordan", "Priya", "Reset demo", "Exit demo"]) {
      expect(buttonFor(html, text), text).toContain("disabled");
    }
  });

  it("shows quiet Resume tour immediately before Reset demo with a separator only when resumable", () => {
    const withoutResume = renderToStaticMarkup(
      <DemoBar
        time="58:12"
        timeIso="PT58M12S"
        viewer="Maya Chen"
        role="Customer"
      />,
    );
    expect(buttonFor(withoutResume, "Resume tour")).toBe("");
    expect(withoutResume).not.toContain("Resume tour");
    const withoutResumeSeparators = (
      withoutResume.match(/h-4 w-px flex-none bg-border/g) ?? []
    ).length;

    const html = renderToStaticMarkup(
      <DemoBar
        canResume
        onResume={() => {}}
        time="58:12"
        timeIso="PT58M12S"
        viewer="Maya Chen"
        role="Customer"
      />,
    );
    const resume = buttonFor(html, en("Demo.tour.resume"));
    expect(resume).toContain("Resume tour");
    expect(resume).not.toMatch(/\sdisabled=""/);
    expect(resume).toContain("max-[900px]:h-11");
    expect(resume).toContain("max-[900px]:px-1");
    const resumeIndex = html.indexOf(">Resume tour</button>");
    const resetIndex = html.indexOf(">Reset demo</button>");
    expect(resumeIndex).toBeGreaterThan(-1);
    expect(resumeIndex).toBeLessThan(resetIndex);
    expect(html.slice(resumeIndex, resetIndex)).toContain(
      "h-4 w-px flex-none bg-border",
    );
    expect((html.match(/h-4 w-px flex-none bg-border/g) ?? []).length).toBe(
      withoutResumeSeparators + 1,
    );
  });

  it("disables Resume and every other action while pending", () => {
    const html = renderToStaticMarkup(
      <DemoBar
        canResume
        pending
        time="58:12"
        timeIso="PT58M12S"
        viewer="Maya Chen"
        role="Customer"
      />,
    );

    for (const text of [
      "Maya",
      "Jordan",
      "Priya",
      "Resume tour",
      "Reset demo",
      "Exit demo",
    ]) {
      expect(buttonFor(html, text), text).toContain("disabled");
    }
  });

  it("disables every action, switch and confirmation action when expired", () => {
    const html = renderToStaticMarkup(
      <DemoBar
        canResume
        expired
        time="0:00"
        timeIso="PT0M0S"
        viewer="Maya Chen"
        role="Customer"
      />,
    );

    expect(html).toContain('data-expired="true"');
    for (const text of [
      "Maya",
      "Jordan",
      "Priya",
      "Resume tour",
      "Reset demo",
      "Exit demo",
    ]) {
      expect(buttonFor(html, text), text).toContain("disabled");
    }
    for (const label of [
      "Switch to Maya Chen, Customer",
      "Switch to Jordan Blake, Agent",
      "Switch to Priya Nair, Owner",
    ]) {
      expect(
        html.match(new RegExp(`<button[^>]*aria-label="${label}"[^>]*>`))?.[0],
        label,
      ).toContain("disabled");
    }
    expect(html).not.toContain('role="status"');

    const confirm = renderToStaticMarkup(
      <DemoBar
        expired
        confirmOpen="reset"
        time="0:00"
        timeIso="PT0M0S"
        viewer="Maya Chen"
        role="Customer"
      />,
    );
    expect(buttonFor(confirm, "Reset workspace")).toContain("disabled");
    expect(buttonFor(confirm, "Cancel")).toContain("disabled");
  });

  it("opens the reset confirmation with inert and aria-hidden background", () => {
    const html = renderToStaticMarkup(
      <DemoBar
        confirmOpen="reset"
        time="58:12"
        timeIso="PT58M12S"
        viewer="Maya Chen"
        role="Customer"
      />,
    );

    const region = html.match(/<div[^>]*role="region"[^>]*>/)?.[0] ?? "";
    expect(region).toContain('aria-hidden="true"');
    expect(region).toContain('inert=""');
    expect(html).toContain(">Reset the demo workspace?</h2>");
    expect(html).toContain(en("Demo.bar.resetConfirm.body"));
    expect(html).toContain(">Reset workspace</button>");
    expect(html).toContain(">Cancel</button>");
    expect(html).toContain("data-[size=default]:max-w-[440px]");
    expect(html).toContain("max-[900px]:w-[calc(100%-3rem)]");
    const titleTag =
      html.match(/<h2[^>]*>Reset the demo workspace\?<\/h2>/)?.[0] ?? "";
    expect(titleTag).toContain("max-[900px]:text-[19px]");
    expect(titleTag).toContain("max-[900px]:leading-[30px]");
    expect(buttonFor(html, "Reset workspace")).toContain("max-[900px]:h-11");
    expect(buttonFor(html, "Cancel")).toContain("max-[900px]:h-11");
  });

  it("opens the exit confirmation with the destructive action and no inert background when closed", () => {
    const closed = renderToStaticMarkup(
      <DemoBar
        time="58:12"
        timeIso="PT58M12S"
        viewer="Maya Chen"
        role="Customer"
      />,
    );
    const closedRegion =
      closed.match(/<div[^>]*role="region"[^>]*>/)?.[0] ?? "";
    expect(closedRegion).not.toContain('aria-hidden="true"');
    expect(closedRegion).not.toContain("inert");

    const open = renderToStaticMarkup(
      <DemoBar
        confirmOpen="exit"
        time="58:12"
        timeIso="PT58M12S"
        viewer="Maya Chen"
        role="Customer"
      />,
    );
    expect(open).toContain(">Exit the demo workspace?</h2>");
    const openTitleTag =
      open.match(/<h2[^>]*>Exit the demo workspace\?<\/h2>/)?.[0] ?? "";
    expect(openTitleTag).toContain("max-[900px]:text-[19px]");
    expect(openTitleTag).toContain("max-[900px]:leading-[30px]");
    expect(open).toContain(en("Demo.bar.exitConfirm.body"));
    expect(open).toContain(">Exit workspace</button>");
  });
});
