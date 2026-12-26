## What it does

`@gimble/dynamics-365` is the only code that knows the API of Dynamics 365 Sales. It reads and writes companies
(accounts), contacts, leads, deals (opportunities), tasks, calls, meetings (appointments) and notes, and it converts
leads.

It also reads users, emails, pipelines, field definitions, and the base currency of the organization. Each business
process flow for deals is one pipeline, and a deal moves through its stages the way Microsoft requires.

## Where it stands

It is on npm as `@gimble/dynamics-365`, an early preview at version 0.0.x. **It has not run against a real environment yet.** It is built
from Microsoft's documentation, and its interface will change.

## Read more

[The connector's README](https://github.com/BlueRival/gimble-dynamics-365-connector#readme) lists every
object and field, the sign-in, the request limits, and what is not yet checked against a real environment.
