// The answers a submission can be refused with. OP_* names are on the ADR-002 interface sheet.
// Proposed, sheet bump pending: VALIDATION_FAILED, UNAUTHENTICATED, STORAGE_TRANSIENT, INTERNAL, and every status except 409, 401 and 500.
export const ERRORS = Object.freeze({
  VALIDATION_FAILED: { status: 400, retryable: false, message: 'The submission is not valid.' },
  UNAUTHENTICATED: { status: 401, retryable: false, message: 'Sign in to submit.' },
  OP_CONFLICT: { status: 409, retryable: false, message: 'This submission was already sent with different details.' },
  OP_TOO_OLD: { status: 422, retryable: false, message: 'This submission is too old to accept.' },
  OP_INVALID_TIME: { status: 422, retryable: false, message: 'The times in this submission do not agree.' },
  INTERNAL: { status: 500, retryable: false, message: 'Something went wrong. Nothing was saved.' },
  STORAGE_TRANSIENT: { status: 503, retryable: true, message: 'Nothing was saved. Try again.' },
});

export class SubmissionError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}
