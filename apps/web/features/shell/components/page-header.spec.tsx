import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AccentTitle, PageHeader } from "./page-header";

describe("PageHeader", () => {
  it("titles the page at heading level one", () => {
    render(<PageHeader title="Saved courses" />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Saved courses" }),
    ).toBeInTheDocument();
  });

  it("carries the supporting line when there is one", () => {
    render(
      <PageHeader
        title="Saved courses"
        subtitle="Keep track of courses you are interested in."
      />,
    );
    expect(
      screen.getByText("Keep track of courses you are interested in."),
    ).toBeInTheDocument();
  });

  // The artboard shows no empty line under a bare title, so the element itself
  // must go rather than render blank and take up its margin.
  it("renders nothing under a bare title", () => {
    const { container } = render(<PageHeader title="Explore" />);
    expect(container.querySelector("h1")?.nextElementSibling).toBeNull();
  });

  it("draws a leading slot before the title", () => {
    render(
      <PageHeader
        title="Elsa Lindqvist"
        subtitle="Private to you."
        leading={<span data-testid="avatar" />}
      />,
    );
    const avatar = screen.getByTestId("avatar");
    const heading = screen.getByRole("heading", { level: 1 });
    expect(
      avatar.compareDocumentPosition(heading) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  // The five routes that pass no slot must keep the header they had, so the
  // row collapses to the title block alone rather than leaving an empty cell.
  it("adds nothing to the row when there is no leading slot", () => {
    const { container } = render(<PageHeader title="Explore" />);
    const row = container.querySelector("h1")?.parentElement?.parentElement;
    expect(row?.children).toHaveLength(1);
  });

  it("uses the named shell breakpoint so tablet containers cannot lose the title", () => {
    const { container } = render(<PageHeader title="Explore courses" />);
    expect(container.firstElementChild).toHaveClass("hidden");
    expect(container.firstElementChild).toHaveClass("@3xl/shell:block");
  });
});

describe("AccentTitle", () => {
  it("sets the second of two words in the brand colour", () => {
    const { container } = render(<AccentTitle>Taken courses</AccentTitle>);
    const accent = container.querySelector("span");
    expect(accent).toHaveTextContent("courses");
    expect(accent).toHaveClass("text-cc-brand");
    expect(container).toHaveTextContent("Taken courses");
  });

  // The rule is for exactly two words. One word has nothing to contrast with,
  // and a longer title would turn mostly blue.
  it.each(["Collections", "About & contact", "Get in touch"])(
    "leaves %s in one colour",
    (title) => {
      const { container } = render(<AccentTitle>{title}</AccentTitle>);
      expect(container.querySelector("span")).toBeNull();
      expect(container).toHaveTextContent(title);
    },
  );
});

describe("PageHeader titles", () => {
  // A person's name is two words too. `/profile` passes it as a node so the
  // surname is not painted as an accent.
  it("draws a node title as given", () => {
    render(<PageHeader title={<>Elsa Lindqvist</>} />);
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent("Elsa Lindqvist");
    expect(heading.querySelector(".text-cc-brand")).toBeNull();
  });

  it("two-tones a string title without changing its accessible name", () => {
    render(<PageHeader title="Saved courses" />);
    const heading = screen.getByRole("heading", {
      level: 1,
      name: "Saved courses",
    });
    expect(heading.querySelector(".text-cc-brand")).toHaveTextContent(
      "courses",
    );
  });
});
