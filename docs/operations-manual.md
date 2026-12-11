# Operate Gym Galeno locally

Use this manual for a supervised synthetic shift, an interrupted operation or an isolated restore rehearsal. The application and its D1/R2 procedures are verified locally; the hosted demo has different capabilities. This manual grants no new permissions or authority to use real data. [Rehearsal record](evidence/operations-rehearsal.md).

## Start here

1. Confirm the checkout, local API address and dedicated synthetic state directory. Follow the [README setup](../README.md#cómo-probarlo) to install, build, migrate, bootstrap and start the app. Never point this exercise at the hosted demo or an existing private store.
2. Open `/staff` with your own staff account, or `/socios` with your synthetic member account. Complete any temporary-password change, then sign in again. Verify the displayed staff name and role before working.
3. Choose your role below. For a demonstration spanning roles, use separate browser profiles: tabs share the same session cookie, and a later login replaces it.
4. Stop at an error or missing permission and use the incident table. At shift end, verify the cash close, sign out and stop only the local processes you started.

Money on screen is in soles; API money is integer céntimos. Business dates follow America/Lima, including when a device uses another time zone. The [requirements](requirements.md) and [permission matrix](permissions.md) govern every step. The [API index](api/README.md) links the existing contracts; this manual introduces no endpoint or business rule.

## Reception: run a shift

### Opening and closing checklist

For Reception on a supervised synthetic shift. Use the [shift procedures](#shift-procedures) for details and the [incident guide](#respond-to-incidents) if a step cannot be confirmed.

**Opening**

- [ ] Sign in with your own Reception account and confirm the staff name and role. Check that the app is online before recording payments or confirming entries.
- [ ] Count the opening cash float and follow **Open** below. Confirm that today's shared cash session is open before collecting payments.

**Closing**

- [ ] Review pending entry confirmations and uncertain payments. Follow the [incident guide](#respond-to-incidents) if the outcome is unclear; do not treat a scan as attendance or an unconfirmed payment as collected.
- [ ] Follow **Close** below for the blind cash close. Preserve the submitted count if a justification is requested or the response is lost.
- [ ] After confirming the close, [sign out on the shared workstation](#shared-devices-end-the-presented-session) and wait for **Cerraste sesión.** before handing it over.

### Shift procedures

| Step | Action | Confirm before continuing |
| --- | --- | --- |
| Open | Sign in at `/staff`; in `/reception`, expand **Caja del día: abrir o cerrar**. Count the opening cash and use **Abrir caja**. | The app confirms that today's shared cash session is open. Do not create separate drawers for each cashier. |
| Find or register | Use **Buscar socio** with the exact eight-digit DNI. Check the number before registering a missing member. Enter name, phone and emergency contact name/phone; record the synthetic registration consent. Email and photo are optional. | The returned profile is the intended person. The current checkbox does not capture the policy version required before real enrollment; see [privacy gates](privacy-readiness.md). |
| Give app access | Compare the original document with the person and profile before **Crear código de acceso**. Hand the code directly to that member. | Code lasts 72 hours, works once and locks after five failures. Reissuing invalidates the old code. No document copy is required. A synthetic rehearsal simulates the human check, not proof of physical identity. |
| Sell or renew | Choose the plan, permitted start date and payment deadline; check the displayed price before **Vender plan** or **Renovar plan**. | No past start date. Renewals preserve remaining days. Promotions apply only to eligible new sales, never renewals. Reception cannot add a manual discount. |
| Collect | Choose the membership being paid and amount; the oldest unpaid one is initially selected. For Yape/Plin, personally verify funds in the gym account, then record the operation reference. | Positive amount no greater than that membership's balance. A screenshot is not funds verification. Each reference is unique per method. Treat a lost response as unconfirmed; use the payment incident procedure below. |
| Admit | Use **Escanear QR** while the member displays a fresh QR in `/socios`. Compare the returned private photo/name with the person, then confirm. If the phone/photo is unavailable, use the original physical DNI flow and compare person, document and profile before confirming. | A scan or lookup alone is not attendance. Only the initiating staff account can confirm the pending check; confirmation rechecks eligibility. Never confirm a mismatch or use DNI to bypass an eligibility denial. |
| Assign trainer | In the member panel, choose the intended Trainer account or clear the assignment. | At most one current trainer; reception can assign but cannot view training history or medical information. |
| Close | Count all cash including the opening float without asking for an expected total. Select the date, submit **Cerrar caja**, check the confirmation and use **Confirmar conteo**. | Expected cash and digital totals are separate. If justification is requested, preserve the first count and follow the cash incident procedure. A close cannot be edited. Sign out after the confirmed close. |

Entry requires a current uncancelled plan, no overdue debt on any membership and no prior entry that Lima date. Traveler allows three entry days per Monday–Sunday week. QR expires after 60 seconds and is consumed on the first valid scan, even if eligibility/photo checks then fail. Ask for a new QR when necessary. No role can grant an expired/debt exception or approve entry offline (B16, B17, B39, B47, B57).

## Administrator: manage access and corrections

1. Sign in at `/staff`; **Resumen** at `/resumen` initially loads today. Check the last successful query time and refresh before interpreting the snapshot. Finance is unavailable while any cash session is open, including a retained count. Do not infer drawer totals from individual balances.
2. In **Administración** at `/admin`, choose the plan-price tab to edit a base price. Review derived prices and save; reload the public catalog. Existing sales retain their booked price. Follow the [price rehearsal](academic-demo-rehearsal.md#rehearse-the-price-change) to compare a sale before/after and restore the rehearsal catalog.
3. Use the promotions tab to create/end a promotion with its own dates and price. An uncertain response requires reloading the list before explicitly opening a new form; do not blindly submit a second promotion.
4. In **Personal**, use **Nueva cuenta** with name, eight-digit DNI, email and one role. For **Dar acceso** or **Cambiar contraseña**, inspect the original document in person and enter the observed DNI before **Crear QR de acceso**. Deliver it privately for `/clave`; **Crearla en este equipo** is for the target person in an appropriately separate browser session. Recovery credentials last 30 minutes and are single-use.
5. To deactivate another staff account, check the selected name and confirm **Sí, desactivar**. You cannot deactivate yourself. Reactivation restores the account without a password: issue new access after identity verification. A deactivated trainer's members need deliberate reassignment by Admin/Reception; do not assume reactivation restores assignments.
6. For a member correction, open their exact DNI at `/reception`. Only Admin may apply a manual discount with reason (whole 1–15%, no stacking), cancel with reason or reverse an erroneous payment with reason. Check the target and impact before confirming. Cancellation is immediate, voids unpaid debt and gives no refund; future memberships are separate. A reversal restores debt immediately and can change entry eligibility. Post-close cash adjustment belongs to the next open drawer; never rewrite a close.

Admin authority is action-specific. Admin cannot issue a member's own QR or author that member's running workout. The [matrix](permissions.md) also grants API-only operations, such as debt-deadline changes, DNI correction, medical information and audit reads. Their absence from the current UI is not permission for direct SQL edits. An authorized maintainer must use the matching existing [contract](api/README.md) with the correct staff session and required reason/consent; otherwise stop and hand off the request.

## Trainer: assigned members and routines

1. Sign in through `/staff`, then open `/trainer`. **Mis socios** contains only currently assigned members. If a member is missing, ask Reception/Admin to verify the assignment; knowing the DNI does not grant access.
2. In **Ejercicios**, create or update the exercise and its measurement type. In **Plantillas**, create a template with sequential **Día 1**, **Día 2**, etc. You may read all templates, but edit only your own.
3. Open an assigned member from **Mis socios** and create/personalize their routine, optionally from a template. Save and reload it. It is an independent copy: later template changes must not alter the assigned routine.
4. Review the assigned member's workout history and make attributed corrections when needed. Any age is permitted for currently assigned members; access ends when assignment changes. Reload on a revision conflict before deciding whether to reapply a correction.
5. Consult only the scoped trainer dashboard. Sign out when finished. Cash totals, registration, member payments and medical writes are outside this role. Assigned medical reads exist in the protected API; there is no medical screen in this baseline.

## Member: entry, training and history

1. Open `/socios`. For first access, use your DNI and the code handed over by Reception to choose a password. Otherwise sign in with DNI/password. Request a replacement from Reception if the activation code is expired, consumed or locked; do not repeatedly guess.
2. Choose **Mostrar mi QR** and present the live code to Reception. Wait for their identity check and confirmation. A fresh QR does not allow a second entry on the same day. If you have no phone, present the original DNI to Reception.
3. After today's authorized entry and with an assigned routine, choose **Empezar o continuar entrenamiento**. Record actual sets in the units shown (weights in kilos), save and finish. An already running workout can finish after expiry or debt becomes overdue, within its four-hour limit; that exception never permits a new blocked start or a cancelled membership.
4. Read your history even when blocked. Corrections are limited to today and the previous six Lima dates while eligible, and cannot change the workout date. Ask your assigned Trainer about an older correction. `/socios` has no balance display: ask Reception/Admin to check your individual balance, or use the own-balance API with your own session (`GET /api/v1/me/balance`, B80/A60).
5. `/socios` has no sign-out control. Use the shared-device procedure below before handing over the device. The PWA can keep the static interface available offline, but it caches no private API responses and queues no writes. Reconnect and explicitly retry only after checking the operation's outcome.

## Shared devices: end the presented session

Use a member's own device where possible. For a supervised synthetic demonstration, use separate browser profiles for staff and members, as in the [academic walkthrough](academic-demo-rehearsal.md). Separate tabs do not isolate accounts. Closing a tab or opening `/staff` does not revoke a member session; the staff sign-in screen has no sign-out button for that member session.

Staff use **Cerrar sesión** in the authenticated staff bar and wait for **Cerraste sesión.** For the member UI gap, the member may end their own presented session through the existing [sign-out contract](api/front-desk.openapi.yaml) (B94/A75). With their session still in the same browser profile, open developer tools on the app origin and run:

```js
const signOutResult = await fetch('/api/v1/sessions/current', {
  method: 'DELETE', credentials: 'same-origin', cache: 'no-store'
});
console.log(signOutResult.status); // Expect 204.
const ownBalanceCheck = await fetch('/api/v1/me/balance', {
  credentials: 'same-origin', cache: 'no-store'
});
console.log(ownBalanceCheck.status); // Expect 401 after sign-out.
```

This uses the browser's existing cookie; never copy cookies into a terminal or incident note. It ends only the presented session, not other devices. Close all app tabs and developer tools after the confirmed revocation to remove profiles, QR and training content still rendered in memory. Reopen `/socios` and confirm the sign-in screen before handover. If developer tools are unavailable, or the request fails/offline, keep the device under your control and ask the maintainer to assist with this same own-session operation; do not treat tab closure, browser navigation or an unconfirmed request as sign-out. This technical workaround still needs a browser/device rehearsal; it is not a member-facing UI control.

## Respond to incidents

The handlers below are local procedures. Escalation owners are responsibilities, not assigned people or new access grants. Record a minimal incident note using the template below; share it only through an approved channel.

| Symptom | Immediate action and recovery | Owner and completion check |
| --- | --- | --- |
| Offline banner, request fails or server unavailable | Stop payment/entry confirmations. Check the device connection and local API terminal; restore connectivity, then explicitly reload/check connection. Resolve any uncertain payment separately before another charge. Do not queue writes or admit offline. | Operator/maintainer: a fresh authorized read succeeds; no pending write is automatically replayed. |
| Payment response uncertain (connection loss or server error) | Keep the member panel open. Once its balance reload succeeds, **Reintentar el mismo cobro** resends the retained original request ID and payload; do not start another charge or change its amount/method/reference. Even a refusal during that retained retry leaves the attempt unconfirmed. Ask Admin to inspect that membership's payment register and reconcile against funds actually received. If the panel was lost or retry remains unconfirmed, reconciliation comes before any new attempt. A balance reduction alone could be another payment. | Admin: identify the exact recorded attempt or establish it did not persist; one payment, correct balance and cash movement. Reverse only an identified erroneous payment with reason. |
| Confirmed duplicate Yape/Plin reference refusal on an initial charge | A clear 409 refusal keeps the ordinary form as typed; it does not create **Reintentar el mismo cobro**. The generic payment-conflict message alone does not identify a duplicate reference. Stop submitting and ask Admin to reconcile the reference, method and received funds with the payment register. Do not invent a reference or change it merely to bypass refusal. | Admin: the refused request made no financial change; locate the existing payment and resolve any mistaken attribution through permitted corrections. Only record another payment after establishing a separate, actually received transaction with its verified reference. |
| Close requests a justification, or close response was lost | Never replace the submitted count. For a retained count, use **Explicar un conteo guardado**, enter the reason and confirm **Guardar motivo y cerrar** / **Confirmar cierre**. The API continuation sends only `justification`, not a new amount. If the response was lost, preserve the submitted date/count/reason and ask the maintainer to establish the stored outcome. Repeating a completed close returns a conflict, not the original snapshot; there is no close-retrieval screen in this baseline. A conflict alone does not prove which step completed. | Reception/Admin with maintainer: establish retained-count versus closed state before continuing; keep the incident unresolved if that cannot be verified. An absolute variance above S/10 requires a reason; exactly ±S/10 does not. Confirm the immutable close and keep Yape/Plin separate. A future correction uses an audited reversal/next open drawer. |
| QR expired/reused, photo missing, identity mismatch or entry refused | For expiry/reuse, request a fresh live QR. For unavailable photo/phone, start a new DNI check with the physical original. For a mismatch, do not confirm. For expiry/debt/daily/Traveler denial, explain the reason and ask Reception/Admin to resolve the underlying membership/payment issue through permitted actions. | Reception: only an eligible, identity-confirmed check creates attendance; Admin can inspect rejection audit. Missing signing/storage configuration goes to the maintainer, with no bypass. |
| Forgotten password, locked login or inactive staff | Stop guessing: five failed logins lock for 15 minutes. Member assisted recovery needs Reception/Admin's original-document check; staff recovery needs Admin's in-person observed-DNI check. Reactivated staff need new access. Email delivery requires the still-pending provider setup. Sole Admin follows the operator procedure below. | Authorized identity checker: complete the one-use credential privately, choose a new password and sign in; prior sessions must no longer work after recovery. No role sharing. |
| Sole Admin cannot sign in | An authorized infrastructure operator stops the local server and follows [sole-Admin recovery](api/staff-local.md#recover-the-sole-administrator-locally-b50a47) on the existing synthetic state. Apply migrations as instructed; verify physical original DNI and send protected UTF-8 JSON over non-terminal stdin. Never rerun bootstrap over an existing Admin or put a secret in arguments/history. | Operator: CLI returns `recovered: true`; old sessions revoked, temporary-password gate enforced, new sign-in succeeds after password change. If there is a second credentialed Admin, the CLI refuses: use Admin-assisted recovery instead. |
| Server refuses state, migration missing or lock busy | Stop the server before maintenance. Verify the intended local directory, run the existing `migrate` and `status` operator commands and restart only after success. A busy lock may mean another process still owns the store. A crash/stale lock requires deliberate owner intervention under the [local concurrency guidance](api/staff-local.md#local-persistence-and-concurrency-limits); do not delete it or open private SQLite files. | Maintainer: server readiness and an authorized read succeed. Preserve the original store and diagnostics if ownership or migration outcome is unclear; do not apply these steps to remote databases. |
| Routine/workout changed concurrently or member disappeared | Reload the authorized record and review the latest revision/assignment. Do not overwrite another edit or reuse an old revision. Confirm current membership, entry and four-hour session state before retrying an allowed action. | Trainer/member within their scope: current data is preserved and only the intended correction is saved. Escalate an assignment change to Reception/Admin. |
| Suspected data loss, wrong recipient or unauthorized access | Stop affected activity and notify the gym owner/maintainer through their approved channel. Preserve non-secret diagnostics and the original local state; do not circulate profiles, medical content, QR codes or credentials. Another Admin may deactivate affected staff if appropriate; all roles may end their own presented session using the shared-device procedure above, including the API workaround for members. Do not restore over the source. | Owner/maintainer: establish scope and an approved response. The synthetic restore below tests mechanics only. Real breach handling, key custody and restored-data release need a separate approved procedure; this manual sets no notification deadline or deletion default. |

### Incident note

```text
Incident reference / Lima date and time:
Reporter role / local environment / checkout revision:
Operation and non-secret request reference (restricted if linkable to a person):
Observed result / whether the write is confirmed or uncertain:
Immediate action / responsible owner:
Reconciliation or recovery check / result and time:
Remaining blocker / owner decision needed:
```

Do not attach passwords, access/recovery codes, cookies, signing/encryption keys, private photos, DNI or medical details. Use synthetic references in committed rehearsal evidence. This template does not authorize an incident export or a new retention period.

## Rehearse an isolated restore

Use the existing [D1/R2 drill](synthetic-restore-drill.md); it is a fixed synthetic fixture, not a backup tool for your running shift or a remote recovery command.

1. From the repository root, install locked dependencies with `npm ci` if needed and run `npm run build`. No real records, state path, credentials, archive or cloud account are inputs.
2. Run these existing commands in order:

   ```sh
   node scripts/synthetic-restore-drill.mjs --help
   node scripts/synthetic-restore-drill.mjs
   node --test --test-concurrency=1 tests/synthetic-restore-drill.test.mjs
   ```

3. Accept the drill only when it exits 0 with empty stderr and the report below. The script creates separate empty source/destination runtimes in its own OS-temp workspace, seeds only the source, checks archive SHA-256, imports into the destination, and compares relationships plus private-object bytes/content type/ownership metadata. It disposes both runtimes and removes its workspace.

   ```json
   {"scope":"fixed synthetic fixture only","archiveVersion":1,"integrity":"sha256 verified","match":true,"counts":{"staff":1,"members":1,"memberships":1,"cashSessions":1,"payments":1,"photos":1}}
   ```

4. If the command exits nonzero, retain the non-secret error and stop. Do not claim restoration or point the script at another store; all arguments except `--help` are rejected. The tests verify rejection leaves a sentinel directory unchanged. Do not delete unrelated temp directories after an interruption.
5. Record revision, commands, result and limitations. A passing synthetic drill is the completion point for this exercise; it never authorizes switching the running application to a restored database.

Before a real restore, the owner and maintainer still need an approved target, D1/R2 consistency strategy, encryption/key custody, protected backup provenance and access, and validation/release criteria. Daily encrypted backups, separate external copy, 30-day expiry and quarterly restore evidence (B43/B74, A39) are not implemented by this drill. It has no production RTO/RPO guarantee, cross-store atomicity or external-copy test. Legal retention validation remains pending (B73, A56). Preserve these gaps rather than choosing defaults.

## Revalidate the manual

Follow the [academic walkthrough](academic-demo-rehearsal.md) for presentation and the [pilot checklist](reception-pilot.md) before considering real enrollment. For repeatable local role/incident rehearsal, run `npm run build`, then `node --test --test-concurrency=1 tests/*.test.mjs`. The [rehearsal record](evidence/operations-rehearsal.md) maps every role and incident above to existing synthetic checks and states the verification boundary. Run `npm run check:docs` and `npm run check:api` after changing these references. No runtime behavior changed for this manual, so documentation uses structural checks rather than new RED/GREEN tests.
