import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// Capture what the wrapper hands to Base UI: the rendered data attribute alone
// cannot prove the prop was forwarded, because the wrapper sets it itself.
vi.mock("@/components/ui/toggle", () => ({
  toggleVariants: () => "stub-toggle",
}));

vi.mock("@base-ui/react/toggle-group", () => ({
  ToggleGroup: ({
    orientation,
    children,
    ...props
  }: {
    orientation?: string;
    children?: ReactNode;
  }) => (
    <div data-forwarded-orientation={orientation} {...props}>
      {children}
    </div>
  ),
}));

import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "../../components/ui/tabs";
import { ToggleGroup } from "../../components/ui/toggle-group";

describe("orientation forwarding", () => {
  it("gives Tabs.Root its orientation so the tablist announces vertical", () => {
    const html = renderToStaticMarkup(
      <Tabs orientation="vertical" defaultValue="one">
        <TabsList>
          <TabsTrigger value="one">One</TabsTrigger>
        </TabsList>
        <TabsContent value="one">Panel</TabsContent>
      </Tabs>,
    );

    expect(html).toContain('data-orientation="vertical"');
    // Base UI sets aria-orientation from the Root it is actually given; the
    // wrapper's data attribute alone never produced this.
    expect(html).toContain('aria-orientation="vertical"');
  });

  it("keeps the horizontal default unannounced", () => {
    const html = renderToStaticMarkup(
      <Tabs defaultValue="one">
        <TabsList>
          <TabsTrigger value="one">One</TabsTrigger>
        </TabsList>
      </Tabs>,
    );

    expect(html).toContain('data-orientation="horizontal"');
    expect(html).not.toContain("aria-orientation");
  });

  it("forwards ToggleGroup orientation while keeping its data attribute", () => {
    const vertical = renderToStaticMarkup(
      <ToggleGroup orientation="vertical">Item</ToggleGroup>,
    );

    expect(vertical).toContain('data-forwarded-orientation="vertical"');
    expect(vertical).toContain('data-orientation="vertical"');

    const horizontal = renderToStaticMarkup(<ToggleGroup>Item</ToggleGroup>);

    expect(horizontal).toContain('data-forwarded-orientation="horizontal"');
    expect(horizontal).toContain('data-orientation="horizontal"');
  });
});
