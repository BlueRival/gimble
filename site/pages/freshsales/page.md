## What it does

`@gimble/freshsales` is the only code that knows the API of Freshsales. It reads and writes companies (accounts),
contacts, deals, tasks and meetings (appointments), and it writes notes.

It also reads users, deal pipelines and field definitions, and the currency of an account that has one. Freshsales has
no separate leads: a lead there is a contact.

## Where it stands

It is on npm as `@gimble/freshsales`, an early preview at version 0.0.x. **It has not run against a real account yet.** It is built
from the documentation of Freshworks, and its interface will change.

## Read more

[The connector's README](https://github.com/BlueRival/gimble-freshsales-connector#readme) lists every
object and field, the sign-in, the request limits, and what is not yet checked against a real account.
