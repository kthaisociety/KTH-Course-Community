import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../db";
import { courseExaminations } from "../db/schema";
import { replaceCourseExaminations } from "./repository";

const {
  transaction,
  deleteRows,
  where,
  updateRows,
  setValues,
  updateWhere,
  insertRows,
  values,
  onConflictDoUpdate,
} = vi.hoisted(() => ({
  transaction: vi.fn(),
  deleteRows: vi.fn(),
  where: vi.fn(),
  updateRows: vi.fn(),
  setValues: vi.fn(),
  updateWhere: vi.fn(),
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
    updateRows.mockReset().mockReturnValue({ set: setValues });
    setValues.mockReset().mockReturnValue({ where: updateWhere });
    updateWhere.mockReset().mockResolvedValue(undefined);
    insertRows.mockReset().mockReturnValue({ values });
    values.mockReset().mockReturnValue({ onConflictDoUpdate });
    onConflictDoUpdate.mockReset().mockResolvedValue(undefined);
    vi.mocked(db.transaction).mockImplementation(
      (callback) =>
        callback({
          delete: deleteRows,
          insert: insertRows,
          update: updateRows,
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

    await replaceCourseExaminations(
      [{ courseCode: "DD1000", isComplete: true }],
      currentExaminations,
    );

    expect(vi.mocked(db.transaction)).toHaveBeenCalledOnce();
    expect(deleteRows).toHaveBeenCalledWith(courseExaminations);
    expect(where).toHaveBeenCalledOnce();
    expect(updateRows).toHaveBeenCalledOnce();
    expect(setValues).toHaveBeenCalledWith({ examinationDataComplete: true });
    expect(updateWhere).toHaveBeenCalledOnce();
    expect(insertRows).toHaveBeenCalledWith(courseExaminations);
    expect(values).toHaveBeenCalledWith(currentExaminations);
  });

  it("removes stale rows when a current syllabus has no examination modules", async () => {
    await replaceCourseExaminations(
      [{ courseCode: "DD1000", isComplete: true }],
      [],
    );

    expect(vi.mocked(db.transaction)).toHaveBeenCalledOnce();
    expect(deleteRows).toHaveBeenCalledWith(courseExaminations);
    expect(where).toHaveBeenCalledOnce();
    expect(setValues).toHaveBeenCalledWith({ examinationDataComplete: true });
    expect(insertRows).not.toHaveBeenCalled();
  });

  it("marks incomplete coverage unknown without replacing existing rows", async () => {
    await replaceCourseExaminations(
      [{ courseCode: "DD1000", isComplete: false }],
      [],
    );

    expect(vi.mocked(db.transaction)).toHaveBeenCalledOnce();
    expect(deleteRows).not.toHaveBeenCalled();
    expect(updateRows).toHaveBeenCalledOnce();
    expect(setValues).toHaveBeenCalledWith({ examinationDataComplete: false });
    expect(insertRows).not.toHaveBeenCalled();
  });

  it("does nothing when no current syllabus was ingested", async () => {
    await replaceCourseExaminations([], []);

    expect(vi.mocked(db.transaction)).not.toHaveBeenCalled();
  });
});
