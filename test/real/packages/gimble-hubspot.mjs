// Takes the place of @gimble/hubspot in the example of the website: a connector that knows two contacts.
const time = '2026-01-02T03:04:05.000Z';
const contact = (id, firstName, lastName) => ({
  id,
  createdAt: time,
  updatedAt: time,
  customFields: {},
  name: `${firstName} ${lastName}`,
  firstName,
  lastName,
  emails: [],
  phones: [],
  addresses: [],
  status: 'active',
});
const contacts = [contact('601', 'Ada', 'Example'), contact('602', 'Ben', 'Sample')];

const version = {
  features: {
    contact: {
      modifiedSince: 'none',
      searchFields: [],
      customFields: false,
      optimisticConcurrency: false,
      fields: {},
    },
  },
  objects: { contact: { list: async () => ({ ok: true, value: { items: contacts } }) } },
  fields: {
    list: async () => ({ ok: true, value: { items: [] } }),
    settings: async () => ({ ok: true, value: {} }),
  },
};

export class HubSpot {
  name = 'hubspot';
  displayName = 'HubSpot';
  allowedHosts = ['api.example.com'];
  limits = [];
  versions = { 1: version };
  defaultVersion = '1';
  auth = {
    key: {
      fields: [{ key: 'accessToken', label: 'Service key', type: 'secret', required: true }],
      signIn: async (_context, { accessToken }) => ({
        ok: true,
        value: {
          credentials: { kind: 'api_key', apiKey: accessToken, attributes: {} },
          tenant: { tenantId: '1001', attributes: {} },
        },
      }),
    },
    apply: ({ apiKey }) => ({ headers: { authorization: `Bearer ${apiKey}` } }),
  };
}
