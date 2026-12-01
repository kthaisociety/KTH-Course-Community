# Course analyses: what we keep

Source: `https://www.kth.se/kursutveckling/<COURSE_CODE>` ("Kursens utveckling och
historik"). After each course round the course responsible writes a **course analysis**
(kursanalys) from the student survey (usually LEQ), course committee meetings and exam
results. The page embeds every published analysis as JSON
(`window.__compressedData__DATA`), so nothing is read from HTML.

Code: `apps/web/server/ingest/course-analyses/`. Run: `bun run ingest:analyses`.

## Two eras, two levels of detail

| Era | List on the page | What is public |
| --- | --- | --- |
| 2019 to VT2025 period 2 | `analysisDataAdminWeb` | Numbers **and the full analysis as a PDF** |
| VT2025 period 3 onward | `analysisDataCanvas` | Registrations and a "changes" text only. The analysis itself is in the Canvas course room, behind a KTH login, and this ingest does not read it |

So student feedback text exists for older rounds only.

The Canvas grade distribution (`gradingDistribution`, `totalReportedResults`) is **not kept**: it
is usually wrong. In the rows sampled on 2026-11-22, F and FX were always 0 and results
covered only part of the registered students (SF1625 HT2026: 150 of 278).

## Per analysis, from the page (no LLM): `analyses.jsonl`

| Field | Meaning | Era |
| --- | --- | --- |
| `id`, `courseCode`, `source` (`pdf`/`canvas`) | identity | both |
| `semester` | start term, `20231` = VT 2023 | both |
| `roundLabel`, `applicationCodes`, `ladokRoundIds` | which course round(s); join key to `course_rounds` | both |
| `programmeCodes` | programmes the round was given for | both |
| `startDate`, `endDate` | round dates | both (start: Canvas only) |
| `registeredStudents` | registrations | both |
| `passRatePercent` | KTH's examination rate | admin web |
| `changesText` | the course responsible's own words on changes: before VT25 mostly what changed for this round, in Canvas rows mostly what should change for the next | both |
| `examinations` | `TEN1 Tentamen 7.5` | both |
| `pdfUrl` | the analysis PDF | admin web |
| `syllabusStartTerm` | syllabus the round ran under | both |
| `examinerChanged` | no examiner in common with the previous term (examiners are shared by a term's parallel rounds) | both |
| `responsibleChanged` | no course responsible in common with the earlier round that shares the most programmes | both |

Left out on purpose: examiner, course responsible and editor names (read only to set the
change flags; feedback is never grouped per teacher, which would amount to evaluating staff), usernames, the
syllabus boilerplate in `commentExam`.

## Per analysis PDF, read by the LLM: `feedback.jsonl`

Schema: `StudentFeedbackSchema` in `schemas.ts`. Output in English. Every field is null or
empty when the report does not say it; the prompt forbids inferring.

| Field | Why a student cares |
| --- | --- |
| `evaluationMethods`, `surveyRespondents`, `surveyInvited`, `responseRatePercent` | context for the consensus; shown next to it, never used to hide it |
| `workloadHoursPerWeek` {min, max, typical}, `workloadVsExpected` | real workload against the nominal 40 h per 1.5 credits |
| `studentConsensus` | **the feedback point**: what students agree on (see below) |
| `examinationFeedback` | how the exam was received |
| `prerequisiteNotes` | whether prior knowledge was enough |
| `differencesBetweenGroups` | gender, international, disability differences the report notes |
| `teacherOverallImpression` | the teacher's own verdict |
| `changesImplemented`, `plannedChanges` | is the course improving |
| `summary` | two or three sentences |
| `evidence` | short verbatim quotes backing the above |

### `studentConsensus`

The point the site would show for a course round. Students' views only, never the teacher's.

| Field | Values |
| --- | --- |
| `tone` | `positive` / `mixed` / `negative` / null |
| `agreement` | among those who responded: `broad` (most share it) / `split` (opposing groups) / `unclear` (not stated) |
| `headline` | one sentence: what most students said |
| `points[]` | `topic` (teaching, structure, workload, pace, examination, course_material, assignments, prerequisites, support, other), `view`, `statement`, `share`, `heardIn` (`survey` / `meetings` / `both` / `unstated`) |

`share` comes from the report's own wording: "en majoritet" -> `most`, "några" -> `some`,
"någon student" -> `one`. Points with `share` `one` or `few` are left out of the course's
themes, so one student's remark is never shown as the group's view.

Response rates are almost always low (SF1625 VT2024: 25 of 321), so a low rate does not
blank the consensus. Instead the respondent numbers sit beside it, and `heardIn` shows
whether student meetings backed the survey, which carries more weight than a few survey
answers alone.

Each record also carries `textHash`, `promptVersion` and `model`, so a rerun skips work
already done and a prompt change (`PROMPT_VERSION`) redoes only what it affects.

## Per course, over the years: `courses.jsonl` and `preview/<CODE>.html`

`bun run ingest:analyses --stage rollup --codes SF1625` (no key needed). Rounds are split
into **periods** at an examiner change or a syllabus change, since a view only pools across
rounds of the same course. Per period: pass rate (min, median, max), registrations,
recurring consensus themes (a topic and view counted once per round, plus how many rounds
confirmed it in student meetings), median workload, planned changes, and a year-by-year
table with the teacher's change text and a "new course responsible" marker.

SF1625 on 2026-11-22: 37 rounds, 3 periods (HT19-HT22, VT23-VT24, HT24-HT26), split at the
examiner changes in VT23 and HT24. The last period is all Canvas, so it has no student text.

**Is an examiner change at the PDF-to-Canvas switch real?** It is flagged at 27% of switch
boundaries against 6-7% elsewhere, which looked like a format mismatch. It is not: both
sources write examiners the same way, and the rate follows the gap in years, not the source
(2026-11-23, all courses):

| Boundary | Gap ≤ 2 terms | Gap > 2 terms |
|---|---|---|
| PDF to Canvas | 7% of 353 | 27% of 543 |
| Elsewhere | 6% of 3,385 | 20% of 289 |

The last PDF round is often years before the first Canvas round, and examiners do change
over years.

### The digest the app shows: `server/course-analysis/data/digests.json`

One entry per course with anything to show, from `toCourseDigest`:

- **Which period.** The newest period with student text, or else the newest with a pass
  rate. The pass rate and workload are that period's medians, so every figure in the block
  covers the same terms the block names. A later period's pass rate is not mixed in. A rate
  outside 0-100 (KTH's data holds -1 for some rounds) is treated as missing.
- **Highlights.** At most three themes (a topic and a view) raised in at least two rounds.
  The count is the theme's; the line shown is the newest round's wording of it, as one
  example. The catch-all topic `other` is left out: its rounds share nothing.
- **"New examiner since …".** Set when a later period exists. "Later analyses are not
  public" is added only when every later round is in Canvas; later PDF rounds that were not
  read (failed or scanned) are not described as private.
- **No names.** `mentionsPerson` drops any statement with a placeholder, a title (Prof, Dr,
  docent, lektor), an `@`, or two capitalised words in a row, at the start too ("Anna Berg was helpful"). The newest clean
  wording is used instead, or the theme is left out. Course names in title case are dropped
  too; that is the cheap side of the trade.

## Privacy

What the app shows must never name a person. What is sent to the LLM may: the PDFs name
the examiner and teachers, and input redaction is a courtesy, not the guard. The guard is
on the output: the digest keeps no names by construction (figures, terms, and highlights
that passed `mentionsPerson`), and the full extraction stays in the gitignored output folder.

The PDF is never written to disk: it is downloaded, its text extracted, and only the text
after `redactPersonalData` is kept in `text/`. Redaction removes e-mail addresses, names
on role-labelled lines ("Kursansvarig lärare:", "Course responsible teacher:", "Lärare
Bo Test, ...", "Kursansvarig ch examinator:"), and names and phone numbers on any line that
held an e-mail. A label needs a real role word: "Course: Linear Algebra" keeps its value.
The patterns are bounded so that no line can make them backtrack exponentially (a spec times
200 repeats). Names mid-line ("SF1625 VT24 Kursansvarig Bo Test") and phone numbers on lines
without an e-mail are not caught, and are sent to the model. The extract stage redacts
again before sending, so a text scraped before a rule was added still gets it.

`apps/web/.course-analyses*` is in `.gitignore` and `.dockerignore`, so the texts never
reach the repository or a Docker build context.

## Running it

```bash
bun run ingest:analyses --codes SF1625,DD1310        # scrape named courses
bun run ingest:analyses --limit 50                   # first 50 courses KTH lists
bun run ingest:analyses                              # every current course (~4,800)
bun run ingest:analyses --stage extract --limit 20   # LLM on 20 scraped analyses
```

Output goes to `apps/web/.course-analyses/` (gitignored): `analyses.jsonl`,
`feedback.jsonl`, `scraped-courses.txt`, `text/`. Both stages resume.

The extract stage needs `AI_GATEWAY_API_KEY` in `apps/web/.env.local`. The model defaults to
`anthropic/claude-haiku-4.5` and can be set with `--model` or `COURSE_ANALYSIS_MODEL`.

**Not yet verified:** the extract stage has not run against a live model (no key was
available), and the default model id is not checked against the gateway's catalogue. The
schema does convert: `Output.object` produces a JSON schema with all 16 fields.

## Measured: every current course (2026-11-23)

- Listing all courses takes about 3 minutes (1,742 search queries); the scrape then
  takes about 15 minutes at concurrency 6.
- 4,819 courses: 2,639 had analyses, 8,089 analyses, 3,485 PDFs with text. 53 PDFs have
  no text layer (scans) and are kept as empty text, skipped by extract.
- About 175 course pages answer HTTP 500 every time (KTH's side; e.g. A11HNA, AF212V,
  HS201X). They are logged, not marked done, and tried again on the next run.
- A PDF that times out or fails to download withholds its course's done marker, so the
  next run fetches it again. A PDF that is not a valid PDF (SF1624HT2021_50136) is
  recorded as empty text and not refetched.

## Getting it to staging and production

Nothing runs in the deployed app except reading `server/course-analysis/data/digests.json`.
The pipeline runs on a developer machine, like `ingest:programmes`:

```bash
bun run ingest:analyses                              # scrape (no key)
bun run ingest:analyses --stage extract              # LLM, needs AI_GATEWAY_API_KEY
bun run ingest:analyses --stage rollup               # writes digests.json
```

Then commit `digests.json`. The image built from `main` (`Dockerfile.web`) carries it:
`next.config.ts` traces the folder into the standalone build, and the standalone
`server.js` changes directory to `apps/web`, where the repository resolves the path.
Checked with a local `bun run build`. The endpoint is a `baseProcedure`, but the tRPC
context reads the session, so the deployed app needs its usual `DATABASE_URL`.

## Not done yet

- Extract has not run against a live model (see above).
- Not in the database: digests are a committed file, as the programme data is (`server/programme/repository.ts`).
- Scanned PDFs without a text layer are skipped, not OCR'd.
- Analyses from VT25 period 3 on are in Canvas behind a login and are not read.
