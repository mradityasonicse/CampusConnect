# Supabase local development workflow

**Status:** Phase 5.2 local CLI configuration initialized. Supabase CLI 3.5.0 generated the local configuration described below. No hosted project has been linked, and no local stack was started. No database tables, SQL schema, seed data, or migrations were created.

## Project boundaries

- The approved schema plan is [Database Requirements & Schema Planning](../backend/docs/database-requirements.md). It is planning documentation only; it does not create schema objects.
- Supabase Auth is the planned identity provider. FastAPI authentication, database connectivity, and RLS implementation remain separate approved tasks.
- The project owner creates and manages the hosted Supabase project manually. This repository is not linked to a hosted project; do not run login/link/deploy/push commands without a separately approved task.
- The CampusConnect dataset starts clean. Never import, copy, seed, match, transform, expose, or index Teacher Locator records, credentials, IDs, profiles, or derived data.
- Do not put database passwords, access tokens, service-role keys, secret keys, or local generated credentials in source files, browser variables, logs, chat, or commits. Never expose a service-role key to the frontend.

## Current environment

- Supabase CLI: version 3.5.0 is installed through the Scoop shim. The command is not on this shell's `PATH`; the installed shim was invoked directly for initialization and validation.
- The `scoop` command itself was not found on this shell's `PATH`.
- Docker CLI: not found on `PATH`; a container runtime is required to run the local Supabase stack on Windows.
- Local project: initialized in the repository root with `supabase init`.
- Generated files: `supabase/config.jsonc` (CLI configuration), `supabase/.gitignore` (local ignore rules), and empty `supabase/.temp/cli-latest` (ignored CLI state). No migrations, seed files, or other SQL files were generated. `.temp/` is ignored by Git.
- `supabase/config.jsonc` passed `supabase config validate` with `valid=true`; the report contained seven environment-dependent unknown values and no errors or warnings. Secret-like fields use `env()` references or empty values; no credential-shaped literal was found. The local `project_id` is `campusconnect`; there is no hosted project reference.
- Root and backend `.env.example` files contain empty credential placeholders and noncredential development settings only. No local `.env` files were present when checked.

## Windows installation reference

The CLI is already installed in this environment. For a separate Windows machine, the official Supabase CLI documentation lists Scoop as the Windows installation route. If Scoop is not already installed, install it only by following the official [Scoop installation guide](https://scoop.sh/). Then open PowerShell and run:

```powershell
scoop bucket add supabase https://github.com/supabase/scoop-bucket.git
scoop install supabase
supabase --version
```

Use the stable `supabase` package, not a beta package. Review the commands and package manager prompts before running them. Do not paste an access token, database password, service-role key, or CLI authentication output into Codex or ChatGPT. Current official instructions are in [Supabase CLI: install and run](https://supabase.com/docs/guides/local-development/cli/getting-started).

The local stack also needs a container runtime. Supabase recommends Docker Desktop on Windows in its [local development guide](https://supabase.com/docs/guides/local-development). Docker was not found in the current environment; installing it is also a manual owner action.

## Run the local stack (future task only)

The local project configuration has already been initialized. Do not rerun `supabase init --force`; that replaces the existing `config.jsonc`. When a future task explicitly authorizes starting local services and a container runtime is installed, run from the repository root:

```powershell
supabase start
supabase status
supabase stop
```

The generated `supabase/config.jsonc` is reviewed and safe to track: it contains local project settings, no hosted reference, and no literal credential values. The generated `supabase/.gitignore` protects `.temp`, `.branches`, and local dotenv files. The root `.gitignore` independently ignores `.temp/`, `.branches/`, and Supabase env files while leaving `config.jsonc` trackable. Initialization did not link this directory to the owner's hosted project.

`supabase config validate` is a read-only check of the config file and does not contact Supabase. It succeeded here. `supabase start` runs local services in containers and was not run here. `supabase status` can display local credentials: keep that output private and out of logs, screenshots, support requests, and commits. `supabase stop` stops local services without resetting their database volume. Avoid destructive reset or no-backup commands unless a future task explicitly authorizes them.

This setup guide does not authorize creating application tables, SQL schema, seed data, migrations, or RLS policies. Do not run schema diff/push/reset, migration, or hosted-linking commands as part of this repository preparation. Implement reviewed database changes only in their separately authorized phase.

## Credential and Git hygiene

- Keep local values in ignored `.env` or `supabase/.env.local` files only when a future approved task requires them. Do not add real values to either `.env.example` file; examples must remain blank or visibly nonsecret placeholders.
- `.gitignore` excludes Supabase CLI temporary state, local branches, and Supabase-specific env files while allowing `supabase/.env.example` and the reviewed CLI configuration.
- Before committing, review `git status` and scan staged changes for credentials. If a secret is ever committed, removing it from the working tree is not enough; revoke/rotate it through its owner-controlled system.
- Never place a service-role key or database password in `NEXT_PUBLIC_*` values or other frontend source/configuration.

## Manual actions still required

1. Add the installed Scoop shims directory to the interactive PowerShell `PATH` or continue invoking the CLI through the installed shim; confirm `supabase --version` reports 3.5.0.
2. Install/configure Docker Desktop or another supported Docker-compatible runtime only if a future task authorizes local stack execution.

No hosted-project login or link is needed for this local configuration. If a later task requires authentication or linking, perform it directly in the owner’s terminal; do not send tokens or credentials through chat.
# Phase 5.4 local configuration note

`supabase/config.jsonc` now disables seed loading and has an empty seed path because no approved local seed file exists. The core migration contains only controlled role-catalog entries; it does not seed campus/users/teacher profiles. This configuration edit is static only: no reset, start, migration, SQL or database connection was performed. Legacy Teacher Locator data is prohibited from all seed paths.

