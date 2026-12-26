## What it does

`@gimble/express` connects the routes of `createApp`, from `@gimble/server/app`, to an Express 5 application. The routes
link a customer's CRM account, list and end the connections, and take the changes that a CRM reports.

It passes each request on as it came, with the person your application says is signed in, and sends the answer back. It
decides nothing itself.

## Where it stands

It is on npm as `@gimble/express`, an early preview at version 0.0.x, and its interface will change. Its tests send real
requests to an Express server on the same machine.

## Read more

[The README](https://github.com/BlueRival/gimble-express#readme) shows how to add the routes to a
server.
