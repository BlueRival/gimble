# Connector decisions

Decisions that hold for every connector. Those for one vendor are in the connector's own repository. Every fact in
them must be confirmed against the vendor's official docs before it is coded (AGENTS.md, "Read the vendor's
manual"). Items under "Unsettled" are settled by calls made by hand to a sandbox during that connector's milestone; until settled, the
feature that depends on one is reported as not done. It may still be built when the docs state the specific
(`roadmap.md`, the exception for connectors).

Default limits below are the starting values in each connector's `limits`. Where they depend on the plan of the customer,
the connector takes them as an option.

Words used below: `apiBase` is the address the connector's own code builds its requests on; it is private to the
connector. A "README note" is text for operators in the connector's README, never a run-time value. "Pinned in one
constant" means one constant per connector version (architecture section 3.7). Each connector starts with one version.

Rules that hold for every connector:

- Activity objects that a vendor stores in one table with a type field (a task row that is a call) are split by that
  field into the unified types. A row whose type matches no unified type is not returned by any list.
- Search that the vendor serves from a search index, not from the record store, is declared `eventual`. When one
  object's search fields are served by both kinds, the object declares `eventual`.
- An owner that is a queue, team or group is not a `User`: `ownerId` is absent and the owner goes into
  `customFields` (unified model section 3).
- Every object that supports `delete` declares `deletion` (`recoverable` or `permanent`), and every object declares its
  per-field capabilities. Both are written from the vendor's reference during that connector's milestone.
- A deleted-records window shorter than the caller's `since` returns `validation_failed` naming the window. It never
  returns a partial list as if it were complete.

## Where each connector is

| CRM                | Repository                                                 |
| ------------------ | ---------------------------------------------------------- |
| HubSpot            | https://github.com/BlueRival/gimble-hubspot-connector      |
| Pipedrive          | https://github.com/BlueRival/gimble-pipedrive-connector    |
| Salesforce         | https://github.com/BlueRival/gimble-salesforce-connector   |
| Zoho CRM           | https://github.com/BlueRival/gimble-zoho-crm-connector     |
| Dynamics 365 Sales | https://github.com/BlueRival/gimble-dynamics-365-connector |
| Freshsales         | https://github.com/BlueRival/gimble-freshsales-connector   |

Each one holds, in `.agents/`, the decisions for that vendor (`decisions.md`) and the research behind them with source
URLs (`vendor.md`).

## Candidates for later

Notes: `vendors/prior-art.md` (one pass over vendor pages; many cells are not read). Ranked by fit with the unified
model and the version 1 contract. Each one gets its own research file, like the six above, before its section is
written.

1. Close: REST; API key and OAuth 2.0; leads, opportunities and custom fields over the API. Unknown: modified-since
   filter and rate numbers.
2. Copper: REST; API key and OAuth 2.0; leads with convert, opportunities, pipelines and custom fields; 180 requests
   per minute. Unknown: modified-since filter.
3. Attio: REST; API key and OAuth 2.0; 100 reads and 25 writes per second; webhooks. Its object model (lists and
   attributes) is the least like the unified model, so its mapping is the first thing to research.
4. Twenty: open source, REST and GraphQL; API key and OAuth; custom fields through its metadata API; can be self
   hosted for tests. Unknown: modified-since filter and leads.
5. Insightly: REST; API key only; leads, opportunities, custom fields; a daily quota per plan (`daily_quota` rule).
6. Bitrix24: REST; leads and deals; a leaky bucket limit per IP and account, which the version 1 LimitRule kinds do
   not express. Research the limit first.
7. Nutshell, Capsule, Keap, SugarCRM, monday CRM, folk: public APIs exist; too little was read to rank them.
8. Not candidates for now: Odoo (external API only on its custom plans, XML-RPC) and Less Annoying CRM (no public API
   page found).

Prior art, for positioning only. Hosted unified APIs (Merge, Unified.to, Apideck, Paragon, Membrane, hotglue) are
services, not libraries. The open-source servers (Nango, Revert) run as separate processes, and Revert has had no
release since 2024-05. The npm search found no maintained open-source library that unifies several CRMs in process,
which is the gap Gimble fills (inferred from one search pass, not proven).
