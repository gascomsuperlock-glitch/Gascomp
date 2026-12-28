// Page facts extracted from untrusted HTML text.

import { type DefaultTreeAdapterTypes, parse } from "parse5";

type Node = DefaultTreeAdapterTypes.Node;
type Element = DefaultTreeAdapterTypes.Element;

const MAX_TEXT = 300;
const MAX_NAV = 200;

/** A link found inside the site navigation. */
export type NavLink = { text: string; href: string };

/** Facts the ledger and the parity check read from a page. */
export type PageFacts = {
  title: string | null;
  canonical: string | null;
  lang: string | null;
  robots: string | null;
  h1: string[];
  h2Count: number;
  navLinks: NavLink[];
  formCount: number;
  imageCount: number;
};

const childrenOf = (node: Node): Node[] => [
  ...("content" in node ? [node.content] : []),
  ...("childNodes" in node ? node.childNodes : []),
];

/** Elements below and including `root` in document order, and whether each is inside a `<header>`. */
function* elements(root: Node): Generator<[element: Element, inHeader: boolean]> {
  const stack: [Node, boolean][] = [[root, false]];
  for (let next = stack.pop(); next; next = stack.pop()) {
    const [node, inHeader] = next;
    let inside = inHeader;
    if ("tagName" in node) {
      yield [node, inHeader];
      inside ||= node.tagName === "header";
    }
    const children = childrenOf(node);
    for (let i = children.length - 1; i >= 0; i--) stack.push([children[i]!, inside]);
  }
}

/** Collapsed, trimmed and truncated text of an element, without script and style content. */
function textOf(element: Element): string {
  let out = "";
  const stack: Node[] = [element];
  for (let node = stack.pop(); node; node = stack.pop()) {
    if (node.nodeName === "#text" && "value" in node) out += node.value;
    else if (node.nodeName !== "script" && node.nodeName !== "style") stack.push(...childrenOf(node).reverse());
  }
  // A cut through a surrogate pair drops the lone half.
  return out.replace(/\s+/g, " ").trim().slice(0, MAX_TEXT).replace(/[\ud800-\udbff]$/, "");
}

const attribute = (element: Element, name: string): string | null =>
  element.attrs.find((item) => item.name === name && !item.prefix)?.value ?? null;

/** Page facts from HTML text; `null` for empty input. */
export function pageFacts(html: string): PageFacts | null {
  if (!html) return null;
  const facts: PageFacts = {
    title: null, canonical: null, lang: null, robots: null,
    h1: [], h2Count: 0, navLinks: [], formCount: 0, imageCount: 0,
  };
  let root: Element | null = null;
  let headerNav: Element | null = null;
  let anyNav: Element | null = null;
  for (const [element, inHeader] of elements(parse(html.replace(/^\ufeff/, "")))) {
    switch (element.tagName) {
      case "html":
        if (!root) {
          root = element;
          facts.lang = attribute(element, "lang");
        }
        break;
      case "title":
        facts.title ??= textOf(element);
        break;
      case "link":
        if ((attribute(element, "rel") ?? "").toLowerCase().split(/\s+/).includes("canonical"))
          facts.canonical ??= attribute(element, "href");
        break;
      case "meta":
        if ((attribute(element, "name") ?? "").toLowerCase() === "robots")
          facts.robots ??= attribute(element, "content");
        break;
      case "h1":
        facts.h1.push(textOf(element));
        break;
      case "h2":
        facts.h2Count++;
        break;
      case "form":
        facts.formCount++;
        break;
      case "img":
        facts.imageCount++;
        break;
      case "nav":
        anyNav ??= element;
        if (inHeader) headerNav ??= element;
        break;
    }
  }
  const nav = headerNav ?? anyNav;
  if (nav) {
    for (const [element] of elements(nav)) {
      if (facts.navLinks.length >= MAX_NAV) break;
      if (element.tagName === "a")
        facts.navLinks.push({ text: textOf(element), href: attribute(element, "href") ?? "" });
    }
  }
  return facts;
}
