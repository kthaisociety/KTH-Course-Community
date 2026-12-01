import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("node:fs/promises", () => ({ readFile: vi.fn() }));
const fs = await import("node:fs/promises");
const readFile = vi.mocked(fs.readFile);

const file = JSON.stringify({
  builtAt: "2026-11-23",
  digests: { SF1625: { courseCode: "SF1625" } },
});

describe("findDigest", () => {
  beforeEach(() => {
    vi.resetModules();
    readFile.mockReset();
  });

  it("reads the file once and answers from it", async () => {
    readFile.mockResolvedValue(file);
    const { findDigest } = await import("./repository");
    await expect(findDigest("SF1625")).resolves.toEqual({
      courseCode: "SF1625",
    });
    await expect(findDigest("XX1000")).resolves.toBeNull();
    expect(readFile).toHaveBeenCalledTimes(1);
  });

  it("does not remember a missing file", async () => {
    readFile.mockRejectedValueOnce(new Error("ENOENT"));
    readFile.mockResolvedValueOnce(file);
    const { findDigest } = await import("./repository");
    await expect(findDigest("SF1625")).resolves.toBeNull();
    await expect(findDigest("SF1625")).resolves.toEqual({
      courseCode: "SF1625",
    });
  });
});
