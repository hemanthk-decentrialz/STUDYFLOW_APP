export function validAccountPassword(password: string): boolean {
  return [...password].length >= 12 && [...password].length <= 1024 && /[a-z]/.test(password)
    && /[A-Z]/.test(password) && /[0-9]/.test(password) && /[\x21-\x2F\x3A-\x40\x5B-\x60\x7B-\x7E]/.test(password);
}
