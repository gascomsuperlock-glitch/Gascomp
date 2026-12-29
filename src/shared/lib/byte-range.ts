// A single byte range covers browser metadata probes and seeking. Unsupported
// range units and multipart requests fall back to the complete representation.
export function byteRange(value: string | null, size: number) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(value ?? "");
  if (!match || (!match[1] && !match[2])) return null;
  const first = match[1] ? Number(match[1]) : null;
  const last = match[2] ? Number(match[2]) : null;
  if ((first !== null && !Number.isSafeInteger(first)) || (last !== null && !Number.isSafeInteger(last))) return null;
  if (!size || (first === null && last === 0) || (first !== null && first >= size)) return "unsatisfiable";
  if (first !== null && last !== null && last < first) return null;
  return {
    start: first ?? Math.max(0, size - last!),
    end: first === null || last === null ? size - 1 : Math.min(last, size - 1),
  };
}
