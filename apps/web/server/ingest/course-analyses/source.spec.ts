import { describe, expect, it } from "vitest";
import {
  analysisPdfUrl,
  decodeKursutvecklingPage,
  formatExamination,
  people,
  redactPersonalData,
  syllabusFor,
  toCourseAnalyses,
} from "./source";

// Shaped like /kursutveckling/SF1625 on 2026-11-22, with invented people.
const PAGE = {
  courseCode: "XX1000",
  courseData: { courseTitle: "Testkurs" },
  browserConfig: {
    storageUri: "https://example.blob/container/",
  },
  analysisDataAdminWeb: {
    "2023": [
      {
        _id: "XX1000VT2023_60823",
        courseCode: "XX1000",
        analysisName: "CDATE1 m.fl. ( Startdatum 2023-01-17, Svenska )",
        semester: "20231",
        programmeCodes: "CDATE, CLGYM",
        applicationCodes: "60823",
        ladokUIDs: ["395ab7e2"],
        examinationRounds: ["TEN1;Tentamen;7,5;hp;Betygsskala;A, B, C"],
        registeredStudents: "179",
        registeredStudentsLadok: 179,
        examinationGrade: "68.2%",
        examinationGradeLadok: 68.2,
        endDate: "2023-03-17",
        endDateLadok: "2023-03-17",
        alterationText: "<p>Inga förändringar.</p>",
        isPublished: true,
        publishedDate: "2023-10-31T14:05:34.483Z",
        analysisFileName: "analysis-XX1000VT2019_2-20200116-15:23.pdf",
        changedBy: "someuser",
        examiners: "Anna Exempel",
      },
      {
        _id: "XX1000VT2023_draft",
        courseCode: "XX1000",
        semester: "20231",
        isPublished: false,
      },
    ],
  },
  analysisDataCanvas: {
    "2025": [
      {
        id: "e8278da5-uuid",
        courseCode: "XX1000",
        analysisName: "CDATE1 2025-60188",
        semester: "20251",
        programmeCodes: "CDATE",
        applicationCodes: "60188",
        ladokUIDs: ["e8278da5-uuid"],
        examinationRounds: ["TEN1;Tentamen;7.5;credits;Grading scale;A"],
        registeredStudents: 210,
        totalReportedResults: 73,
        gradingDistribution: { A: 5, B: 7, C: 15, D: 17, E: 29, FX: 0, F: 0 },
        startDate: "2025-01-14",
        endDate: "2025-03-16",
        alterationText: "Workshops infördes.",
      },
    ],
  },
};

const html = `<script>window.__compressedData__DATA = "${encodeURIComponent(JSON.stringify(PAGE))}";</script>`;

describe("decodeKursutvecklingPage + toCourseAnalyses", () => {
  const rows = toCourseAnalyses(decodeKursutvecklingPage(html));

  it("keeps published admin-web rows and every Canvas row, oldest first", () => {
    expect(rows.map((r) => [r.id, r.source])).toEqual([
      ["XX1000VT2023_60823", "pdf"],
      ["e8278da5-uuid", "canvas"],
    ]);
  });

  it("maps admin-web numbers from Ladok and builds an escaped PDF URL", () => {
    const [pdf] = rows;
    expect(pdf).toMatchObject({
      registeredStudents: 179,
      passRatePercent: 68.2,
      programmeCodes: ["CDATE", "CLGYM"],
      applicationCodes: ["60823"],
      examinations: ["TEN1 Tentamen 7.5"],
      changesText: "Inga förändringar.",
      publishedDate: "2023-10-31",
      pdfUrl:
        "https://example.blob/container/analysis-XX1000VT2019_2-20200116-15%3A23.pdf",
    });
  });

  it("does not keep the Canvas grade distribution, which is unreliable", () => {
    const canvas = rows[1];
    expect(canvas).not.toHaveProperty("gradeDistribution");
    expect(canvas).not.toHaveProperty("reportedResults");
    expect(canvas.registeredStudents).toBe(210);
    expect(canvas.passRatePercent).toBeNull();
    expect(canvas.pdfUrl).toBeNull();
  });

  it("drops people's names and usernames", () => {
    const json = JSON.stringify(rows);
    expect(json).not.toContain("Anna Exempel");
    expect(json).not.toContain("someuser");
  });

  it("fails loudly on a page without embedded data", () => {
    expect(() => decodeKursutvecklingPage("<html></html>")).toThrow();
  });
});

describe("redactPersonalData", () => {
  it("removes the name under the form's 'carried out by' question", () => {
    const text =
      "Course analysis carried out by (name, e-mail):\nAnna Exempel, anna@kth.se\nDESCRIPTION";
    const out = redactPersonalData(text);
    expect(out).not.toContain("Anna");
    expect(out).toContain("DESCRIPTION");
  });

  it("removes names on labelled lines in the older Swedish template", () => {
    const out = redactPersonalData(
      "Kursansvarig: Anna Exempel\nExaminator: Bo Test, Cia Prov\nAntal studenter: 39",
    );
    expect(out).toBe(
      "Kursansvarig: [redacted]\nExaminator: [redacted]\nAntal studenter: 39",
    );
  });

  it.each([
    [
      "Kursansvarig lärare: Bo Test, bo@kth.se",
      "Kursansvarig lärare: [redacted]",
    ],
    [
      "Examinator och kursansvarig: Bo Test",
      "Examinator och kursansvarig: [redacted]",
    ],
    [
      "Course responsible teacher: Bo Test <bo@kth.se>",
      "Course responsible teacher: [redacted]",
    ],
    [
      "Kursansvarig ch examinator: Bo Test",
      "Kursansvarig ch examinator: [redacted]",
    ],
    ["Examiner & teacher: Bo Test", "Examiner & teacher: [redacted]"],
    ["Lärare i kursen: Bo Test", "Lärare i kursen: [redacted]"],
    ["Course Leader: Bo Test", "Course Leader: [redacted]"],
    [
      "Kursledare och föreläsare: Bo Test",
      "Kursledare och föreläsare: [redacted]",
    ],
    [
      "Course responsible and examinor: Bo Test",
      "Course responsible and examinor: [redacted]",
    ],
    [
      "Course responsible teacher and organizer: Bo Test, Professor,",
      "Course responsible teacher and organizer: [redacted]",
    ],
    ["Lärare Bo Test, Cia Prov", "Lärare [redacted]"],
  ])("removes names under the label in %j", (line, expected) => {
    expect(redactPersonalData(line)).toBe(expected);
  });

  it("removes names and phone numbers on a contact line", () => {
    expect(
      redactPersonalData("Bo Test (föreläsningar) bo@kth.se 790 7215"),
    ).toBe("[redacted] (föreläsningar) [e-mail] [phone]");
  });

  it("joins LaTeX-style umlauts before matching labels", () => {
    expect(redactPersonalData("Undervisande l¨arare: Bo Test")).toBe(
      "Undervisande lärare: [redacted]",
    );
  });

  it("stays fast on long runs of joining words", () => {
    const started = performance.now();
    redactPersonalData(`Lärare${" och".repeat(200)} x`);
    redactPersonalData(`Lärare Ab ${"A".repeat(200)}!`);
    redactPersonalData(`Lärare Ab Cd${" Ef".repeat(200)} x!`);
    expect(performance.now() - started).toBeLessThan(200);
  });

  it("leaves prose that starts with a role word", () => {
    const line = "Kursansvarig anser att kursen över lag är väl fungerande";
    expect(redactPersonalData(line)).toBe(line);
    const comment = "Teacher comment: All students found the labs useful.";
    expect(redactPersonalData(comment)).toBe(comment);
    const title = "Course title: Linear Algebra";
    expect(redactPersonalData(title)).toBe(title);
    for (const kept of [
      "Course: Linear Algebra and Calculus",
      "Kursen: Grundläggande Programmering",
      "The course: Very Good",
    ]) {
      expect(redactPersonalData(kept)).toBe(kept);
    }
    expect(redactPersonalData("Lärare Email Telefon")).toBe(
      "Lärare Email Telefon",
    );
  });

  it("removes a name given inline", () => {
    expect(
      redactPersonalData(
        "Kursanalysen är genomförd av Anna Exempel, examinator och lärare",
      ),
    ).toBe("Kursanalysen är genomförd av [redacted], examinator och lärare");
  });

  it("removes e-mail addresses, even when a line break cuts the domain", () => {
    expect(redactPersonalData("mail anna.e@kth.se or bo@sektione\nn.se")).toBe(
      "mail [e-mail] or [e-mail]\nn.se",
    );
  });
});

describe("helpers", () => {
  it("formats an examination", () => {
    expect(formatExamination("LAB1;Laboration;1,5;hp;Betygsskala;P, F")).toBe(
      "LAB1 Laboration 1.5",
    );
  });
  it("escapes colons in PDF file names", () => {
    expect(analysisPdfUrl("a-15:23.pdf", "https://x/")).toBe(
      "https://x/a-15%3A23.pdf",
    );
  });
});

describe("change flags", () => {
  const round = (
    id: string,
    semester: string,
    programmes: string,
    responsibles: string,
    examiners: string,
  ) => ({
    _id: id,
    courseCode: "XX1000",
    semester,
    programmeCodes: programmes,
    responsibles,
    examiners,
    isPublished: true,
  });
  const page = {
    courseCode: "XX1000",
    courseData: { syllabusPeriods: { "20182": {}, "20222": {} } },
    analysisDataAdminWeb: {
      all: [
        round("a", "20192", "CDATE", "Anna A", "Eva E"),
        round("b", "20192", "CMETE", "Bo B", "Eva E"),
        round("c", "20202", "CDATE", "Anna A", "Eva E, Fia F"),
        round("d", "20202", "CMETE", "Cia C", "Eva E, Fia F"),
        round("e", "20222", "CDATE, CMETE", "Bo B", "Gus G"),
        round("f", "20231", "CMETE, CLGYM", "Cia C", "Gus G"),
        round("g", "20231", "CDATE, CLGYM", "Anna A", "Gus G"),
        round("h", "20232", "CMETE, CLGYM", "Cia C", "Gus G"),
      ],
    },
  };
  const html = `<script>window.__compressedData__DATA = "${encodeURIComponent(JSON.stringify(page))}";</script>`;
  const rows = Object.fromEntries(
    toCourseAnalyses(decodeKursutvecklingPage(html)).map((r) => [r.id, r]),
  );

  it("flags an examiner change only when no examiner carries over", () => {
    expect(rows.a.examinerChanged).toBeNull();
    expect(rows.c.examinerChanged).toBe(false); // Eva stays, Fia joins
    expect(rows.e.examinerChanged).toBe(true);
  });

  it("compares course responsibles per programme, not across parallel rounds", () => {
    expect(rows.b.responsibleChanged).toBeNull(); // first CMETE round
    expect(rows.c.responsibleChanged).toBe(false); // CDATE keeps Anna
    expect(rows.d.responsibleChanged).toBe(true); // CMETE: Bo -> Cia
  });

  it("matches the round with most programmes in common, not one shared code", () => {
    // h shares CLGYM with g (newer) but CMETE and CLGYM with f.
    expect(rows.h.responsibleChanged).toBe(false);
  });

  it("assigns each round the syllabus in force and keeps no names", () => {
    expect(rows.a.syllabusStartTerm).toBe("20182");
    expect(rows.e.syllabusStartTerm).toBe("20222");
    expect(JSON.stringify(rows)).not.toMatch(/Anna|Eva|Gus/i);
  });

  it("helpers", () => {
    expect([...people("Anna A, Bo B och Cia C")]).toEqual([
      "anna a",
      "bo b",
      "cia c",
    ]);
    expect(syllabusFor("20172", ["20182"])).toBeNull();
  });
});
