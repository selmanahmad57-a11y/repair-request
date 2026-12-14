/** Adresse e-mail comparable : espaces retirés, minuscules. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
