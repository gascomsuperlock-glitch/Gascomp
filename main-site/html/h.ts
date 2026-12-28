// Minimal HTML templating. `html` escapes every interpolated string; only `Markup` values are
// inserted as they are. A line break in a template, together with the indentation after it, is
// removed, so multi-line templates never add whitespace between elements.

export class Markup {
  constructor(readonly value: string) {}
  toString(): string {
    return this.value;
  }
}

export type Renderable = Markup | string | number | null | undefined | false | readonly Renderable[];

/** Escape for text and double-quoted attributes: exactly & < > and ". */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/g, (c) =>
    c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : "&quot;");
}

function render(value: Renderable): string {
  if (value === null || value === undefined || value === false) return "";
  if (value instanceof Markup) return value.value;
  if (typeof value === "string") return escapeHtml(value);
  if (typeof value === "number") return String(value);
  return value.map(render).join("");
}

export function html(parts: TemplateStringsArray, ...values: Renderable[]): Markup {
  let out = "";
  parts.forEach((part, i) => {
    out += part.replace(/\n[ \t]*/g, "");
    if (i < values.length) out += render(values[i]);
  });
  return new Markup(out);
}

/** ` name="value"`, or nothing when the value is null or undefined. */
export function attr(name: string, value: string | number | null | undefined): Markup {
  return new Markup(value === null || value === undefined ? "" : ` ${name}="${escapeHtml(String(value))}"`);
}

/** A bare boolean attribute such as ` required`, or nothing. */
export const flag = (name: string, on: boolean): Markup => new Markup(on ? ` ${name}` : "");

/** Insert trusted, already escaped markup. */
export const raw = (value: string): Markup => new Markup(value);

export const EMPTY = new Markup("");
