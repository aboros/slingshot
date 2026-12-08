# SlingshotWorld 2

Tournament scoring and live-results web app for competitive slingshot sports. Replaces an older single-file app that stored everything in the browser.

**The source of truth is `docs/PRD.md`. It is approved and final.** Read it fully before planning any work. Do not re-litigate decisions recorded there. Do not add features it does not list; its section 12 is the out-of-scope list.

## Stack

Next.js (App Router) + TypeScript (strict) · Tailwind + shadcn/ui (default theme) · Supabase (Postgres, Auth, Realtime, Storage) · Vercel · Vitest · Playwright · Zod · an established Next.js i18n library with locale in the URL.

Production domain: `csuzli.com`. Languages: hu, en, ro, cs, all first class.

## How to work

1. **One milestone at a time** (PRD section 15). Before starting, write a short plan and wait for the owner's approval. Do not start the next milestone until the owner has merged the current one.
2. **One branch and one pull request per milestone**, named like `m1-schema-rules`. Open the PR with `gh`. The owner reviews and merges. Never push to `main` directly (the first commit of this repo is the only exception).
3. **PR description:** what changed, how it was tested, anything unspecified you had to decide, and anything the owner must do by hand (dashboards, env vars, redirect URLs).
4. **Tests ship with the code.** Before opening a PR run lint, type check and tests, and fix failures. If you cannot run something, say so in the PR.
5. **When something is unspecified or two requirements conflict:** ask, with a proposed default. Do not guess silently and do not expand scope.
6. **Keep this file current.** When you add a command, convention or decision, update the relevant section here in the same PR.
7. English for code, comments, commits, PR text and docs. User-facing text goes through i18n.

## Commands

*To be filled in during M0 from the real `package.json` scripts and the Supabase CLI.*

**Never guess a command, flag or library API.** Check `package.json`, run the CLI with `--help`, or read the current official documentation. When unsure, say so.

## Environment

- Owner's machine has Node (v24), Docker (OrbStack), the Supabase CLI (v3.x) and `gh` (logged in over SSH). Local Supabase runs in Docker.
- Local development uses the local Supabase stack. Database changes are **SQL migrations in `supabase/migrations/`**, never edits made in a dashboard.
- Secrets live in `.env.local` (gitignored). Keep `.env.example` complete and up to date, with a comment on every variable. The service-role key never appears in client code or in the repo.

## Owner-only actions

Do not do these. Prepare what is needed, document it, and ask the owner:

- Anything that changes the **hosted** Supabase project (logging in, linking, pushing migrations, changing auth or email settings).
- Anything in the Vercel, DNS or GitHub settings dashboards (domain, environment variables, redirect URLs).
- Destructive commands of any kind (force-push, deleting branches or data, resetting databases) outside the local stack.

## Architecture rules

- **Rules module:** scoring, ranking, shoot-off, round completion and WSA logic live in a pure TypeScript module (suggested location `src/rules/`). It must not import React, Next.js or Supabase. Enforce this with a lint rule if practical. It is the most heavily tested code in the repo.
- **Append-only shots:** shots are never deleted. Undo sets `voided_at`. Totals, ranks and rounds-finished are derived by the rules module, never stored as the source of truth.
- **Integrity in the database:** constraints and RLS do the real enforcement (one non-voided shot per entry/round/position, no entries once a tournament is Live, no linking children to accounts, and so on). UI checks are only a convenience.
- **RLS on every table**, with explicit policies per role. Write tests for each policy, including the negative cases.
- **Audit log** every change to shots, forfeits, entries, rules and roles.
- **Realtime leaderboard:** load shots once, subscribe to changes, recompute locally. Verify anonymous read access works with RLS before building on it.

## i18n

- No hard-coded user-facing strings. Every new string is added to **all four locales** in the same PR.
- Generic categories (Men, Women, Kids) are translated. Custom category names, tournament names and guest names are free text and are not.
- Country flags must be SVG-based so they render on Windows.
- Magic-link emails are English only in v1.

## UI

- shadcn/ui and Tailwind with the **default theme**. No custom design system yet.
- The scoring screen and the leaderboard are custom layouts built from the same components. Scoring needs large touch targets (phones and tablets). The leaderboard must work on phones and on 1080p projectors.

## Privacy and data

- **Never commit personal data**, in particular children's names, from the old exports or anywhere else. Test fixtures use `legacy_id` and placeholder names.
- Children have no accounts and are guest players under public-safe names. See PRD sections 4.1 and 7.
- The old app's source (`Balluba22/Slingshot-world`, public) may be cloned read-only in a temporary directory outside this repo for reference (translation wording, scoring behaviour). Do not copy its data into this repo.

## Dependencies

Prefer the platform and the libraries already chosen. Do not add a dependency without saying why in the PR.

## Definition of done (every milestone)

The milestone's "done when" criterion in PRD section 15 is met, tests pass, `.env.example` and the README are current, this file is current, and the PR description lists anything the owner must do by hand.
