import { isValidElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import AppError from "../../app/error";

describe("AppError", () => {
  it("the root crash boundary retries and never wears P-22 copy", () => {
    let retries = 0;
    const retry = () => {
      retries += 1;
    };
    const boundary = AppError({ error: new Error("boom"), retry });
    const html = renderToStaticMarkup(boundary);

    expect(html).toContain("Something went wrong");
    expect(html).toContain("Try again");
    expect(html).not.toMatch(/session|draft|preserv|saved|queue/i);

    // Walk the returned element tree for the retry control: rendering to a
    // string drops event handlers, so the props are the contract under test.
    function findRetryHandler(node: unknown): (() => void) | undefined {
      if (Array.isArray(node)) {
        for (const child of node) {
          const handler = findRetryHandler(child);
          if (handler) return handler;
        }
        return undefined;
      }
      if (!isValidElement(node)) {
        return undefined;
      }
      const props = node.props as Record<string, unknown>;
      if (typeof props.onClick === "function") {
        return props.onClick as () => void;
      }
      for (const value of Object.values(props)) {
        const handler = findRetryHandler(value);
        if (handler) return handler;
      }
      return undefined;
    }

    const handler = findRetryHandler(boundary);
    expect(typeof handler).toBe("function");
    handler?.();
    expect(retries).toBe(1);
  });
});
