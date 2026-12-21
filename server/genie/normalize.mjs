// Only the flat scalar schemas used by the starter probes are supported.
// Never infer missing constraints or convert IDs. Validate business rules separately.
export function normalizeArgs(input, schema) {
  const properties = schema?.properties ?? {};
  const required = schema?.required ?? [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  if (required.some(key => !Object.hasOwn(input, key))) return null;

  const args = {};
  const converted = [];
  for (const [key, raw] of Object.entries(input)) {
    if (!Object.hasOwn(properties, key)) return null;
    const field = properties[key];
    let value = raw;
    switch (field.type) {
      case 'boolean':
        if (raw === 'true' || raw === 'false') value = raw === 'true';
        if (typeof value !== 'boolean') return null;
        break;
      case 'integer':
        if (typeof raw === 'string' && /^(0|[1-9][0-9]*)$/.test(raw)) value = Number(raw);
        if (!Number.isSafeInteger(value) || value < 0) return null;
        if (value < field.minimum || value > field.maximum) return null;
        break;
      case 'string':
        if (typeof raw !== 'string' || !raw.trim()) return null;
        break;
      default:
        return null;
    }
    if (field.enum && !field.enum.includes(value)) return null;
    if (value !== raw) converted.push(key);
    args[key] = value;
  }
  return {args, converted};
}
