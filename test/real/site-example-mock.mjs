// Loaded before the example of the website's overview page: answers its requests in place of the CRM.

const time = '2026-01-02T03:04:05.000Z';
const contact = (id, firstname, lastname) => ({
  id,
  properties: { firstname, lastname, createdate: time, lastmodifieddate: time, hs_object_id: id },
  createdAt: time,
  updatedAt: time,
  archived: false,
});

// The answers, by the address without its version. Every other address answers with an empty list.
const answers = {
  '/account-info/details': { portalId: 1001, companyCurrency: 'USD', additionalCurrencies: [], timeZone: 'US/Eastern' },
  '/crm/objects/contacts': { results: [contact('601', 'Ada', 'Example'), contact('602', 'Ben', 'Sample')] },
};

process.env.HUBSPOT_TOKEN = 'token-1';
globalThis.fetch = async (input, init) => {
  const { pathname } = new URL(new Request(input, init).url);
  return Response.json(answers[pathname.replace(/\/\d{4}-\d{2}\//, '/')] ?? { status: 'COMPLETE', results: [] });
};
