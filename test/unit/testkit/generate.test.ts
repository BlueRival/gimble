import { CustomFieldWrite, RemoteId } from '@gimble/core';
import { type JsonObject, type JsonValue, optionalFields } from '@gimble/core/connector';
import { describe, expect, test } from 'vitest';
import { z } from 'zod';
import { generate } from '../../../src/testkit/generate.js';
import { customDefinitions, definition, everyField, input, options, refs } from '../../testkit/generate-input.js';
import { features, field } from '../../testkit/mock-connector.js';

const custom = (record: JsonObject) => new Map(Object.entries(CustomFieldWrite.parse(record['customFields'] ?? {})));

describe('generate', () => {
  test('one seed always gives the same records, and another seed different ones', () => {
    expect(generate(input('deal'))).toEqual(generate(input('deal')));
    expect(generate(input('deal', { seed: 8 }))).not.toEqual(generate(input('deal')));
  });

  test('writes only the fields the connection lists as writable in each phase', () => {
    const fields = { name: field(), website: { ...field(), writable: 'create_only' as const } };
    const made = generate(
      input('organization', { capabilities: { ...features({ fields }), operations: [] }, fields: [] }),
    );
    expect(Object.keys(made.create).sort()).toEqual(['name', 'website']);
    expect(Object.keys(made.update.changes)).toEqual(['name']);
  });

  test('the domain of an organization is the one of its website, when both are created or changed', () => {
    const fields = { domain: field(), website: field() };
    for (let seed = 0; seed < 20; seed += 1) {
      const capabilities = { ...features({ fields }), operations: [] };
      const { create, update } = generate(input('organization', { seed, capabilities, fields: [] }));
      for (const made of [create, update.changes]) {
        const { domain, website } = z.object({ domain: z.string(), website: z.string() }).parse(made);
        expect(website).toBe(`https://${domain}/`);
      }
      expect(update.changes['domain']).not.toBe(create['domain']);
    }
  });

  test('a task due is of a kind the connection lists, and of either kind when none are listed', () => {
    const due = (dueKinds?: readonly ['date' | 'instant', ...('date' | 'instant')[]]) => {
      const kinds = dueKinds === undefined ? {} : { dueKinds };
      const capabilities = { ...features({ fields: { due: field() }, ...kinds }), operations: [] };
      return new Set(
        Array.from({ length: 20 }, (_, seed) => {
          const made = generate(input('task', { seed, capabilities, fields: [] })).create['due'];
          return typeof made === 'object' && made !== null && 'kind' in made ? made['kind'] : undefined;
        }),
      );
    };
    expect(due(['instant'])).toEqual(new Set(['instant']));
    expect(due(['date'])).toEqual(new Set(['date']));
    expect(due()).toEqual(new Set(['date', 'instant']));
  });

  test('moments fall on the unit the connection keeps, and on whole minutes when none is set', () => {
    const moments = (kind: 'call' | 'meeting' | 'task', timePrecision?: 'day' | 'minute') => {
      const precision = timePrecision === undefined ? {} : { timePrecision };
      const fields = { ...everyField(kind), due: field() };
      const capabilities = { ...features({ fields, dueKinds: ['instant'], ...precision }), operations: [] };
      return Array.from({ length: 20 }, (_, seed) => {
        const made = generate(input(kind, { seed, capabilities, fields: [] })).create;
        const due = z.object({ at: z.string() }).safeParse(made['due']);
        const at = due.success ? due.data.at : made['at'];
        return [at, made['startAt'], made['endAt']]
          .filter((value) => typeof value === 'string')
          .map((value) => Date.parse(value));
      }).flat();
    };
    const day = 86_400_000;
    for (const kind of ['call', 'meeting', 'task'] as const) {
      expect(moments(kind, 'day').length).toBeGreaterThan(0);
      expect(moments(kind, 'day').every((ms) => ms % day === 0)).toBe(true);
      expect(moments(kind).every((ms) => ms % 60_000 === 0)).toBe(true);
      expect(moments(kind).some((ms) => ms % day !== 0)).toBe(true);
    }
  });

  test('custom fields: only writable ones of the object, and none when the object has no custom fields', () => {
    const skipped = [
      definition({ key: 'ro_x', type: 'text', readOnly: true }),
      definition({ key: 'odd_x', type: 'unsupported' }),
      definition({ key: 'other_x', type: 'text', objectType: 'deal' }),
    ];
    const made = generate(input('organization', { fields: [...customDefinitions, ...skipped] }));
    const written = ['link_x', 'notes_x', 'size_x', 'tags_x', 'tier_x', 'vip_x'];
    expect([...custom(made.create).keys()].sort()).toEqual(written);
    const hard = generate(input('organization', { profile: 'hard', fields: [...customDefinitions, ...skipped] }));
    expect([...custom(hard.update.changes).keys()].sort()).toEqual(written);
    const without = { ...features({ customFields: false, fields: everyField('organization') }), operations: [] };
    expect(generate(input('organization', { capabilities: without })).create).not.toHaveProperty('customFields');
  });

  test('values fit their definitions: length, decimals, active options and the objects a reference may name', () => {
    for (let seed = 0; seed < 200; seed += 1) {
      const values = custom(
        generate(input('organization', { seed, profile: seed % 2 === 0 ? 'plain' : 'hard' })).create,
      );
      expect(values.get('notes_x')).toMatchObject({ value: expect.stringMatching(/^.{1,12}$/u) });
      expect(values.get('size_x')).toMatchObject({ value: expect.stringMatching(/^-?[0-9]+$/u) });
      expect(values.get('tier_x')).toEqual({ type: 'enum', value: 'gold' });
      expect(values.get('tags_x')).toMatchObject({ value: expect.not.arrayContaining(['gone']) });
      expect(values.get('link_x')).toEqual({ type: 'reference', value: { objectType: 'deal', id: 'd1' } });
    }
  });

  test('a unified field backed by a definition keeps to its length and options, with the tag kept whole', () => {
    const fields = (seed: number) => [
      definition({ key: 'Name', type: 'text', custom: false, unifiedField: 'name', maxLength: seed % 5 ? 20 : 7 }),
      definition({ key: 'Industry', type: 'enum', custom: false, unifiedField: 'industry', options: options('it') }),
    ];
    for (let seed = 0; seed < 50; seed += 1) {
      const made = generate(input('organization', { seed, fields: fields(seed) })).create;
      expect(made['name']).toMatch(seed % 5 === 0 ? /^gk-run1$/u : /^.{1,12} gk-run1$/u);
      expect(made['industry']).toBe('it');
    }
  });

  test('leaves out a field that has nothing it may hold, such as a reference with no record to point at', () => {
    const { refs: _, ...noRefs } = input('deal');
    const made = generate(noRefs);
    for (const name of ['ownerId', 'organizationId', 'pipelineId', 'stageId', 'contactIds']) {
      expect(made.create).not.toHaveProperty(name);
    }
    expect(custom(made.create).has('link_x')).toBe(false);
    const { refs: __, ...task } = input('task');
    expect(Object.keys(generate(task).create)).toContain('subject');
    expect(generate(task).create).not.toHaveProperty('links');
  });

  test('skips an option field with no active option; a reference with no limit may name any type', () => {
    const fields = [
      definition({ key: 'none_x', type: 'multi_enum', options: options('gone') }),
      definition({ key: 'bare_x', type: 'enum' }),
      definition({ key: 'any_x', type: 'reference' }),
    ];
    const made = custom(generate(input('organization', { fields })).create);
    expect([...made.keys()]).toEqual(['any_x']);
    expect(refs.records.map((value) => ({ type: 'reference', value }))).toContainEqual(made.get('any_x'));
  });

  test('a deal stage is an active stage of the pipeline the deal names', () => {
    for (let seed = 0; seed < 100; seed += 1) {
      const made = generate(input('deal', { seed })).create;
      const stages = refs.pipelines.find((each) => each.id === made['pipelineId'])?.stages ?? [];
      expect(stages.filter((each) => each.status === 'active').map((each) => each.id)).toContain(made['stageId']);
    }
  });

  test('a deal has a lost reason only with a lost stage', () => {
    const stage = { order: 0, status: 'active' } as const;
    const stages = [
      { ...stage, id: RemoteId.parse('o'), name: 'Open', outcome: 'open' as const },
      { ...stage, id: RemoteId.parse('l'), name: 'Lost', outcome: 'lost' as const },
    ];
    const pipelines = [{ id: RemoteId.parse('p'), stages }];
    for (let seed = 0; seed < 100; seed += 1) {
      const { create, update } = generate(input('deal', { seed, refs: { ...refs, pipelines } }));
      expect('lostReason' in create).toBe(create['stageId'] === 'l');
      expect('lostReason' in update.changes).toBe(update.changes['stageId'] === 'l');
    }
    const listed = { objectType: 'deal' as const, unifiedField: 'lostReason', type: 'enum' as const };
    const fields = [definition({ ...listed, key: 'loss', custom: false, options: options('price') })];
    const reasons = Array.from({ length: 50 }, (_, seed) => {
      return generate(input('deal', { seed, fields, refs: { ...refs, pipelines } })).create['lostReason'];
    });
    expect(new Set(reasons)).toEqual(new Set([undefined, 'price']));
  });

  test('a boolean the update writes is the other value from the one created', () => {
    for (let seed = 0; seed < 50; seed += 1) {
      const made = generate(input('task', { seed, profile: 'hard' }));
      expect(made.update.changes['done']).toBe(!made.create['done']);
      const created = custom(made.create).get('vip_x');
      expect(custom(made.update.changes).get('vip_x')).not.toEqual(created);
      expect(created).toMatchObject({ type: 'boolean' });
    }
  });

  test('hard profile: the update empties every optional field it may, and no required custom field', () => {
    const fields = { ...everyField('organization'), domain: { ...field(), clearable: false } };
    const capabilities = { ...features({ fields }), operations: [] };
    const made = generate(input('organization', { profile: 'hard', capabilities }));
    const clearable = optionalFields('organization').filter((name) => name !== 'domain');
    expect([...made.update.clear].sort()).toEqual([...clearable].sort());
    expect(custom(made.update.changes).get('notes_x')).toEqual({ type: 'clear' });
    expect(custom(made.update.changes).get('tier_x')).toEqual({ type: 'clear' });
    expect(custom(made.update.changes).get('vip_x')).toMatchObject({ type: 'boolean' });
  });
});

describe('generate, for what a connection allows', () => {
  test('a plain update always changes something, also when a field has nothing it may hold', () => {
    const fields = { parentOrganizationId: field(), ownerId: field(), domain: field() };
    const capabilities = { ...features({ fields }), operations: [] };
    const { refs: _, ...bare } = input('organization', { capabilities, fields: [] });
    for (let seed = 0; seed < 50; seed += 1) {
      expect(Object.keys(generate({ ...bare, seed }).update.changes)).toEqual(['domain']);
    }
  });

  test('an update names a pipeline with its stage, and the start of a meeting with its end', () => {
    for (let seed = 0; seed < 100; seed += 1) {
      const deal = generate(input('deal', { seed })).update.changes;
      expect('pipelineId' in deal).toBe('stageId' in deal);
      const meeting = generate(input('meeting', { seed })).update.changes;
      expect('startAt' in meeting).toBe('endAt' in meeting);
    }
  });

  test('a task gets its done or its status, never both, since only the CRM knows which statuses are done', () => {
    const status = { key: 'Status', type: 'enum' as const, objectType: 'task' as const, custom: false };
    const fields = [definition({ ...status, unifiedField: 'taskStatus', options: options('new', 'closed') })];
    const seen = new Set<string>();
    for (let seed = 0; seed < 100; seed += 1) {
      const made = generate(input('task', { seed, fields, profile: seed % 4 === 0 ? 'hard' : 'plain' }));
      expect(made.create).toHaveProperty('done');
      expect(made.create).not.toHaveProperty('taskStatus');
      const touched = [...Object.keys(made.update.changes), ...made.update.clear];
      const named = ['done', 'taskStatus'].filter((name) => touched.includes(name));
      expect(named.length).toBeLessThan(2);
      named.forEach((name) => seen.add(name));
    }
    expect(seen).toEqual(new Set(['done', 'taskStatus']));
  });

  test('links only to the types of record the connection allows', () => {
    const capabilities = {
      ...features({ fields: { links: field() }, maxLinks: { deal: 0, contact: 0 } }),
      operations: [],
    };
    for (let seed = 0; seed < 30; seed += 1) {
      const made = generate(input('email', { seed, capabilities, fields: [] })).create;
      expect(made['links']).toEqual([{ objectType: 'organization', id: 'c1' }]);
    }
  });

  test('gives a required field the connection cannot write at its empty value', () => {
    const fields = { ...everyField('meeting'), allDay: field(), attendees: field() };
    const never = { ...field(), writable: 'never' as const };
    const capabilities = {
      ...features({ fields: { ...fields, allDay: never, attendees: never, body: never, startAt: never } }),
      operations: [],
    };
    const made = generate(input('meeting', { capabilities, fields: [] }));
    expect(made.create).toMatchObject({ allDay: false, attendees: [] });
    expect(made.create).not.toHaveProperty('body');
    // A moment has no empty value: the create then fails, which names the field.
    expect(made.create).not.toHaveProperty('startAt');
    expect(made.update.changes).not.toHaveProperty('attendees');
  });
});

describe('generated people', () => {
  test('a contact and a lead never have the same first name, which a CRM may take for one person', () => {
    const namesOf = (objectType: 'contact' | 'lead') =>
      Array.from({ length: 200 }, (_, seed) => {
        const profile = seed % 2 === 0 ? 'plain' : 'hard';
        const capabilities = { ...features({ fields: everyField(objectType) }), operations: [] };
        const { create, update } = generate(input(objectType, { seed, profile, capabilities }));
        return [create['firstName'], update.changes['firstName']];
      }).flat();
    const contacts = new Set(namesOf('contact').filter((name) => name !== undefined));
    expect(contacts.size).toBeGreaterThan(5);
    expect(namesOf('lead').filter((name) => name !== undefined && contacts.has(name))).toEqual([]);
  });
});

describe('generated numbers', () => {
  const whole = (value: JsonValue | undefined) =>
    Math.abs(Math.trunc(Number(z.union([z.string(), z.number()]).parse(value))));

  test('fit a custom field of 3 digits and an employee count of 8, in both profiles', () => {
    const fields = [definition({ objectType: 'organization', key: 'seats_x', type: 'number' })];
    const unified = everyField('organization');
    for (let seed = 0; seed < 50; seed += 1) {
      const profile = seed % 2 === 0 ? 'plain' : 'hard';
      const capabilities = { ...features({ fields: unified, customFields: true }), operations: [] };
      const { create } = generate(input('organization', { seed, profile, fields, capabilities }));
      const seats = custom(create).get('seats_x');
      expect(seats?.type === 'number' && whole(seats.value) < 1000).toBe(true);
      expect(whole(create['employeeCount'])).toBeLessThan(100_000_000);
    }
  });
});

describe('generated calls', () => {
  test('a call and an email are of the past, on the unit the connection keeps', () => {
    for (const kind of ['call', 'email'] as const) {
      const { now, capabilities } = input(kind);
      const daily = { ...capabilities, timePrecision: 'day' as const };
      const atOf = (record: JsonObject) => Date.parse(z.string().parse(record['at']));
      for (let seed = 0; seed < 50; seed += 1) {
        const at = atOf(generate(input(kind, { seed })).create);
        expect(at).toBeLessThanOrEqual(now);
        const day = atOf(generate(input(kind, { seed, capabilities: daily })).create);
        expect([day <= now, day % 86_400_000]).toEqual([true, 0]);
      }
    }
  });

  test('a call lasts a whole number of minutes in both profiles, as instants are on whole minutes', () => {
    for (let seed = 0; seed < 50; seed += 1) {
      const made = generate(input('call', { seed, profile: seed % 2 === 0 ? 'plain' : 'hard' }));
      expect(made.create['durationSeconds']).toEqual(expect.any(Number));
      for (const seconds of [made.create['durationSeconds'], made.update.changes['durationSeconds']]) {
        if (typeof seconds !== 'number') continue;
        expect([seconds % 60, seconds > 0, seconds < 86_400]).toEqual([0, true, true]);
      }
    }
  });

  test('only an outbound call has an outcome, also after an update that leaves out the direction', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 50; seed += 1) {
      const { create, update } = generate(input('call', { seed }));
      const outcomes = [create['outcome'], update.changes['outcome']];
      if (create['direction'] === 'inbound') expect(outcomes).toEqual([undefined, undefined]);
      expect(update.changes['direction'] ?? create['direction']).toBe(create['direction']);
      outcomes.forEach((outcome, index) => seen.add(`${String(index)} ${typeof outcome}`));
    }
    expect([...seen].sort()).toEqual(['0 string', '0 undefined', '1 string', '1 undefined']);
  });
});

describe('generated meetings', () => {
  const contact = refs.records.find(({ objectType }) => objectType === 'contact');

  test('an attendee is a contact when there is one, and an email address when not', () => {
    expect(generate(input('meeting')).create['attendees']).toEqual([{ ref: contact }]);
    const none = generate(input('meeting', { refs: { ...refs, records: [] } })).create['attendees'];
    expect(none).toEqual([{ email: expect.stringContaining('@'), name: expect.any(String) }]);
  });
});
