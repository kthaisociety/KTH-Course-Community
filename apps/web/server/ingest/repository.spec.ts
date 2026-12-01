import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../db";
import { courseExaminations } from "../db/schema";
import { replaceCourseExaminations } from "./repository";

const {
  transaction,
  deleteRows,
  where,
  insertRows,
  values,
  onConflictDoUpdate,
} = vi.hoisted(() => ({
  transaction: vi.fn(),
  deleteRows: vi.fn(),
  where: vi.fn(),
  insertRows: vi.fn(),
  values: vi.fn(),
  onConflictDoUpdate: vi.fn(),
}));

vi.mock("../db", () => ({ db: { transaction } }));

describe("replaceCourseExaminations", () => {
  beforeEach(() => {
    vi.mocked(db.transaction).mockReset();
    deleteRows.mockReset().mockReturnValue({ where });
    where.mockReset().mockResolvedValue(undefined);
    insertRows.mockReset().mockReturnValue({ values });
    values.mockReset().mockReturnValue({ onConflictDoUpdate });
    onConflictDoUpdate.mockReset().mockResolvedValue(undefined);
    vi.mocked(db.transaction).mockImplementation(
      (callback) =>
        callback({
          delete: deleteRows,
          insert: insertRows,
        } as never) as never,
    );
  });

  it("deletes a covered course's old set before inserting its current set", async () => {
    const currentExaminations = [
      {
        courseCode: "DD1000",
        examCode: "PRO1",
        title: "Project",
        credits: 7.5,
        gradeScaleCode: "AF",
      },
    ];

    await replaceCourseExaminations(["DD1000"], currentExaminations);

    expect(vi.mocked(db.transaction)).toHaveBeenCalledOnce();
    expect(deleteRows).toHaveBeenCalledWith(courseExaminations);
    expect(where).toHaveBeenCalledOnce();
    expect(insertRows).toHaveBeenCalledWith(courseExaminations);
    expect(values).toHaveBeenCalledWith(currentExaminations);
  });

  it("removes stale rows when a current syllabus has no examination modules", async () => {
    await replaceCourseExaminations(["DD1000"], []);

    expect(vi.mocked(db.transaction)).toHaveBeenCalledOnce();
    expect(deleteRows).toHaveBeenCalledWith(courseExaminations);
    expect(where).toHaveBeenCalledOnce();
    expect(insertRows).not.toHaveBeenCalled();
  });

  it("leaves courses without a current syllabus untouched", async () => {
    await replaceCourseExaminations([], []);

    expect(vi.mocked(db.transaction)).not.toHaveBeenCalled();
  });
});
