/** A stored context (JSON text) as an object; an unreadable one is empty. */
export const parseContext = (raw: string | null | undefined): Record<string, unknown> => { try { const v = raw ? JSON.parse(raw) : {}; return v && typeof v === 'object' ? v as Record<string, unknown> : {}; } catch { return {}; } };
