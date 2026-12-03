# Face Gate

A consent-based, local-network roster check-in tool: the phone processes one still at a time, and a laptop admin reviews enrollment requests.

## Run & Operate

- `pnpm --filter @workspace/face-gate run dev` — run the Replit-safe web preview
- `pnpm --filter @workspace/face-gate run build` — build the frontend and copy local model assets
- `pnpm --filter @workspace/api-server run dev` — run the shared API service
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Windows PC setup: see `FACE-GATE-LOCAL-SETUP.md`
- Local-only environment: `FACE_GATE_MODE=local`, `FACE_GATE_TLS_CERT`, and `FACE_GATE_TLS_KEY`; these are intentionally not enabled in Replit.
- Local data is stored under `~/.face-gate` by default, not in Replit Postgres. The Windows setup guide configures `%LOCALAPPDATA%\FaceGate\data` with a restricted ACL.

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- Data: laptop-local JSON metadata and JPEG files; no database service
- On-device processing: `@vladmandic/face-api` in the phone browser
- Validation: Zod (`zod/v4`)
- API codegen: Orval (from OpenAPI spec)
- Build: Vite frontend + esbuild API bundle

## Where things live

- `artifacts/face-gate/src/pages/` — phone scan and laptop Admin pages
- `artifacts/face-gate/src/lib/face-processing.ts` — still-image capture and on-device descriptor extraction
- `artifacts/api-server/src/routes/face-gate.ts` — matching, enrollment, and admin endpoints
- `artifacts/api-server/src/lib/face-gate-store.ts` — laptop-local templates, profile images, and expiring requests
- `lib/api-spec/openapi.yaml` — API source of truth
- `FACE-GATE-LOCAL-SETUP.md` — HTTPS, Wi-Fi, and local run instructions

## Architecture decisions

- Replit hosted preview is read-only for biometric operations; local mode is disabled automatically inside Replit.
- No cloud database or external face-recognition API; laptop-local files hold the roster and six-hour review queue.
- Admin endpoints require a local-mode runtime, a loopback connection, and a localhost origin; a hidden link is not the access boundary.
- Face matching returns Unknown for weak or ambiguous results; a guard makes the access decision.

## Product

- Guards request one still capture and see a roster match or Unknown.
- Unknown people can consent to submit four camera captures for in-person admin review.
- Laptop admins approve or reject, select the profile photo, and manage the enrolled roster.

## User preferences

_No additional preferences recorded._

## Gotchas

- The Windows PC hosts the local web app; phone camera access requires trusted HTTPS for its private Wi-Fi address, while `localhost` is used for laptop administration.
- Model weights are copied from the installed face-api package during frontend dev/build and are ignored by Git.
- Never enable local mode on a hosted runtime; the server also checks Replit environment markers.
- Root package installation and the API development launcher use Node.js scripts instead of Unix-only shell commands, so the local server can run from Windows PowerShell.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
