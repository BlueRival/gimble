// Compiled, never run: each marked line is a wrong use of the API, and the type check fails if it compiles.
import type { ConnectorHandle, CoreInput, Crm, Transport } from '../../src/index.js';
import { createCore } from '../../src/index.js';

export async function usesAConnection(crm: Crm): Promise<void> {
  // @ts-expect-error A call gives a promise: await it before reading the result.
  crm.contacts.get('c-1').ok;

  // @ts-expect-error There is no way around the interface to the vendor's API.
  JSON.stringify(crm.raw);

  // @ts-expect-error Every connection has the same operations; none is added for one CRM.
  await crm.contacts.upsert({ firstName: 'Pat' });

  // @ts-expect-error Only the object types of the unified model have fields.
  await crm.fields.list('invoice');

  // @ts-expect-error A new record takes only the fields of the unified model; custom fields go in customFields.
  await crm.contacts.create({ firstName: 'Pat', nickname: 'P' });

  const listed = await crm.contacts.list();
  if (listed.ok) {
    // @ts-expect-error A page is read-only.
    listed.value.items.push();
  }

  const capabilities = await crm.capabilities();
  if (capabilities.ok) {
    // @ts-expect-error What a connection supports is read, never set by the client.
    capabilities.value.objects = {};
  }
}

export function makesACore({ storage, transport, encryptionKey }: CoreInput): void {
  // @ts-expect-error The core needs the connectors.
  createCore({ storage, transport, encryptionKey });

  // @ts-expect-error The core does not know its address: that is an option of the transport.
  createCore({ storage, transport, encryptionKey, connectors: [], publicUrl: 'https://app.example.com' });

  // @ts-expect-error The stored credentials are for the core only.
  createCore({ storage, transport, encryptionKey, connectors: [] }).credentials();
}

export async function signsIn({ auth }: ConnectorHandle): Promise<void> {
  const pages = { successUrl: 'https://app.example.com/ok', failureUrl: 'https://app.example.com/no' };
  // @ts-expect-error A sign-in in the browser belongs to one user.
  await auth.oauth.create(pages);

  // @ts-expect-error A key that was refused has no id: read `ok` first.
  (await auth.key.create({ apiKey: 'k-1' })).id;
}

export function builds(transport: Transport): void {
  // @ts-expect-error What to do with the browser is decided by the core, so the function has to answer.
  transport.onSignInReturned(() => undefined);
}
