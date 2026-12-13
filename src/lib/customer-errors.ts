/** Only use for messages written by AutoDrive and safe to display. */
export class CustomerError extends Error {}

export class ServiceError extends Error {
  constructor(readonly status: number) {
    super("Service request failed");
  }
}

const authMessages = new Map([
  ["auth/email-already-in-use", "Email already registered. Sign in."],
  ["auth/invalid-credential", "Incorrect email or password."],
  ["auth/wrong-password", "Incorrect email or password."],
  ["auth/user-not-found", "Incorrect email or password."],
  ["auth/invalid-email", "Enter a valid email address."],
  ["auth/weak-password", "Use 8+ characters, a number, and a symbol."],
  ["auth/expired-action-code", "Request a new email link."],
  ["auth/invalid-action-code", "Request a new email link."],
  ["auth/popup-blocked", "Allow pop-ups and try again."],
  ["auth/account-exists-with-different-credential", "Use your usual sign-in method."],
  ["auth/too-many-requests", "Wait a moment and try again."],
  ["auth/user-token-expired", "Sign in again to continue."],
  ["auth/invalid-user-token", "Sign in again to continue."],
  ["unauthenticated", "Sign in again to continue."],
  ["permission-denied", "You don’t have access to this."],
]);

export function errorMessage(error: unknown, fallback = "Please try again later."): string {
  if (error instanceof CustomerError) return error.message;

  const code = (error as { code?: unknown } | null)?.code;
  const known = typeof code === "string" ? authMessages.get(code) : undefined;
  if (known) return known;

  if (error instanceof ServiceError) {
    if (error.status === 401) return "Sign in again to continue.";
    if (error.status === 403) return "You don’t have access to this.";
    if (error.status === 429) return "Wait a moment and try again.";
  }

  // Firebase's network-request-failed also occurs when a request is blocked
  // while the browser is online. Only show offline copy with the browser signal.
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return "You’re offline. Reconnect and try again.";
  }
  return fallback;
}

export async function readServiceResponse<T>(response: Response): Promise<T> {
  if (!response.ok) throw new ServiceError(response.status);
  if (response.status === 204) return undefined as T;
  return response.json();
}
