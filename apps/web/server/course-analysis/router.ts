import { z } from "zod";
import { baseProcedure, createTRPCRouter } from "../api/trpc";
import { getDigest } from "./service";

/** KTH's own course analyses are public, so this is open to visitors. */
export const courseAnalysisRouter = createTRPCRouter({
  digest: baseProcedure
    .input(z.object({ courseCode: z.string().regex(/^[A-Z0-9]{5,7}$/) }))
    .query(({ input }) => getDigest(input.courseCode)),
});
