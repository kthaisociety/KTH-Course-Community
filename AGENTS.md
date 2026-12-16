# KTH-Course-Community

Bun workspace monorepo (`workspaces: ["apps/*"]`). The only app is `apps/web`: Next.js 16 hosts the UI, Better Auth, Drizzle/Postgres, and the tRPC API. There is no `packages/` workspace yet.

## Quick Reference

- Package manager: `bun@1.3.14`
- App: `apps/web` (`kth-course-community-web`)
- Install: `bun i`
- Dev: `bun run dev` → http://localhost:3000
- Test: `bun run test:web` (Vitest, `apps/web/server/**/*.spec.ts`)
- Lint / format: `bun run lint` / `bun run format` (Biome)
- Local DB: `docker compose up -d` (Postgres on 127.0.0.1:5438), then `bun run db:migrate`. Schema changes: `bun run db:generate`, then `bun run db:migrate`, and commit the migration
- Container start: `apps/web/scripts/migrate-on-start.ts` applies the committed migrations before the server, only when `MIGRATE_ON_START=true` (see `Dockerfile.web`)
- Ingest: `bun run ingest` (`--test` for 50 random courses, `--test <n>` for n)
- Jobs in a deployed container: ingest, search reindexing, and both backfills are bundled into the image as `apps/web/scripts/*.mjs` and run with `node` from the container's terminal (README, "Run a Job in a Deployed Container")
- Rebuild search embeddings and full-text vectors from stored data: `bun run reindex:search`
- Evaluate search ranking on a fixed-seed, department-stratified sample: `bun run evaluate:search`
- Programme syllabi for the study plan: `bun run ingest:programmes` (optional `--cache <dir>`; commit `server/programme/data/`)
- Backfill earned personalization tiers: `bun run backfill:tiers` (idempotent; only ever raises)
- Backfill missing graph nodes: `bun run backfill:placements` (idempotent; places app users who have none)

Run scripts from the repo root. Env lives in `apps/web/.env.local` (see `apps/web/.env.example`). Path alias `@/*` → `apps/web/*`.

## Layout

```
apps/web/
  app/                      # routes and layouts only
  features/<name>/          # product UI
    api/                    # tRPC useQuery / useMutation hooks
    components/             # feature UI
    hooks/                  # feature-local UI state
    index.ts                # cross-feature API (hooks + shared UI)
  components/ui/            # shadcn primitives
  lib/                      # browser helpers
  types/                    # shared server + UI types
  trpc/                     # browser tRPC client + QueryClient
  server/
    <domain>/               # one folder per domain: course, reviews, search,
      router.ts             #   user, feedback, health
      service.ts            # router = thin tRPC procedures
      repository.ts         # service = business logic, repository = Drizzle
      service.spec.ts       # colocated test
    api/root.ts             # register routers
    api/trpc.ts             # context, baseProcedure, protectedProcedure
    db/                     # schema, client, drizzle-kit, migrations
    auth.ts                 # Better Auth
    ai.ts                   # embeddings (search/ingest)
    ingest/                 # kth.se course pages → Postgres (ADR 0012); programmes/ = kth.se syllabi → server/programme/data
    programme/              # programme syllabi served from committed JSON (ADR 0011)
    text/                   # domain-neutral HTML → text
    email/                  # SES magic-link mail
    http/                   # request-shaping helpers shared by app/api routes
```

## Conventions

- `app/` only routes. A page imports the route component from `features/<name>/components`, not from the feature barrel.
- Feature `index.ts` is the cross-feature API. Other features import hooks/shared UI from `@/features/<name>`.
- A feature route is one component (data + layout). Split a child only when it has its own name (`CourseCard`, `ReviewCard`), not a Screen/View pair.
- Do not put tRPC routers under `features/`.
- Server code is grouped **by domain, not by layer**: everything for one domain lives in `server/<domain>/`. Adding an endpoint means editing one folder.
- Layers within a domain: router → service → repository → `db`. Routers stay thin: validate input, pick `baseProcedure` or `protectedProcedure`, call the service. Services hold business logic. Repositories import `db` and run queries.
- These layers are **enforced by Biome**, not just convention: a router importing a `repository`, or a repository importing a `service`/`router`, fails `bun run lint`. See the `noRestrictedImports` overrides in `biome.json`.
- Cross-domain calls go service → service (e.g. `search/service.ts` imports `../course/service`). Routers never import another domain's router; compose them in `server/api/root.ts`.
- Feature `api/` exposes wrapped `useQuery` / `useMutation` hooks, not raw queryOptions factories.
- `protectedProcedure` is the real auth gate (`ctx.session.user`), and now the only one: there is no `proxy.ts` (Next 16's name for `middleware.ts`). Every page renders for a signed-out visitor — `/profile` and `/saved` draw their own signed-out state, `/taken` lets a guest read a transcript and asks for the account at the keep step. Nothing a signed-out caller does writes a row.
- Browser calls same-origin `/api/trpc` and `/api/auth`. Multipart uploads stay off tRPC: the transcript PDF POSTs to `/api/user/transcript`, and it is the only one. `users.image` is a Better Auth column filled by the Google/GitHub profile at sign-in — nothing in this app writes it, so a magic-link account has none. Better Auth is left on its defaults, so linking a second provider to an existing account does not overwrite the column either: whichever provider created the row keeps the picture. Every surface that shows who is signed in draws it through `UserAvatar` from `@/features/auth`, which falls back to initials from `lib/identity.ts`.
- Every multipart route in `app/api/` caps its body with `capRequestBody` from `server/http/body-cap.ts` **before** calling `request.formData()`, which buffers the whole body before anything can read a file's size. `server/http/` is domain-neutral on purpose: the cap began life under `server/ingest/transcript/`, where the second multipart route of the day could not find it and buffered whatever a signed-in caller sent.
- Tests colocate as `*.spec.ts` next to server code; mock repositories, not the database.
- Domain words: `CONTEXT.md`. Decisions: `docs/adr/NNNN-slug.md`.
- Design: `docs/design_ref/` holds the artboards, in one dated folder per export.
  **The newest dated folder is the authority** — today `docs/design_ref/2026-12-08/`.
  It governs layout, spacing, type, colour, copy, states and responsive behaviour.
  Where it contradicts the schema or `CONTEXT.md`, those win and the design adapts by
  the smallest edit that keeps it intact. Style against the `--cc-*` tokens, which
  mirror its `cc-theme.css`.
- 2026-12-08 is the KTH AI Society rebrand, and it is two layers: `cc-theme.css` and
  `rebrand/` restate colour, type, corner radius and the logo, and the
  `Course Community - *.dc.html` artboards are carried over unrevised for layout,
  copy and states. Where the two disagree on how something looks, the rebrand layer
  wins; `docs/design_ref/2026-12-08/README.md` lists the rules.
- Cite an artboard by its full dated path. Earlier exports lived at `docs/design/`
  and `docs/design_ref_new/`; both are gone, and the artboards are **revised** at each
  export rather than merely moved — so a comment citing an older path may be wrong
  about the design itself, not just about the path. Re-read the artboard before
  trusting such a comment. This has already produced three wrong conclusions.
- When a new export lands, sweep every citation to the new dated path in the same
  commit. A citation that survives pointing at a superseded revision is worse than no
  citation, because it reads as current.
- Prefer documenting real behavior from code, not intended behavior.

## Repo Agent Files

- `AGENTS.md`: concise repo guidance for OpenAI/Codex-style agents
- `CLAUDE.md`: same project guidance for Claude-oriented workflows
- `CONTEXT.md`: the project's domain language
- `DESIGN.md`: the visual rules in brief — colour tokens, type, shape, logo
- `docs/adr/`: architecture decision records
- `docs/design_ref/<date>/`: the artboards and `cc-theme.css` — the visual authority;
  the newest dated folder wins
- Repo-local skills live under `.agents/skills/`
- `apps/web/AGENTS.md` is generated by `next dev` — do not put project conventions there
