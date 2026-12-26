## What gimble is for

Say one customer uses HubSpot and another uses Pipedrive. What HubSpot calls a company, Pipedrive calls an organization. With gimble, you write the code to look up a company once.

### One interface

Your app uses the same TypeScript types across CRMs for users, companies, contacts, leads, deals, pipelines, tasks, notes, calls and meetings. The types also cover each customer's custom fields.

### Connectors

Each CRM has its own connector package, such as `@gimble/hubspot` for HubSpot. Your app passes the connector to gimble. Only the connector needs to know the vendor's API.

### What each connection supports

Each connection lists the operations it supports, so your code doesn't have to check which CRM your customer uses. For any operation outside that list, gimble returns a typed "not supported" result.

### Where connections are stored

Your app stores each connection and passes it to gimble when needed. The library has no database, files or settings of its own.

## Release status and testing

You can install gimble and its connectors from npm. They are early previews at version 0.0.x, and their interface will change. We check the HubSpot and Pipedrive connectors against test accounts.

The connectors for Salesforce, Zoho CRM, Dynamics 365 Sales and Freshsales are untested: we haven't run any of them against a real account yet.

[Read the documentation](https://github.com/BlueRival/gimble#readme)
