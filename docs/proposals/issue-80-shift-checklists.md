# Proposal: Opening and closing shift checklists (Issue #80)

> **Status: Non-binding proposal (draft).**
> This document is a candidate operational design proposal for GitHub issue #80. It is **not** a confirmed business rule (`Bxx`), **not** an implemented product feature, **not** an OpenAPI/persistence change (`B38`), and **not** authorization to change [role permissions](../permissions.md) or run with real member data.

## 1. Purpose and policy boundary

The merged [operator manual](../operations-manual.md) and its [rehearsal record](../evidence/operations-rehearsal.md) consolidate role procedures, shared-device handling, incident recovery, and isolated restore steps for local synthetic operation. Those procedures cover *how* each action works once a shift is underway, whereas operators and pilot leads still lack structured **start-of-shift (opening)** and **end-of-shift (closing)** checklists.

This proposal extracts candidate opening and closing tasks strictly from existing checked-out documentation—primarily [the operator manual](../operations-manual.md), alongside [requirements](../requirements.md), [permissions](../permissions.md), [the reception pilot checklist](../reception-pilot.md), [privacy readiness](../privacy-readiness.md), [the delivery plan](../delivery-plan.md), [the API index](../api/README.md), and [the local staff identity guide](../api/staff-local.md)—and separates:

- **Observed baseline behavior** already implemented locally on synthetic state and documented in the operator guide.
- **Proposed checklist tasks and candidate owners** offered for review before any rule confirmation or workflow work.
- **Unresolved operational and product decisions** that remain open under `AGENTS.md` ("no silent defaults").

Nothing in this proposal creates new roles, expands existing grants (`C`/`N` in [permissions](../permissions.md)), introduces an offline queue (`B42`), adds API endpoints (`B38`), or adds database persistence.

---

## 2. Proposed opening checklist

Candidate tasks below follow the pre-shift startup sequence in [Start here](../operations-manual.md#start-here) and the role start-of-day steps in [the operator manual](../operations-manual.md).

### 2.1 Pre-shift environment and session readiness

| ID | Candidate task | Evidence in merged operator guide / specs | Candidate owner | Boundary / current limitation |
| --- | --- | --- | --- | --- |
| OPEN-01 | Confirm target environment, isolated synthetic state directory (for local runs), API readiness, applied migrations, and absence of a stale state lock before opening shift screens. | [Start here #1](../operations-manual.md#start-here); incident row *"Server refuses state, migration missing or lock busy"*; [local staff guide](../api/staff-local.md#local-persistence-and-concurrency-limits). | Maintainer / Local operator | Local operator CLI (`migrate`, `status`) requires stopping the local server first. Stale crash locks require deliberate owner intervention, never automatic deletion. |
| OPEN-02 | Verify QR signing key (`QR_SIGNING_KEY_HEX`) and private photo storage (`ENTRY_PHOTOS`) availability if QR/photo check-in will be used; otherwise confirm expected fallback to physical DNI (`B47`). | [Operator manual](../operations-manual.md) Reception/Incident row *"QR expired/reused, photo missing..."*; [API index](../api/README.md); [Cloudflare demo status](../cloudflare-demo.md). | Maintainer / Reception lead | Hosted worker demo currently has no R2 binding, QR signing key, or medical key. Physical phone camera scan remains untested in local rehearsals. |
| OPEN-03 | Open `/staff` with your own single-role account (`B54`), complete any temporary-password gate (`B40`, `B107`), confirm displayed staff name and role (`A96`), and confirm online connectivity (no offline banner, `B42`, `B71`). | [Start here #2–4](../operations-manual.md#start-here); incident row *"Offline banner, request fails or server unavailable"*. | All on-duty staff (Reception, Admin, Trainer) | One account has one role (`B54`). Multi-role demonstrations or shared workstations require separate browser profiles because tabs share one session cookie. |

### 2.2 Front-desk, cash drawer, and supervision opening

| ID | Candidate task | Evidence in merged operator guide / specs | Candidate owner | Boundary / current limitation |
| --- | --- | --- | --- | --- |
| OPEN-04 | In `/reception`, expand **Caja del día: abrir o cerrar**, physically count the opening cash float, and submit **Abrir caja** to open today's single shared daily cash session (`B11`, `B27`, `B60`). | [Reception: Open](../operations-manual.md#reception-run-a-shift); [payments contract](../api/payments-cash.openapi.yaml) (`POST /cash-sessions`). | Reception / Cashier (or Admin under `B27`) | One shared cash session per local Lima date (`B11`); do not create per-cashier drawers. Opening float amount policy is not fixed in specs (see Decision D-03). |
| OPEN-05 | Confirm front-desk readiness for member onboarding and entry: verify camera/QR scanner access on the reception device, physical DNI inspection readiness (`B28`, `B47`), and direct access to the gym's Yape/Plin account view (`B10`, `B62`). | [Reception: Find or register / Give app access / Collect / Admit](../operations-manual.md#reception-run-a-shift); [reception pilot checklist](../reception-pilot.md#run-a-synthetic-shift). | Reception / Reception lead | Screenshots are not funds verification (`B10`). Registration consent checkbox currently lacks policy-version capture required before real enrollment (`B44`, `B73`, [privacy readiness](../privacy-readiness.md#controls-and-gaps)). |
| OPEN-06 | Open `/resumen` (`B107`, `B108`), verify the America/Lima timestamp of the last successful query, and review operational metrics; check `/admin` tabs for planned catalog price updates (`B70`), active/scheduled promotions (`B97`), pending staff access handovers (`B51`, `B106`, `P10`), or trainer reassignments after deactivation (`P11`). | [Administrator steps 1–5](../operations-manual.md#administrator-manage-access-and-corrections). | Administrator | Finance figures in `/resumen` are withheld whenever any cash session is open (`B60`, `B108`, `A68`). Reactivated trainers do not automatically regain former member assignments (`P11`). |
| OPEN-07 | Open `/trainer`, confirm **Mis socios** loads currently assigned members (`B15`, `B104`, `A90`), and request Reception/Admin assignment updates if any expected member is missing. | [Trainer steps 1 & 5](../operations-manual.md#trainer-assigned-members-and-routines). | Trainer | Knowing a DNI grants no access (`B15`). Medical writes and cash/payment views remain outside Trainer scope (`B55`, `B76`). |

---

## 3. Proposed closing checklist

Candidate tasks below follow [Start here #4](../operations-manual.md#start-here), Reception close, Administrator reconciliation, [Shared devices](../operations-manual.md#shared-devices-end-the-presented-session), and [Respond to incidents](../operations-manual.md#respond-to-incidents).

### 3.1 Pre-close operational sweep and blind cash close

| ID | Candidate task | Evidence in merged operator guide / specs | Candidate owner | Boundary / current limitation |
| --- | --- | --- | --- | --- |
| CLOSE-01 | Confirm no pending QR/DNI entry checks remain unconfirmed (`B46`, `B47`) and no uncertain payment panel is left unresolved without logging an incident or invoking **Reintentar el mismo cobro** (`P04`). | [Reception: Admit / Collect](../operations-manual.md#reception-run-a-shift); incident row *"Payment response uncertain"*. | Reception / Cashier | Replaying a retained request after connection loss or a lost response that still fails/conflicts requires Admin payment-register inspection before any new charge. |
| CLOSE-02 | Count all physical cash in the drawer (including opening float) without requesting expected totals (`B34`, `B60`), select the Lima date in **Caja del día: abrir o cerrar**, submit **Cerrar caja**, and explicitly confirm **Confirmar conteo** (`B109`, `A98`). | [Reception: Close](../operations-manual.md#reception-run-a-shift); [payments contract](../api/payments-cash.openapi.yaml) (`POST /cash-sessions/{date}/close`). | Reception / Cashier (or Admin under `B27`) | Blind close cannot be edited once accepted (`B34`). Expected cash and digital totals are revealed only after close succeeds. |
| CLOSE-03 | Handle variance or lost close responses strictly via the recovery rules: if absolute variance > S/10 (`B34`), keep the first count and submit **Explicar un conteo guardado** + reason (**Guardar motivo y cerrar** / **Confirmar cierre**); if the close response was lost, do **not** recount or retry blindly—preserve submitted date/count/reason and escalate to Maintainer/Admin. | [Reception: Close](../operations-manual.md#reception-run-a-shift); incident row *"Close requests a justification, or close response was lost"*. | Reception / Cashier + Admin + Maintainer | No close-retrieval UI or endpoint exists in this baseline; repeating a completed close returns a conflict that alone cannot distinguish retained-count vs. closed state ([rehearsal record](../evidence/operations-rehearsal.md#rehearsal-coverage)). |

### 3.2 Post-close reconciliation, shared devices, and shift handover

| ID | Candidate task | Evidence in merged operator guide / specs | Candidate owner | Boundary / current limitation |
| --- | --- | --- | --- | --- |
| CLOSE-04 | Once the cash session is confirmed closed, refresh `/resumen` (`B108`), verify the Lima query timestamp, and reconcile collections by method (`B92`), sales vs. cancellations (`B91`), any > S/10 cash variance justification (`B34`), duplicate Yape/Plin conflicts (`B62`), erroneous payment reversals with reason (`B12`, `B13`, `B61`), or entry rejection audits (`B69`, `B70`). | [Administrator steps 1 & 6](../operations-manual.md#administrator-manage-access-and-corrections); incident rows 2–4. | Administrator | Post-close payment reversals update member debt/access immediately, while the cash adjustment lands in the **next** open cash session (`B13`, `B61`); never rewrite a closed snapshot. |
| CLOSE-05 | Confirm Trainer end-of-shift review and sign-out: complete any pending attributed workout corrections for assigned members (`B36`, `B64`) and sign out via **Cerrar sesión**. | [Trainer steps 4–5](../operations-manual.md#trainer-assigned-members-and-routines). | Trainer | Members can still finish an already-started workout after expiry or mid-session debt overdue up to the 4-hour auto-close limit (`B37`, `B65`), unless administratively cancelled (`B88`). |
| CLOSE-06 | Terminate all staff sessions via **Cerrar sesión** and confirm **Cerraste sesión.** For any shared device used for `/socios`, execute the documented `DELETE /api/v1/sessions/current` + `401` check in developer tools, close all app tabs and devtools, and verify `/socios` returns to the sign-in screen before handover (`B94`, `A75`). | [Start here #4](../operations-manual.md#start-here); [Shared devices](../operations-manual.md#shared-devices-end-the-presented-session). | All staff / Device custodian (with Maintainer support if devtools unavailable) | `/socios` currently has no UI sign-out button. Closing tabs or opening `/staff` does not revoke a member cookie. If revocation fails or device is offline, retain physical control of the device. |
| CLOSE-07 | Record a non-secret [incident note](../operations-manual.md#incident-note) for any unresolved discrepancy, lost response, suspected unauthorized access, or stale lock, and share it only through an approved channel without secrets, cookies, keys, DNI, private photos, or medical content. | [Respond to incidents](../operations-manual.md#respond-to-incidents) and [Incident note](../operations-manual.md#incident-note). | Incident reporter + Reception / Admin / Maintainer | Approved channel, storage location, and retention period for incident notes are not yet defined (see Decision D-08). |
| CLOSE-08 | In local synthetic runs, stop only the local API/web processes you started (`Ctrl+C`) after confirming cash close and sign-out. Keep synthetic shutdown clearly separate from production backup obligations (`B43`, `B74`, `A39`). | [Start here #4](../operations-manual.md#start-here); [Rehearse an isolated restore](../operations-manual.md#rehearse-an-isolated-restore); [README](../../README.md#cómo-probarlo). | Local operator / Operations owner (future prod) | The local `synthetic-restore-drill.mjs` fixture is not a shift backup tool; daily encrypted D1/R2 backups and external S3-compatible copies (`B74`) are not implemented yet. |

---

## 4. Potential owners (proposed responsibility mapping)

The table below maps candidate checklist responsibilities to existing actor labels used in [the operator manual](../operations-manual.md), [the reception pilot checklist](../reception-pilot.md), and [privacy readiness](../privacy-readiness.md). **These are suggested operational owners for future review—not new system roles and not changes to [the permission matrix](../permissions.md).**

| Potential owner | Candidate checklist scope | Current authority boundary (`docs/permissions.md`) |
| --- | --- | --- |
| **Reception / Cashier** | `OPEN-03`–`OPEN-05`, `CLOSE-01`–`CLOSE-03`, `CLOSE-06`, `CLOSE-07` | May open/close shared daily cash (`B27`), collect/verify payments (`B07`, `B10`), register/assign trainers (`B22`, `B68`), and admit via QR/DNI (`B46`, `B47`). Cannot see expected cash while open (`B60`), reverse payments (`B12`), apply manual discounts (`B32`), cancel plans (`B33`), or view Admin `/resumen` (`B69`). |
| **Administrator** | `OPEN-03`, `OPEN-06`, `CLOSE-03` (escalation), `CLOSE-04`, `CLOSE-06`, `CLOSE-07` | Sole staff role for `/resumen`, `/admin` prices/promotions/staff lifecycle, payment reversals (`B12`), manual discounts (`B32`), cancellations (`B33`), deadline changes (`B59`), DNI corrections (`B53`), and audit/rejection reads (`B70`). Cannot issue a member's own QR or bypass `B17`. |
| **Trainer** | `OPEN-03`, `OPEN-07`, `CLOSE-05`, `CLOSE-06`, `CLOSE-07` | Scoped to `/trainer`, own-created templates, and currently assigned members (`B15`, `B104`). No cash, registration, payment, or medical-write authority (`B55`, `B76`). |
| **Maintainer / Local operator** | `OPEN-01`, `OPEN-02`, `CLOSE-03` (lost-response triage), `CLOSE-06` (devtools fallback), `CLOSE-07`, `CLOSE-08` | Infrastructure/CLI role (`identity-operator.mjs`, server lifecycle, lock diagnostics). Has no in-app staff bypass; sole-Admin CLI recovery requires physical DNI verification and zero other active Admins (`B50`, `A47`). |
| **Gym owner / Operations owner** *(governance)* | Approving unresolved decisions, pilot go/no-go, backup provider & retention ownership | Non-software governance role defined in [reception pilot](../reception-pilot.md) and [privacy readiness](../privacy-readiness.md); external accounts (`B74`, `B75`) and legal sign-off (`B44`, `B73`) remain pending. |

---

### Proposed shift sign-off sheet (#80)

For a supervised synthetic rehearsal, use one sheet per Lima business date and shift. Identify the shift and the incoming and outgoing operators by fictional name. For each applicable row, record the actual operator's name and completion time (America/Lima); leave the row incomplete until verified. This proposal does not grant permissions or create an in-app record.

| When | Task and evidence | Proposed owner | Completed by / time | Status |
| --- | --- | --- | --- | --- |
| Opening | Verify the shared daily cash session. Only the first opener records the actual float. | Reception/Cashier or covering Admin | — | Incomplete |
| Start of shift | Acknowledge unresolved entries, payments and incidents by reference, without member details. | Incoming operator | — | Incomplete |
| Handover, if applicable | Confirm the drawer remains open and identify who takes over. Do not open another session or close cash for a shift change. | Outgoing and incoming operators | — | Incomplete |
| Final shift | Review pending transactions and confirm the blind close. A lost response is not confirmation. | Reception/Cashier or covering Admin | — | Incomplete |
| Exception, if applicable | Hand off an unresolved discrepancy or uncertain result. Record the recipient's acknowledgment separately from resolution. | Outgoing operator and receiving Admin | — | Incomplete |
| Device handover | Sign out and verify that private information is no longer visible before releasing the device. | Outgoing operator | — | Incomplete |

Example: at 14:00, Alex signs out and Sam acknowledges the handover at 14:02. The handover can be complete while a payment incident remains incomplete. Neither operator closes the shared cash session at that point. These times are illustrative, not shift rules.

## 5. Unresolved decisions and open gates

Under `AGENTS.md` ("No silent defaults"), none of the following questions should be assumed or converted into confirmed rules without explicit user/owner decision:

| ID | Unresolved decision / open gate | Why it matters for opening & closing checklists | Related specs / gap |
| --- | --- | --- | --- |
| **D-01** | **Checklist format & persistence:** Should shift checklists remain procedural Markdown docs for humans, or become an in-app workflow with persisted acknowledgments, timestamps, and actor sign-off? | In-app tracking would require new `Bxx` rules, permission matrix rows, OpenAPI contract (`B38`), and D1 schema/migration—explicitly out of scope here. | `B38`, [permissions](../permissions.md) |
| **D-02** | **Single vs. multi-shift handover under one daily cash session:** Will the gym run one continuous daily shift or morning/evening shifts sharing the single daily cash session (`B11`)? | Determines whether a mid-day cashier change performs an informal drawer count/handover or only end-of-day blind close (`B34`), and who owns `OPEN-04` vs. `CLOSE-02`. | `B11`, `B27`, `B34` |
| **D-03** | **Opening float standard:** What is the expected opening float policy (fixed float amount, carry-over from prior day, or petty-cash top-up/drop rules)? | `B60` requires counting and recording the opening float, but specifies no target amount or variance check at opening. | `B60` |
| **D-04** | **Unclosed cash session / missed close cutoff:** What happens operationally if staff forget to close cash before closing time or before the next day starts? | Open cash sessions (including retained counts) withhold Admin financial metrics in `/resumen` (`B60`, `B108`, `A68`). | `B11`, `B60`, `B108` |
| **D-05** | **UI gaps affecting closing & exception handling:** Which API-only or missing UI capabilities must be built before operational pilot checklists rely on them? | Current gaps noted in [operations manual](../operations-manual.md) and [rehearsal record](../evidence/operations-rehearsal.md): close-outcome retrieval after a lost close response, `/socios` sign-out button and balance display, and Admin UI screens for debt-deadline changes (`B59`), member DNI correction (`B53`), medical data (`B55`, `B76`), and entry rejection audit (`B69`). | `B53`, `B55`, `B59`, `B69`, `B76`, `B94` |
| **D-06** | **Shared-device `/socios` policy:** Will members ever use gym-owned shared tablets/kiosks for `/socios`, or will `/socios` remain strictly personal devices outside supervised demos? | Until `/socios` has a UI sign-out button, shared-device closing (`CLOSE-06`) relies on a developer-tools API call workaround that has not been device-rehearsed. | `A75`, [operations manual](../operations-manual.md#shared-devices-end-the-presented-session) |
| **D-07** | **Multi-role staffing coverage (`B54`):** How should opening/closing duties be assigned when an Administrator covers Reception, or when no Admin is physically present at close? | Under `B54`, one account holds one role. Reception can close cash (`B27`) but cannot reconcile payment registers (`B94`), reverse erroneous payments (`B12`), or view `/resumen` (`B69`). | `B12`, `B27`, `B54`, `B69`, `B94` |
| **D-08** | **Incident log channel, retention, and named escalation owner:** Where are shift incident notes stored, who reads them, and what is the response SLA and retention period? | The [incident note template](../operations-manual.md#incident-note) explicitly sets no notification deadline, export permission, or deletion default. | [operations manual](../operations-manual.md#respond-to-incidents) |
| **D-09** | **Real-data pilot & production release gates:** When will legal validation (`B44`, `B73`), versioned registration consent capture, external encrypted backups (`B43`, `B74`), Resend setup (`B75`), B72 server-side timing, and real-phone QR camera tests be completed? | Until these gates close and real data is explicitly authorized, checklists apply only to supervised synthetic shifts/rehearsals. | [reception pilot](../reception-pilot.md#release-gates-for-real-data), [privacy readiness](../privacy-readiness.md#handoff-for-production-review), [delivery plan](../delivery-plan.md#remaining-actions-outside-the-specs) |

---

## 6. Out of scope for this proposal

- Confirming any `Bxx` business rule or changing [requirements](../requirements.md) or [permissions](../permissions.md).
- Adding or modifying OpenAPI contracts, Worker routes, UI components, D1 tables, or migrations.
- Defining backup retention/encryption custody, legal privacy notices, or real-data authorization.
- Modifying CI workflows, dependencies, `README.md`, `MEMORY.md`, or existing operational guides.
