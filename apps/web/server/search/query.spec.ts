import { describe, expect, it } from "vitest";
import { parseSearchQuery } from "./query";

describe("parseSearchQuery", () => {
  it.each([
    "machine learning courses without final exam",
    "machine learning courses without final exams",
    "machine learning courses with no final exams",
  ])("extracts the topic and final-exam filter from %s", (query) => {
    expect(parseSearchQuery(query)).toEqual({
      topicQuery: "machine learning",
      withoutFinalExam: true,
    });
  });

  it("returns an empty topic for a filter-only query", () => {
    expect(parseSearchQuery("courses without final exams")).toEqual({
      topicQuery: "",
      withoutFinalExam: true,
    });
  });

  it("keeps ordinary queries intact", () => {
    expect(parseSearchQuery("machine learning courses")).toEqual({
      topicQuery: "machine learning courses",
      withoutFinalExam: false,
    });
  });

  it("preserves topic words that can also frame a request", () => {
    expect(parseSearchQuery("search engines without final exams")).toEqual({
      topicQuery: "search engines",
      withoutFinalExam: true,
    });
  });

  it("removes request framing at the start without dropping topic words", () => {
    expect(
      parseSearchQuery(
        "please find me courses about search engines without final exams",
      ),
    ).toEqual({
      topicQuery: "search engines",
      withoutFinalExam: true,
    });
  });
});
