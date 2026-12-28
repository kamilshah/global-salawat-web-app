// The answers a submission can be refused with. OP_* names are on the ADR-002 interface sheet.
// Proposed, sheet bump pending: VALIDATION_FAILED, UNAUTHENTICATED, STORAGE_TRANSIENT, INTERNAL, and every status except 409, 401 and 500.
export const ERRORS = Object.freeze({
  VALIDATION_FAILED: { status: 400, retryable: false, message: 'The submission is not valid.' },
  UNAUTHENTICATED: { status: 401, retryable: false, message: 'Sign in to submit.' },
  OP_CONFLICT: { status: 409, retryable: false, message: 'This submission was already sent with different details.' },
  OP_TOO_OLD: { status: 422, retryable: false, message: 'This submission is too old to accept.' },
  OP_INVALID_TIME: { status: 422, retryable: false, message: 'The times in this submission do not agree.' },
  // Retryable, so a client never drops a count because of a server fault. Sending the same op again cannot count it twice while its key is live.
  INTERNAL: { status: 500, retryable: true, message: 'Something went wrong. Please try again.' },
  STORAGE_TRANSIENT: { status: 503, retryable: true, message: 'The service is busy. Please try again.' },
});

export class SubmissionError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}
