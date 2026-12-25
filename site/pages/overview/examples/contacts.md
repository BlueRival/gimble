## Read contacts from a CRM

This program uses a service key to connect to HubSpot, then prints the names of the first two contacts. For another CRM, change the connector and what you enter on the sign-in form. The code that reads the contacts stays the same.

```javascript Example of gimble
import { hubspot } from '@gimble/hubspot';
import { connect, continueSetup, startSetup } from '@gimble/server';

const connector = hubspot;
const options = {};
const returnUrl = 'https://app.example.com/crm/callback';

const form = await startSetup({ connector, options, returnUrl });
if (!form.ok) throw new Error(form.error.message);

const input = { accessToken: process.env.HUBSPOT_TOKEN };
const ready = await continueSetup({ connector, options, setup: form.value.setup, input });
if (!ready.ok) throw new Error(ready.error.message);

// Your application keeps this in its database, as a secret.
let connection = ready.value.connection;
const update = async (work) => (connection = await work(connection));

const crm = await connect({ connector, options, connection, update });
if (!crm.ok) throw new Error(crm.error.message);

const page = await crm.value.contacts.list({ pageSize: 2 });
if (!page.ok) throw new Error(page.error.message);
console.log(page.value.items.map((contact) => contact.name));
// [ 'Ada Example', 'Ben Sample' ]

await crm.value.close();
```
