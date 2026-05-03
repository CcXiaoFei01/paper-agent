const DATABASE_UNSAFE_CONTROL_CHARS = /[\u0001-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

export function stripNullBytes(value: string | null | undefined) {
  if (typeof value !== "string") {
    return null;
  }

  return value.replace(/\u0000/g, "");
}

export function sanitizeErrorMessage(value: string | null | undefined, maxLength = 2000) {
  const withoutNullBytes = stripNullBytes(value);

  if (!withoutNullBytes) {
    return null;
  }

  const normalized = withoutNullBytes
    .replace(DATABASE_UNSAFE_CONTROL_CHARS, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!normalized) {
    return null;
  }

  if (normalized.length <= maxLength) {
    return normalized;
  }

  return `${normalized.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`;
}
