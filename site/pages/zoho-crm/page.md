## What it does

`@gimble/zoho-crm` is the only code that knows the Zoho CRM API. It reads and writes companies (accounts), contacts,
leads, deals, tasks, calls, meetings (events) and notes, and it converts leads.

It also reads users, pipelines, field definitions, and the home currency and time zone of the organization. Records
deleted in the last 60 days are listed for every object except notes. It works with all eight Zoho data centers.

## Where it stands

It is on npm as `@gimble/zoho-crm`, an early preview at version 0.0.x. **It has not run against a real organization yet.** It is built
from the Zoho CRM API documentation, and its interface will change.

## Read more

[The connector's README](https://github.com/BlueRival/gimble-zoho-crm-connector#readme) lists every object
and field, the sign-in, the request limits, and what is not yet checked against a real organization.
