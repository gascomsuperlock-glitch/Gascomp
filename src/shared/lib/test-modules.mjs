import { existsSync } from "node:fs";
import { registerHooks } from "node:module";

const source = new URL("../../", import.meta.url);

// Lets node --test load app modules: resolves "@/" and imports without an extension.
export function resolveAppModules() {
  return registerHooks({ resolve(specifier, context, next) {
    if (specifier === "server-only") return { url: "data:text/javascript,export {};", shortCircuit: true };
    const base = specifier.startsWith("@/") ? new URL(specifier.slice(2), source)
      : specifier.startsWith(".") && context.parentURL?.startsWith("file:") ? new URL(specifier, context.parentURL) : null;
    if (base && existsSync(new URL(`${base.href}.ts`))) return next(`${base.href}.ts`, context);
    return next(specifier, context);
  } });
}
