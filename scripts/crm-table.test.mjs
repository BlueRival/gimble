import { describe, expect, it } from 'vitest';
import { crmTable, withParts } from './crm-table.mjs';

const always = { readable: true, writable: 'always', requiredOnCreate: false, clearable: true };
const contact = {
  operations: ['list', 'get', 'create', 'update', 'delete', 'search', 'list_deleted'],
  modifiedSince: 'reliable',
  searchFields: ['email', 'name'],
  customFields: true,
  optimisticConcurrency: true,
  fields: { name: { ...always, writable: 'never' }, title: always, birthday: always },
};
const crm = (anchor, objects, changes) => ({ anchor, name: anchor.toUpperCase(), objects, changes });
const full = crm('full', { contact }, { contact: ['created', 'deleted'] });
const beside = (more, changes = full.changes) =>
  [...crmTable([full, crm('other', { contact: { ...contact, ...more } }, changes)]).values()].join('\n');

/** Yes, part or no in the cells of the row whose label ends in `label`, one for each CRM. */
const row = (html, label) => {
  const found = html.split('<tr').find((line) => line.includes(`<code>${label}</code></th>`));
  return [...(found ?? '').matchAll(/<td class="gimble-(\w+)">/g)].map((match) => match[1]);
};

describe('the table of what each CRM supports', () => {
  it('says yes for a function that does all it can do, and no for one the connector lacks', () => {
    const html = beside({ operations: ['list', 'get'] });
    expect(row(html, 'all')).toEqual(['yes', 'yes']);
    expect(row(html, 'create')).toEqual(['yes', 'no']);
    expect(html).toContain('<a href="#full">FULL</a>');
    expect(html).toContain('<code>client.contacts</code>');
  });

  it('leaves out a function and an object that no CRM has', () => {
    const html = beside({});
    expect(row(html, 'convert')).toEqual([]);
    expect(html).not.toContain('client.leads');
  });

  it('explains the fields a CRM lacks in one note, with its number in each cell the lack touches', () => {
    const fields = {
      ...contact.fields,
      title: { ...always, writable: 'create_only' },
      birthday: { ...always, readable: false, writable: 'never' },
    };
    const html = beside({ fields });
    for (const label of ['all', 'get', 'search', 'create', 'update'])
      expect([label, row(html, label)]).toEqual([label, ['yes', 'part']]);
    expect(row(html, 'delete')).toEqual(['yes', 'yes']);
    expect(html).toContain('Partly <a href="#note-1">1</a>');
    const texts =
      "<code>birthday</code> isn't supported. <code>title</code> can't be changed after the record is made.";
    expect(html).toContain(`<li id="note-1" value="1"><strong>Contacts:</strong> ${texts}</li>`);
  });

  it('counts a field that no CRM can set only where it is read', () => {
    const html = beside({ fields: { ...contact.fields, name: { ...always, readable: false, writable: 'never' } } });
    expect(row(html, 'get')).toEqual(['yes', 'part']);
    expect(row(html, 'create')).toEqual(['yes', 'yes']);
  });

  it('does not count what no CRM can do', () => {
    expect(beside({})).not.toContain('<code>name</code>');
  });

  it('explains the limits of a search, a list of deleted records and the changes', () => {
    const html = beside({ searchFields: ['email'], deletedWindowDays: 15 }, { contact: ['created'] });
    for (const label of ['search', 'listDeleted', 'server.watch'])
      expect([label, row(html, label)]).toEqual([label, ['yes', 'part']]);
    expect(html).toContain('<code>search</code> finds by <code>email</code>, not by <code>name</code>.');
    expect(html).toContain('<code>listDeleted</code> goes back 15 days.');
    expect(html).toContain("<code>server.watch</code> doesn't report records that are deleted.");
  });

  it('gives the two options rows of their own, and leaves the functions as they are', () => {
    const html = beside({ optimisticConcurrency: false, modifiedSince: 'best_effort' });
    expect(row(html, 'expectedVersion')).toEqual(['yes', 'no']);
    expect(row(html, 'modifiedSince')).toEqual(['yes', 'part']);
    expect(html).toContain('A list with <code>modifiedSince</code> can miss a change.');
    expect([row(html, 'update'), row(html, 'all')]).toEqual([
      ['yes', 'yes'],
      ['yes', 'yes'],
    ]);
  });

  it('writes one note for the objects that share a limit', () => {
    const objects = { company: contact, contact };
    const less = { ...contact, customFields: false };
    const parts = crmTable([crm('full', objects), crm('other', { company: less, contact: less })]);
    expect([...parts.keys()]).toEqual(['table', 'other']);
    expect(parts.get('other').match(/<li /g)).toHaveLength(1);
    expect(parts.get('other')).toContain('<strong>Companies and contacts:</strong>');
  });

  it('has no empty line, which would end the HTML in Markdown', () => {
    expect(beside({ customFields: false })).not.toMatch(/\n\s*\n/);
  });
});

describe('the parts in the page', () => {
  const page = 'Before\n\n<!-- table -->\nold\n<!-- /table -->\n\nAfter\n';
  it('take the place of the old ones, and leave the rest as it is', () => {
    const made = withParts(page, new Map([['table', '<p>new</p>']]));
    expect(made).toBe('Before\n\n<!-- table -->\n<p>new</p>\n<!-- /table -->\n\nAfter\n');
  });
  it('fail on a page that has no place for one', () => {
    expect(() => withParts(page, new Map([['sales', '<p></p>']]))).toThrow('has no place for sales');
  });
});
