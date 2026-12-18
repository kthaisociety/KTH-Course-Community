import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import type { StudyPlan } from "@/types/study-plan";
import { useStudyPlanWrites } from "./mutations";

/**
 * Writes to the account's plan, several in flight at once.
 *
 * A student dragging two courses in a row makes the second write before the
 * first has answered. The server must see them in that order, and what the
 * page shows must not jump back to the server's plan between them.
 */

const PLAN_KEY = [["studyPlan", "get"], { type: "query" }];

type Request = {
  name: string;
  input: unknown;
  resolve: (value: unknown) => void;
  reject: (reason: unknown) => void;
};

const requests: Request[] = [];

function request(name: string, input: unknown) {
  return new Promise((resolve, reject) => {
    requests.push({ name, input, resolve, reject });
  });
}

const getPlan = vi.fn<() => Promise<StudyPlan | null>>();

vi.mock("@/trpc/client", () => {
  const write = (name: string) => ({
    mutationOptions: (options: object) => ({
      ...options,
      mutationKey: [["studyPlan", name]],
      mutationFn: (input: unknown) => request(name, input),
    }),
  });
  return {
    useTRPC: () => ({
      studyPlan: {
        get: { queryKey: () => PLAN_KEY },
        saveSetup: write("saveSetup"),
        place: write("place"),
        leaveOut: write("leaveOut"),
        dismiss: write("dismiss"),
        reset: write("reset"),
        clear: write("clear"),
      },
    }),
    useTRPCClient: () => ({
      studyPlan: {
        get: { query: () => getPlan() },
        replace: { mutate: (input: unknown) => request("replace", input) },
      },
    }),
  };
});

const STORED: StudyPlan = {
  revision: 4,
  setup: null,
  placements: { SF1625: { ay: 2024, p: 1 } },
  leftOut: [],
  dismissed: {},
};

function setup() {
  requests.length = 0;
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  queryClient.setQueryData(PLAN_KEY, STORED);
  const invalidate = vi.spyOn(queryClient, "invalidateQueries");

  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  }
  const { result } = renderHook(() => useStudyPlanWrites(), {
    wrapper: Wrapper,
  });
  const shown = () => queryClient.getQueryData<StudyPlan>(PLAN_KEY);
  return { result, shown, invalidate };
}

describe("writes to the account's plan", () => {
  it("shows each write at once and sends them one at a time, in order", async () => {
    const { result, shown } = setup();

    act(() => {
      result.current.place.mutate({
        courseCode: "DD2352",
        slot: { ay: 2027, p: 3 },
      });
      result.current.place.mutate({
        courseCode: "DD2352",
        slot: { ay: 2027, p: 4 },
      });
    });

    await waitFor(() =>
      expect(shown()?.placements.DD2352).toEqual({ ay: 2027, p: 4 }),
    );
    expect(requests).toHaveLength(1);
    expect(requests[0]?.input).toEqual({
      courseCode: "DD2352",
      slot: { ay: 2027, p: 3 },
    });

    await act(async () => requests[0]?.resolve({ revision: 5 }));
    await waitFor(() => expect(requests).toHaveLength(2));
    expect(requests[1]?.input).toEqual({
      courseCode: "DD2352",
      slot: { ay: 2027, p: 4 },
    });
  });

  it("refetches once, after the last queued write, even when an earlier one fails", async () => {
    const { result, shown, invalidate } = setup();

    act(() => {
      result.current.leaveOut.mutate({ courseCode: "IV1013", out: true });
      result.current.dismiss.mutate({
        key: "DD1420:prerequisite",
        slot: { ay: 2027, p: 1 },
      });
    });
    await waitFor(() => expect(requests).toHaveLength(1));

    await act(async () => requests[0]?.reject(new Error("network")));
    await waitFor(() => expect(requests).toHaveLength(2));
    // The failed write's change stays until the refetch replaces it, and the
    // write after it is still shown.
    expect(invalidate).not.toHaveBeenCalled();
    expect(shown()?.dismissed).toEqual({
      "DD1420:prerequisite": { ay: 2027, p: 1 },
    });

    await act(async () => requests[1]?.resolve({ revision: 5 }));
    await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(1));
  });

  it("checks an undo against the revision once this tab's earlier writes have landed", async () => {
    const { result, shown } = setup();
    getPlan.mockResolvedValue({ ...STORED, revision: 5 });

    act(() => {
      result.current.place.mutate({ courseCode: "SF1625", slot: null });
      result.current.replace.mutate({
        plan: {
          setup: null,
          placements: { SF1625: { ay: 2024, p: 1 } },
          leftOut: [],
          dismissed: {},
        },
        expected: "latest",
        optimistic: true,
      });
    });
    await waitFor(() =>
      expect(shown()?.placements).toEqual({ SF1625: { ay: 2024, p: 1 } }),
    );
    expect(getPlan).not.toHaveBeenCalled();

    await act(async () => requests[0]?.resolve({ revision: 5 }));
    await waitFor(() => expect(requests).toHaveLength(2));
    expect(requests[1]).toMatchObject({
      name: "replace",
      input: { expectedRevision: 5 },
    });
  });

  it("shows the stored plan when a replacement meets a newer one", async () => {
    const { result, shown } = setup();
    const newer: StudyPlan = { ...STORED, revision: 9, leftOut: ["IV1013"] };

    act(() => {
      result.current.replace.mutate({
        plan: { setup: null, placements: {}, leftOut: [], dismissed: {} },
        expected: 4,
        optimistic: true,
      });
    });
    await waitFor(() => expect(requests).toHaveLength(1));
    expect(requests[0]?.input).toMatchObject({ expectedRevision: 4 });
    expect(shown()?.placements).toEqual({});

    await act(async () =>
      requests[0]?.resolve({ status: "conflict", plan: newer }),
    );
    await waitFor(() => expect(shown()).toEqual(newer));
  });
});
