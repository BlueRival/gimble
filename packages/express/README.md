# @gimble/express

Serves the sign-in routes of Gimble in an [Express](https://expressjs.com) 5 application. Gimble puts one interface in
front of many CRM systems. Its `createApp` holds the routes that link a CRM account; this package connects them to
Express and decides nothing itself.

## Status

In development and not published.

## Setup

```sh
npm install @gimble/server @gimble/express express
```

```ts
import { routes } from '@gimble/express';
import express from 'express';

const server = express();
server.use(
  '/crm',
  routes(app, async (request) => {
    const user = await signedInUser(request);
    return user && { user: user.id, owner: user.customerId };
  }),
);
server.use(express.json());
```

- `app` is what [`createApp`](https://github.com/BlueRival/gimble/blob/main/README.md#createapp) returns. Mount the
  routes at the path of its `publicUrl`: `/crm` for `https://app.example.com/crm`.
- The function says who is signed in to your application, or gives `undefined` for nobody. `owner` is the customer that
  the connections belong to.
- Add the routes before `express.json()` and other body parsers. A CRM signs the bytes of its requests, so they have to
  arrive unread. If another parser was first, the request fails with an error that says so.
- An error, such as one your function throws, goes to the error handler of your Express application.

The README of Gimble lists [the requests that the routes answer](https://github.com/BlueRival/gimble/blob/main/README.md#createapp).

Home page: https://bluerival.com/oss/gimble/express
