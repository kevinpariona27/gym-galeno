# ADR 0003 (proposed): isolate gym data from public branding

**Status:** Design review only (#94). No multi-gym runtime, schema or provisioning is approved.

## Context and decision

Keep one gym and one location under [B01](../requirements.md). The [options analysis](../proposals/issue-94-multigym-design.md) compares the current deployment with shared and separate D1 databases. A second brand is not a reason to let an account read another gym's records.

If independent organizations are approved later, use the organization as the isolation boundary. A location, hostname or color scheme is not an authorization boundary. The shared-store model below makes the relationships explicit; it does not select a database topology.

## Conceptual model

| Relation | Key | Ownership and references |
| --- | --- | --- |
| Tenant | tenant | Independent organization. No parent organization or cross-gym manager is implied. |
| PublicSite | hostname | Maps a verified hostname to one tenant. A tenant may have several hostnames. |
| Brand | tenant | At most one set of public name, approved public logo and palette per tenant. |
| StaffGrant | tenant, staff | A role applies only within that tenant. Shared accounts are not authorized by this proposal. |
| Member | tenant, member | Local member identity. No global search or matching by DNI. |
| Membership | tenant, membership | References Member by (tenant, member). |
| Payment | tenant, payment | References Membership by (tenant, membership) and the recording staff grant within the same tenant. |
| Photo | tenant, photo | References Member by (tenant, member); private object references cannot be used as brand logos. |

A shared database would require composite foreign keys, scoped uniqueness and tenant filters on every lookup, join, report, export and audit. A separate database per tenant reduces the impact of a missed filter but shifts risk to routing, provisioning, migrations and restoration. Both designs require server-side context, scoped object access and tenant-specific cache keys. Neither grants a support bypass.

## Worked boundaries for review

- Both North and South have member 7. A North staff session requesting member 7 can see only the North record, subject to its existing permissions. Substituting South in a URL or header cannot change that grant. A stale or mismatched session is denied.
- North cannot record a payment against a South-only membership. No financial record changes. A North report for a date shared by both gyms excludes South totals.
- A North request for a South photo returns no bytes or ownership details, even if the object key is known. A public logo request never falls back to a private photo.
- `north.example.test` and `south.example.test` serve different public names and palettes. A cached North page cannot answer the South hostname. Unknown hosts receive neither brand. Selecting a public site does not sign a visitor in.

These are synthetic design cases, not isolation test results.

## Before implementation

Record explicit scope approval, decision owner and date, chosen storage topology, account and location rules, branding editors and allowed assets. Review backup and restore boundaries, update [permissions](../permissions.md) and acceptance scenarios, and review OpenAPI before behavior under B38. Until then the single-site rules remain in force.
