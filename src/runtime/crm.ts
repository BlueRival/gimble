import { objectSchemas } from '../contract/objects.js';
import type { Outcome } from '../contract/outcome.js';
import { publicField } from '../fields/rich.js';
import type { FieldDefinition } from '../model/fields.js';
import { type Capabilities, type ObjectCapabilities, ObjectType } from '../model/operations.js';
import type { Crm } from './api.js';
import { perform } from './call.js';
import { unsupportedOperation } from './checks.js';
import { createLeadApi } from './lead-api.js';
import { createObjectApi } from './object-api.js';
import { specOf } from './plans.js';
import type { Session } from './session.js';
import { capabilitiesOf } from './support.js';

async function listFields({ facts }: Session, objectType: ObjectType): Promise<Outcome<readonly FieldDefinition[]>> {
  const features = await facts.features.get('all');
  if (!features.ok) return features;
  if (features.value[objectType] === undefined) return unsupportedOperation;
  const kept = await facts.definitions.get(objectType);
  return kept.ok ? { ok: true, value: kept.value.map(publicField) } : kept;
}

/** Finds out what works on the connection. The fields of all objects are looked up at the same time. */
async function readCapabilities({ current, facts }: Session): Promise<Outcome<Capabilities>> {
  const features = await facts.features.get('all');
  if (!features.ok) return features;
  const supported = ObjectType.options.flatMap((objectType) => {
    const own = features.value[objectType];
    return own === undefined ? [] : [{ objectType, own }];
  });
  const found = await Promise.all(
    supported.map(async ({ objectType, own }) => ({
      objectType,
      own,
      definitions: await facts.definitions.get(objectType),
    })),
  );
  const objects: Partial<Record<ObjectType, ObjectCapabilities>> = {};
  for (const { objectType, own, definitions } of found) {
    if (!definitions.ok) return definitions;
    objects[objectType] = capabilitiesOf(current.objects[objectType], own, definitions.value);
  }
  return { ok: true, value: { objects } };
}

/** Where each object's schemas and handler are. */
const specs = {
  user: specOf('user', objectSchemas.user, ({ objects }) => objects.user),
  organization: specOf('organization', objectSchemas.organization, ({ objects }) => objects.organization),
  contact: specOf('contact', objectSchemas.contact, ({ objects }) => objects.contact),
  deal: specOf('deal', objectSchemas.deal, ({ objects }) => objects.deal),
  pipeline: specOf('pipeline', objectSchemas.pipeline, ({ objects }) => objects.pipeline),
  task: specOf('task', objectSchemas.task, ({ objects }) => objects.task),
  call: specOf('call', objectSchemas.call, ({ objects }) => objects.call),
  meeting: specOf('meeting', objectSchemas.meeting, ({ objects }) => objects.meeting),
  note: specOf('note', objectSchemas.note, ({ objects }) => objects.note),
  email: specOf('email', objectSchemas.email, ({ objects }) => objects.email),
};

/** The client of an open connection. */
export function createCrm(session: Session): Crm {
  return {
    users: createObjectApi(session, specs.user),
    organizations: createObjectApi(session, specs.organization),
    contacts: createObjectApi(session, specs.contact),
    leads: createLeadApi(session),
    deals: createObjectApi(session, specs.deal),
    pipelines: createObjectApi(session, specs.pipeline),
    tasks: createObjectApi(session, specs.task),
    calls: createObjectApi(session, specs.call),
    meetings: createObjectApi(session, specs.meeting),
    notes: createObjectApi(session, specs.note),
    emails: createObjectApi(session, specs.email),
    fields: { list: (objectType) => perform(session, 'fields.list', () => listFields(session, objectType)) },
    capabilities: () => perform(session, 'capabilities', () => readCapabilities(session)),
  };
}
