import { expect, test } from "bun:test";
import { attr, EMPTY, escapeHtml, flag, html, Markup, raw } from "./h";

test("escapes exactly & < > and double quote", () => {
  expect(escapeHtml(`a & <b> "c" 'd' é 😀 \u00a0`)).toBe(`a &amp; &lt;b&gt; &quot;c&quot; 'd' é 😀 \u00a0`);
  expect(escapeHtml("&amp;")).toBe("&amp;amp;");
});

test("interpolated strings are escaped and markup is not", () => {
  const inner = html`<i>${"<x>"}</i>`;
  expect(inner).toBeInstanceOf(Markup);
  expect(`${html`<p title="${'"'}">${inner}${raw("<br>")}</p>`}`)
    .toBe('<p title="&quot;"><i>&lt;x&gt;</i><br></p>');
});

test("empty values render nothing, numbers and nested lists render in order", () => {
  expect(html`<p>${null}${undefined}${false}${EMPTY}${[]}</p>`.value).toBe("<p></p>");
  expect(html`<p>${0}${["a", [html`<b></b>`, "<"]]}</p>`.value).toBe("<p>0a<b></b>&lt;</p>");
});

test("line breaks and their indentation are removed from templates, not from values", () => {
  const out = html`
    <ul>
      <li>${"a\n  b"}</li>
    </ul>
  `;
  expect(out.value).toBe("<ul><li>a\n  b</li></ul>");
  expect(html`a  b ${1} c`.value).toBe("a  b 1 c");
});

test("attr and flag", () => {
  expect(attr("href", 'a"&').value).toBe(' href="a&quot;&amp;"');
  expect(attr("width", 0).value).toBe(' width="0"');
  expect(attr("alt", "").value).toBe(' alt=""');
  expect(attr("rel", null).value).toBe("");
  expect(attr("rel", undefined).value).toBe("");
  expect(flag("required", true).value).toBe(" required");
  expect(flag("required", false).value).toBe("");
});
