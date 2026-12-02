/** Joins the class names that are set: classNames('a', undefined, 'b') → "a b". */
export function classNames(...names: (string | false | null | undefined)[]) {
  return names.filter(Boolean).join(' ');
}
