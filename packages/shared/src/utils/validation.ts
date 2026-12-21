import { VALIDATION } from "../constants";

export class ValidationUtils {
  static isValidEmail(email: string): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }

  static isValidUsername(username: string): boolean {
    return (
      username.length >= VALIDATION.USERNAME.MIN_LENGTH &&
      username.length <= VALIDATION.USERNAME.MAX_LENGTH &&
      VALIDATION.USERNAME.PATTERN.test(username)
    );
  }

  static isValidPassword(password: string): boolean {
    return (
      password.length >= VALIDATION.PASSWORD.MIN_LENGTH &&
      password.length <= VALIDATION.PASSWORD.MAX_LENGTH
    );
  }

  static isValidDisplayName(displayName: string): boolean {
    return (
      displayName.length >= VALIDATION.DISPLAY_NAME.MIN_LENGTH &&
      displayName.length <= VALIDATION.DISPLAY_NAME.MAX_LENGTH
    );
  }

  static sanitizeInput(input: string): string {
    return input.trim().replace(/[<>]/g, "");
  }

  static isValidUUID(id: string): boolean {
    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    return uuidRegex.test(id);
  }
}
