# Proposal: Admin aggregate export (issue #38)

> **Status: Local, review-only proposal.** The [standalone OpenAPI draft](issue-38-aggregate-export.openapi.yaml) is illustrative and provisional, not an active contract or an implemented API. The confirmed rule and scenario are B119/A110; this proposal does not itself grant implementation authorization. No runtime, publication, deployment or real-data use is authorized here.

## Confirmed scope and evidence

The confirmed issue-specific decisions in the recorded scope and refinement include the following exact quotations. The English descriptions are interpretations for this review, not additional decisions.

| Spec | Exact decision | Review interpretation |
| --- | --- | --- |
| S1 | “Cierre y control interno de Administración” | Purpose: Administration's closing and internal control. |
| S2 | “Solo Administración” | Only Administration downloads the export. |
| S3 | “Solo totales ya visibles en el resumen” | Limit its content to totals already visible in the Admin summary. |
| Refinement S4 | “Ningún archivo; informar por qué (recomendado)” | Produce no file when cash is open or a count is retained, and explain why. |
| Refinement S8 | “Consultar un resumen nuevo al descargar, con los mismos filtros (recomendado)” | Query a fresh summary at download with the same filters. |
| Refinement S11 | “Todos los totales visibles para los filtros elegidos; sin agregar datos nuevos (recomendado)” | Include all eligible visible totals for the selected filters, without new data. |
| Refinement S12 | “No, se genera al descargar y no queda copia en el sistema (recomendado)” | Generate on download without retaining a system copy. |
| Refinement S16 | “CSV con el rango seleccionado y una fila por indicador (recomendado)” | CSV includes the selected range and one row per indicator. |

The delegated first-version scope also requires the existing summary's date filters, excludes member-level rows and personal fields, and grants no access beyond the summary. CSV with the selected range and one row per indicator is confirmed; wire and other presentation details remain **provisional**. Reception, Trainer, Member and the unauthenticated public cannot download it. An export does not confer access to source records, member profiles, staff data, transaction details, raw audit records or drawer figures.

## Existing summary boundary

The existing [Admin dashboard contract](../api/staff-dashboards.openapi.yaml) and [summary screen](../../apps/web/src/staff-dashboard.tsx) establish the comparison baseline, not new authorization for an export. Relevant existing requirements and scenarios include B38, B60, B69, B89–B93, B108 and A68–A72, A97. B119/A110 and the [permission matrix](../permissions.md) record the export scope and permission; unlisted actions are denied. A finalized contract and separate authorization are still needed before implementation.

All eligible totals in the screen's visible aggregate inventory must be included for the selected filters; this is **not an approved CSV column list**:

- Authorized entries, rejected entries, completed workouts and distinct members with a valid uncancelled plan today. The last count is for today, independently of the selected range, debt or attendance; it is not an eligibility count.
- When finance is available: number of plans sold, booked gross, number of those sales currently cancelled and their cancelled subtotal. The cancelled cohort is shown separately, not subtracted from booked gross.
- When finance is available: gross collected, reversed and net amounts for each already displayed payment method: cash, Yape and Plin. Reversals use their own date; net can be negative. Sales and collections are separate measures.

No individual member, payment, membership, attendance, workout or staff row is in scope. Identifiers, names, DNI, contact details, medical data and other personal fields are excluded. Labels identifying the existing totals do not authorize new dimensions, totals or per-person breakdowns. The selected date range is a filter and is included in the CSV; how it is represented remains open. The last-successful-query time shown in the screen is not a total and is not approved as export content.

**Inherited dashboard behavior, not a new export decision:** the Admin summary defaults to today in America/Lima when both dates are omitted. Its inclusive `from` and `to` range must be supplied together, is ordered, excludes future dates and is limited to 31 days; the limit and wire names are existing technical choices. Any export must apply the same definitions and validation, including the today-only active-member count. The existing session, Admin role and password-change gate apply at least as strictly as on the summary.

When any cash session is open, including a retained count awaiting justification, the summary withholds all sales and collection figures regardless of the selected dates; its non-financial figures remain visible. The export produces no file and explains that cash is open or a count awaits justification. It must not disclose, infer, reuse stale cached values for, or substitute misleading zeroes for withheld finance. Recheck current authorization and cash state at export time; if they cannot be established consistently, produce no file or totals.

## Provisional design for review

The companion draft illustrates a read-only, session-authenticated `GET` under the existing Admin dashboard namespace, using the same date inputs and a `text/csv` response. Its route, HTTP method, cookie transport, media type, headers, response codes and error representations are **provisional technical choices**. They do not establish a permission or prescribe other CSV structure beyond the confirmed range and one row per indicator. The draft proposes a no-store response, as for the existing dashboard; this cannot erase a file downloaded to a device.

At download, query a fresh Admin summary with the same filters and generate the file without retaining a copy in the system, including on the server. The exported numbers include all eligible visible totals and reuse that authorized summary's aggregate definitions and cash-blindness safeguards, not raw records, an earlier display or a second, divergent definition. Recheck current authorization and cash state. An earlier visible finance snapshot must not bypass a later open cash session. How differences from an earlier display are communicated remains open, as do serialization and filename.

## Unresolved decisions

1. **CSV layout and representation:** column arrangement and headings, delimiter, quoting, character encoding/BOM, line endings, locale and monetary representation, and how the selected range is represented. The CSV includes that range and one row per indicator for all eligible visible totals; preserve existing metric meanings and signed net amounts without adding unapproved dimensions.
2. **Filename and delivery:** naming, download presentation and `Content-Disposition` details, including whether a server response is the selected transport. The draft path and headers are examples for review only.
3. **Spreadsheet-formula escaping:** whether and how to neutralize potentially executable spreadsheet cells, including formula-leading characters and whitespace, without corrupting legitimate values such as negative net amounts. No escaping algorithm is approved. A CSV opened in a spreadsheet is not assumed safe until a suitable treatment is agreed and tested.
4. **Downloaded-file retention and custody:** who may store or share downloaded copies, where they may reside, how long they may be kept and how disposal and legal review work. No copy remains in the system or on the server. Existing source-record or backup retention periods do not automatically decide downloaded-file retention. `no-store` is not deletion of a downloaded file.
5. **Snapshot communication:** how to communicate differences between the earlier displayed summary and the freshly queried summary remains open. Current authorization and cash state must be rechecked and a safe snapshot established; otherwise no file or totals are disclosed.
6. **Contract and approval:** finalize request/response details and error handling, and authorize the final OpenAPI and implementation separately.

## Provisional review cases — not executed or accepted

- An eligible Admin requests today and an allowed selected range; verify the CSV includes the selected range and one row per indicator for all eligible visible totals, and compare every value with the fresh summary queried for that download under the same filters and definitions, including the today-only active-member count, visible zeroes and signed collection net. If any total changed since the earlier display, the file uses the fresh value, not the old one. No additional figures or personal data appear, and no file copy remains in the system or on the server.
- Reception, Trainer, Member and unauthenticated callers receive no export; the existing temporary-password gate also applies. A rejected request discloses no totals and changes no stored data.
- Omitted, partial, invalid, reversed, future and over-limit date inputs follow the existing summary's behavior, including its default for both omitted dates.
- After a summary was displayed, open a cash session and request export: no file is produced and the reason is explained. A retained count awaiting justification likewise produces no file and an explanation; a stale snapshot cannot bypass either case. Inability to establish a safe snapshot produces no file or totals.
- Once agreed, verify the selected serialization, spreadsheet treatment, filename and retention handling with synthetic data. Structural contract checks alone do not prove runtime authorization, cash blindness or spreadsheet safety.
