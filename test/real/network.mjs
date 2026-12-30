// Takes the place of the network in the example of the website: a HubSpot account that knows two contacts. Loaded before
// the example, so the released connector never calls the CRM.
const time = '2026-01-02T03:04:05.000Z';
const contact = (id, firstname, lastname) => ({
  id,
  properties: { firstname, lastname },
  createdAt: time,
  updatedAt: time,
  archived: false,
});
const answers = [
  [/^\/account-info\//, { portalId: 1001 }],
  [
    /^\/crm\/objects\/[^/]+\/contacts$/,
    { results: [contact('601', 'Ada', 'Example'), contact('602', 'Ben', 'Sample')] },
  ],
];

globalThis.fetch = async (url) => {
  const { pathname } = new URL(url);
  const [, body] = answers.find(([path]) => path.test(pathname)) ?? [undefined, { results: [] }];
  return Response.json(body);
};
