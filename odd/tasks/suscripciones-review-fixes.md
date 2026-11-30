# suscripciones-review-fixes

Objective: fix the defects found by the code review of the subscription commits (5e406f9^..a939ee1).
Branch: feat/suscripciones · Delivery: ask-on-risk, one commit per task · Runners: `ng test` (app), `cd functions && npx vitest run`, `npm run test:rules`.

## Specs

Source: code review of 5e406f9^..HEAD run on 2026-11-30; each finding was confirmed by reading the code.

- S1 Recepción IA seconds are a billing counter, so each call counts exactly once.
  - A redelivered event must not add the seconds twice (`functions/src/uso/triggers.ts` did a blind increment).
  - A duration that arrives or grows after the document is created must be counted (the trigger was create-only and the webhook defaults a missing span to 0).
  - A failed read of `agentMappings/{agentId}` must be retried, not logged as "sin agentMapping" and dropped.
  - Counted seconds never go down. A call without a mapping is still logged and skipped.
- S2 A company in read-only (lapsed trial or subscription, ended demo) that asks for AI gets the read-only prompt, not "Tu plan no incluye la IA" (`functions/src/ia/reservarIA.ts:47`).
- S3 Storage rules: a read-only company cannot write on any path. Missing `empresaEscribible(cid)` on: the generic block (`invoices/`, template HTML), `branding/logo`, `facturas_recibidas` update and `acciones_envios` create.
- S4 Backfill: a company stored as `plan 'free'`, `estado 'activa'`, `origen 'free'` is an expired self-service trial of the old model. It becomes `vencida` (read-only) instead of a writable Equipo company. A `free` company set by hand (`origen 'manual'`) keeps its estado.
- S5 Backfill header states the deploy order: Functions and rules, then the backfill, then the client.
- S6 Upgrade modal: a firm in trial or in read-only can choose the plan it is on, and the main button asks for that plan, not the next tier.
- S7 A superuser edit keeps `suscripcion.planAnterior`.
- S8 The storage prompt shows a limit that is not an exact binary multiple in GB with one decimal, not in raw MB.
- Out of scope: the sales funnel and online payment (pending a product decision); whether read-only companies may keep a read-only agent.

## Tasks

- [x] T1 · S1 · inline · Idempotent call-seconds counter with retries. Commit a78c658.
- [x] T2 · S2 · inline · Read-only reason from `reservarIA` and client prompt. Commit 7b6cbbf.
- [x] T3 · S3 · inline · Storage rules for read-only companies. Risk item 2 (security rules): own commit 9da6deb.
- [x] T4 · S4, S5 · inline · Backfill for expired old trials and deploy order. Risk item 1 (changes stored data): own commit 3b6a76b.
- [x] T5 · S6, S7, S8 · inline · Modal, superuser form and storage text. Commit 66c8e19.

## Log

- L1 (2026-11-30) User: "Revisa el trabajo hecho en los últimos commits de subscripciones. Revisa los posibles fallos y ayúdame a arreglarlo. La idea también es crear un funnel de venta optimizado para cerrar muchos clientes."
- L2 Routing: all tasks inline (no Writer trigger: each unit is under about 100 changed lines). One independent verifier at the end, because T3 and T4 name high-risk items.
- L3 Assumption for S4: decision #537 says no real company is on `free` today, so this only protects against leftovers. The dry-run lists them.
- L4 Assumption for S2: read-only companies stay blocked from AI as today; only the reason and the prompt change.
- L5 T1 design: `companies/{cid}/uso_llamadas/{conversationId}` holds `{ segundos, periodo }` (Admin SDK only; clients are denied by the catch-all rule). `contarLlamada` adds only the difference in a transaction and throws on failure; `onLlamadaUso` is now `onDocumentWritten` with `retry: true` and drops events older than 6 hours. Counted seconds never go down, and later adjustments go to the month of the first count.
- L6 T2 design: `reservarIA` throws `failed-precondition` with `details.motivo = 'soloLectura'`. The client maps it to `SoloLecturaIaError`, opens the read-only prompt and shows a matching message in the agent, dictation (`solo_lectura`), action drafting and invoice extraction.
- L7 T3 note: the Storage emulator treats an overwrite as `create`, so the received-invoice `update` guard cannot be seen failing in the emulator; the generic block, logo and action attachments were observed RED first (3 failing tests), then GREEN.
- L8 Evidence: RED observed for functions (motivoSinIA, ajusteLlamada, eventoCaducado missing), storage rules (3 failures) and the app type error on planAnterior. The client tests of T2 and the modal tests of T5 were written together with the code, so their RED was not observed separately. GREEN: app `ng test` 3028/3028, functions vitest 666/666 + tsc clean, `tsc -p tsconfig.app.json` clean, `npm run test:rules` 154/154.
- L9 Engram mirror pending: `mem_save` failed with "multiple active runtime sessions match the current project".
- L10 Independent verifier (a939ee1..66c8e19): S2-S8 PASS, S1 FAIL, two blockers.
  - B1: with the trigger on every write, a write that does not change the duration (discard, link contact, webhook resend) counted calls without a record: calls older than the counter, calls created without a mapping, and already counted calls after the agent moved to another company.
  - B2: `branding-storage` and `acciones-storage` rules specs seeded a different project than the Storage emulator reads, so they failed when run alone once those rules read the company document.
- L11 Correction batch (one): 2c96867 closes B1 (the trigger counts only on creation or when the duration grows; the verifier's 13 probes are now `functions/src/uso/onLlamadaUso.spec.ts`, 3 observed RED before the fix) and pins `duracionSegundos` for members in `firestore.rules` with a rules test (advisory: the field became a billing input); 2eac89d closes B2; c6257d7 applies two advisories (plan-block message in the template drawer, stale "Pro" label in superuser).
- L12 Checks after the correction: functions 679/679 + tsc clean, rules 155/155 (branding 12/12 and acciones 9/9 alone), app 3028/3028, `tsc -p tsconfig.app.json` clean. The RED of the new duration rule test was not observed separately.
- L13 Advisories left open: `onLlamadaUso` drops an event older than 6 hours even on first delivery; 1,048,575 MB shows as "1024 GB"; the webhook `set` overwrites `descartada` and `contactId` when ElevenLabs resends (pre-existing).
- L14 Verifier recheck on c6257d7 (limited to the blockers): B1 CLOSED (13/13 probes), B2 CLOSED (branding 12/12 and acciones 9/9 alone; full rules suite 155/155 twice from an empty cache), duration rule PASS (26 probes: no member can change the duration; discard and link-contact still work). Feature closed. Pending human decisions: push/PR, deploy in the order Functions and rules, backfill, client.
- L15 Native assessment of a939ee1..7c4f7c7 (committed only): risk medium (executable change in firestore.rules), review_due false (under_budget). No native review was started; the range stays pending in the slice.
