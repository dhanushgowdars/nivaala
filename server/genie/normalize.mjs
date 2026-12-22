// Converts quoted values only when the published schema asks for that type.
// Never infer missing constraints or convert IDs. Validate business rules separately.
const parse = text => { try { return JSON.parse(text); } catch { return undefined; } };

function convert(raw, field) {
  let value = raw;
  switch (field?.type) {
    case 'boolean':
      if (raw === 'true' || raw === 'false') value = raw === 'true';
      if (typeof value !== 'boolean') return;
      break;
    case 'integer':
    case 'number': {
      const text = field.type === 'integer' ? /^(0|[1-9][0-9]*)$/ : /^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$/;
      if (typeof raw === 'string' && text.test(raw)) value = Number(raw);
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > Number.MAX_SAFE_INTEGER) return;
      if (field.type === 'integer' && !Number.isSafeInteger(value)) return;
      if (value < field.minimum || value > field.maximum || value <= field.exclusiveMinimum) return;
      break;
    }
    case 'string':
      if (typeof raw !== 'string' || !raw.trim()) return;
      if (field.pattern && !new RegExp(field.pattern).test(raw)) return;
      break;
    case 'array': {
      if (typeof raw === 'string') {
        const text = raw.trim();
        // A bracketed string must be valid JSON. Otherwise accept a plain comma list, checked member by member.
        value = text.startsWith('[') ? parse(text) : text ? text.split(',').map(s => s.trim()) : undefined;
      }
      if (!Array.isArray(value) || value.length > (field.maxItems ?? 100)) return;
      const members = value.map(item => convert(item, field.items));
      if (members.some(item => !item)) return;
      return { value: members.map(item => item.value), changed: value !== raw || members.some(item => item.changed) };
    }
    case 'object': {
      if (typeof raw === 'string') value = parse(raw);
      const nested = normalizeArgs(value, field);
      return nested && { value: nested.args, changed: value !== raw || nested.converted.length > 0 };
    }
    default:
      return;
  }
  if (field.enum && !field.enum.includes(value)) return;
  return { value, changed: value !== raw };
}

export function normalizeArgs(input, schema) {
  const properties = schema?.properties ?? {};
  const required = schema?.required ?? [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  if (required.some(key => !Object.hasOwn(input, key))) return null;

  const args = {};
  const converted = [];
  for (const [key, raw] of Object.entries(input)) {
    if (!Object.hasOwn(properties, key)) return null;
    const result = convert(raw, properties[key]);
    if (!result) return null;
    if (result.changed) converted.push(key);
    args[key] = result.value;
  }
  return {args, converted};
}
