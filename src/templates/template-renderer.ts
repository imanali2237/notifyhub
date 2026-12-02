import Handlebars, { type HelperOptions } from 'handlebars';
import type {
  ChannelContent,
  TemplateFieldMode,
} from '../channels/channels.interfaces.js';

/** Isolated Handlebars instance: no global helpers/partials leak in. */
const hbs = Handlebars.create();

/**
 * Templates come from API callers and run in the shared worker, so a render
 * is kept small enough that one template can't stall or crash it:
 * nested {{#each}} over a big payload multiplies, and so does repeating a
 * long value. Both limits are far above any real notification.
 */
export const MAX_LOOP_ITERATIONS = 10_000; // {{#each}} items, per field
export const MAX_RENDERED_LENGTH = 1_000_000; // characters, per field

interface RenderData {
  loopBudget?: { left: number };
}

const builtinEach = hbs.helpers.each as Handlebars.HelperDelegate;
hbs.registerHelper(
  'each',
  function (this: unknown, context: unknown, options: HelperOptions) {
    const budget = (options.data as RenderData | undefined)?.loopBudget;
    if (budget && context !== null && typeof context === 'object') {
      budget.left -= Array.isArray(context)
        ? context.length
        : Object.keys(context).length;
      if (budget.left < 0) {
        throw new Error(
          `{{#each}} loops more than ${MAX_LOOP_ITERATIONS} times in total`,
        );
      }
    }
    return builtinEach.call(this, context, options) as string;
  },
);

/**
 * Throws if a template has a syntax error (e.g. "Hi {{name"). Called at trigger
 * time, so the client gets a 400 right away instead of a failed job later.
 */
export function assertValidTemplate(template: string): void {
  hbs.parse(template);
}

/**
 * Renders every template field of a channel's content. Works for any channel:
 * the channel handler says which fields exist and whether to HTML-escape them.
 * Missing values render as empty strings. Throws if a field loops or grows
 * past the limits above.
 */
export function renderTemplates(
  content: ChannelContent,
  fields: Record<string, TemplateFieldMode>,
  data: Record<string, unknown>,
): ChannelContent {
  const rendered: ChannelContent = {};
  for (const [field, mode] of Object.entries(fields)) {
    const template = content[field];
    if (template === undefined) continue;
    const output = hbs.compile(template, { noEscape: mode === 'plain' })(data, {
      data: { loopBudget: { left: MAX_LOOP_ITERATIONS } },
    });
    // A long string built from repeated values costs little until it is used,
    // so the length check comes before anything reads it.
    if (output.length > MAX_RENDERED_LENGTH) {
      throw new Error(
        `${field} is longer than ${MAX_RENDERED_LENGTH} characters once rendered`,
      );
    }
    rendered[field] = output;
  }
  return rendered;
}
