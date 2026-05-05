/**
 * Sanitize a string to prevent XSS when stored/displayed.
 * Strips HTML tags and trims whitespace.
 */
export function sanitizeText(input: string): string {
  return input
    .replace(/<[^>]*>/g, '')
    .trim();
}

/**
 * Sanitize all string values in an object (shallow).
 * Useful for sanitizing form data before submission.
 */
export function sanitizeForm<T extends Record<string, unknown>>(form: T): T {
  const result = { ...form };
  for (const key in result) {
    if (typeof result[key] === 'string') {
      (result as Record<string, unknown>)[key] = sanitizeText(result[key] as string);
    }
  }
  return result;
}
