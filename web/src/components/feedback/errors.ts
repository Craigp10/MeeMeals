import { ApiError } from "../../api/client";

// What a user sees for a failed call. ApiError messages are written to be shown;
// anything else (a bug, a thrown string) becomes a generic line so internals
// never reach the screen.
export const errorMessage = (err: unknown): string =>
  err instanceof ApiError ? err.message : "Something went wrong. Please try again.";
