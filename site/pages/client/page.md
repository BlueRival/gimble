## Open a connection {#open}

A connection is one customer's CRM account, linked once by a person who signed in. [The core](/oss/gimble/core) handles that part, and gives you an id. After it, the name of the CRM and that id are all your code needs.

```javascript Open a connection
const crm = await core.connector('hubspot').connect(connectionId);
```

`connectionId` is the id that your app keeps with the customer. Opening a connection sends nothing to the CRM. Its sign-in is renewed while you use it, and there is nothing to close.

## Read records {#read}

The nightly sync that works for a small customer runs into the request limits of the CRM at a large one. `list` gives one page and where the next one starts. `all` goes through every page and stays within those limits.

```javascript Read deals and find a contact
const page = await crm.contacts.list({ pageSize: 50 });
if (page.ok) console.log(page.value.items.length, page.value.nextCursor);

for await (const deal of crm.deals.all({ modifiedSince: '2026-01-31T00:00:00Z' })) {
  if (!deal.ok) break;
  console.log(deal.value.name, deal.value.amount, deal.value.outcome);
}

const found = await crm.contacts.search({ field: 'email', value: 'ada@example.com' });
if (found.ok) console.log(found.value.items.map((contact) => contact.name));
```

`organizations`, `contacts`, `leads`, `deals`, `tasks`, `notes`, `calls`, `meetings`, `emails`, `users` and `pipelines` all have the same functions: `list`, `all`, `get`, `search`, `create`, `update`, `delete` and `listDeleted`. A function that a CRM does not offer returns the error `unsupported`.

Every organization has a `type`. It is `company` in all of these CRMs, and a CRM that keeps vendors as records of their own can list more.

## Write records {#write}

Every CRM has its own names for the parts of a deal and its own way to write an amount. gimble takes one form of both.

```javascript Create, change and delete a deal
const created = await crm.deals.create({
  name: 'Yearly plan',
  amount: { amount: '5000', currency: 'USD' },
  closeDate: '2026-03-31',
});
if (!created.ok) throw new Error(created.error.message);

const { id } = created.value;
await crm.deals.update(id, { amount: { amount: '6500', currency: 'USD' } });
await crm.deals.delete(id);
```

## Fields that a customer added {#custom-fields}

Sooner or later a customer asks for the one field that only their team has. `crm.fields.list` says which fields the account has, with their types, and custom fields are read and written along with the rest of the record.

```javascript Read and write a custom field
const fields = await crm.fields.list('deal');
if (!fields.ok) throw new Error(fields.error.message);

const region = fields.value.find((field) => field.custom && field.label === 'Region');
if (region) {
  const customFields = { [region.key]: { type: 'text', value: 'North' } };
  const deal = await crm.deals.create({ name: 'Yearly plan', customFields });
  if (deal.ok) console.log(deal.value.customFields[region.key]); // { type: 'text', value: 'North' }
}
```

## What a customer's CRM can do {#support}

The same button can work for one customer and fail for the next. `capabilities` says what works on this connection, so your app knows before it shows one.

```javascript Ask before showing a button
const able = await crm.capabilities();
if (!able.ok) throw new Error(able.error.message);

const leads = able.value.objects.lead;
const canAddLeads = leads?.operations.includes('create') ?? false;
const canSetSource = leads?.fields.source?.writable === 'always';
```

It depends on the CRM, on the customer's plan, and on the rights of the person who signed in. [The table of the CRMs](/oss/gimble/crms#support) compares what each one can do at most.

## When a call fails {#errors}

At 3 in the morning, "400 Bad Request" from one of six vendors says little. gimble gives the same error codes for every CRM, as a value and not as an exception.

```javascript Decide by the error code
const got = await crm.contacts.get('12345');
if (!got.ok) {
  const { code, message, retryable, reference } = got.error;
  if (code === 'not_found') console.log('Someone deleted this contact.');
  else if (retryable) console.log('Try again later.');
  else console.log(message, reference);
}
```

A call that the CRM turned away for a moment is sent again before you see an error. `reference` is also in your own log, next to what the CRM said, so the message your customer sees never holds it.

One thing is an exception: a `CredentialsError`, when the CRM no longer accepts the customer's sign-in. [The page of the core](/oss/gimble/core#renewal) shows how to ask for a new one.
