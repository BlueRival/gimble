## What gimble is for

Say one customer uses HubSpot and another uses Pipedrive. What HubSpot calls a company, Pipedrive calls an organization. With gimble, you write the code to look up a company once.

### One interface

Your app uses the same TypeScript types across CRMs for users, companies, contacts, leads, deals, pipelines, tasks, notes, calls and meetings. The types also cover each customer's custom fields.

### Connectors

Each CRM has its own connector package, such as `@gimble/hubspot` for HubSpot. Your app passes the connectors it uses to gimble. Only the connector needs to know the vendor's API. [Compare what each CRM supports](/oss/gimble/crms)

### What each connection supports

Each connection lists the operations it supports, so your code doesn't have to check which CRM your customer uses. For any operation outside that list, gimble returns a typed "not supported" result.

### Where connections are stored

gimble keeps your customers' sign-ins in your own database, encrypted with your key, and renews them before they end. It stores no CRM records. [See how the core works](/oss/gimble/core)

## Install

You can install gimble and its connectors from npm.

[Read the documentation](https://github.com/BlueRival/gimble#readme)
