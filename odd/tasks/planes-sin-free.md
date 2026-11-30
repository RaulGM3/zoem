# planes-sin-free

Objective: replace free/pro/enterprise with demo/esencial/equipo/firma; expiry means read-only, never a downgrade.
Branch: feat/suscripciones · Delivery: ask-on-risk, one commit per phase · Runners: `ng test` (app), `cd functions && npx vitest run`, `npm run test:rules`.

## Specs

Source: the approved proposal (Engram #538) and decisions #529, #532 and #537. The original user wording lives in those memories.

- S1 Catalog (mirrored app<->functions, pure data): plans demo/esencial/equipo/firma, prices 49.99/149.99/399.99 (monthly; USD in LatAm, EUR in Spain, same number; Spain excludes IVA). Caps documentosMB 102400/512000/1048576 and iaMensajesMes 500/1500/4000; everything else unlimited. Every plan gets every function. Add-on `recepcionIATarifaPlana` priced 24.99/74.99/199.99 with caps of 250/750/2000 minutes; the pay-per-use rate is 0.14/min. Remove `free` and FUNCIONES_DE_PAGO. The demo plan is unchanged.
- S2 derechosEfectivos: the trial uses the tier chosen at signup. An expired trial, caducada or cancelled keeps the same plan with soloLectura=true. An unknown plan falls back to equipo. Legacy values map pro->equipo and enterprise->firma.
- S3 suscripcionInicial takes the tier from a new AltaEmpresa field `personas` (1-3/4-10/11+). Fix expirar() so it no longer sets estado 'activa'.
- S4 Seconds counter: a trigger on `llamadas` maps agentId -> agentMappings.companyId and increments `uso/{yyyy-mm}.recepcionIASegundos`. It only counts: no enforcement and no charging. A call without a mapping is logged and skipped, never thrown.
- S5 AgentChatService.historial(): send only the last 4 visible messages.
- S6 UI: a team-size question in /bienvenida ("¿cuántas personas trabajan en el despacho?" 1-3 / 4-10 / 11+), new plan labels and texts, no free messaging. The "Elegir plan/Mejorar" CTA stays a no-op hook.
- S7 Migration script (`--dry-run`, idempotent, batch 400): pro->equipo, enterprise->firma, missing suscripcion->equipo; stores `planAnterior`.
- Out of scope: Stripe and charging, enforcement of minute caps, CTA behaviour, showing caps in the UI.

## Tasks

- [x] T1 · S1, S2 · inline · Phase 1: catalog + pure derechos (both copies) + sincronia.spec, plus the minimum consumer changes needed to compile (PlanId users).
- [x] T2 · S3 · inline · Phase 2: server + rules (suscripcion.ts, expirarPruebas, validar/construir/crearEmpresa, derechosDoc, rules-tests).
- [x] T3 · S4, S5 · inline · Phase 3: minutes trigger + history trim.
- [x] T4 · S6 · inline · Phase 4: UI (bienvenida, textos-mejora/bloqueo, aviso-prueba, superuser companies).
- [x] T5 · S7 · inline · Phase 5: scripts/backfill-plan-tier.mjs + lib.

## Log

- L1 (2026-11-30) User: "En qué íbamos en cuanto a las suscripciones mensuales?" then "dale, empieza con la fase 1".
- L2 Routing: all tasks inline (no Writer trigger: phases depend on each other). Risk for T1: item 2 (soloLectura feeds the security rules through derechosDoc).
- L3 T1 decisions: keep the existing `tesoreria`/`usuariosExtra5` add-ons (no-ops now; unknown ids are already skipped). `OrigenSuscripcion 'free'` changes in T2 together with suscripcionInicial. A trial without periodoFin still counts as expired, so it becomes read-only.
- L4 T1 implemented. RED observed (functions: normalizarPlan missing; app: PlanId type errors). GREEN: app `ng test` 3003/3003, functions vitest 630/630 + tsc clean, `tsc -p tsconfig.app.json` clean, `npm run test:rules` 149/149.
  - `normalizarPlan` (derechos.ts, both copies) uses Object.hasOwn, so prototype keys fall back to equipo.
  - suscripcionInicial starts on `equipo` until T2 adds `personas`.
  - Blocking tests now restrict through superuser `ajustes` (`src/app/core/planes/planes.testing.ts` AJUSTES_RESTRINGIDOS = the old free limits), because no plan removes functions any more.
  - Minimum UI changes needed to compile: NOMBRE_PLAN, PLANES_INFO (3 tiers), the modal suggests the next tier, chip "Solo lectura · Mejorar", superuser selects, PlanService.mostrarMejora = enPrueba || (soloLectura && !demoVencida).
  - New rules tests: an expired trial is read-only; vencida and cancelada are read-only.
  - Size: about 960 changed lines (mostly specs), above the 400 heuristic, because changing the PlanId type forces every consumer to change in one unit.
- L5 Pending for T4: "Hazte PRO" and "Esta función está en el plan Pro" copy, the "Pro" sidebar badges, and `almacenamiento()` in textos-bloqueo printing "102400 MB" (it uses decimal GB).
- L6 T1 independent verifier: S1 PASS, S2 PASS. One blocker: expirar() still wrote estado 'activa', which would make expired trials writable Equipo companies. Pulled into T1: expirar() now writes 'vencida' and keeps periodoFin. Regression tests added (suscripcion.spec end-to-end; derechos.spec "activa never read-only"). Functions 631/631, app 3006/3008: the 2 failures are in toast.service and error.service, which someone else is editing in this working tree at the same time (not part of this change; left uncommitted).
- L7 T1 commit 5e406f9. Native review for T1 could not run: the base ef3034f..HEAD range also holds the user's own commits (5537655 fix(errors), de189a8, which untracks firestore-debug.log with about 4.4k deleted lines). The review failed with lens_context_budget_exceeded. Plan: review each phase commit at the end in a worktree pinned to it.
- L8 T2 implemented.
  - The AltaEmpresa field `personas` ('1-3' | '4-10' | '11+') is optional: absent means equipo (older clients); an invalid value is rejected.
  - TamanoEquipo, TAMANOS_EQUIPO and PLAN_POR_TAMANO live in the catalog (mirrored).
  - suscripcionInicial(ahora, plan) uses origen 'autoservicio' (OrigenSuscripcion 'free' is removed; old docs keep 'free', which nothing reads).
  - expirar() was already fixed in T1. The rules logic is unchanged (only a comment).
  - Checks: functions 637/637 + tsc, rules 149/149, app planes specs 184/184, tsc app + spec clean.
- L9 Commits: T2 bafaf8a; T3 c7407cb (seconds counter) + f086a4a (history trim); T4 03ab1a5 (bienvenida team size) + a92cf52 (read-only prompt, copy, binary GB/TB, "Bloqueado" badge). All checks green: app 3016/3016, functions 644/644, rules 149/149.
- L10 T5 assumptions (S7 does not cover them):
  - Without suscripcion, a legacy `plan:'enterprise'` becomes firma, matching `suscripcionLegada`; everything else becomes equipo.
  - Stored plan `free` (or anything unknown) becomes equipo, matching `normalizarPlan`.
  - origen 'free' becomes 'autoservicio'.
  - `planAnterior` is stored under `suscripcion.planAnterior` (null when there was no legacy plan).
- L11 T5 evidence: Firestore emulator e2e with 6 seeded companies. The dry-run listed 5 changes. The real run updated 5 and the second run updated 0. The already-valid company was untouched and estado was preserved. Spec functions/src/planes/backfill-plan.spec.ts 6/6. Note: firebase-admin only exists in functions/node_modules, so the scripts must run with it resolvable (the same is true of backfill-pais-moneda).
- L12 T5 independent verifier: S7 met, data safe, no blockers. It ran 807 seeded companies (pages of 400/400/7): 806 updated, then 0. Advisories applied:
  - PLANES_VIGENTES is pinned to the catalog by a spec.
  - A non-map suscripcion (array or string) is replaced whole, with its previous value kept as JSON in planAnterior.
  - The dry-run labels are clearer.
  - The header now says the script must run only AFTER deploying the new Functions.
  - Noted: on legacy companies it switches on plan caps for the first time (via sincronizarDerechos); caps only gate NEW writes and uploads, never reads.
- L13 T5 commit 74b5a22. Native review (RDD):
  - T1 (5e406f9) was reviewed alone in a pinned worktree with lenses risk + reliability. Result: approved and acknowledged (review-51215eec98f8c3e6). Advisories: textos-bloqueo.ts:20, mejorar-plan-modal.ts:19.
  - T2-T5 (de189a8..74b5a22) were reviewed with all 4 lenses. Result: approved and acknowledged (review-d3ae3cd34ead4f7d).
  - The 9 informational advisories (not blocking) are left as follow-up work: suscripcion.ts:27, backfill-plan-tier.mjs:14 and :30-50, uso.ts:43, backfill-plan-tier.lib.mjs:5, textos-bloqueo.ts:28-30, agent-chat.service.ts:224-227, uso/triggers.ts:86-100.
- L14 Feature closed. Pending human decisions: push/PR, deploy Functions + rules, then run `scripts/backfill-plan-tier.mjs --dry-run` and the real run (firebase-admin must be resolvable from scripts/).
