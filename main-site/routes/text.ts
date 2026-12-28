// Path and pattern helpers shared by the builder, the resolver and the `.htaccess` simulator.

const utf8 = new TextDecoder("utf-8", { ignoreBOM: true });

/**
 * Decode `%XX` sequences (invalid ones stay literal); bytes that are not UTF-8 become U+FFFD.
 * With `plusIsSpace` (query values), `+` also becomes a space.
 */
export function percentDecode(text: string, plusIsSpace = false): string {
  const bytes = Buffer.from(text, "utf8");
  const out: number[] = [];
  for (let i = 0; i < bytes.length; i++) {
    const byte = bytes[i]!;
    if (byte === 0x25 && i + 2 < bytes.length) {
      const pair = bytes.toString("latin1", i + 1, i + 3);
      // A sign followed by one digit counts as a pair too.
      if (/^[+0-9a-fA-F][0-9a-fA-F]$/.test(pair)) {
        out.push(Number.parseInt(pair, 16));
        i += 2;
        continue;
      }
    }
    out.push(plusIsSpace && byte === 0x2b ? 0x20 : byte);
  }
  return utf8.decode(new Uint8Array(out));
}

/**
 * Collapse repeated slashes and resolve `.` and `..` segments (clamped at the root), so that
 * `//_p/x`, `/a/../_p/x` and `/./_p/x` cannot hide from the rules. A trailing slash is kept,
 * and a trailing `.` or `..` counts as one.
 */
export function normalizePath(path: string): string {
  const stack: string[] = [];
  let directory = path.endsWith("/");
  for (const segment of path.split("/")) {
    if (segment === "") continue;
    if (segment === "." || segment === "..") {
      if (segment === "..") stack.pop();
      directory = true;
    } else {
      stack.push(segment);
      directory = path.endsWith("/");
    }
  }
  return `/${stack.join("/")}${directory && stack.length > 0 ? "/" : ""}`;
}

/** Escape regex metacharacters only, so that `-`, `#` and `~` stay readable in `.htaccess`. */
export const escapeRegex = (text: string): string => text.replace(/[\\.+*?()|[\]{}^$]/g, "\\$&");

/** Compile with the meaning PCRE gives the pattern: `.` excludes only the line feed. */
export function pcreRegExp(pattern: string, ignoreCase: boolean): RegExp {
  const source = pattern.replace(/\\.|\[(?:\\.|[^\]\\])*\]|\./gs, (token) => token === "." ? "[^\\n]" : token);
  return new RegExp(source, ignoreCase ? "iu" : "u");
}
