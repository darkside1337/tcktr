import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAnnouncementScheduler } from "@/features/notifications/components/announcement-scheduler";

// A live region re-announces only when its text changes. The scheduler is the
// pure decision part of the bell, so it is tested away from React and
// Supabase: every arrival clears the region, then writes the sentence.
describe("createAnnouncementScheduler", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("clears the region and then writes the announcement", () => {
    const write = vi.fn();
    const scheduler = createAnnouncementScheduler(write);

    scheduler.announce("New alert: Printer is offline.");

    expect(write.mock.calls).toEqual([[""]]);
    vi.runAllTimers();
    expect(write.mock.calls).toEqual([
      [""],
      ["New alert: Printer is offline."],
    ]);
  });

  it("writes the same sentence again after clearing it", () => {
    const write = vi.fn();
    const scheduler = createAnnouncementScheduler(write);
    const sentence = "New alert: Printer is offline.";

    scheduler.announce(sentence);
    vi.runAllTimers();
    scheduler.announce(sentence);
    vi.runAllTimers();

    expect(write.mock.calls).toEqual([[""], [sentence], [""], [sentence]]);
  });

  it("keeps only the newest pending sentence", () => {
    const write = vi.fn();
    const scheduler = createAnnouncementScheduler(write);

    scheduler.announce("first");
    scheduler.announce("second");
    vi.runAllTimers();

    expect(write.mock.calls.filter(([text]) => text !== "")).toEqual([
      ["second"],
    ]);
  });

  it("drops a pending announcement when cancelled", () => {
    const write = vi.fn();
    const scheduler = createAnnouncementScheduler(write);

    scheduler.announce("New alert: Printer is offline.");
    scheduler.cancel();
    vi.runAllTimers();

    expect(write.mock.calls).toEqual([[""]]);
  });
});
