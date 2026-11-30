# cierre-asistido

Objective: clicking "Elegir plan" stops being a dead end. It records a plan request that sales can act on, shows the price and offers a real contact channel. Plans are still activated by hand in superuser.
Branch: feat/suscripciones · Delivery: ask-on-risk, one commit per task (no PR requested yet) · Runners: `ng test` (app), `cd functions && npx vitest run`, `npm run test:rules`.

## Specs

Source: the funnel proposal accepted by the user on 2026-11-30 ("Cierre asistido (recomendado primero): el clic guarda una solicitud con despacho, plan y tamaño del equipo, te avisa, y muestra precio y un botón real de contacto. Es poco trabajo y te deja cerrar clientes ya, activando el plan a mano como ahora.").

- S1 Request record. A callable `solicitarPlan({ companyId, plan, telefono? })` stores one document per firm in `solicitudesPlan/{companyId}`: firm name, requested plan, current plan and subscription state, team size, country, currency, who asked (uid, email, name, role), optional phone, `estado 'pendiente'`, how many times it was asked (`veces`), first and last request dates. Asking again updates the same document and puts it back to `pendiente`. Any active member may ask. A request made from the example firm is recorded on the user's own firm when it exists.
- S2 Team size is stored. Sign-up saves `personas` ('1-3' | '4-10' | '11+') on the company document, so the request and sales can see it.
- S3 Access. Clients cannot read or write `solicitudesPlan` directly; only the superuser reads and updates it.
- S4 Notice. The superuser gets a push notification when a request is new or comes back after being handled (not again while it is still pending, so repeating it cannot flood sales). The push is best effort: a failed push never fails the request. The superuser navigation shows the number of pending requests.
- S5 Prices. The plan comparison shows the monthly price of each plan: EUR plus "+ IVA" for Spain, USD for the other countries, the same number (49.99 / 149.99 / 399.99).
- S6 Request flow. Choosing a plan opens a confirmation step with the plan, its price and an optional phone field. Sending it calls S1 and shows a confirmation; a failure shows an error and lets the user retry. The old "El pago online llegará pronto" toast is removed.
- S7 Contact. After sending, the user sees contact buttons (WhatsApp and email) when those channels are configured in `src/app/core/planes/contacto-ventas.ts`. With nothing configured the buttons are hidden. Channels given by the user: "Whatsapp es +34 669 531 715 y el mail es info@vertey.com".
- S8 Superuser list. `/superuser/solicitudes` lists the requests, newest first, with firm, plan, contact, team size, country, subscription state, times asked and date, and a "Marcar atendida" action.
- Out of scope: online payment, activating the plan automatically, emails, analytics events, a sign-up URL, asking for the phone at sign-up.

## Tasks

- [x] T1 · S1, S2, S3, S4 (push) · inline · Server: callable, pure validation and document builder, rules, team size on the company. Risk item 2 (new callable and rule): own commits d7c9a51 and the follow-up "notify sales once per pending plan request".
- [x] T2 · S5, S6, S7 · inline · Client: prices, request step, contact buttons. Commit b91b176.
- [x] T3 · S4 (badge), S8 · inline · Superuser list and pending badge. Commit "list plan requests with a pending counter".
- [x] T4 · S7 · inline · Sales channels filled in. Commit "feat(planes): set the sales contact channels".

## Log

- L1 (2026-11-30) User: "dale, empieza por el cierre asistido".
- L2 Routing: all tasks inline; they share the request contract, so they are not independent units. One independent verifier at the end (T1 names risk item 2).
- L3 Forecast: about 700 authored changed lines including specs, above the 400 heuristic. No PR has been requested, so the slicing question is left for when the user asks for one.
- L4 Decisions: one document per firm (no duplicates in the sales list; `veces` shows insistence). Contact channels are plain constants, not environment values, because the environment files are git-ignored and the channels are not secret.
- L5 T1: `solicitarPlan` (App Check enforced, any active member) writes `solicitudesPlan/{companyId}` in a transaction; from the example firm it targets the user's own firm (`empresasAutoservicio/{uid}`). Push goes to users with `isSuperUser` through the exported `enviarPush`, only when the request is new or reopened (`debeAvisar`), so repeating the request cannot flood sales. Rule: `allow read, update: if isSuper()`.
- L6 T2: prices come from `precioPlan(plan, pais)`; the modal output is now `PlanPago`; the host switches between the comparison and `app-solicitar-plan` through `MejoraPlanService.planElegido`. `CONTACTO_VENTAS` is empty: the contact buttons stay hidden until the user gives a WhatsApp number or an email.
- L7 Evidence: RED observed for the server specs (missing module, missing `personas`, superuser rule, `debeAvisar`) and for the client pure modules (missing modules). The host, service and superuser list specs were written together with their code, so their RED was not observed separately. GREEN: functions 689/689 + tsc clean, rules 158/158, app 3058/3058, `tsc -p tsconfig.app.json` clean.
- L8 Independent verifier (7a2f1ab..550d96e): S2, S3, S4, S5, S7, S8 PASS; S1 and S6 FAIL on two narrow blockers.
  - B1: from the example firm the request was redirected to the firm the user created (`empresasAutoservicio/{uid}`) without checking that the user is still a member, so a removed ex-owner could write a request on that firm.
  - B2: going back while a request was in flight and choosing another plan showed "Solicitud recibida" for the plan that was never sent.
- L9 Correction batch (one): 582e017 closes B1 (redirect only for an active member; role read from the destination firm) and adds `functions/src/autoservicio/solicitarPlan.spec.ts` from the verifier's probe (7 cases observed RED before the fix, counting the pure spec). 9add818 closes B2 (send counter; "Ver otros planes" disabled while sending); its two host tests were written with the fix, so their RED was not observed separately, but the verifier reproduced the defect. Advisories applied: phone capped at 32 characters, name cut to 200, `personas` copied only when it is one of the three sizes, a previous phone kept only for the same uid, and the "Marcar atendida" accessible name. S4 was reworded to match the once-per-pending push.
- L10 Checks after the correction: functions 701/701 + tsc clean, app 3060/3060, `tsc -p tsconfig.app.json` clean. Rules unchanged since 158/158.
- L11 Advisories left open: the push ignores a superuser's `notificationPrefs.push === false`; real FCM delivery, colour contrast and the focus hand-off between the two overlays were not proven in a browser; the pending badge counts only the 200 newest requests; requests of deleted firms keep their contact data (no delete path); Admin and Gestor can edit `personas` on their company document (it feeds only the sales list).

- L12 Verifier recheck on 9add818 (limited to the blockers): B1 CLOSED (five non-active membership states stay on the example firm; an active member is recorded on their own firm), B2 CLOSED (original reproduction and close-and-reopen variants never confirm the wrong plan). Feature closed. Pending human decisions: the sales WhatsApp number and email for `CONTACTO_VENTAS`, push/PR, and deploying Functions and rules before the client.
- L13 Native assessment of a939ee1..HEAD (committed only): risk medium (executable change in firestore.rules), review_due false (under_budget). No native review was started.
- L14 (2026-11-30) User: "Dale a push y publica la rama. Después, haz el deploy en firebase de todo menos de hosting (si es que se puede). Whatsapp es +34 669 531 715 y el mail es info@vertey.com". S7 reopened as T4: `CONTACTO_VENTAS` now holds both channels, so the contact buttons show after a request. One test pins the configured links (observed RED with the empty channels, then GREEN).
