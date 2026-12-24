/** Tidies a first name as it is typed: no leading spaces, no double spaces. */
export const tidyFirstName = (value: string) => value.replace(/^\s+/, "").replace(/\s{2,}/g, " ").slice(0, 30);

/** The same rule as the database: letters in any language, with spaces, ' . - between them. */
export const validFirstName = (value: string) => /^\p{L}([\p{L} '.-]*[\p{L}.])?$/u.test(value.trim());
