// Writes the table of what each CRM supports from what the connectors declare, so the page can never say more or less
// than the code does. Pure: the caller loads the connectors and the page.
//
// A function is supported in part when some other CRM does more with it. What no CRM can do is a limit of the unified
// model, not of one connector, so it does not count.

const objects = [
  ['company', 'Companies', 'companies'],
  ['contact', 'Contacts', 'contacts'],
  ['lead', 'Leads', 'leads'],
  ['deal', 'Deals', 'deals'],
  ['pipeline', 'Pipelines', 'pipelines'],
  ['task', 'Tasks', 'tasks'],
  ['call', 'Calls', 'calls'],
  ['meeting', 'Meetings', 'meetings'],
  ['note', 'Notes', 'notes'],
  ['email', 'Emails', 'emails'],
  ['user', 'Users', 'users'],
];

const functions = [
  ['list', ['list', 'all']],
  ['get', ['get']],
  ['search', ['search']],
  ['create', ['create']],
  ['update', ['update']],
  ['delete', ['delete']],
  ['list_deleted', ['listDeleted']],
  ['convert', ['convert']],
  ['changes', ['server.watch']],
];

const code = (name) => `<code>${name}</code>`;
const listed = (words) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);
const codes = (names) => listed(names.map(code));
const verb = (names, one, many) => (names.length === 1 ? one : many);

const has = (crm, type, operation) =>
  operation === 'changes'
    ? crm.changes?.[type] !== undefined
    : crm.objects[type]?.operations.includes(operation) === true;

/** The values that at least one CRM has for an object, in the order they first appear. */
const anywhere = (crms, type, valuesOf) => [
  ...new Set(crms.filter((crm) => crm.objects[type] !== undefined).flatMap((crm) => valuesOf(crm.objects[type], crm))),
];

const fieldsWhere = (test) => (object) =>
  Object.entries(object.fields)
    .filter(([, field]) => test(field))
    .map(([name]) => name);
const readable = fieldsWhere(({ readable: can }) => can);
const settable = fieldsWhere(({ writable }) => writable === 'always' || writable === 'create_only');
const changeable = fieldsWhere(({ writable }) => writable === 'always' || writable === 'update_only');

const reads = ['list', 'get', 'search'];
const writes = ['create', 'update'];
const linkable = ['company', 'contact', 'lead', 'deal'];

/** Which fields a CRM lacks: the names, by what another CRM can do with them and this one cannot. */
const fieldGaps = (missing) => {
  const [unread, unset, unchanged] = [readable, settable, changeable].map((valuesOf) => missing(valuesOf));
  const both = unset.filter((name) => unchanged.includes(name));
  return {
    absent: unread,
    // Without the fields that no CRM can set: for those only the reading differs.
    absentInWrites: both.some((name) => unread.includes(name)) ? unread : [],
    unset: both.filter((name) => !unread.includes(name)),
    fixed: unchanged.filter((name) => !unset.includes(name)),
    late: unset.filter((name) => !unchanged.includes(name)),
  };
};

const unsupported = (names) => `${codes(names)} ${verb(names, "isn't", "aren't")} supported.`;
const listLinks = (types) => types.map((type) => `one ${type}`);

/** What one object of a CRM lacks: the functions it touches, and the sentence that says so. */
const objectLimits = [
  ({ gaps }) => [reads, gaps.absent, unsupported],
  ({ gaps }) => [writes, gaps.absentInWrites, unsupported],
  ({ gaps }) => [writes, gaps.unset, (names) => `${codes(names)} can be read, not set.`],
  ({ gaps }) => [['update'], gaps.fixed, (names) => `${codes(names)} can't be changed after the record is made.`],
  ({ gaps }) => [['create'], gaps.late, (names) => `${codes(names)} can only be set on a record that exists.`],
  ({ object }) => [
    writes,
    object.dueKinds?.length === 1 ? object.dueKinds : [],
    ([kind]) => (kind === 'date' ? "A due date can't have a time of day." : 'A due date needs a time of day.'),
  ],
  ({ object }) => [
    writes,
    object.timePrecision === undefined ? [] : [object.timePrecision],
    ([unit]) => (unit === 'day' ? 'The start is a day, without a time.' : 'Times are full minutes, without seconds.'),
  ],
  ({ object, others }) => [
    writes,
    linkable.filter((type) => object.maxLinks?.[type] === 0 && others.some(({ maxLinks }) => maxLinks?.[type] !== 0)),
    (types) => `A ${types.join(' or a ')} can't be linked.`,
  ],
  ({ object, others }) => [
    writes,
    linkable.filter(
      (type) => object.maxLinks?.[type] === 1 && others.some(({ maxLinks }) => maxLinks?.[type] === undefined),
    ),
    (types) => `At most ${listed(listLinks(types))} can be linked.`,
  ],
  ({ object, missing }) => [
    ['search'],
    missing(({ searchFields }) => searchFields),
    (names) => `${code('search')} finds by ${codes(object.searchFields)}, not by ${codes(names)}.`,
  ],
  ({ object }) => [
    ['convert'],
    object.convertRequires ?? [],
    ([what]) =>
      what === 'deal'
        ? `${code('convert')} always makes a deal.`
        : `A deal that ${code('convert')} makes needs a ${code('closeDate')}.`,
  ],
];

/** Limits that hold for several objects in the same way, so they share one note. */
const sharedLimits = [
  ({ object, others }) => [
    [...reads, ...writes],
    !object.customFields && others.some(({ customFields }) => customFields) ? [true] : [],
    () => 'Custom fields are neither read nor written.',
  ],
  ({ object }) => [
    ['list_deleted'],
    object.deletedWindowDays === undefined ? [] : [object.deletedWindowDays],
    ([days]) => `${code('listDeleted')} goes back ${days} days.`,
  ],
  ({ missing }) => [
    ['changes'],
    missing((_, crm) => crm.changes?.[crm.type] ?? []),
    (kinds) => `${code('server.watch')} doesn't report records that are ${listed(kinds).replace(' and ', ' or ')}.`,
  ],
  ({ object }) => [
    ['expectedVersion'],
    object.optimisticConcurrency ? [] : [true],
    () => `${code('expectedVersion')} isn't supported.`,
  ],
  ({ object }) => [
    ['modifiedSince'],
    object.modifiedSince === 'none' ? [true] : [],
    () => `${code('modifiedSince')} isn't supported.`,
  ],
  ({ object }) => [
    ['modifiedSince'],
    object.modifiedSince === 'best_effort' ? [true] : [],
    () => `A list with ${code('modifiedSince')} can miss a change.`,
  ],
];

/** Two options that some CRMs do not have. Each has a row of its own, for all objects. */
const options = [
  [
    'modifiedSince',
    `${code('list')} with ${code('modifiedSince')}`,
    'list',
    ({ modifiedSince }) => modifiedSince !== 'none',
  ],
  [
    'expectedVersion',
    `${code('update')}, ${code('delete')} with ${code('expectedVersion')}`,
    'update',
    ({ optimisticConcurrency }) => optimisticConcurrency,
  ],
];
const optionTypes = (crms, crm, [, , operation, works]) =>
  objects
    .map(([type]) => type)
    .filter(
      (type) =>
        has(crm, type, operation) && crms.some((each) => has(each, type, operation) && works(each.objects[type])),
    );

const touches = (crms, crm, type, name) => {
  const option = options.find(([each]) => each === name);
  if (option === undefined) return has(crm, type, name);
  return optionTypes(crms, crm, option).some((each) => each === type) && worksAnywhere(crm, option);
};
const worksAnywhere = (crm, [, , operation, works]) =>
  objects.some(([type]) => has(crm, type, operation) && works(crm.objects[type]));

const limitsOf = (crms, crm) =>
  objects.flatMap(([type, title]) => {
    const object = crm.objects[type];
    if (object === undefined) return [];
    const typed = crms.map((each) => ({ ...each, type }));
    const missing = (valuesOf) => {
      const own = valuesOf(object, { ...crm, type });
      return anywhere(typed, type, valuesOf).filter((value) => !own.includes(value));
    };
    const others = crms.filter((each) => each !== crm).flatMap((each) => each.objects[type] ?? []);
    const about = { object, others, missing, gaps: fieldGaps(missing) };
    const found = (limit, shared) => {
      const [names, values, sentence] = limit(about);
      const touched = names.filter((name) => touches(crms, crm, type, name));
      if (values.length === 0 || touched.length === 0) return [];
      const text = sentence(values);
      return [{ type, title, touched, text, note: shared ? text : type }];
    };
    return [
      ...objectLimits.flatMap((limit) => found(limit, false)),
      ...sharedLimits.flatMap((limit) => found(limit, true)),
    ];
  });

/** The numbered notes, CRM by CRM: one for each object with limits of its own, and one for each limit objects share. */
const notesOf = (crms) => {
  const notes = crms.flatMap((crm) => {
    const found = limitsOf(crms, crm);
    const own = found.filter(({ type, note }) => note === type);
    const shared = found.filter(({ type, note }) => note !== type);
    return [...new Set([...own, ...shared].map(({ note }) => note))].map((note) => ({
      crm,
      limits: found.filter((each) => each.note === note),
    }));
  });
  return notes.map((note, place) => ({ ...note, number: place + 1 }));
};

const partly = (own) => {
  if (own.length === 0) return '<td class="gimble-yes">Yes</td>';
  const links = own.map(({ number }) => `<a href="#note-${number}">${number}</a>`).join(' ');
  return `<td class="gimble-part">Partly ${links}</td>`;
};
const no = '<td class="gimble-no">No</td>';

const cell = (notes, crm, type, operation) =>
  has(crm, type, operation)
    ? partly(
        notes.filter(
          (note) =>
            note.crm === crm && note.limits.some((each) => each.type === type && each.touched.includes(operation)),
        ),
      )
    : no;

const optionCell = (notes, crm, option) =>
  worksAnywhere(crm, option)
    ? partly(notes.filter((note) => note.crm === crm && note.limits.some(({ touched }) => touched.includes(option[0]))))
    : no;

const group = (crms, title, rows) => {
  if (rows.length === 0) return [];
  const heading = `<tr class="gimble-object"><th scope="rowgroup" colspan="${crms.length + 1}"><span>${title}</span></th></tr>`;
  return ['<tbody>', heading, ...rows, '</tbody>'];
};
/** One row: its label and a cell for each CRM. */
const row = (label, cells) => `<tr><th scope="row">${label}</th>${cells.join('')}</tr>`;

const objectRows = (crms, notes, [type, title, handle]) =>
  group(
    crms,
    `${title} ${code(`client.${handle}`)}`,
    functions
      .filter(([operation]) => crms.some((crm) => has(crm, type, operation)))
      .map(([operation, names]) =>
        row(
          names.map(code).join(', '),
          crms.map((crm) => cell(notes, crm, type, operation)),
        ),
      ),
  );

const optionRows = (crms, notes) =>
  group(
    crms,
    'Options',
    options.map((option) =>
      row(
        option[1],
        crms.map((crm) => optionCell(notes, crm, option)),
      ),
    ),
  );

const noteItem = ({ number, limits }) => {
  const titles = [...new Set(limits.map(({ title }) => title))].map((title, place) =>
    place === 0 ? title : title.toLowerCase(),
  );
  const texts = [...new Set(limits.map(({ text }) => text))];
  return `<li id="note-${number}" value="${number}"><strong>${listed(titles)}:</strong> ${texts.join(' ')}</li>`;
};

const noteList = (notes) => ['<ol class="gimble-notes">', ...notes.map(noteItem), '</ol>'].join('\n');

/**
 * The table as HTML, and under each CRM's anchor the notes that explain where it says "Partly". Each CRM has an
 * `anchor`, a `name`, its `objects` and its `changes`.
 */
export const crmTable = (crms) => {
  const notes = notesOf(crms);
  const names = crms.map(({ anchor, name }) => `<th scope="col"><a href="#${anchor}">${name}</a></th>`).join('');
  const table = [
    '<div class="gimble-support">',
    '<table>',
    `<thead><tr><th scope="col">Function</th>${names}</tr></thead>`,
    ...objects.flatMap((object) => objectRows(crms, notes, object)),
    ...optionRows(crms, notes),
    '</table>',
    '</div>',
  ].join('\n');
  const own = crms.map((crm) => [crm.anchor, notes.filter((note) => note.crm === crm)]);
  return new Map([
    ['table', table],
    ...own.filter(([, list]) => list.length > 0).map(([anchor, list]) => [anchor, noteList(list)]),
  ]);
};

/** The page with every part between its two marks, `<!-- table -->` and `<!-- /table -->` for the table. */
export const withParts = (page, parts) =>
  [...parts].reduce((text, [name, html]) => {
    const [start, end] = [`<!-- ${name} -->\n`, `<!-- /${name} -->`];
    const [from, to] = [text.indexOf(start), text.indexOf(end)];
    if (from === -1 || to < from) throw new Error(`page.md has no place for ${name}: ${start.trim()} and ${end}`);
    return `${text.slice(0, from)}${start}${html}\n${text.slice(to)}`;
  }, page);
