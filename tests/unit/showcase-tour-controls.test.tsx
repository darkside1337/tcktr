import { readFile } from "node:fs/promises";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  expired: false,
  setDemoTourModeAction: vi.fn(),
}));

type SetState = (value: unknown | ((previous: unknown) => unknown)) => void;

const stateValues: unknown[] = [];
const refs: Array<{ current: unknown }> = [];
let effectRecords: Array<{
  deps?: readonly unknown[];
  fn: () => void | (() => void);
}> = [];
const pendingEffects: Array<() => void | (() => void)> = [];
let stateCursor = 0;
let refCursor = 0;
let effectCursor = 0;

function resetHooks() {
  stateValues.length = 0;
  refs.length = 0;
  effectRecords = [];
  pendingEffects.length = 0;
  stateCursor = 0;
  refCursor = 0;
  effectCursor = 0;
}

function beginRender() {
  stateCursor = 0;
  refCursor = 0;
  effectCursor = 0;
}

function flushEffects() {
  for (const effect of pendingEffects.splice(0)) {
    effect();
  }
}

function depsEqual(
  previous: readonly unknown[] | undefined,
  next: readonly unknown[] | undefined,
): boolean {
  return (
    previous !== undefined &&
    next !== undefined &&
    previous.length === next.length &&
    previous.every((value, index) => Object.is(value, next[index]))
  );
}

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useState: (initial: unknown) => {
      const index = stateCursor++;
      if (!(index in stateValues)) {
        stateValues[index] =
          typeof initial === "function"
            ? (initial as () => unknown)()
            : initial;
      }
      const setState: SetState = (value) => {
        stateValues[index] =
          typeof value === "function"
            ? (value as (previous: unknown) => unknown)(stateValues[index])
            : value;
      };
      return [stateValues[index], setState];
    },
    useRef: (initial: unknown) => {
      const index = refCursor++;
      if (!(index in refs)) {
        refs[index] = { current: initial };
      }
      return refs[index];
    },
    useEffect: (fn: () => void | (() => void), deps?: readonly unknown[]) => {
      const index = effectCursor++;
      const previous = effectRecords[index];
      if (!previous || !depsEqual(previous.deps, deps)) {
        effectRecords[index] = { deps, fn };
        pendingEffects.push(fn);
      }
    },
  };
});

vi.mock("@/features/demo/components/demo-session", () => ({
  useDemoSession: () => ({
    remainingSeconds: mocks.expired ? 0 : 60,
    expired: mocks.expired,
  }),
}));

vi.mock("@/features/demo/server/tour-actions", () => ({
  setDemoTourModeAction: mocks.setDemoTourModeAction,
}));

vi.mock("@/components/ui/button", async () => {
  const { createElement } = await import("react");
  function Button({
    className,
    variant,
    children,
    ...props
  }: Record<string, unknown> & { children?: ReactNode }) {
    return createElement(
      "button",
      { ...props, "data-variant": variant, className },
      children,
    );
  }
  return { Button, buttonVariants: () => "" };
});

vi.mock("@/components/ui/alert-dialog", async () => {
  const { createElement: element } = await import("react");
  const tag =
    (name: string) =>
    ({
      children,
      ...props
    }: {
      children?: ReactNode;
      [key: string]: unknown;
    }) =>
      element(name, props, children);

  return {
    AlertDialog: ({
      open,
      children,
    }: {
      open?: boolean;
      children?: ReactNode;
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
      onClick,
    }: {
      children?: ReactNode;
      disabled?: boolean;
      variant?: string;
      className?: string;
      onClick?: () => void;
    }) =>
      element(
        "button",
        {
          type: "button",
          disabled,
          "data-variant": variant,
          className,
          onClick,
        },
        children,
      ),
    AlertDialogAction: ({
      children,
      disabled,
      variant,
      className,
      onClick,
    }: {
      children?: ReactNode;
      disabled?: boolean;
      variant?: string;
      className?: string;
      onClick?: () => void;
    }) =>
      element(
        "button",
        {
          type: "button",
          disabled,
          "data-variant": variant,
          className,
          onClick,
        },
        children,
      ),
  };
});

import { RecoveryActions } from "@/features/demo/components/recovery-actions";
import { TourFocus } from "@/features/demo/components/tour-focus";
import { TourModeButton } from "@/features/demo/components/tour-mode-button";
import { TourSwitchButton } from "@/features/demo/components/tour-switch-button";

function mount<P extends object>(Component: (props: P) => ReactNode, props: P) {
  resetHooks();
  beginRender();
  let tree = Component(props);
  flushEffects();
  return {
    tree: () => tree,
    rerender: (): void => {
      beginRender();
      tree = Component(props);
      flushEffects();
    },
  };
}

function elements(
  node: ReactNode,
  result: ReactElement[] = [],
): ReactElement[] {
  if (Array.isArray(node)) {
    for (const child of node) elements(child, result);
    return result;
  }
  if (!isValidElement(node)) return result;
  result.push(node);
  const props = node.props as Record<string, unknown>;
  if ("children" in props) elements(props.children as ReactNode, result);
  return result;
}

function elementWithText(node: ReactNode, text: string): ReactElement {
  const match = elements(node).find(
    (element) => (element.props as Record<string, unknown>).children === text,
  );
  if (!match) throw new Error(`No element with text: ${text}`);
  return match;
}

function formWithAction(node: ReactNode, action: string): ReactElement {
  const match = elements(node).find(
    (element) =>
      element.type === "form" &&
      (element.props as Record<string, unknown>).action === action,
  );
  if (!match) throw new Error(`No form with action: ${action}`);
  return match;
}

function onClickOf(node: ReactNode, text: string): () => unknown {
  const handler = (elementWithText(node, text).props as Record<string, unknown>)
    .onClick;
  if (typeof handler !== "function") {
    throw new Error(`No click handler for: ${text}`);
  }
  return handler as () => unknown;
}

function buttonHtml(html: string, text: string): string {
  const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return html.match(new RegExp(`<button[^>]*>${escaped}</button>`))?.[0] ?? "";
}

function isDisabledHtml(button: string): boolean {
  return /<button[^>]*\sdisabled(?:=""|="disabled")?(?=[\s>])/.test(button);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.expired = false;
  resetHooks();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("TourSwitchButton", () => {
  it("renders a POST switch form with persona, optional mission intent and primary styling", () => {
    const withoutIntent = renderToStaticMarkup(
      <TourSwitchButton persona="agent" label="Continue as Jordan" />,
    );
    expect(withoutIntent).toMatch(
      /<form[^>]*action="\/api\/demo\/switch"[^>]*method="post"/,
    );
    expect(withoutIntent).toMatch(
      /<input[^>]*type="hidden"[^>]*name="persona"[^>]*value="agent"/,
    );
    expect(withoutIntent).not.toContain('name="intent"');
    expect(withoutIntent).toContain('data-variant="default"');
    expect(withoutIntent).not.toContain("border-control");

    const withIntent = renderToStaticMarkup(
      <TourSwitchButton
        persona="customer"
        label="Continue as Maya"
        intent="mission"
        variant="secondary"
        fullWidthOnPhone
      />,
    );
    expect(withIntent).toMatch(
      /<input[^>]*type="hidden"[^>]*name="persona"[^>]*value="customer"/,
    );
    expect(withIntent).toMatch(
      /<input[^>]*type="hidden"[^>]*name="intent"[^>]*value="mission"/,
    );
    expect(withIntent).toContain('data-variant="secondary"');
    expect(withIntent).toContain("border-control");
    expect(withIntent).toContain("h-11");
    expect(withIntent).toContain("max-[720px]:w-full");
    expect(buttonHtml(withIntent, "Continue as Maya")).toContain(
      'type="submit"',
    );
  });

  it("disables the button when disabled or expired", () => {
    mocks.expired = true;
    const expiredHtml = renderToStaticMarkup(
      <TourSwitchButton persona="owner" label="Continue as Priya" />,
    );
    expect(isDisabledHtml(buttonHtml(expiredHtml, "Continue as Priya"))).toBe(
      true,
    );

    mocks.expired = false;
    const disabledHtml = renderToStaticMarkup(
      <TourSwitchButton persona="owner" label="Continue as Priya" disabled />,
    );
    expect(isDisabledHtml(buttonHtml(disabledHtml, "Continue as Priya"))).toBe(
      true,
    );
  });

  it("enters pending on submit and ignores further submits", () => {
    const view = mount(TourSwitchButton, {
      persona: "agent" as const,
      label: "Continue as Jordan",
      intent: "mission" as const,
    });
    const form = formWithAction(view.tree(), "/api/demo/switch");
    const submit = (form.props as Record<string, unknown>)
      .onSubmit as () => void;
    const button = elementWithText(view.tree(), "Continue as Jordan");
    expect((button.props as Record<string, unknown>).disabled).toBe(false);

    submit();
    view.rerender();
    const pendingButton = elementWithText(view.tree(), "Continue as Jordan");
    expect((pendingButton.props as Record<string, unknown>).disabled).toBe(
      true,
    );
    const pendingForm = formWithAction(view.tree(), "/api/demo/switch");
    ((pendingForm.props as Record<string, unknown>).onSubmit as () => void)();
    expect(effectRecords).toHaveLength(0);
  });
});

describe("TourModeButton", () => {
  it("renders quiet as a min-h-11 text button with focus ring and primary/secondary variants", () => {
    const quiet = renderToStaticMarkup(
      <TourModeButton
        mode="free"
        label="Skip tour"
        variant="quiet"
        fullWidthOnPhone
      />,
    );
    const quietButton = buttonHtml(quiet, "Skip tour");
    expect(quietButton).toContain('type="button"');
    expect(quietButton).toContain("min-h-11");
    expect(quietButton).toContain("focus-visible:outline-2");
    expect(quietButton).toContain("max-[720px]:w-full");
    expect(quiet).not.toContain("data-variant");

    const secondary = renderToStaticMarkup(
      <TourModeButton
        mode="resume"
        label="Resume tour"
        variant="secondary"
        className="custom-class"
      />,
    );
    expect(secondary).toContain('data-variant="secondary"');
    expect(secondary).toContain("border-control");
    expect(secondary).toContain("h-11");
    expect(secondary).toContain("custom-class");
    expect(buttonHtml(secondary, "Resume tour")).toContain('type="button"');
  });

  it("calls the server action for the chosen mode and reloads only on ok", async () => {
    const reload = vi.fn();
    vi.stubGlobal("window", { location: { reload } });
    mocks.setDemoTourModeAction.mockResolvedValue({ ok: true });

    const view = mount(TourModeButton, {
      mode: "free" as const,
      label: "Skip tour",
      variant: "quiet" as const,
    });
    await onClickOf(view.tree(), "Skip tour")();

    expect(mocks.setDemoTourModeAction).toHaveBeenCalledWith("free");
    expect(reload).toHaveBeenCalledTimes(1);

    vi.clearAllMocks();
    mocks.setDemoTourModeAction.mockResolvedValue({ ok: true });
    const resume = mount(TourModeButton, {
      mode: "resume" as const,
      label: "Resume tour",
    });
    await onClickOf(resume.tree(), "Resume tour")();
    expect(mocks.setDemoTourModeAction).toHaveBeenCalledWith("resume");
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("re-enables the button without reloading when the action fails", async () => {
    const reload = vi.fn();
    vi.stubGlobal("window", { location: { reload } });
    mocks.setDemoTourModeAction.mockResolvedValue({ ok: false });

    const view = mount(TourModeButton, {
      mode: "free" as const,
      label: "Explore freely",
    });
    await onClickOf(view.tree(), "Explore freely")();

    expect(reload).not.toHaveBeenCalled();
    view.rerender();
    const button = elementWithText(view.tree(), "Explore freely");
    expect((button.props as Record<string, unknown>).disabled).toBe(false);
  });

  it("disables while pending and when expired and ignores clicks", async () => {
    const reload = vi.fn();
    vi.stubGlobal("window", { location: { reload } });

    let resolveAction: (value: { ok: true }) => void = () => {};
    mocks.setDemoTourModeAction.mockReturnValue(
      new Promise<{ ok: true }>((resolve) => {
        resolveAction = resolve;
      }),
    );

    const view = mount(TourModeButton, {
      mode: "free" as const,
      label: "Skip tour",
      variant: "quiet" as const,
    });
    const pendingClick = onClickOf(view.tree(), "Skip tour")();
    view.rerender();
    const pendingButton = elementWithText(view.tree(), "Skip tour");
    expect((pendingButton.props as Record<string, unknown>).disabled).toBe(
      true,
    );
    await onClickOf(view.tree(), "Skip tour")();
    expect(mocks.setDemoTourModeAction).toHaveBeenCalledTimes(1);

    resolveAction({ ok: true });
    await pendingClick;
    expect(reload).toHaveBeenCalledTimes(1);

    mocks.expired = true;
    vi.clearAllMocks();
    const expiredView = mount(TourModeButton, {
      mode: "resume" as const,
      label: "Resume tour",
      variant: "quiet" as const,
    });
    const expiredButton = elementWithText(expiredView.tree(), "Resume tour");
    expect((expiredButton.props as Record<string, unknown>).disabled).toBe(
      true,
    );
    await onClickOf(expiredView.tree(), "Resume tour")();
    expect(mocks.setDemoTourModeAction).not.toHaveBeenCalled();
  });

  it("uses the server action and reload only, never storage or redirect URLs", async () => {
    const source = await readFile(
      "features/demo/components/tour-mode-button.tsx",
      "utf8",
    );
    expect(source).not.toContain("localStorage");
    expect(source).not.toContain("sessionStorage");
    expect(source).not.toContain("document.cookie");
    expect(source).not.toContain("window.location.href");
    expect(source).not.toContain("window.location.assign");
    expect(source).not.toContain("window.location.replace");
    expect(source).toContain("window.location.reload()");
    expect(source).toContain("setDemoTourModeAction");
  });
});

describe("TourFocus", () => {
  it("focuses the target without scrolling and strips only tour=continue preserving path, other params and hash", () => {
    const focus = vi.fn();
    const getElementById = vi.fn(() => ({ focus }));
    const replaceState = vi.fn();
    const historyState = { marker: 1 };
    vi.stubGlobal("document", { getElementById });
    vi.stubGlobal("window", {
      location: {
        href: "https://demo.test/o/harbour/tickets/1046?tour=continue&tab=thread#tour-reply",
      },
      history: { state: historyState, replaceState },
    });

    mount(TourFocus, { targetId: "tk-tour-title" });

    expect(getElementById).toHaveBeenCalledWith("tk-tour-title");
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(replaceState).toHaveBeenCalledTimes(1);
    expect(replaceState).toHaveBeenCalledWith(
      historyState,
      "",
      "/o/harbour/tickets/1046?tab=thread#tour-reply",
    );
  });

  it("removes an empty search and leaves other tour values untouched", () => {
    const focus = vi.fn();
    const replaceState = vi.fn();
    vi.stubGlobal("document", {
      getElementById: vi.fn(() => ({ focus })),
    });
    vi.stubGlobal("window", {
      location: {
        href: "https://demo.test/o/harbour?tour=continue#main",
      },
      history: { state: null, replaceState },
    });

    mount(TourFocus, { targetId: "tk-reveal-title" });
    expect(replaceState).toHaveBeenCalledWith(null, "", "/o/harbour#main");

    const secondReplace = vi.fn();
    vi.stubGlobal("window", {
      location: { href: "https://demo.test/o/harbour?tour=free" },
      history: { state: null, replaceState: secondReplace },
    });
    mount(TourFocus, { targetId: "tk-tour-title" });
    expect(secondReplace).not.toHaveBeenCalled();
  });
});

describe("RecoveryActions", () => {
  it("renders Reset demo primary, Exit demo quiet and hidden reset/exit POST forms", () => {
    const html = renderToStaticMarkup(<RecoveryActions />);

    const reset = buttonHtml(html, "Reset demo");
    expect(reset).toContain('type="button"');
    expect(reset).toContain("h-11");
    expect(reset).toContain("max-[720px]:w-full");
    const exit = buttonHtml(html, "Exit demo");
    expect(exit).toContain('type="button"');
    expect(exit).toContain("min-h-11");
    expect(exit).toContain("focus-visible:outline-2");
    const resetFormTag =
      html.match(/<form[^>]*action="\/api\/demo\/reset"[^>]*>/)?.[0] ?? "";
    expect(resetFormTag).toContain('method="post"');
    expect(resetFormTag).toContain("hidden");
    const exitFormTag =
      html.match(/<form[^>]*action="\/api\/demo\/exit"[^>]*>/)?.[0] ?? "";
    expect(exitFormTag).toContain('method="post"');
    expect(exitFormTag).toContain("hidden");
    expect(html).not.toContain('data-alert-dialog=""');
    expect(html).not.toContain("Reset the demo workspace?");
  });

  it("opens the matching confirmation dialog and submits only the confirmed hidden form", () => {
    const view = mount(RecoveryActions, {});
    const resetSubmit = vi.fn();
    const exitSubmit = vi.fn();
    const resetForm = formWithAction(view.tree(), "/api/demo/reset");
    const exitForm = formWithAction(view.tree(), "/api/demo/exit");
    const resetFormRef = (resetForm.props as Record<string, unknown>).ref as {
      current: unknown;
    };
    const exitFormRef = (exitForm.props as Record<string, unknown>).ref as {
      current: unknown;
    };
    resetFormRef.current = { requestSubmit: resetSubmit };
    exitFormRef.current = { requestSubmit: exitSubmit };

    (onClickOf(view.tree(), "Reset demo") as () => void)();
    view.rerender();
    expect(resetSubmit).not.toHaveBeenCalled();
    const resetDialog = renderToStaticMarkup(view.tree());
    expect(resetDialog).toContain("Reset the demo workspace?");
    expect(resetDialog).toContain(
      "This retires this workspace, including every reply and internal note in it, and starts a fresh one. Nothing from this visit is kept.",
    );
    expect(resetDialog).toContain("Reset workspace");

    (onClickOf(view.tree(), "Reset workspace") as () => void)();
    expect(resetSubmit).toHaveBeenCalledTimes(1);
    expect(exitSubmit).not.toHaveBeenCalled();

    view.rerender();
    expect(renderToStaticMarkup(view.tree())).not.toContain(
      "data-alert-dialog",
    );
    (onClickOf(view.tree(), "Exit demo") as () => void)();
    view.rerender();
    expect(renderToStaticMarkup(view.tree())).toContain(
      "Exit the demo workspace?",
    );
    expect(renderToStaticMarkup(view.tree())).toContain("Exit workspace");
    (onClickOf(view.tree(), "Exit workspace") as () => void)();
    expect(exitSubmit).toHaveBeenCalledTimes(1);
    expect(resetSubmit).toHaveBeenCalledTimes(1);
  });

  it("cancels a confirmation without submitting the form", () => {
    const view = mount(RecoveryActions, {});
    const resetSubmit = vi.fn();
    const resetForm = formWithAction(view.tree(), "/api/demo/reset");
    (
      (resetForm.props as Record<string, unknown>).ref as { current: unknown }
    ).current = { requestSubmit: resetSubmit };

    (onClickOf(view.tree(), "Reset demo") as () => void)();
    view.rerender();
    (onClickOf(view.tree(), "Cancel") as () => void)();
    view.rerender();
    expect(renderToStaticMarkup(view.tree())).not.toContain(
      "data-alert-dialog",
    );
    expect(resetSubmit).not.toHaveBeenCalled();
  });

  it("disables both actions and their confirmations when the session is expired", () => {
    mocks.expired = true;
    const html = renderToStaticMarkup(<RecoveryActions />);

    expect(isDisabledHtml(buttonHtml(html, "Reset demo"))).toBe(true);
    expect(isDisabledHtml(buttonHtml(html, "Exit demo"))).toBe(true);
  });
});
