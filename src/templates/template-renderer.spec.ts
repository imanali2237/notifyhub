import {
  assertValidTemplate,
  MAX_LOOP_ITERATIONS,
  MAX_RENDERED_LENGTH,
  renderTemplates,
} from './template-renderer.js';

describe('renderTemplates', () => {
  const fields = { subject: 'plain', html: 'html' } as const;

  it('fills placeholders, including nested ones', () => {
    const out = renderTemplates(
      { subject: 'Order {{orderId}}', html: '<p>Hi {{subscriber.name}}</p>' },
      fields,
      { orderId: 'A42', subscriber: { name: 'Sara' } },
    );
    expect(out).toEqual({ subject: 'Order A42', html: '<p>Hi Sara</p>' });
  });

  it('escapes values in html fields but not in plain fields', () => {
    const out = renderTemplates(
      { subject: 'From {{name}}', html: '<p>{{name}}</p>' },
      fields,
      { name: '<b>Tom & Jerry</b>' },
    );
    expect(out.subject).toBe('From <b>Tom & Jerry</b>');
    expect(out.html).toBe('<p>&lt;b&gt;Tom &amp; Jerry&lt;/b&gt;</p>');
  });

  it('still supports {{#each}} over arrays and objects', () => {
    const out = renderTemplates(
      {
        subject:
          '{{#each items}}{{this}},{{/each}}|{{#each obj}}{{@key}}={{this}};{{/each}}',
      },
      fields,
      { items: ['a', 'b'], obj: { x: 1, y: 2 } },
    );
    expect(out.subject).toBe('a,b,|x=1;y=2;');
  });

  it('refuses templates that loop too much (e.g. nested {{#each}})', () => {
    const items = Array.from({ length: 200 }, (_, i) => i);
    const nested = '{{#each items}}{{#each ../items}}x{{/each}}{{/each}}';
    expect(() =>
      renderTemplates({ subject: nested }, fields, { items }),
    ).toThrow(/loops more than/);
    // The budget is per render: one loop below the limit is fine, every time.
    const once = Array.from({ length: MAX_LOOP_ITERATIONS }, () => 'x');
    for (let i = 0; i < 2; i++) {
      expect(
        renderTemplates(
          { subject: '{{#each once}}{{this}}{{/each}}' },
          fields,
          {
            once,
          },
        ).subject,
      ).toHaveLength(MAX_LOOP_ITERATIONS);
    }
  });

  it('refuses output that grows past the limit by repeating a value', () => {
    const big = 'x'.repeat(50_000);
    const template = '{{v}}'.repeat(MAX_RENDERED_LENGTH / 50_000 + 1);
    expect(() =>
      renderTemplates({ subject: template }, fields, { v: big }),
    ).toThrow(/longer than/);
  });

  it('reuses compiled templates safely: new data, and html vs plain kept apart', () => {
    const content = { subject: 'Hi {{name}}', html: 'Hi {{name}}' };
    const sara = renderTemplates(content, fields, { name: '<Sara>' });
    const tom = renderTemplates(content, fields, { name: '<Tom>' });
    expect(sara).toEqual({ subject: 'Hi <Sara>', html: 'Hi &lt;Sara&gt;' });
    expect(tom).toEqual({ subject: 'Hi <Tom>', html: 'Hi &lt;Tom&gt;' });
  });

  it('renders missing values as empty and skips absent fields', () => {
    expect(renderTemplates({ subject: 'Hi {{nope}}!' }, fields, {})).toEqual({
      subject: 'Hi !',
    });
  });
});

describe('assertValidTemplate', () => {
  it('throws on syntax errors only', () => {
    expect(() => assertValidTemplate('Hi {{name')).toThrow();
    expect(() => assertValidTemplate('Hi {{name}}')).not.toThrow();
  });
});
