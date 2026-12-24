## What it does

`@gimble/express` connects the routes of `createApp`, from `@gimble/server/app`, to an Express 5 application. The routes
link a customer's CRM account, list and end the connections, and take the changes that a CRM reports.

It passes each request on as it came, with the person your application says is signed in, and sends the answer back. It
decides nothing itself.

## Where it stands

It is not on npm yet.

## Read more

[The README](https://github.com/BlueRival/gimble/blob/main/packages/express/README.md) shows how to add the routes to a
server.
