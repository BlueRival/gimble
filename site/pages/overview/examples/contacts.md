## Read contacts from a CRM

This program uses a service key to connect to HubSpot, then prints the names of the first two contacts. For another CRM, change the connector and the key. The code that reads the contacts stays the same.

```javascript Example of gimble
import { createCore } from '@gimble/core';
import { ExpressTransport } from '@gimble/express';
import { HubSpot } from '@gimble/hubspot';
import { PostgresStorage } from '@gimble/storage-postgres';
import express from 'express';

const app = express();

const core = createCore({
  encryptionKey: process.env.GIMBLE_KEY,
  storage: new PostgresStorage({ url: process.env.DATABASE_URL }),
  transport: new ExpressTransport({
    app,
    publicUrl: 'https://app.example.com/crm',
    subpath: null,
    userId: (request) => request.session.userId,
  }),
  connectors: [new HubSpot()],
});
await core.start();

const hubspot = core.connector('hubspot');
const made = await hubspot.auth.key.create({ accessToken: process.env.HUBSPOT_TOKEN });
if (!made.ok) throw new Error(made.issues[0].message);

// Your application keeps this id with the customer it belongs to.
const crm = await hubspot.connect(made.id);

const page = await crm.contacts.list({ pageSize: 2 });
if (!page.ok) throw new Error(page.error.message);
console.log(page.value.items.map((contact) => contact.name));
// [ 'Ada Example', 'Ben Sample' ]

await core.stop();
```
