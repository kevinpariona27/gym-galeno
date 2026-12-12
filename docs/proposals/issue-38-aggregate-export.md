# Proposal: Admin aggregate export (issue #38)

> **Status: Local, review-only proposal.** The [standalone OpenAPI draft](issue-38-aggregate-export.openapi.yaml) is illustrative and provisional, not an active contract or an implemented API. This proposal does not add an authoritative requirement, permission, acceptance scenario or implementation authorization. No runtime, publication, deployment or real-data use is authorized here.

## Confirmed scope and evidence

The only confirmed issue-specific decisions in the maintainer's recorded scope decisions for issue #38 are the following exact quotations. The English descriptions are interpretations for this review, not additional decisions.

| Spec | Exact decision | Review interpretation |
| --- | --- | --- |
| S1 | “Cierre y control interno de Administración” | Purpose: Administration's closing and internal control. |
| S2 | “Solo Administración” | Only Administration downloads the export. |
| S3 | “Solo totales ya visibles en el resumen” | Limit its content to totals already visible in the Admin summary. |

The delegated first-version scope also requires the existing summary's date filters, excludes member-level rows and personal fields, and grants no access beyond the summary. It requests a CSV draft; CSV and all wire and presentation details are **provisional**, not further confirmed decisions. Reception, Trainer, Member and the unauthenticated public cannot download it. An export does not confer access to source records, member profiles, staff data, transaction details, raw audit records or drawer figures.

## Existing summary boundary

The existing [Admin dashboard contract](../api/staff-dashboards.openapi.yaml) and [summary screen](../../apps/web/src/staff-dashboard.tsx) establish the comparison baseline, not new authorization for an export. Relevant existing requirements and scenarios include B38, B60, B69, B89–B93, B108 and A68–A72, A97. The [permission matrix](../permissions.md) grants the existing dashboard action; unlisted actions are denied. A separate export action still needs an authorized rule, permission, acceptance links and finalized contract before implementation.

The screen's visible aggregate inventory is the ceiling for this draft, **not an approved CSV column list**:

- Authorized entries, rejected entries, completed workouts and distinct members with a valid uncancelled plan today. The last count is for today, independently of the selected range, debt or attendance; it is not an eligibility count.
- When finance is available: number of plans sold, booked gross, number of those sales currently cancelled and their cancelled subtotal. The cancelled cohort is shown separately, not subtracted from booked gross.
- When finance is available: gross collected, reversed and net amounts for each already displayed payment method: cash, Yape and Plin. Reversals use their own date; net can be negative. Sales and collections are separate measures.

No individual member, payment, membership, attendance, workout or staff row is in scope. Identifiers, names, DNI, contact details, medical data and other personal fields are excluded. Labels identifying the existing totals do not authorize new dimensions, totals or per-person breakdowns. The selected date range is a filter; including it as file metadata is not decided. The last-successful-query time shown in the screen is not a total and is not approved as export content.

**Inherited dashboard behavior, not a new export decision:** the Admin summary defaults to today in America/Lima when both dates are omitted. Its inclusive `from` and `to` range must be supplied together, is ordered, excludes future dates and is limited to 31 days; the limit and wire names are existing technical choices. Any export must apply the same definitions and validation, including the today-only active-member count. The existing session, Admin role and password-change gate apply at least as strictly as on the summary.

When any cash session is open, including a retained count awaiting justification, the summary withholds all sales and collection figures regardless of the selected dates; its non-financial figures remain visible. An export must not disclose, infer, reuse stale cached values for, or substitute misleading zeroes for withheld finance. The existing dashboard contract requires a consistent authorization and cash-state snapshot and fails closed if that cannot be established. The draft proposes preserving that protection rather than independently recalculating or widening access. Whether to offer the non-financial portion or deny the whole export while finance is withheld remains open.

## Provisional design for review

The companion draft illustrates a read-only, session-authenticated `GET` under the existing Admin dashboard namespace, using the same date inputs and a `text/csv` response. Its route, HTTP method, cookie transport, media type, headers, response codes and error representations are **provisional technical choices**. They do not establish a permission or prescribe the final CSV structure. The draft proposes a no-store response, as for the existing dashboard; this cannot erase a file downloaded to a device.

The exported numbers should reuse the existing authorized summary's aggregate definitions and cash-blindness safeguards, not expose raw records or introduce a second, divergent definition. How the values are obtained and synchronized with what the user sees is unresolved. In particular, an earlier visible finance snapshot must not bypass a later open cash session. Until the applicable decisions are settled, the draft describes the permissible boundary rather than fixing a serialization, filename or open-cash outcome.

## Unresolved decisions

1. **CSV layout and representation:** which of the eligible visible totals appear, whether all are included, column/row arrangement and headings, delimiter, quoting, character encoding/BOM, line endings, locale and monetary representation. Preserve the existing metric meanings and signed net amounts; do not add unapproved dimensions. Whether the selected range appears as metadata is also open.
2. **Filename and delivery:** naming, download presentation and `Content-Disposition` details, including whether a server response is the selected transport. The draft path and headers are examples for review only.
3. **Spreadsheet-formula escaping:** whether and how to neutralize potentially executable spreadsheet cells, including formula-leading characters and whitespace, without corrupting legitimate values such as negative net amounts. No escaping algorithm is approved. A CSV opened in a spreadsheet is not assumed safe until a suitable treatment is agreed and tested.
4. **File retention and custody:** whether any server-side copy exists, who may store or share downloaded copies, where they may reside, how long they may be kept and how disposal and legal review work. Existing source-record or backup retention periods do not automatically decide downloaded-file retention. `no-store` is not deletion of a downloaded file.
5. **Snapshot and open cash:** whether to export the currently displayed snapshot or obtain a fresh summary snapshot and how to communicate differences; separately, whether an open cash session yields only permitted operational totals or no file at all. Either option must preserve current authorization and blind-close protection at export time and fail closed if a safe snapshot cannot be established.
6. **Contract and approval:** finalize request/response details and error handling, define the authoritative export permission and acceptance scenarios, and authorize the final OpenAPI and implementation separately. No new B, P or A identifier is assigned here.

## Provisional review cases — not executed or accepted

- An eligible Admin requests today and an allowed selected range; compare every included value with the existing summary under the same range and snapshot, including the today-only active-member count and signed collection net. No additional figures or personal data appear.
- Reception, Trainer, Member and unauthenticated callers receive no export; the existing temporary-password gate also applies. A rejected request discloses no totals and changes no stored data.
- Omitted, partial, invalid, reversed, future and over-limit date inputs follow the existing summary's behavior, including its default for both omitted dates.
- With a cash session open or a retained count awaiting justification, no sales or collection figure is exported, including from an earlier snapshot. Exercise the eventual decision about a partial file versus no file; inability to establish a safe snapshot discloses no totals.
- Once agreed, verify the selected serialization, spreadsheet treatment, filename and retention handling with synthetic data. Structural contract checks alone do not prove runtime authorization, cash blindness or spreadsheet safety.
