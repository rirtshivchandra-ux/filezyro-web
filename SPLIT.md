# filezyro-frontend

Standalone project exported from the FileZyro monorepo with `scripts/export-split.mjs`.

Run: `pnpm install`, `pnpm build` (static site in `dist/web/browser`), `pnpm package:web` (zip for upload).
Set `FILEZYRO_API_BASE_URL=https://api.example.com/api/v1` when building if the backend is on another origin.

`src/shared-lib/` holds the shared types and logic (`shared-types`, `processing-core`). The backend keeps copies of the few
parts it needs in `filezyro-backend/src/shared/`. When a request/response type or a preset changes, change both.
