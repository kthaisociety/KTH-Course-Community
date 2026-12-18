import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { describe, expect, it, vi } from "vitest";
import type { StudyPlan } from "@/types/study-plan";
import { planStore, readPlan } from "../lib/plan-storage";
import { useBrowserPlanImport } from "./use-browser-plan-import";

/**
 * A plan this browser held before plans moved to the account, met by the
 * student signing in. The browser copy may go only once the account holds it,
 * and only the keys that were sent.
 */

const PLAN_KEY = [["studyPlan", "get"], { type: "query" }];

type Request = {
  input: { expectedRevision: number | null; plan: unknown };
  resolve: (value: unknown) => void;
};

const requests: Request[] = [];
const getPlan = vi.fn<() => Promise<StudyPlan | null>>();

vi.mock("sonner", () => ({ toast: vi.fn() }));

vi.mock("@/trpc/client", () => ({
  useTRPC: () => ({
    studyPlan: {
      get: {
        queryKey: () => PLAN_KEY,
        queryOptions: (_input: unknown, options: object) => ({
          ...options,
          queryKey: PLAN_KEY,
          queryFn: () => getPlan(),
        }),
      },
      ...Object.fromEntries(
        ["saveSetup", "place", "leaveOut", "dismiss", "reset", "clear"].map(
          (name) => [
            name,
            {
              mutationOptions: (options: object) => ({
                ...options,
                mutationKey: [["studyPlan", name]],
              }),
            },
          ],
        ),
      ),
    },
  }),
  useTRPCClient: () => ({
    studyPlan: {
      get: { query: () => getPlan() },
      replace: {
        mutate: (input: Request["input"]) =>
          new Promise((resolve) => {
            requests.push({ input, resolve });
          }),
      },
    },
  }),
}));

const SETUP = {
  programme: "CDATE",
  intake: "20242",
  master: null,
  track: null,
  masterTrack: null,
  summer: false,
};

function accountPlan(placements: StudyPlan["placements"]): StudyPlan {
  return {
    revision: 3,
    setup: { ...SETUP, continuation: null },
    placements,
    leftOut: [],
    dismissed: {},
  };
}

function render(stored: StudyPlan | null) {
  requests.length = 0;
  getPlan.mockReset();
  getPlan.mockResolvedValue(stored);
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  }
  return renderHook(
    () => useBrowserPlanImport({ userId: "u1", signedIn: true }),
    { wrapper: Wrapper },
  ).result;
}

describe("a plan this browser holds, met at sign-in", () => {
  it("moves the student's own plan into an empty account without asking, then retires it", async () => {
    planStore.saveSetup("u1", SETUP);
    planStore.place("u1", "SF1625", { ay: 2024, p: 1 });
    const result = render(null);

    await waitFor(() => expect(requests).toHaveLength(1));
    expect(requests[0]?.input).toMatchObject({
      expectedRevision: null,
      plan: { placements: { SF1625: { ay: 2024, p: 1 } } },
    });
    expect(readPlan("u1").placements).toEqual({ SF1625: { ay: 2024, p: 1 } });

    getPlan.mockResolvedValue(accountPlan({ SF1625: { ay: 2024, p: 1 } }));
    await act(async () =>
      requests[0]?.resolve({ status: "saved", revision: 1 }),
    );
    await waitFor(() => expect(result.current.run).toBe("done"));
    expect(readPlan("u1").setup).toBeNull();
    expect(readPlan("u1").placements).toEqual({});
    expect(requests).toHaveLength(1);
  });

  it("offers a visitor's plan and sends nothing until it is taken", async () => {
    planStore.place("", "DD2352", { ay: 2027, p: 3 });
    const result = render(null);

    await waitFor(() =>
      expect(result.current.handoff).toEqual({
        action: "offer",
        owner: "",
        replacing: false,
      }),
    );
    expect(requests).toHaveLength(0);

    act(() => result.current.accept());
    await waitFor(() => expect(requests).toHaveLength(1));

    // Another tab, while the write is on its way: never sent, so it stays.
    planStore.leaveOut("", "IV1013", true);
    getPlan.mockResolvedValue({
      ...accountPlan({ DD2352: { ay: 2027, p: 3 } }),
      setup: null,
    });
    await act(async () =>
      requests[0]?.resolve({ status: "saved", revision: 1 }),
    );
    await waitFor(() => expect(result.current.run).toBe("done"));
    expect(readPlan("")).toMatchObject({ placements: {}, leftOut: ["IV1013"] });
  });

  it("keeps the browser's plan when the account changed before it was replaced", async () => {
    planStore.saveSetup("u1", SETUP);
    planStore.place("u1", "SF1625", { ay: 2025, p: 3 });
    const stored = accountPlan({ SF1625: { ay: 2024, p: 1 } });
    const result = render(stored);

    await waitFor(() =>
      expect(result.current.handoff).toEqual({
        action: "offer",
        owner: "u1",
        replacing: true,
      }),
    );
    act(() => result.current.accept());
    await waitFor(() => expect(requests).toHaveLength(1));
    expect(requests[0]?.input.expectedRevision).toBe(3);

    const newer = { ...stored, revision: 4 };
    await act(async () =>
      requests[0]?.resolve({ status: "conflict", plan: newer }),
    );
    await waitFor(() => expect(result.current.run).toBe("idle"));
    expect(toast).toHaveBeenCalled();
    expect(readPlan("u1").placements).toEqual({ SF1625: { ay: 2025, p: 3 } });
  });

  it("retires a browser copy the account already holds, without a write", async () => {
    planStore.saveSetup("u1", SETUP);
    planStore.place("u1", "SF1625", { ay: 2024, p: 1 });
    render(accountPlan({ SF1625: { ay: 2024, p: 1 } }));

    await waitFor(() => expect(readPlan("u1").setup).toBeNull());
    expect(readPlan("u1").placements).toEqual({});
    expect(requests).toHaveLength(0);
  });
});
