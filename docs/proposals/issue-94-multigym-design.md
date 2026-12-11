# Issue #94: multi-gym design evaluation

**Status: proposal only; no decision requested by this document is treated as accepted.** This evaluation makes the options reviewable while preserving the confirmed single-gym, single-location baseline. It does not change policy, permissions, contracts, migrations, runtime behavior or cloud resources. Examples are synthetic. No multi-gym implementation is claimed.

## Current baseline and confirmed rules

- **Confirmed scope:** B01 says the real pilot and academic deliverable cover one gym and one location. This remains the governing scope.
- **Policy boundary:** [Requirements](../requirements.md) and the [permission matrix](../permissions.md) remain authoritative. Existing Admin, Reception/Cashier, Trainer and Member permissions apply under that baseline. The matrix grants no tenant administration, tenant switching or cross-gym access; an unlisted action is denied.
- **Architecture:** the [architecture overview](../architecture.md) and [architecture views](../architecture-views.md) describe one API Worker and a shared relational D1 store. The academic target includes private R2 for photos; the documented hosted synthetic demo does not use R2. These descriptions are not evidence of tenant isolation.
- **Implementation status:** this proposal makes no claim that tenant keys, tenant-aware authorization, multi-gym provisioning or per-gym branding exist.

B38 requires OpenAPI and explicit per-action permissions before behavior implementation. Therefore, this evaluation cannot authorize endpoints, roles or a schema migration.

## Decision to defer

Whether Gym Galeno should support multiple independent gyms is open. If that scope is later approved, the owner will also need to define what a tenant represents (one gym organization, and whether that may include multiple locations), who can administer it, and whether staff or people may belong to more than one tenant. Branding scope is also open: name, logo, colors, custom domains, allowed assets and who may change them.

## Options

| Option | What it means | Advantages | Costs and risks |
| --- | --- | --- | --- |
| Keep the one-gym baseline | Continue the current data model and operational scope. No tenant selector, tenant-wide administration or per-gym configuration is introduced. | No tenancy migration or new authorization boundary; smallest operational and verification burden; matches B01. | Does not serve independent gyms or offer per-gym branding. Any later expansion needs a deliberate design and migration. |
| Shared D1 with tenant scoping | If multi-gym scope is approved, classify tenant-owned records and add an explicit tenant key. Resolve trusted tenant context server-side and scope every access path, relationship, uniqueness rule and aggregate. | Fewer database resources and simpler central operations; cross-tenant administration could be designed if explicitly authorized. | One missed predicate can expose or alter another tenant's records. Broad schema, query, API, session, storage, migration and test work; tenant-specific restore and noisy-neighbor behavior need evidence. |
| Separate D1 per tenant | Route each tenant to its own database through a trusted registry. | Stronger data-plane separation and clearer per-tenant restore/deletion boundary. | More provisioning, binding/routing, migrations, monitoring, backups and operational work. Current platform limits and costs would need verification at decision time. |

These options do not select an isolation model. Shared private R2 and separate R2 buckets are additional storage choices, not substitutes for authorization: a shared-bucket prefix alone is not an access control. Any future R2 design must bind object ownership to an authorized tenant and enforce it on every read, write and delete. No resource, binding, price, quota or provider limit is selected here.

## Provisional recommendation

**Proposal, undecided:** keep the current one-gym scope unless the owner explicitly changes it. If multi-gym scope is approved, evaluate shared D1 with mandatory tenant scoping alongside separate D1 per tenant. Choose only after the evidence below is collected and reviewed. This is not a security finding, architecture approval or implementation instruction.

## Evidence needed before a future tenancy decision

1. **Business scope:** expected number and type of gyms; whether a tenant can have multiple locations; required tenant lifecycle, ownership and support responsibilities; staff and member relationships across tenants.
2. **Data ownership inventory:** table-by-table and object-by-object classification, including global versus tenant-owned catalogs, identities, audit events, photos, reports and backups. Identify unique keys and every relationship that would need tenant scoping.
3. **Isolation proof plan:** enumerate every API read/write, join, search, aggregate, export, audit path and object operation. Define synthetic Gym A/Gym B negative cases for each role, guessed IDs, relationship fields, tenantless/stale sessions and client-supplied tenant values. Require denial plus unchanged state and no foreign bytes or metadata.
4. **Migration evidence:** inventory records, indexes and objects; define an explicit mapping for existing data rather than assuming a default tenant. Rehearse upgrade, validation, rollback and restore on isolated synthetic data. Decide separately how the hosted synthetic demo is treated.
5. **Operations and provider facts:** verify current D1/R2 quotas, routing and binding constraints, backup/restore and deletion behavior, monitoring, expected volume, recovery targets and account-specific costs. Do not infer these from the local restore drill, which is not a tenancy test.
6. **Branding and permissions:** specify supported fields/assets and cache behavior; define who may configure branding, provision/suspend tenants, switch context, support accounts or access cross-tenant reports. Add explicit permission rows and acceptance scenarios before contracts or behavior.

## Consequences and gates

- The one-gym, one-location baseline remains the only confirmed and authorized scope.
- Tenant definition, multi-gym scope, branding, tenant roles, isolation model, existing-data mapping, costs and operational ownership remain open.
- A future scope change requires an explicit user decision and corresponding requirements/acceptance updates. Resolve permission questions before implementation; follow B38 for OpenAPI and per-action permission links.
- Any migration or cloud resource work needs its own authorization. This proposal is not an ADR approval, migration specification, security certification or proof of a multi-tenant feature.

## References

- [Requirements and confirmed scope](../requirements.md)
- [Permissions](../permissions.md)
- [Architecture overview](../architecture.md)
- [Architecture views and environment boundaries](../architecture-views.md)
- [Privacy readiness and current evidence limits](../privacy-readiness.md)
- [Synthetic local D1/R2 restore drill](../synthetic-restore-drill.md)
- [Issue #94](https://github.com/kevinpariona27/gym-galeno/issues/94)
