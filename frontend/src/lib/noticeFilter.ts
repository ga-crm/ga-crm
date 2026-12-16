/** A notice id from the URL, which is untrusted (CLAUDE.md rule 11): a UUID or nothing. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Decided 16/12/2026 (owner): `?notice=` lists the leads or clients one of the reader's notices is about. */
export const readNotice = (value: string): string => (UUID.test(value) ? value : '')
