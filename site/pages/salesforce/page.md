## What we built the Salesforce connector to do {#what-it-does}

When your app asks gimble for a deal, the `@gimble/salesforce` connector will ask Salesforce for an opportunity. Only the connector needs to know the Salesforce API.

Your app will be able to read and write companies (accounts), contacts, leads, deals, tasks, calls, meetings (events) and notes, and to read and log emails. For each of these record types, you'll be able to list records deleted in the last 15 days.

The connector will read custom fields on every object and write them where Salesforce allows it. It'll also read users, pipelines, field definitions and the org's time zone.

## Salesforce connector status and limits {#where-it-stands}

The Salesforce connector isn't on npm yet. We built it from the samples in the Salesforce API documentation. We haven't run it against a real org yet. We'll publish it once it passes the connector checks against a Salesforce test org.

The connector can't yet read email recipients, meeting attendees or the org's default currency.

## Salesforce connector reference {#read-more}

[The connector's README](https://github.com/BlueRival/gimble-salesforce-connector#readme) covers every object and field, how to sign in, request limits and what we haven't checked against a real Salesforce org.
