## What your app can do in Salesforce {#what-it-does}

When your app asks gimble for a deal, the `@gimble/salesforce` connector asks Salesforce for an opportunity. Only the connector needs to know the Salesforce API.

Your app can read and write companies (accounts), contacts, leads, deals, tasks, calls, meetings (events) and notes. It can also read and log emails. For each of these record types, you can list records deleted in the last 15 days.

The connector reads custom fields on every object and writes them where Salesforce allows it. It also reads users, pipelines, field definitions and the org's time zone.

## Salesforce connector status and limits {#where-it-stands}

The Salesforce connector is on npm as `@gimble/salesforce`. **We haven't run it against a real org yet.** We built it from the samples in the Salesforce API documentation. Version 0.0.x is an early preview, and its interface will change.

The connector can't yet read email recipients, meeting attendees or the org's default currency.

## Salesforce connector reference {#read-more}

[The connector's README](https://github.com/BlueRival/gimble-salesforce-connector#readme) covers every object and field, how to sign in, request limits and what we haven't checked against a real Salesforce org.
