import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BrowserPlanBanner } from "./browser-plan-banner";

function renderBanner(props: Partial<Parameters<typeof BrowserPlanBanner>[0]>) {
  const handlers = {
    onAccept: vi.fn(),
    onRetry: vi.fn(),
    onDismiss: vi.fn(),
  };
  render(
    <BrowserPlanBanner
      handoff={{ action: "none" }}
      run="idle"
      {...handlers}
      {...props}
    />,
  );
  return handlers;
}

describe("BrowserPlanBanner", () => {
  it("takes a plan into an empty account in one click", () => {
    const { onAccept } = renderBanner({
      handoff: { action: "offer", owner: "", replacing: false },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Add it to my account" }),
    );
    expect(onAccept).toHaveBeenCalledTimes(1);
  });

  it("asks again before replacing the plan the account holds", () => {
    const { onAccept } = renderBanner({
      handoff: { action: "offer", owner: "u1", replacing: true },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Use this browser's plan" }),
    );
    expect(onAccept).not.toHaveBeenCalled();
    expect(
      screen.getByText("Replace the plan in your account?"),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Replace it" }));
    expect(onAccept).toHaveBeenCalledTimes(1);
  });

  it("says the plan is still in this browser when the move fails", () => {
    const { onRetry } = renderBanner({ run: "failed" });
    expect(screen.getByText(/It's still saved here/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("draws nothing with nothing to offer", () => {
    const { container } = render(
      <BrowserPlanBanner
        handoff={{ action: "retire", owner: "u1" }}
        run="idle"
        onAccept={() => {}}
        onRetry={() => {}}
        onDismiss={() => {}}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
