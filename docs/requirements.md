# Requirements baseline

Version 0.35 — planning draft. Confirmed decisions reflect explicit user selections; proposed technical rules remain recommendations. Acceptance scenarios below are specifications, not executed tests.

## Scope and evidence

Initial source: `Proyecto_Integrador_Sistema_Gym_Cloudflare (1).docx`, provided by the user. It includes operations, access, training, a mobile-first PWA, dashboards, Cloudflare infrastructure and an academic presentation.

| ID | Status | Requirement | User decision evidence |
| --- | --- | --- | --- |
| B01 | Confirmed | Real pilot and academic deliverable; one gym, one location | "Piloto real + entrega académica"; "Un gimnasio y una sede" |
| B02 | Confirmed | Peru; PEN (S/); local business dates use America/Lima | "peru soles sona horaria de ayacucho o lima" |
| B03 | Confirmed revision | The five plans are Daily, Traveler, Monthly, Quarterly and Annual; this replaces the former 1/2/3/6/12-month catalog. Monthly, quarterly and annual periods use calendar months. Daily uses local calendar days in America/Lima and covers only its start date. There is no Weekly plan; it is replaced by the Traveler plan ("Viajero"), valid for one calendar month like Monthly and limited to 3 entry days per local Monday–Sunday week; the count resets each Monday and unused days do not carry over | "Precios de los 5 planes: Diario, Semanal, Mensual, Trimestral y Anual."; "Días calendario (Recomendado)"; "ay plan viajero que esta 30 3 dias a la semana , no ay plan semanal"; "Un mes (Recomendado)"; "Lunes a domingo (Recomendado)" |
| B04 | Confirmed revision | Reception or administrator chooses the start date, defaulting to today in America/Lima. Future dates are allowed; requests with past start dates are rejected for either role, for sales and renewals | "Fecha elegida por recepción — recomendado"; "No permitir fechas pasadas — recomendado" |
| B05 | Confirmed | Membership end is exclusive; for month-based plans, adjust an unavailable target day to the last day of that month | "Al comenzar el 10 de febrero — recomendado"; selected calendar-month option |
| B06 | Confirmed | Renewals preserve remaining days; expired memberships start on the date agreed with reception | "Conservar días pendientes — recomendado" |
| B07 | Confirmed | Manual payments; partial payments create an outstanding balance | "Registro manual de cobros"; "Permitir pagos parciales" |
| B08 | Confirmed | Reception sets a payment deadline; overdue debt blocks access after that local date | "Fecha límite de pago — recomendado" |
| B09 | Confirmed | Payment methods are cash, Yape and Plin | "Efectivo"; "Yape / Plin" |
| B10 | Confirmed revision | Reception or Administrator personally verifies digital funds in the gym account and records the operation reference | "Recepción verifica y confirma — recomendado"; "Recepción y Admin (recomendado)" |
| B11 | Confirmed | One shared cash session per day; identify the actor of each movement | "Una caja por día" |
| B12 | Confirmed | Only administrators reverse erroneous payments, with a reason and preserved history | "Administrador revierte con motivo — recomendado" |
| B13 | Confirmed | Post-close corrections use the next open cash session without rewriting the previous close | "Ajuste en la siguiente caja abierta — recomendado" |
| B14 | Confirmed exclusion | No real refunds and no membership freezing in MVP | "No, fuera del MVP"; "Sin pausas en la primera versión" |
| B15 | Confirmed | Trainers manage only their assigned members | "Solo sus socios asignados — recomendado" |
| B16 | Confirmed | At most one authorized entry per member per local calendar day | "Solo una vez al día" |
| B17 | Confirmed | No manual exceptions for expired membership or overdue debt | "Sin excepciones en el MVP — recomendado" |
| B18 | Confirmed | Templates produce independently customizable member routines | "Plantillas y personalización — recomendado" |
| B19 | Confirmed | Routine sessions use sequential days rather than weekdays | "Día 1, Día 2, Día 3… — recomendado" |
| B20 | Confirmed | Record actual weight and repetitions per set | "Peso y repeticiones por serie — recomendado" |
| B21 | Confirmed revision | Expired or overdue-blocked members may view history and balance, not start new training. Finishing a session after membership expiry is an explicit exception under B37; blocked members cannot edit history (B63) | "Consultar historial y saldo — recomendado"; "se deja terminar la sesión" |
| B22 | Confirmed | Reception or administrator registers members; no public member signup | "Recepción o administrador — recomendado" |
| B23 | Confirmed | Member login uses DNI and password | "DNI y contraseña" |
| B24 | Confirmed | Recovery supports verified email and in-person assistance | "Ambas alternativas" |
| B25 | Confirmed | Reception delivers an expiring, single-use activation code in person; the member uses DNI and the code to choose a password without requiring email | "Código presencial — recomendado" |
| B26 | Confirmed | Staff accounts are created by the administrator and use email/password; members retain DNI/password login | "Correo y contraseña — recomendado" |
| B27 | Confirmed | Reception and administrator may open and close the daily cash session; attribute each action to its actor; only administrator reverses payments | "Recepción y administrador" |
| B28 | Confirmed | For member activation or assisted recovery, reception checks the original document photo and data against the person and member profile; no document copy is stored by default | "Documento original y coincidencia — recomendado" |
| B29 | Confirmed exclusion | Member registration and login support only Peruvian DNI in MVP; other identity documents are out of scope | "Solo DNI peruano" |
| B30 | Confirmed | Only administrator authorizes in-person recovery of staff accounts; reception cannot reset trainer, reception or administrator accounts; sole-administrator recovery requires a separate procedure | "Solo administrador — recomendado" |
| B31 | Confirmed | Quarterly fixed discount is 10%; annual fixed discount is 20%; base prices and discount reference amounts are not supplied | "trimestral −10 %, anual −20 %" |
| B32 | Confirmed revision | Only administrator applies manual discounts, with recorded reason. Cap is 15% of the list price (monthly × months for Quarterly/Annual). Manual and fixed discounts do not stack: Quarterly/Annual use the manual discount only when it exceeds the fixed one | "Los descuentos manuales solo los aplica un administrador"; "Tope 15 %, no se suma (Recomendado)" |
| B33 | Confirmed revision | Only administrator cancels, with reason. Cancellation records canceled status, date, reason and actor and takes effect immediately (no entry from that moment). The membership's unpaid balance is voided and kept in history, not collected; no refund; freezing remains excluded | "la membresía queda en estado cancelada con la fecha, el motivo y quién la canceló"; "Solo admin; deuda se anula (Recomendado)"; "Mantenerlo fuera del MVP — recomendado" |
| B34 | Confirmed revision | Cashier submits a blind cash count; system then stores counted minus expected; absolute difference greater than S/10 requires justification. If it is missing, retain the first submitted count and keep the session open until that count is justified. Closes are immutable; corrections are new adjustments | "sin ver lo que espera el sistema"; "Sí, diferencia absoluta mayor a S/ 10"; "Un cierre no se edita"; "Conservar el conteo enviado (recomendado)" |
| B35 | Confirmed | Member name, unique DNI, phone and emergency contact person are required; verified email is required only for email recovery; photo, birth date and medical information are optional | "nombre, DNI (único), teléfono y una persona de contacto para emergencias"; "La foto, la fecha de nacimiento y los datos médicos son opcionales." |
| B36 | Confirmed | Members may edit their workouts from the last 7 days; trainers may edit workouts of any age with change attribution. B15 assignment restriction remains (B64); boundary and blocked-member rule in B63 | "el socio puede editar solo los de los últimos 7 días. El entrenador puede editar cualquiera, y queda registrado quién cambió qué." |
| B37 | Confirmed revision | A workout already in progress may finish after membership expiry; eligibility is checked on entry, not stopped mid-session | "se deja terminar la sesión. El control se hace al entrar (con el QR), no a mitad de la sesión." |
| B38 | Confirmed design requirement | Write OpenAPI before behavior implementation and an explicit per-action role matrix; retain Admin, Reception/Cashier, Trainer and Member experiences | "Recomiendo OpenAPI como contrato, escrito antes de programar."; "Armá una tabla con cada acción y cada rol." |
| B39 | Confirmed revision | QR is dynamically signed, valid for 60 seconds and single-use: the first scan consumes it and any reuse is rejected. Server checks signature, expiry, consumption and current eligibility including B08/B16 and the Traveler weekly limit. Signing uses HMAC-SHA256 (architecture) | "un token dinámico y firmado (JWT o HMAC) que se renueva cada 30–60 segundos"; "60 s, un solo uso (Recomendado)" |
| B40 | Confirmed design requirement | First administrator is provisioned by operator command or seed, never public endpoint; unique temporary password must be changed on first login | "se crea con un comando o seed del servidor, nunca con un endpoint público"; "contraseña temporal que hay que cambiar en el primer inicio de sesión" |
| B41 | Confirmed design range | Account recovery uses a single-use token expiring within 15–30 minutes; lifetime is 30 minutes (B48) | "un token de un solo uso que vence en 15–30 minutos" |
| B42 | Confirmed exclusion | MVP requires connectivity, displays a clear offline banner and does not queue or approve payments/check-ins offline | "Requiere conexión — recomendado" |
| B43 | Confirmed delivery requirement | Automatic daily backups, 30-day retention, a separately stored external copy and at least one demonstrated restoration | "backup diario automático con 30 días de retención y una copia fuera del servidor. Probá restaurarlo al menos una vez." |
| B44 | Confirmed privacy objective; legal validation pending | Address Peruvian personal-data obligations, registration consent, sensitive-data encryption and a defined retention policy; the two-year example is not a selected retention period | "En Perú aplica la Ley 29733"; "pedí consentimiento al registrar al socio, cifrá los datos sensibles y definí un plazo de conservación" |
| B45 | Confirmed | Monthly price is S/70. Fixed discounts apply to the equivalent monthly total: Quarterly S/189 (3 × 70 − 10%), Annual S/672 (12 × 70 − 20%). Daily is S/7. Traveler is S/30 | "70" (answer to the monthly-price question); "diario 7 soles ay plan viajero que esta 30 3 dias a la semana" |
| B46 | Confirmed | Reception scans the member's QR with the app on a phone or tablet under their own staff session; the scanner shows the member's photo and name so reception confirms the person. No unattended kiosk | "Recepción con celular/tablet (Recomendado)" |
| B47 | Confirmed revision | DNI check-in fallback: when the member has no phone or the identity photo is unavailable, reception switches to the original physical DNI, compares it with the person and profile and records the entry. Same eligibility rules as QR (membership, overdue debt, one entry per day, Traveler limit); attendance is marked as DNI entry | "Sí, recepción con DNI físico (Recomendado)"; "Pasar a DNI físico (recomendado)" |
| B48 | Accepted recommendation | Member activation code: 8 characters, valid 72 hours, single-use; 5 failed attempts lock it; reissuing invalidates the previous code. Recovery token lifetime is 30 minutes (within B41) | "tu decide todo automticamnete lo recomendado" |
| B49 | Accepted recommendation | Login and recovery: 5 failed attempts lock the account for 15 minutes; responses never reveal whether a DNI or email exists | "tu decide todo automticamnete lo recomendado" |
| B50 | Accepted recommendation | Bootstrap and sole-administrator recovery are operator CLI commands requiring infrastructure access; bootstrap refuses to run if any administrator exists; recovery issues a new temporary password and is audited. No in-app path exists | "tu decide todo automticamnete lo recomendado" |
| B51 | Accepted recommendation | Assisted staff recovery requires the staff member in person with physical DNI, checked by an administrator against the staff record | "tu decide todo automticamnete lo recomendado" |
| B52 | Accepted recommendation | Emergency contact requires name and phone; relationship is optional | "tu decide todo automticamnete lo recomendado" |
| B53 | Accepted recommendation | Reception and administrator edit member profiles; DNI correction is administrator-only with reason; members may edit their own phone, email (re-verified) and emergency contact | "tu decide todo automticamnete lo recomendado" |
| B54 | Accepted recommendation | One account has one role. Staff who also train use a separate member profile with DNI login | "tu decide todo automticamnete lo recomendado" |
| B55 | Accepted recommendation | Medical information is encrypted and visible only to the member, the assigned trainer and the administrator; reception cannot see it | "tu decide todo automticamnete lo recomendado" |
| B56 | Accepted recommendation | Manual discounts are whole percentages from 1 to 15. Any other computed amount rounds half-up to the centimo | "tu decide todo automticamnete lo recomendado" |
| B57 | Accepted recommendation | Any overdue debt blocks entry regardless of which membership it belongs to. Each payment is applied to the membership chosen at payment time, defaulting to the oldest unpaid one. A renewal's months are counted from its own start date | "tu decide todo automticamnete lo recomendado" |
| B58 | Accepted recommendation | Cancellation applies to one membership; scheduled future memberships are canceled separately, and the system warns when they exist | "tu decide todo automticamnete lo recomendado" |
| B59 | Accepted recommendation | Zero and overpayments are rejected (no credit balance). Only administrator changes a debt deadline, with reason and audit | "tu decide todo automticamnete lo recomendado" |
| B60 | Accepted recommendation | Opening cash: the opener counts and records the opening float. Expected cash = opening float + cash payments − cash adjustments. While a session is open, reception sees no expected amounts or financial reports | "tu decide todo automticamnete lo recomendado" |
| B61 | Accepted recommendation | A post-close reversal updates the member balance and access immediately; its cash adjustment is recorded in the next open session (B13) | "tu decide todo automticamnete lo recomendado" |
| B62 | Accepted recommendation | Yape/Plin operation references are unique per method; a duplicate reference is rejected | "tu decide todo automticamnete lo recomendado" |
| B63 | Accepted recommendation | The 7-day member edit window covers workouts dated today and the previous 6 local dates. Editable: sets, weight, repetitions, duration and notes; not the date. Expired or overdue-blocked members cannot edit history (read-only under B21) | "tu decide todo automticamnete lo recomendado" |
| B64 | Accepted recommendation | B15 stays: "cualquiera" in B36 means any age, not any member. Trainers edit only assigned members' workouts | "tu decide todo automticamnete lo recomendado" |
| B65 | Accepted recommendation | The B37 in-progress exception also covers debt becoming overdue mid-session. A session auto-closes 4 hours after start; later writes are rejected | "tu decide todo automticamnete lo recomendado" |
| B66 | Accepted recommendation | Exercise measurement types: weight × repetitions, repetitions only, and duration. Assigned routines are independent copies, so templates need no versioning. A new trainer sees the member's full history | "tu decide todo automticamnete lo recomendado" |
| B67 | Accepted recommendation | Administrator and trainers manage the exercise catalog and templates; a trainer edits only templates they created | "tu decide todo automticamnete lo recomendado" |
| B68 | Accepted recommendation | Administrator and reception assign or change a member's trainer; at most one trainer per member; having no trainer is allowed | "tu decide todo automticamnete lo recomendado" |
| B69 | Accepted recommendation | Dashboards: administrator sees all indicators; reception sees today's attendance only; trainers see their assigned members' attendance and training. Collections (by method) and sales are separate; active members = unique members with a valid membership today; rejected attempts are shown apart from attendance | "tu decide todo automticamnete lo recomendado" |
| B70 | Accepted recommendation | Only administrator views audit history and changes catalog prices; price changes apply to new sales only (P01) | "tu decide todo automticamnete lo recomendado" |
| B71 | Accepted recommendation | The PWA caches only static assets, never API responses; the offline banner shows when the device is offline or a request fails for connectivity | "tu decide todo automticamnete lo recomendado" |
| B72 | Accepted recommendation | Capacity target: up to 500 members and 5 simultaneous staff devices; check-in p95 server time under 500 ms, measured in a test environment. This is a target, not a guarantee | "tu decide todo automticamnete lo recomendado" |
| B73 | Accepted recommendation, legal validation pending | Retention: personal data of members inactive for 2 years is anonymized; financial and audit records are kept 5 years; backups expire after 30 days. Consent is a recorded checkbox with policy version and timestamp; medical data needs a separate explicit consent. Periods must be confirmed by legal validation before production | "tu decide todo automticamnete lo recomendado" |
| B74 | Accepted recommendation | Backups: a scheduled job exports D1 and copies R2 daily to an encrypted backup bucket and to an external S3-compatible provider in a separate account, with 30-day lifecycle. Restore drill before launch and every quarter | "tu decide todo automticamnete lo recomendado" |
| B75 | Accepted recommendation, account pending | Transactional email provider is Resend. Creating its account and verifying a sender domain needs the owner's action | "tu decide todo automticamnete lo recomendado" |
| B76 | Confirmed | Only the member (own records) and administrator may create/update optional medical information, with separate medical consent and audited changes; assigned trainers remain read-only and reception has no access | "Socio y administrador — recomendado" |
| B77 | Confirmed | First administrator and newly created staff accounts require a Peruvian DNI of 8 digits, retained as the reference for in-person original-document verification; no legacy records exist and no global staff/member DNI uniqueness rule is implied | "Obligatorio desde el alta — recomendado" |
| B78 | Confirmed academic requirement | Professor requires the Cloudflare stack (Pages, Workers, D1, R2) and the source code hosted on GitHub. Creating the GitHub repository and each push still need explicit user authorization; repository visibility is the user's choice | "además el profesor dijo: Stack Cloudflare; Código en Github" |
| B79 | Confirmed | Administrator and Reception may sell and renew memberships; existing Admin-only discount, cancellation and later deadline-change permissions remain | "Administración y Recepción — recomendado" |
| B80 | Confirmed | Administrator and Reception may read individual member balances; a member may read only their own balance, including while blocked; trainers and other members are denied | "Administración y Recepción — recomendado" |
| B81 | Confirmed | The current plan catalog and prices are public without a session; this does not expose memberships, balances or personal data | "Público, sin iniciar sesión — recomendado" |
| B82 | Confirmed | A member has one active routine; replacing it archives the previous routine | "Una activa; archivar la anterior (recomendado)" |
| B83 | Confirmed | Trainers share templates read-only; the existing creator-only edit restriction remains | "Sí, compartir en solo lectura (recomendado)" |
| B84 | Confirmed | A member may read only their own routine, even while blocked | "Solo su rutina, aun si está bloqueado (recomendado)" |
| B85 | Confirmed | Starting a new workout requires an authorized entry on the same America/Lima date, whether by QR or original DNI; this is in addition to current membership and debt eligibility | "Sí, exigir un ingreso del día (recomendado)" |
| B86 | Confirmed | Routine days advance automatically only when a workout completes, cycling from the last day to Day 1; a new routine starts at Day 1 | "Avance automático (recomendado)" |
| B87 | Confirmed | Starting while an own workout remains open resumes that session rather than creating another | "Retomar la sesión abierta (recomendado)" |
| B88 | Confirmed | Administrative cancellation of the membership that authorized a workout immediately blocks further writes to that session; previously recorded data remains | "Bloquear cambios de inmediato (recomendado)" |
| B89 | Confirmed | Provide role-scoped staff dashboard metrics under the existing B69 access limits and blind-close rules | "Métricas y panel por rol (recomendado)" |
| B90 | Confirmed | Dashboard periods support today and a date range where role access permits | "Hoy y rango de fechas (recomendado)" |
| B91 | Confirmed | Show membership sales and cancelled sales separately | "Mostrar ventas y canceladas aparte (recomendado)" |
| B92 | Confirmed | Attribute payment reversals to their reversal date | "En la fecha de la reversión (recomendado)" |
| B93 | Confirmed | The training dashboard metric counts completed workouts | "Entrenamientos completados (recomendado)" |
| B94 | Confirmed scope; roles derived from existing rules | The API supports the staff screens with exact-DNI member lookup, staff and trainer lists, one membership's payments, sign-out and member photo upload. Access follows existing duties: Admin and Reception look up members and set photos (B46, B53, B79) and list trainers (B68); only Admin lists staff (B26, B30) and a membership's payments (B12); every account signs out its own session | "Sí, seguí" (answer to "¿Sigo con las operaciones que le faltan a recepción en la API?") |
| B95 | Confirmed | Every screen for members and staff is in Spanish. Code, specs, API messages and commits stay in English | "Sí, a español" (answer to "¿Paso los textos de las pantallas a español o los dejo en inglés?") |
| B96 | Confirmed | The pilot gym is Gym Galeno, in Ayacucho; screens show that name. Its logo and contact details are used only once the user supplies or approves them | "esta es la pagina del gym" (with https://www.facebook.com/gimnasio.galeno) |
| B97 | Confirmed | The administrator creates promotions with their own price and dates; Reception only picks one when selling | "Sí, agregalas" (answer to "¿El sistema tiene que manejar promociones por fechas […]? […] el administrador crearía la promo con su precio y sus fechas, y recepción solo la elegiría al vender") |
| B98 | Confirmed | Promotions are for new sales only, never for renewals | "No, solo ventas nuevas" (answer to "¿La promoción puede usarse también para renovar, o solo para ventas nuevas?") |
| B99 | Confirmed revision | The gym's public page is the default destination at the root URL and presents the gym's benefits before sign-in. The page links to the member app. Its final address and content are still open | "si" (answer to "¿Armo una primera versión para que la veas, con este estilo adaptado a Galeno?"); "oye y una cosa mas lo que me lleva el workers es a esta pagina no deberia llevar a la pagina principal donde se vean todos los venificios y no a esta de inciar sesion" |
| B100 | Confirmed revision | Every screen follows one [style guide](style-guide.md), close to the minimalism of bioritmo.com.pe without copying its brand, text or images. It covers the public page, Reception, the member app and the dashboards. The public home uses the approved warm editorial treatment: stronger headings, a pill-shaped primary action, carmine supporting links and motion that respects reduced-motion preferences | "Quiero una página que visualmente se parezca al minimalismo que tiene https://www.bioritmo.com.pe/" […] "una guia de estilos que despues va a ser usada para crear todos los componentes atomicos"; "Sí, todas"; "q7 que sea el c"; "si" (confirming the full summary); "Sí, aplicalo" (answer to "¿Paso este estilo a recepción, la app y los paneles?"); "Editorial cálido"; "Primero la galería"; "listo aprobavado" (approving the gallery for use on the public home); "falta animaciones , debe ser mas llamtivo" |
| B101 | Confirmed | Basic interface components are built with shadcn | "para los componentes atomicos quiero que usemos shadcn para la implementacion de ellos" |
| B102 | Confirmed | Free stock photos may be used while the page is under review; the gym's own photos replace them before publishing | "Sí, todas" and "si" (accepting provisional Pexels or Unsplash photos, replaced with real ones before publishing) |
| B103 | Confirmed | Members see and type training weights in kilos | "Sí, a kilos" (answer to "¿Cambio el peso de gramos a kilos en la app del socio?") |
| B104 | Confirmed scope; access derived from existing rules | Trainers get a screen to see their assigned members, set routines, review and correct workouts, and manage exercises and templates (B15, B36, B66, B67, B83). It needs a list of the trainer's own assigned members with identifier, name and active routine name only. Reception gets the control to choose a member's trainer (B68) | "Sí, entrenador" (answer to "¿Empiezo con las pantallas del entrenador?") |
| B105 | Confirmed scope; access derived from existing rules | The administrator gets screens for staff accounts (B26, B30, B51, B77), manual discounts (B32, B56), membership cancellation (B33, B58) and reversal of erroneous payments (B12, B61). No permission changes | "Sí, administración" (answer to "¿Seguimos con las pantallas de administración?") |
| B106 | Confirmed | The administrator can deactivate the account of staff who leave. Their sessions end and their history is kept | "Sí, agregala" (answer to "¿Agrego eso ahora o preferís pasar a GitHub?", where "eso" was "administración desactiva la cuenta, se cierran sus sesiones y su historial queda guardado") |
| B107 | Confirmed | Staff share one shell and restore their own ID, name and role. /staff opens the role landing page. Admin has /resumen, /admin and /reception. Reception and Trainer keep limited dashboards within their operational screens. | "listo aprobado" |
| B108 | Confirmed | The Admin summary loads on entry and retains its date filters. Manual refresh reports the last successful query in Lima time. Finance remains withheld while cash is open, and going offline clears the figures. Administration has accessible Plans and prices, Promotions, and Staff tabs. Manage promotions in Administration and keep selection for new sales and existing member operations in Reception. The price editor previews the previous and proposed prices and fixed discounts for the selected base plan and any plans derived from Monthly, using the catalog contract. | "Renombrar `Paneles` → `Resumen`"; "Mover aquí el módulo completo de creación y listado de promociones vigentes/programadas."; "vista previa en tiempo real del impacto en planes derivados"; "listo aprobado" |
| B109 | Confirmed | Staff screens retain the editorial theme with white cards and subtle borders. Administration creates accounts in a dialog and marks the signed-in account as its own without a deactivate action. Deactivating another account or submitting a cash close requires explicit confirmation. Existing staff permissions and blind-close rules apply. | "Mover el formulario `Crear una cuenta` a un **Modal o Drawer** disparado por un botón primario `+ Nueva cuenta`."; "Bloquear autodesactivación del admin logueado, agregar confirmación en acciones destructivas (Desactivar, Cerrar caja) y validar permisos por rol (Admin, Recepción, Entrenador)."; "listo aprobado" |
| B111 | Confirmed | The public API portal documents only the existing public plans and prices catalog operation and its response. Other operations and schemas outside that response are withheld from the portal and its assets. | "Solo el catálogo público de planes y precios" |
| B112 | Confirmed | Only Admin maintains weekly opening hours and explicitly closed dates in America/Lima. Staff checking entry see an advisory warning outside configured hours or on a closed date. It never denies an otherwise eligible entry or overrides an existing denial. No real schedule or public disclosure is authorized. | “Avisar sin bloquear” |

## Revision history

- v0.35 adds B112/A103 for verified staff opening hours and non-blocking entry warnings.
- v0.34 adds B111/A102 for the [public catalog API portal](https://github.com/kevinpariona27/gym-galeno/issues/89#issuecomment-7610159514).
- v0.32 adds B109/A98 for staff appearance and confirmation dialogs.
- v0.31 adds B108/A97 for the Admin summary, Administration tabs, promotion management and price preview.
- v0.30 adds B107/A96 for staff session restoration and navigation.
- v0.29 revises B100/A86: the public home adds a short entrance and scroll-driven motion with a reduced-motion alternative, replacing the guide's rule against arrival animation on the home.
- v0.28 revises B100/A86: the public home uses the approved editorial variants alongside the original operational controls in the shared style guide.
- v0.27 revises B99/A85: the public home is the default entry point at `/`, replacing the member sign-in at that address. Existing `/inicio` links still open the public home.
- v0.26 adds B106/P11/A94–A95: deactivating and reactivating staff accounts.
- v0.25 adds B105/P10/A92–A93: administrator screens for staff accounts, manual discounts, cancellations and payment reversals, and the page where staff create their password. No existing access changes.
- v0.24 adds B104/A90–A91: trainer screens, the list of assigned members and the trainer choice at Reception. No existing access changes.
- v0.23 adds B103/A89: training weights in kilos instead of grams.
- v0.22 revises B100 and adds A88: the user approved the style for Reception, the member app and the dashboards, which until now waited for that review.
- v0.21 adds B100–B102/A86–A87: the agreed visual style, shadcn components and provisional photos. A85 no longer expects empty photo frames.
- v0.20 adds B99/A85: first version of the public page.
- v0.19 adds B98/A84: promotions no longer apply to renewals, which P09 had proposed.
- v0.18 adds B97/P09/A80–A83: promotions by date. P09 holds the details the user has not decided.
- v0.17 adds B95–B96/A78–A79: screens in Spanish, under the name Gym Galeno.
- v0.16 adds B94/A73–A77: member lookup, staff and trainer lists, membership payments, sign-out and photo upload for staff screens. Roles follow existing rules.

- v0.15 adds B89–B93/A68–A72: role-scoped metrics, today/ranges, separate cancelled sales, reversal-date attribution and completed training counts. Technical query bounds and blind-close safeguards are specified in the dashboard contract.

- v0.13 adds B82–B84/A61–A63: one active routine with archive, read-only shared templates, and own-routine read while blocked. Existing assignment and template-edit restrictions remain.

- v0.12 revises B47/A45 to require original DNI fallback when the identity photo is unavailable; photo remains optional. QR scanning alone never authorizes attendance.

- v0.11 revises B10/A08 to include Administrator as a digital funds verifier and B34/A30 to retain the first count when justification is missing. Other blind-close and reversal rules are unchanged.

- v0.14 adds B85–B88/A64–A67: same-day entry, automatic routine progression, open-session resume and immediate cancellation blocking.

- v0.10 adds B79–B81/A60: U3 sale/renewal, balance-read and public plan catalog permissions. Existing Admin-only actions remain restricted. B04 explicitly rejects backdated sales and renewals.

- v0.9 adds B78/A59: professor requires Cloudflare stack and code on GitHub. GitHub moves from source-document scope to a confirmed requirement.
- v0.8 resolves R3-001 staff-DNI provenance (B77/A58): mandatory from first-admin bootstrap and staff creation, before credential setup; other policies preserved.

- v0.7 resolves medical-data write authorization (B76/A57): member-own and administrator may write with consent/audit; trainer access remains assigned-member read-only and reception remains denied. All other v0.6 policies are preserved.

- v0.6 accepts the recommended default for every remaining open decision (B48–B75), per the user's instruction "tu decide todo automticamnete lo recomendado". Legal validation (B73), the email account (B75) and production approval still need real-world action.
- v0.5 resolves Daily semantics under B03 (local calendar day, not rolling hours) and replaces Weekly with Traveler (3 days per week). B45 sets Daily S/7, Traveler S/30, Monthly S/70 and derives Quarterly/Annual prices from monthly × months with the B31 discount.
- v0.4 replaces the earlier catalog under B03; two- and six-month plans are no longer in MVP. Numeric prices were not supplied.
- B36/B37 qualify the former blanket training-write block. Do not silently deny the newly approved in-progress expiry exception or silently allow other blocked writes.
- Freezing remains excluded; offline queue was considered and explicitly rejected. The two-year anonymization period was an example, not an accepted value. The 15% manual cap was later explicitly accepted under B32 (v0.5).
- A signed rotating QR cannot guarantee screenshots are unusable during the validity window; single-use consumption (B39) and reception's photo check (B46) cover that gap.
- v0.5 also settles QR timing (60 s, single-use), scanner operator (reception) and DNI fallback (B46, B47).
- Legal compliance and free email-provider capacity are not established by this planning document.

## Source-document scope

These items originate in the supplied document; their details are not all resolved:

- Administrator, reception, trainer and member experiences.
- QR-based or identity-document check-in and access auditing.
- Exercise catalog with visual references, routine assignment and rest timer.
- Administrative income, membership and attendance indicators.
- Mobile-first PWA, Cloudflare deployment, GitHub CI/CD and academic documentation/demo.

The source's freezing feature is superseded by B14. Its sub-100 ms, sub-second and sub-50 ms claims are inconsistent and are not accepted performance criteria. Zero operating cost is not guaranteed. Six weeks is a source estimate, not an agreed deadline.

## Membership and money semantics

- A partial payment does not override a future membership start date.
- Membership validity, debt balance and account activation are separate concepts.
- A debt payment deadline is inclusive in America/Lima; overdue blocking begins the following day.
- Membership validity is start-inclusive and end-exclusive.
- Reversing a mistaken payment is not a physical refund.
- Yape and Plin collections do not increase physical drawer cash.
- Debt allocation, multi-membership balances and scheduled renewals follow B57 and B58.

## Proposed invariants — not additional confirmed business policy

| ID | Recommendation |
| --- | --- |
| P01 | Retain the agreed sale price when a plan catalog price changes |
| P02 | Preserve completed training history when templates or assignments change |
| P03 | Store money as integer centimos; reject invalid amounts without partial writes |
| P04 | Make related financial writes atomic and retry-safe |
| P05 | Enforce daily attendance uniqueness even under concurrent scans |
| P06 | Keep QR payloads free of DNI and personal data; validate access on the server |
| P07 | Use expiring, single-use activation/recovery credentials; never expose existing passwords |
| P08 | Invalidate previous sessions after credential recovery |
| P09 | Promotion defaults for B97: one plan per promotion; inclusive Lima first and last dates, judged on the day of the sale; fixed price above zero and below the plan's current price; optional condition that staff check by eye, because products are not sold here; a sale is new when the member has no current or scheduled membership, so former members qualify (B98); never combined with fixed or manual discounts; not edited, only ended early by the administrator; sold memberships keep their price. The 15% manual cap (B32) does not apply to promotions |
| P10 | Staff access key as a QR code or link to `/clave`, with the single-use key in the URL fragment so browsers do not send it to the server; the page removes it from the address bar. It is shown only after the in-person DNI check (B51) and is never sent by the system |
| P11 | Deactivation defaults for B106: it removes the password and pending access keys; a trainer's members stay without a trainer until Reception chooses another; nobody deactivates their own account, so one working administrator always remains; an administrator can reactivate an account, which returns without a password and needs the in-person check (B51) |

## Acceptance scenarios

All amounts below are illustrative, not configured plan prices.

| ID | Rules | Scenario and expected result |
| --- | --- | --- |
| A01 | B03–B05 | One month from January 10: allow January 10 through February 9; deny from February 10 at 00:00 America/Lima |
| A02 | B03, B05 | One month from January 31 in a non-leap year ends exclusively on February 28; access ends at the start of that date |
| A03 | B06 | Early renewal starts at the current exclusive end; no remaining days are discarded and periods do not overlap |
| A04 | B04, B07 | Payment for a future-start membership records funds and balance but does not authorize early entry. Both Administrator and Reception are denied a sale or renewal with a past start date; no membership or balance changes |
| A05 | B07, B08 | S/100 sale with S/40 confirmed payment leaves S/60; entry is permitted through the debt deadline if all other conditions hold |
| A06 | B08 | From the next local day, remaining debt rejects entry, creates a rejection audit and no authorized attendance |
| A07 | B07, B08 | Paying the remaining S/60 removes the debt block without changing membership dates or reviving an expired membership |
| A08 | B09–B11 | A Yape/Plin payment verified by Reception or Administrator appears in digital totals, not drawer cash; an unverified screenshot does not confirm funds |
| A09 | B12 | Reception cannot reverse a payment; rejection leaves payment, balance and cash records unchanged |
| A10 | B12, B13 | Administrator reversal records reason and actor; a prior closed session retains its figures and the adjustment links to the original payment |
| A11 | B16 | First valid daily entry creates one attendance; a second attempt is rejected and does not create another |
| A12 | B17 | Administrator and reception cannot bypass an expired-membership or overdue-debt block |
| A13 | B15 | Trainer cannot read or change an unassigned member's training; denial leaves data unchanged |
| A14 | B18 | Personalizing one member's routine does not change its source template or another member's copy |
| A15 | B19, B20 | Day 1 can record 20 kg × 12 and 25 kg × 10 as separate sets with their exact values |
| A16 | B21, B37 | Blocked member can read prior history/balance but cannot start a new session; a session already in progress when membership expires may finish; the same applies when debt becomes overdue mid-session (B65); blocked members cannot edit history (B63) |
| A17 | B22–B24 | No public signup; DNI/password login works after activation; email recovery is available only for verified addresses |
| A18 | P03, P04 | Invalid payment causes a validation error with no payment, movement or balance change |
| A19 | P05 | Concurrent valid scans produce at most one authorized attendance for that member and local date |
| A20 | P06 | Invalid or expired QR is rejected without authorized attendance; response does not expose another member's private data |
| A21 | B25 | A valid in-person code and matching DNI allow the member to choose a password without email; expired, reused or mismatched codes are rejected without activating or changing an account |
| A22 | B23, B26 | Administrator-created staff can sign in with email/password; members retain DNI/password login; public requests cannot create or self-assign staff accounts |
| A23 | B11, B12, B27 | Reception and administrator can open and close the daily cash session with actor attribution; trainer/member requests are denied without cash changes; reception still cannot reverse payments |
| A24 | B25, B28 | After checking the original document against the person and profile, reception can issue activation or assisted member recovery; missing or mismatched identity evidence does not issue a credential or change the account; no document image is retained by default |
| A25 | B23, B29 | A Peruvian-DNI member can register through reception and log in after activation; a foreign-document registration request is rejected without creating a profile or account |
| A26 | B30 | Administrator may authorize assisted staff recovery after the required identity verification; reception requests are denied without credentials or account changes; sole-administrator recovery has no reception bypass |
| A27 | B03, B31 | Catalog supports exactly the five selected durations; quarterly and annual pricing expose their fixed 10%/20% discounts against the agreed reference; totals are fixed by B45 and A42 |
| A28 | B32 | Reception/trainer/member cannot apply manual discounts. Administrator with a reason: Monthly 15% → S/59.50 accepted; 16% rejected; Annual 15% → S/714 is not applied because the fixed 20% (S/672) is larger; Quarterly 15% → S/178.50 replaces the fixed 10%. Missing reason or denied request leaves sale price and financial records unchanged |
| A29 | B14, B33 | Authorized cancellation retains date/reason/actor and canceled status; creates no refund and no freeze. Monthly sold at S/70 with S/40 paid, canceled by administrator: entry is denied immediately, outstanding balance becomes S/0 with a voided S/30 recorded, and the S/40 payment remains. Reception, trainer or member cancellation is denied without changes |
| A30 | B34 | Before count submission, closing workflow hides expected cash; afterward stores counted minus expected. Differences of +S/10 or -S/10 need no threshold justification; +S/10.01 or -S/10.01 require it. If justification is missing, the session remains open with its initial count retained and no figures disclosed. A retry cannot replace the count; justification alone finalizes it. Accepted close cannot be edited |
| A31 | B29, B35 | Missing required profile fields or duplicate DNI are rejected without partial records; no medical/photo/birth-date field is required; absent verified email disables email recovery, not DNI login |
| A32 | B15, B36 | Member may edit own workouts inside the agreed seven-day boundary, not others or older workouts; assigned trainer may edit older workouts; history identifies actor and changed fields; a blocked member's edit is rejected without changes (B63) |
| A33 | B21, B37 | Session started before membership expiry accepts remaining sets and completion after expiry; a new session after expiry is denied without writes |
| A34 | B38 | Each implemented operation has a preceding OpenAPI definition and explicit role authorization; undecided permissions are not treated as granted |
| A35 | B08, B16, B39 | Invalid signature, expired QR, ineligible membership, overdue debt or previous daily entry rejects attendance; a QR scanned once is rejected on a second scan even within its 60 seconds; a QR older than 60 seconds is rejected; no rejection creates authorized attendance |
| A36 | B40 | Operator-only first-admin provisioning creates no public signup path; first login requires password change before ordinary privileged actions; repeated bootstrap cannot overwrite an existing administrator |
| A37 | B24, B41 | Recovery token works once within 30 minutes (B48); reuse or expiry cannot change credentials; no existing password is exposed |
| A38 | B42 | Loss of connectivity shows an offline notice; no payment/check-in is marked confirmed or queued for later automatic submission; reconnecting alone creates no financial or attendance records |
| A39 | B43 | Verify automatic daily backups, 30-day retention and independently stored copy; restore synthetic data into isolation and compare records/relationships; no backup job or restoration has run yet |
| A40 | B44 | Before production, verify documented lawful processing, consent flow, sensitive-data encryption and approved retention/deletion behavior; no legal-compliance verdict or two-year retention default is implied |
| A41 | B03, B05, B16 | Daily plan sold March 5 at 21:00 allows entry through 23:59:59 on March 5 and denies from March 6 00:00 America/Lima |
| A42 | B03, B31, B45 | Catalog shows exactly Daily S/7.00, Traveler S/30.00, Monthly S/70.00, Quarterly S/189.00 and Annual S/672.00; selling each without a manual discount records exactly that price in centimos (700, 3000, 7000, 18900, 67200); no Weekly plan exists |
| A43 | B03, B05, B16 | Traveler starting January 10 is valid through February 9 like Monthly; entries on Monday, Wednesday and Friday are authorized, a Saturday entry in the same week is rejected without authorized attendance, and the following Monday is authorized again |
| A44 | B39, B46 | Admin or Reception can scan and see the member's name and available private photo; scan alone creates no attendance. First valid unexpired scan consumes the QR even if eligibility or photo fails; reuse is rejected. Trainer, Member and public cannot scan. A positive physical identity check and eligibility recheck are required for confirmation |
| A45 | B35, B47 | Admin or Reception switches to the original physical DNI when the QR photo is unavailable or the member has no phone, checks the person against the document and profile, and confirms an eligible entry marked DNI. QR cannot be confirmed without a photo. DNI entry is rejected for expired membership, overdue debt, a second entry that day or an exhausted Traveler week; unknown DNI creates no records |
| A46 | B48, B49 | Activation code works once within 72 h; the fifth failed attempt locks the code; the sixth attempt is rejected even with the correct code; reissue invalidates the old code. Five failed logins lock the account 15 minutes; error messages are identical for unknown and wrong DNI |
| A47 | B50, B51 | Bootstrap fails when an administrator already exists; operator recovery issues a temporary password and an audit entry; no HTTP route performs either |
| A48 | B52, B53, B54, B55 | Profile without emergency phone is rejected; reception edits phone but DNI correction by reception is denied; member edits own phone; reception cannot read medical data; a staff account cannot log in as member |
| A49 | B56, B59, B62 | Manual 12.5% discount, zero payment, payment above balance and a repeated Yape reference are each rejected without financial changes; administrator changes a debt deadline with reason and the change is audited |
| A50 | B57, B58 | Member with a paid current Monthly and an overdue unpaid renewal is denied entry; a payment without explicit target settles the oldest unpaid membership; canceling the current membership leaves the scheduled renewal and shows a warning |
| A51 | B60, B61 | Session opened with S/50 float plus S/70 cash payment expects S/120; reception sees no expected figure before submitting the count; a post-close reversal restores the debt and blocks access immediately while its cash adjustment lands in the next session |
| A52 | B63, B64, B65 | Member edits a workout dated 6 local days ago but not 7; editing the date is rejected; trainer edits an assigned member's old workout but not an unassigned one; a session started 4 h 1 min ago rejects new sets |
| A53 | B66, B67, B68 | Exercises record weight×reps, reps-only and duration sets; a trainer cannot edit another trainer's template; reception assigns a trainer and the new trainer sees prior history |
| A54 | B69, B70 | Reception dashboard shows today's attendance and no money; trainer sees only assigned members; only administrator reads audit history or changes prices; an existing sale keeps its price after a change |
| A55 | B71 | API responses are not present in the service-worker cache; disconnecting shows the banner |
| A56 | B73, B74 | Synthetic member inactive 2 years is anonymized while payments remain; a restore from the external copy into an isolated database reproduces records; backups older than 30 days are gone |
| A57 | B55, B73, B76 | Member may create/update own medical data and administrator may correct it only with separate medical consent and change audit; trainer/reception or another member cannot write; denial leaves medical records unchanged |
| A58 | B51, B77 | First-admin bootstrap and staff creation reject absent, non-digit or non-8-digit DNI without creating accounts; valid DNI is retained for subsequent authorized in-person identity checks, not used as a password or sufficient identity proof |
| A59 | B78 | The GitHub repository contains the full commit history and no secrets (no `.dev.vars`, tokens or local databases); deployed components run only on Cloudflare services |
| A60 | B79–B81 | Public catalog returns only the current five plans and prices. Administrator and Reception can sell, renew and read individual balances; trainer, member and unauthenticated requests cannot sell or renew. A member can read their own balance, even while blocked, but not another member's; the public cannot read either balance endpoint |
| A61 | B15, B18, B68, B82 | Admin or currently assigned Trainer replaces a member routine: exactly one is active, the former snapshot is archived unchanged and its ID remains linked to history and sessions already started. Concurrent replacements cannot leave two active routines. Admin or Reception may set, change or clear a single assignment only to a Trainer-role account; old Trainer access ends immediately. Rejected assignment and unassigned Trainer requests leave data unchanged. |
| A62 | B15, B18, B19, B66, B67, B83 | Admin and Trainer list the exercise catalog and manage its three measurement types. Admin reads and edits all templates; Trainers read and use all templates for assigned members but edit only their own creations, with creator immutable. Reception and Member are denied catalog and template access. Exercise, template and member routine snapshots remain independent and days are sequential from Day 1; denials leave data unchanged. |
| A63 | B21, B84 | A member, including while blocked, reads only their own active routine; another member's routine and any routine edit or training start are denied without changes. Training start remains U7. |
| A64 | B02, B08, B17, B57, B85 | A new workout requires a current uncancelled membership, no overdue collectable debt, an active routine and authorized QR or DNI attendance today in Lima; missing or ineligible prerequisites reject without changes. |
| A65 | B19, B82, B86 | Each routine starts at Day 1, advances only on completion and cycles after its last day; timeout, cancellation and routine replacement do not repoint a session or advance its routine. |
| A66 | B21, B37, B65, B87 | Concurrent starts result in one live own session; start resumes it without new entry despite natural expiry or new overdue debt, but writes at or after four hours are rejected and stored data remains readable. |
| A67 | B33, B36, B63, B64, B88 | Cancellation of the membership bound at start immediately blocks session writes, even if another membership is valid; recorded data remains, with history edits governed separately by role, assignment, eligibility and local-date window. |
| A68 | B60, B69, B70, B89 | Admin, Reception and Trainer each receive only their own role dashboard; public, members and other staff roles are denied. Reception receives only today's attendance and rejects date filters. An open cash session, including a retained count, hides all Admin finance while non-finance remains available; audit details stay separate. |
| A69 | B69, B90 | Admin and Trainer default to today in Lima; a supplied inclusive range uses both dates, rejects reversed, future or over-31-day ranges, and applies current trainer assignment without a caller-selected trainer. The 31-day limit is technical. |
| A70 | B69, B91 | Sales are grouped by sale date with immutable booked gross including cancelled memberships; cancelled cohort count and subtotal are separate, never subtracted from gross. Active today counts distinct currently valid uncancelled members, independently of debt or attendance. |
| A71 | B60, B69, B92 | Collections show gross payments by payment date and reversals by reversal date, grouped by original method; absent methods are zero and net may be negative. An open cash session reveals none of these values. |
| A72 | B69, B93 | Trainer aggregates only currently assigned members' authorized attendance and completed workouts, using attendance local date and completion timestamp in Lima; unfinished workouts and individual member data are absent. Admin counts completed workouts across all members and counts rejected entries separately, without raw audit records. |
| A73 | B22, B53, B79, B94 | Admin or Reception finds a member by exact DNI and receives the identifier and contact data needed to sell, charge and edit, never medical data or credentials; an unknown DNI returns not found, and trainers, members and the public are denied. |
| A74 | B26, B30, B68, B94 | Admin lists staff without DNI or credentials. Admin and Reception list trainers with identifier and name only. Every other access is denied. |
| A75 | B23, B26, B94 | Signing out ends the presented staff or member session and clears its cookie; that session no longer works, other sessions continue, repetition is harmless and a cross-origin request changes nothing. |
| A76 | B12, B60, B94 | Only Admin lists the payments of one membership, including reference, recorder and any reversal; the identifier can be used to reverse it, and no drawer or period total is returned. |
| A77 | B35, B46, B53, B94 | Admin or Reception uploads a JPEG or PNG of at most 2 MiB (technical limit) and the next QR check shows it. Mismatched content, oversize files, unknown members and other roles store nothing; replacement removes the member's previous object and each change is attributed. |
| A78 | B95 | Member, reception and dashboard screens show Spanish labels, messages, plan names, statuses and dates, and declare Spanish as the page language; API codes are never shown as text. |
| A79 | B96 | Every screen, page title and the installed app show the name Gym Galeno. |
| A80 | B97, P09 | Administrator creates a Monthly promotion at S/55 with first and last dates. Public, members, Trainer and Reception cannot create or end one; Trainer and members cannot list them. A zero price, a price not below the plan's, reversed dates and a past last date are rejected without creating anything |
| A81 | B97, P09 | Reception sells Monthly with that promotion on its first or last date: the total is S/55, no percentage discount applies and the membership names the promotion |
| A82 | B97, P09, B32 | A promotion that has not started, has passed, was ended, belongs to another plan, is unknown or is no longer cheaper than the plan is refused; so is combining one with a manual discount. No membership is created |
| A83 | B97, P09, P01 | Ending a promotion stops new sales at once and leaves the price and promotion name of sold memberships unchanged; ending it twice conflicts |
| A84 | B98, P09 | A renewal with a promotion is rejected, and so is a sale with one to a member who has a current or scheduled membership, even when the new period would start later. No membership is created. A member whose memberships are all expired or cancelled can buy with a promotion |
| A85 | B99, B81, B95, B96 | Without signing in, `/` and `/inicio` show the gym's benefits and all five plans with current catalog prices and real savings. The **Soy socio** link opens the member app at `/socios`, which is also the installed app's start URL. If prices do not load, the public home says so and offers a retry. Address, opening hours and phone appear as missing until the gym supplies or approves them |
| A86 | B100, B101 | Text, notice and border colors in the theme reach WCAG AA contrast on the backgrounds they are used on. The public home uses the approved heading weight, pill-shaped main action and underlined carmine supporting links on light backgrounds. Its opening and supported scroll effects respect reduced motion, with content and actions available without animation. In development, `/estilos` shows the colors, type and basic components in use, including these variants. The production build excludes the gallery |
| A87 | B102, B99 | Where the public page presents photos as the gym, it says they are samples. Each provisional photo has its source recorded |
| A88 | B100, B101 | Reception, the member app and the dashboards follow the style guide on phone and desktop without sideways page scrolling, and every action they had still works. The installed member app keeps its fonts without a connection |
| A89 | B103, B19 | A member types 2.5 kg and sees 2.5 kg after saving and loading again, with no rounding. The API keeps whole grams, so earlier records show the same weight in kilos. An empty weight or one with more than three decimals cannot be saved |
| A90 | B15, B68, B104 | A trainer lists only members assigned to them now, ordered by name, with identifier, name and active routine name or none. Reassigning a member moves them between lists at once. No DNI, phone, balance or medical data appears. Admin, Reception, members, the public and staff who must change their password are denied |
| A91 | B36, B67, B68, B82, B83, B86, B104 | Reception or Admin chooses or clears a member's trainer from the member's page. The trainer then creates an exercise and a template, gives that member a routine from the template or from scratch, reorders its exercises, and sees and corrects the member's workouts. Other trainers' templates can be used but not edited. Before replacing a routine, the screen says that the old one is archived and the member starts again at Day 1 |
| A92 | B26, B30, B51, B77, B105, P10 | The administrator creates an account with name, DNI, email and role, sees who has no password yet, and after typing the DNI read from the original document gets a QR code. With it the person chooses their own password and signs in; the same code does not work again. A repeated email, a DNI that does not match, the only active administrator and a used or expired code are refused with an explanation. Other roles cannot open the screen |
| A93 | B12, B14, B32, B33, B56, B58, B61, B105 | From a member's page the administrator sells with a manual discount and sees the resulting price before selling; cancels a plan with a reason, after reading that its debt is voided and nothing is refunded, and is told when another plan stays scheduled; and lists a plan's payments and reverses one with a reason. After a conflict or a lost answer the plans are loaded again. Reception sees none of these controls |
| A94 | B26, B30, B106, P11 | Deactivating an account ends its sessions at once; its password and any pending access key stop working, and no new key can be issued. The account stays listed as deactivated, its records keep its name and the action is audited. Only an administrator can do it, never on their own account, and two administrators who deactivate each other at the same moment leave one active |
| A95 | B51, B68, B106, P11 | A deactivated trainer is no longer offered at Reception and their members have no trainer, even if a screen opened earlier tries to assign them again. Reactivation is audited and returns the account without a password, old keys or members; after the in-person check the person creates a new password |
| A96 | B107, B26, B94 | With a live staff session, opening any permitted staff screen returns the current staff ID, name and role with no-store without another login. Missing, expired and member sessions cannot read staff identity. A temporary password requires a change first. Opening /staff lands Admin on /resumen, Reception on /reception and Trainer on /trainer. Each sees permitted navigation and can open their own dashboard. |
| A97 | B108, B60, B70, B97, B98, B105, B107 | As Admin, open the summary and see today's metrics, then refresh for a selected range and see the last successful query in Lima time. With open cash, the response shows operational metrics only. Disconnect to clear the figures, including any in-flight response. Navigate Administration's three tabs with the keyboard. Create, list and end a promotion there. At Reception, retain the active promotion selector for new sales and Admin member controls. In Plans and prices, select Daily, Traveler or Monthly. Changing Monthly previews both derived prices and discounts with the same limits and rounding as the catalog API. After an uncertain save, reload the catalog before editing again. Existing sales retain their amounts. |
| A98 | B109, B34, B60, B105, B106 | Open and dismiss New account with the keyboard. Creating an account updates the list and opens the access handover. The current account displays the own-account badge and offers no deactivation. Cancel a deactivation or cash close and verify the record is unchanged. Explicit confirmation submits the selected action once. Closing cash reveals no expected amount or totals until the complete close succeeds. |
| A102 | B111, B81, A60 | From the public home, open `/api-docs` without signing in. The Spanish reference shows only `GET /api/v1/plans` and its response schema as defined by the [memberships contract](api/memberships.openapi.yaml). Verify that the production route and its assets expose no other operation or schema and that changing the URL cannot select another contract. The catalog API and its permissions behave as before. |
| A103 | B02, B16, B17, B38, B112 | Admin saves and reads back weekly hours and a closed date. Reception sees no warning during an opening interval and a warning outside it and on the closed date. Eligible DNI or QR entry still records attendance. An existing denial records no attendance. Unauthorized edits leave the schedule unchanged. Test both opening and closing boundaries in Lima. |

## Verification contract

Before implementation, each scenario must have explicit public API/UI outcomes. Tests check status, response body, authorization, visible balances and histories, and the absence of unintended records. No application tests have been written or executed in this documentation phase.
