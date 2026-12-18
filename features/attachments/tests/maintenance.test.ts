import { describe, expect, it, vi } from "vitest";
import { drainOrphanObjects } from "../maintenance";
import { reapAttachments } from "../mutations";

describe("drainOrphanObjects", () => {
  it("checks and deletes one page before listing the next", async () => {
    const log: string[] = [];
    const pages: Record<
      number,
      { paths: string[]; nextOffset: number | null }
    > = {
      0: { paths: ["a", "b"], nextOffset: 2 },
      // Deleting "a" shifts the remaining objects left by one.
      1: { paths: ["c"], nextOffset: null },
    };
    const listPage = vi.fn(async ({ offset }: { offset: number }) => {
      log.push(`list:${offset}`);
      return pages[offset]!;
    });
    const findOrphans = vi.fn(async (paths: readonly string[]) => {
      log.push(`check:${paths.join(",")}`);
      return paths.filter((path) => path !== "b");
    });
    const deleteObject = vi.fn(async (path: string) => {
      log.push(`delete:${path}`);
    });

    const summary = await drainOrphanObjects(
      { listPage, findOrphans, deleteObject, now: () => 0 },
      { pageSize: 2 },
    );

    expect(log).toEqual([
      "list:0",
      "check:a,b",
      "delete:a",
      "list:1",
      "check:c",
      "delete:c",
    ]);
    expect(summary).toEqual({
      objectsScanned: 3,
      orphansRemoved: 2,
      orphanDeleteFailed: 0,
      completed: true,
      deadlineReached: false,
    });
  });

  it("deduplicates paths within a page before the orphan check", async () => {
    const findOrphans = vi.fn(async () => []);
    await drainOrphanObjects({
      listPage: async () => ({
        paths: ["a", "a", "b"],
        nextOffset: null,
      }),
      findOrphans,
      deleteObject: async () => undefined,
      now: () => 0,
    });

    expect(findOrphans).toHaveBeenCalledTimes(1);
    expect(findOrphans).toHaveBeenCalledWith(["a", "b"]);
  });

  it("stops at the object cap and leaves the rest for the next run", async () => {
    const pages: Record<
      number,
      { paths: string[]; nextOffset: number | null }
    > = {
      0: { paths: ["a", "b"], nextOffset: 2 },
      2: { paths: ["c", "d"], nextOffset: 4 },
    };
    const listPage = vi.fn(async ({ offset }: { offset: number }) => {
      return pages[offset]!;
    });
    const findOrphans = vi.fn(async () => []);

    const summary = await drainOrphanObjects(
      {
        listPage,
        findOrphans,
        deleteObject: async () => undefined,
        now: () => 0,
      },
      { pageSize: 2, maxObjects: 3 },
    );

    expect(listPage).toHaveBeenCalledTimes(2);
    expect(findOrphans).toHaveBeenNthCalledWith(2, ["c"]);
    expect(summary.objectsScanned).toBe(3);
    expect(summary.completed).toBe(false);
    expect(summary.deadlineReached).toBe(false);
  });

  it("stops deleting when the wall-clock deadline is reached", async () => {
    let time = 0;
    const listPage = vi.fn(async () => ({
      paths: ["a", "b"],
      nextOffset: 2,
    }));
    const deleteObject = vi.fn(async () => {
      time += 10;
    });

    const summary = await drainOrphanObjects(
      {
        listPage,
        findOrphans: async (paths) => [...paths],
        deleteObject,
        now: () => time,
      },
      { pageSize: 2, deadlineAt: 5 },
    );

    expect(deleteObject).toHaveBeenCalledTimes(1);
    expect(deleteObject).toHaveBeenCalledWith("a");
    expect(listPage).toHaveBeenCalledTimes(1);
    expect(summary.orphansRemoved).toBe(1);
    expect(summary.deadlineReached).toBe(true);
    expect(summary.completed).toBe(false);
  });

  it("counts a failed delete without stopping the page", async () => {
    const deleteObject = vi.fn(async (path: string) => {
      if (path === "a") throw new Error("storage down");
    });

    const summary = await drainOrphanObjects({
      listPage: async () => ({ paths: ["a", "b"], nextOffset: null }),
      findOrphans: async (paths) => [...paths],
      deleteObject,
      now: () => 0,
    });

    expect(deleteObject).toHaveBeenCalledTimes(2);
    expect(summary.orphansRemoved).toBe(1);
    expect(summary.orphanDeleteFailed).toBe(1);
  });
});

describe("reapAttachments deadline", () => {
  it("does no reap work once the deadline has passed", async () => {
    const deleteObject = vi.fn(async () => undefined);

    await expect(
      reapAttachments({ deleteObject }, { deadlineAt: 0, now: () => 1 }),
    ).resolves.toEqual({ attempted: 0, reclaimed: 0, failed: 0 });
    expect(deleteObject).not.toHaveBeenCalled();
  });
});
