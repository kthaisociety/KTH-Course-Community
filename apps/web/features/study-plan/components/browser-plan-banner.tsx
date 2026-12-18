"use client";

import { Check } from "lucide-react";
import { useState } from "react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Spinner } from "@/components/ui/spinner";
import type { HandoffRun } from "../hooks/use-browser-plan-import";
import type { Handoff } from "../lib/browser-handoff";

type Props = {
  handoff: Handoff;
  run: HandoffRun;
  onAccept: () => void;
  onRetry: () => void;
  onDismiss: () => void;
};

/**
 * Moving this browser's plan into the account, above the plan.
 *
 * The rows are Saved's import rows (`features/saved`'s
 * `GuestSavesImportBanner`), drawn from
 * `docs/design_ref/2026-12-08/Course Community - Saved.dc.html`: the offer on
 * `--cc-surface`, the running and done rows on `--cc-pill`, and the failure in
 * the danger tint. No artboard draws the plan's hand-off, so this reuses the
 * nearest one rather than inventing a second look for the same act.
 *
 * Replacing a plan the account already holds is asked twice: the row offers
 * it, and a dialog says what is replaced, because the account's plan is the
 * one every other device shows.
 */
export function BrowserPlanBanner({
  handoff,
  run,
  onAccept,
  onRetry,
  onDismiss,
}: Props) {
  const [confirming, setConfirming] = useState(false);

  if (run === "running")
    return (
      <div
        aria-live="polite"
        className="flex items-center gap-2.5 rounded-[4px] border border-cc-rule2 bg-cc-pill px-[14px] py-3 text-[12.5px] text-cc-brand"
      >
        <Spinner />
        Moving this browser's plan to your account…
      </div>
    );

  if (run === "done")
    return (
      <div
        aria-live="polite"
        className="flex items-center gap-2.5 rounded-[4px] border border-cc-rule2 bg-cc-pill px-[14px] py-3 text-[12.5px] text-cc-brand"
      >
        <Check size={15} strokeWidth={2.2} aria-hidden className="shrink-0" />
        <span className="flex-1">
          Your plan is in your account now, so it's the same on every device.
        </span>
        <DismissButton onDismiss={onDismiss} />
      </div>
    );

  if (run === "failed")
    return (
      <div
        aria-live="polite"
        className="flex items-center gap-3 rounded-[4px] border border-cc-danger-tint-border bg-cc-danger-tint px-[14px] py-3 text-[12.5px] text-cc-danger-ink"
      >
        <span className="flex-1">
          This browser's plan couldn't be moved to your account. It's still
          saved here.
        </span>
        <button
          type="button"
          onClick={onRetry}
          className="flex h-[30px] cursor-pointer items-center rounded-[4px] bg-cc-btn px-3 font-semibold text-[12.5px] text-cc-btn-fg hover:opacity-[0.88]"
        >
          Try again
        </button>
      </div>
    );

  if (handoff.action !== "offer") return null;

  const fromVisitor = handoff.owner === "";
  const message = handoff.replacing
    ? fromVisitor
      ? "This browser has a study plan from before you signed in, and it's different from the one in your account."
      : "This browser has an older copy of your study plan, and it's different from the one in your account."
    : "You made a study plan on this browser before signing in.";

  return (
    <>
      <div className="flex items-center gap-3 rounded-[4px] border border-cc-rule2 bg-cc-surface px-[14px] py-3 text-[12.5px] text-cc-ink2">
        <span className="flex-1">{message}</span>
        <button
          type="button"
          onClick={() => (handoff.replacing ? setConfirming(true) : onAccept())}
          className="flex h-[30px] shrink-0 cursor-pointer items-center rounded-[4px] bg-cc-btn px-3 font-semibold text-[12.5px] text-cc-btn-fg hover:opacity-[0.88]"
        >
          {handoff.replacing
            ? "Use this browser's plan"
            : "Add it to my account"}
        </button>
        <DismissButton onDismiss={onDismiss} />
      </div>
      <ConfirmDialog
        request={
          confirming
            ? {
                eyebrow: "Study plan",
                title: "Replace the plan in your account?",
                body: "The plan saved in this browser replaces the one in your account, on every device. Export your account's plan first if you might want it back.",
                cancelLabel: "Keep my account's plan",
                actionLabel: "Replace it",
              }
            : null
        }
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          onAccept();
        }}
      />
    </>
  );
}

function DismissButton({ onDismiss }: { onDismiss: () => void }) {
  return (
    <button
      type="button"
      onClick={onDismiss}
      aria-label="Dismiss"
      className="cursor-pointer text-cc-muted leading-none hover:text-cc-ink"
    >
      ×
    </button>
  );
}
