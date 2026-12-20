# SlingshotWorld 2

Tournament scoring and live-results web app for competitive slingshot sports.
Product requirements: [`docs/PRD.md`](docs/PRD.md). Working agreement and
conventions: [`CLAUDE.md`](CLAUDE.md).

Stack: Next.js (App Router) · TypeScript · Tailwind + shadcn/ui · next-intl ·
Supabase (Postgres, Auth, Realtime, Storage) · Vitest · Playwright.

## Local development

Prerequisites: Node 24 (`.nvmrc`), pnpm, Docker (OrbStack works), Supabase CLI 3.x.

```bash
pnpm install
supabase start          # local Postgres, Auth, mail inbox, ... (first run pulls images)
cp .env.example .env.local
supabase status -o json # copy PUBLISHABLE_KEY into NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
pnpm dev                # http://localhost:3000
```

Open `http://localhost:3000` (use `localhost`, not `127.0.0.1`: it must match the
Supabase `site_url`). Sign in with any email address. The magic-link email
appears in the local inbox at <http://127.0.0.1:54324>.

Database changes are SQL migrations in `supabase/migrations/` (create one with
`supabase migration new <name>`), never edits in a dashboard. `pnpm db:reset`
re-applies all migrations and `supabase/seed.sql` to the local database.

### First admin

Roles are flags on `public.profiles`. Nobody can grant themselves a role. To
create the first admin, sign in once, then run this against the database (for
local development, in Studio at <http://127.0.0.1:54323> or with `psql`):

```sql
update public.profiles
set is_admin = true
where id = (select id from auth.users where email = 'you@example.com');
```

On the hosted project, run it in the Supabase SQL editor (owner only). Later
admins are promoted by an admin in the app (M2).

### Tests

| Command                                            | What it runs                                                           |
| -------------------------------------------------- | ---------------------------------------------------------------------- |
| `pnpm test`                                        | Unit tests (Vitest): rules module, locale key parity                   |
| `pnpm test:rls`                                    | RLS tests against the local Supabase stack (needs `supabase start`)    |
| `pnpm test:e2e`                                    | Playwright: language switch and magic-link sign-in via the local inbox |
| `pnpm lint`, `pnpm typecheck`, `pnpm format:check` | Static checks                                                          |

First Playwright run: `pnpm exec playwright install chromium`.

### Component preview

`pnpm dev` serves `/en/dev/components`, a developer-only page showing every shared UI component in light and dark. In a production build it is a 404 unless `COMPONENT_PREVIEW=1` is set (the Playwright server sets it). Leave it unset on Vercel.

## Importing the old app's data (admin, one time)

The importer (`scripts/import-legacy/`, runs on Node 24 with no build step) converts the old app's exports into one tournament with status Finished. It is atomic (one database transaction) and idempotent (a tournament is identified by its file name, stored as `tournaments.legacy_key`; running it again does nothing).

```bash
# Check everything first; writes nothing and never prints names:
node scripts/import-legacy/cli.ts --players jatekosok.json \
  --tournament eredmenyek/2026-11-07_Tomzoon_kupa.json --owner <user uuid> --dry-run

# Import (the service-role key comes from the shell, never from a file in the repo):
SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/import-legacy/cli.ts \
  --players jatekosok.json --tournament eredmenyek/2026-11-07_Tomzoon_kupa.json --owner <user uuid>
```

- `--owner` is the id of an existing user (the future organiser or an admin) who owns the tournament.
- Children (old category C) are imported as guests flagged `is_child` with the placeholder name `Kid <legacy id>`. Pass `--children-map map.json` (`{"<legacy id>": "Public name"}`) to name them; otherwise rename them in the player screen before the tournament is shown publicly. The report lists them.
- It **stops with a report, writing nothing**, if players of a category have different target lines for a round, if `periods` is not 1, or if the data is inconsistent.
- The hosted project needs the migrations applied first (owner step, see below). Import functions are callable by the service role only.
- Test fixtures are anonymised (`tests/fixtures/tomzoon/`); regenerate them with `scripts/import-legacy/make-fixtures.ts <old-app-clone>` (read-only clone kept outside this repo). Never commit the real exports.

## Owner setup (hosted environments)

Nothing here is needed to develop locally. It is needed before the first
deployment. Claude Code does not configure these dashboards.

### Environment variables (Vercel, and `.env.local` for local runs)

See `.env.example`, which documents every variable.

| Variable                               | Value                          |
| -------------------------------------- | ------------------------------ |
| `NEXT_PUBLIC_SUPABASE_URL`             | Hosted project API URL         |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Hosted project publishable key |
| `NEXT_PUBLIC_SITE_URL`                 | `https://csuzli.com`           |

The service-role/secret key is never set in the web app.

Set all three for **both Production and Preview** environments in Vercel. They
are `NEXT_PUBLIC_` values, so they are inlined at build time: the build fails
(by design, with a message naming what is missing) if any is absent, and
changing one requires a redeploy. Preview deployments will build, but
magic-link sign-in only works on hosts registered as redirect URLs below.

### Supabase hosted project: Authentication > URL Configuration

- **Site URL:** `https://csuzli.com`
- **Redirect URLs** (the app passes `https://csuzli.com/<locale>` as the redirect target):
  - `https://csuzli.com/hu`, `https://csuzli.com/en`, `https://csuzli.com/ro`, `https://csuzli.com/cs`
  - local development: `http://localhost:3000/hu`, `/en`, `/ro`, `/cs` (already in `supabase/config.jsonc`)

### Supabase hosted project: email

1. Configure the custom SMTP sender for your domain (Authentication > Emails > SMTP).
2. Set **both** the "Magic link" and the "Confirm sign up" templates (a first-time
   email address receives the second one) to the content of
   [`supabase/templates/magic_link.html`](supabase/templates/magic_link.html).
   The template must:
   - be in English (PRD section 9);
   - link to `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next={{ .RedirectTo }}`.
     The app verifies that token on the server (`src/app/auth/confirm/route.ts`) and
     only redirects to same-site paths.

Note: some corporate email scanners open links before the user does, which uses
up the one-time token. The user can simply request a new link.

### Vercel and DNS

`vercel.json` pins the framework to Next.js. (If a Vercel project was created
before the app existed it can carry the "Other" preset, which fails the build
with `No Output Directory named "public" found`. The pin makes the repo
independent of that dashboard setting.)

Create the Vercel project from this repository, set the variables above, and add
the `csuzli.com` domain and DNS records.

### GitHub

Make the `CI` workflow checks required on `main` (branch protection).

## Authentication notes

- Magic link (email) only. Sessions are cookie-based via `@supabase/ssr` and are
  refreshed in `src/proxy.ts` so scorers stay signed in.
- The sign-in screen states that accounts are for adults and that the email is in English.
