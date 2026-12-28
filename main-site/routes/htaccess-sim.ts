// A minimal mod_rewrite interpreter, just enough to run the generated `.htaccess` the way Apache
// is documented to, so that tests can compare it with the resolver. It proves that the text
// means what the manifest says; it does not prove that LiteSpeed behaves the same.

import { pcreRegExp, percentDecode } from "./text";

export type Outcome =
  | { type: "redirect"; status: number; location: string }
  | { type: "serve"; file: string; status: number };

type Condition = { test: string; pattern: string; noCase: boolean };
type RewriteRule = { conditions: Condition[]; pattern: string; substitution: string; flags: string[] };

/** Arguments of a directive line, honouring double quotes. */
export function directiveArguments(line: string): string[] {
  return Array.from(line.matchAll(/(?:"(?:\\["\\]|[^"])*"?|[^\s"])+/g), ([token]) =>
    token.replace(/"((?:\\["\\]|[^"])*)"?/g, (_, quoted: string) => quoted.replace(/\\(["\\])/g, "$1")));
}

const flagList = (token: string | undefined): string[] => token?.replace(/^\[+|\]+$/g, "").split(",") ?? [];

function parse(text: string): RewriteRule[] {
  const rules: RewriteRule[] = [];
  let conditions: Condition[] = [];
  for (const line of text.split("\n")) {
    const [name, first = "", second = "", flags] = directiveArguments(line.trim());
    if (name === "RewriteCond") conditions.push({ test: first, pattern: second, noCase: flagList(flags).includes("NC") });
    else if (name === "RewriteRule") {
      rules.push({ conditions, pattern: first, substitution: second, flags: flagList(flags) });
      conditions = [];
    }
  }
  return rules;
}

const parsed = new Map<string, RewriteRule[]>();
const regexes = new Map<string, RegExp>();

function regex(pattern: string, noCase: boolean): RegExp {
  const key = `${noCase ? "i" : "-"}${pattern}`;
  let found = regexes.get(key);
  if (!found) regexes.set(key, found = pcreRegExp(pattern, noCase));
  return found;
}

type Variables = { env: Map<string, string>; names: Record<string, string> };

function expand(template: string, rule: string[], condition: string[], variables: Variables): string {
  return template.replace(
    /\\([\s\S])|%\{([^}]*)\}|([$%])([0-9])/g,
    (_, literal: string | undefined, name: string | undefined, sign: string, digit: string) => {
      if (literal !== undefined) return literal;
      if (name === undefined) return (sign === "$" ? rule : condition)[Number(digit)] ?? "";
      if (name.startsWith("ENV:")) return variables.env.get(name.slice(4)) ?? "";
      const value = variables.names[name];
      if (value === undefined) throw new Error(`unsupported variable ${name}`);
      return value;
    },
  );
}

const captures = (match: RegExpExecArray): string[] => Array.from(match, (group) => group ?? "");

function fileOutcome(uri: string, files: ReadonlySet<string>): Outcome {
  let file = uri.replace(/^\/+/, "");
  if (file === "" || file.endsWith("/")) file += "index.html";
  return files.has(file) ? { type: "serve", file, status: 200 } : { type: "serve", file: "404.html", status: 404 };
}

/**
 * Run one request. Apache renames environment variables with `REDIRECT_` on an internal
 * redirect; `prefixEnv = false` models a server that keeps the names.
 */
export function run(
  htaccess: string, host: string, path: string, query: string, files: ReadonlySet<string>, prefixEnv = true,
): Outcome {
  let rules = parsed.get(htaccess);
  if (!rules) parsed.set(htaccess, rules = parse(htaccess));
  let env = new Map<string, string>();
  const theRequest = `GET ${path}${query === "" ? "" : `?${query}`} HTTP/1.1`;
  let uri = percentDecode(path);
  let currentQuery = query;

  restart: for (let pass = 0; pass < 8; pass++) {
    // Conditions of this pass see the variables as they were when it started.
    const variables: Variables = {
      env: new Map(env),
      names: {
        HTTP_HOST: host.toLowerCase(), QUERY_STRING: currentQuery, REQUEST_URI: uri,
        THE_REQUEST: theRequest, DOCUMENT_ROOT: "/docroot",
      },
    };
    const relative = uri.replace(/^\/+/, "");
    for (const rule of rules) {
      const match = regex(rule.pattern, rule.flags.includes("NC")).exec(relative);
      if (!match) continue;
      const ruleCaptures = captures(match);
      let conditionCaptures: string[] = [];
      const holds = rule.conditions.every((condition) => {
        const value = expand(condition.test, ruleCaptures, conditionCaptures, variables);
        if (condition.pattern === "-f")
          return value.startsWith("/docroot/") && files.has(value.slice("/docroot/".length));
        const negated = condition.pattern.startsWith("!");
        const found = regex(negated ? condition.pattern.slice(1) : condition.pattern, condition.noCase).exec(value);
        if (found && !negated) conditionCaptures = captures(found);
        return (found !== null) !== negated;
      });
      if (!holds) continue;

      for (const flag of rule.flags) {
        const set = /^E=([^:]*):(.*)$/.exec(flag);
        if (set) env.set(set[1]!, set[2]!);
      }
      if (rule.flags.includes("G")) return { type: "serve", file: "410.html", status: 410 };
      const status = rule.flags.find((flag) => flag.startsWith("R="));
      const target = expand(rule.substitution, ruleCaptures, conditionCaptures, variables);
      if (status === "R=404") return { type: "serve", file: "404.html", status: 404 };
      if (status) {
        let location = target;
        if (!rule.flags.includes("QSD") && currentQuery !== "") {
          if (rule.flags.includes("QSA")) location = `${target}${target.includes("?") ? "&" : "?"}${currentQuery}`;
          else if (!target.includes("?")) location = `${target}?${currentQuery}`;
        }
        return { type: "redirect", status: Number(status.slice(2)), location };
      }
      if (target === "-") continue;
      uri = target;
      if (rule.flags.includes("QSD")) currentQuery = "";
      if (prefixEnv) env = new Map([...env].map(([name, value]) => [`REDIRECT_${name}`, value]));
      continue restart;
    }
    break;
  }
  return fileOutcome(uri, files);
}
