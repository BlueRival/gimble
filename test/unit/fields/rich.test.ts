import { describe, expect, it } from 'vitest';
import { ConnectorField } from '../../../src/contract/connector.js';
import { richToText, textToRich } from '../../../src/fields/rich.js';
import { CustomFields, CustomFieldWrite } from '../../../src/model/fields.js';
import { definition } from '../../samples/fields.js';

const field = (key: string, rest: object = {}) =>
  ConnectorField.parse({ ...definition({ key, type: 'textarea' }), ...rest });
const definitions = [field('story', { html: true }), field('remark')];
const area = (value: string) => ({ type: 'textarea', value }) as const;

describe('richToText', () => {
  it('gives the text of a field kept as HTML, and leaves every other field as it is', () => {
    const fields = { story: area('<p>a &lt; b</p><p>c</p>'), remark: area('1 &lt; 2 <b>') };
    expect(richToText(CustomFields.parse(fields), definitions)).toEqual({
      story: area('a < b\nc'),
      remark: area('1 &lt; 2 <b>'),
    });
  });

  it('gives no value for HTML that shows no text', () => {
    expect(richToText(CustomFields.parse({ story: area('<p><br></p>') }), definitions)).toEqual({});
  });
});

describe('textToRich', () => {
  it('sends HTML that shows the same text, and leaves a clear and every other field as they are', () => {
    const send = (changes: object) => textToRich(CustomFieldWrite.parse(changes), definitions);
    expect(send({ story: area('a < b\nc'), remark: area('a < b') })).toEqual({
      story: area('a &lt; b<br>c'),
      remark: area('a < b'),
    });
    expect(send({ story: { type: 'clear' } })).toEqual({ story: { type: 'clear' } });
  });
});

it('refuses the mark on a field that is no long text', () => {
  expect(ConnectorField.safeParse({ ...definition(), html: true }).success).toBe(false);
});
