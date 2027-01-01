// The answers a submission or correction can be refused with. OP_* names, MONTH_CLOSED, LIMIT_EXCEEDED and GROUP_MEMBERSHIP_INVALID are on the ADR-002 interface sheet.
// Proposed, sheet bump pending: VALIDATION_FAILED, UNAUTHENTICATED, SIGN_UP_ENDED, NOT_FROM_THE_APP, NOT_FOUND, ACCOUNT_DELETING, ACCOUNT_DELETED, STORAGE_TRANSIENT, INTERNAL, TOO_MANY, GROUP_DAILY_LIMIT, CONSENT_MISSING, GROUP_NOT_FOUND, NOT_ALLOWED, INVITATION_ENDED, GROUP_NEEDS_OWNER, GROUP_LIMIT, PUBLIC_GROUPS_FULL, ABOUT_CHANGED, DAY_FULL, UNDO_ENDED, REPORT_LIMIT, OPERATOR_CODE, OPERATOR_LOCKED, REPORT_DEALT, MEASURE_IN_FORCE, MEASURE_TAKEN, GROUP_HIDDEN, GROUP_NOT_HIDDEN, ACCOUNT_SUSPENDED, and every status except 409, 401 and 500.
export const ERRORS = Object.freeze({
  VALIDATION_FAILED: { status: 400, retryable: false, message: 'The request is not valid.' },
  UNAUTHENTICATED: { status: 401, retryable: false, message: 'Sign in first.' },
  SIGN_UP_ENDED: { status: 401, retryable: false, message: 'This took too long, or is already done. Sign in again.' },
  NOT_FROM_THE_APP: { status: 403, retryable: false, message: 'This did not come from the app.' },
  NOT_FOUND: { status: 404, retryable: false, message: 'There is nothing like that here.' },
  OP_CONFLICT: { status: 409, retryable: false, message: 'This was already sent with different details.' },
  ACCOUNT_DELETING: { status: 409, retryable: true, message: 'This account is being deleted.' },
  ACCOUNT_DELETED: { status: 410, retryable: false, message: 'This account is deleted.' },
  MONTH_CLOSED: { status: 409, retryable: false, message: 'This month can no longer be changed.' },
  // Permanent here, although the sheet lets it be retried for caps (#96).
  LIMIT_EXCEEDED: { status: 422, retryable: false, message: 'This is more than is left.' },
  OP_TOO_OLD: { status: 422, retryable: false, message: 'This submission is too old to accept.' },
  OP_INVALID_TIME: { status: 422, retryable: false, message: 'The times in this submission do not agree.' },
  // Private groups (#134). The first means that the count is not stored: see handler.mjs. The second is also the answer about a group that the person isn't in.
  // Nothing is stored. The app keeps the count and sends it again, as for any answer that is not a refusal (#165).
  CONSENT_MISSING: { status: 403, retryable: true, message: 'Please agree in the app first. Nothing was counted.' },
  GROUP_MEMBERSHIP_INVALID: { status: 403, retryable: false, message: 'You are not in this group, so it was not counted.' },
  GROUP_DAILY_LIMIT: { status: 422, retryable: false, message: 'This is over the daily limit of the group, so it was not counted.' },
  GROUP_NOT_FOUND: { status: 404, retryable: false, message: 'There is no such group.' },
  NOT_ALLOWED: { status: 403, retryable: false, message: 'You can’t do this in this group.' },
  INVITATION_ENDED: { status: 410, retryable: false, message: 'This invitation doesn’t work.' },
  GROUP_NEEDS_OWNER: { status: 409, retryable: false, message: 'A group needs an owner. Make somebody else an owner first, or delete the group.' },
  GROUP_LIMIT: { status: 422, retryable: false, message: 'No more fit.' },
  PUBLIC_GROUPS_FULL: { status: 422, retryable: false, message: 'There are as many public groups as fit.' },
  ABOUT_CHANGED: { status: 409, retryable: false, message: 'Somebody else has changed these words.' },
  // Counting without an account (#202). The first means that it is surely not counted, and that it can be sent again later.
  DAY_FULL: { status: 429, retryable: true, message: 'The limit for today is reached, so it was not counted yet.' },
  UNDO_ENDED: { status: 410, retryable: false, message: 'This can no longer be taken back.' },
  REPORT_LIMIT: { status: 422, retryable: false, message: 'You have sent as many reports as you can today.' },
  // Refused by the database itself: an operator has taken the words or the name away (#165 part 6).
  MEASURE_IN_FORCE: { status: 403, retryable: false, message: 'This was taken away after a report, and can’t be changed now.' },
  GROUP_HIDDEN: { status: 403, retryable: false, message: 'This group is hidden after a report. You can still leave it.' },
  // Nothing is stored. Retryable, so that the app keeps a count until the account is no longer suspended (#165 part 6).
  ACCOUNT_SUSPENDED: { status: 403, retryable: true, message: 'Your account is suspended after a report. Nothing was counted or changed.' },
  // Only operators (#165 part 6) are told these.
  OPERATOR_CODE: { status: 403, retryable: false, message: 'Enter the operator code.' },
  OPERATOR_LOCKED: { status: 429, retryable: false, message: 'Too many wrong codes. Wait for the next hour.' },
  REPORT_DEALT: { status: 409, retryable: false, message: 'This report is dealt with already.' },
  GROUP_NOT_HIDDEN: { status: 409, retryable: false, message: 'Hide the group first.' },
  MEASURE_TAKEN: { status: 409, retryable: false, message: 'This is done already, with another reason.' },
  // Retryable, so a client never drops a count because of a server fault. Sending the same op again cannot count it twice while its key is live.
  INTERNAL: { status: 500, retryable: true, message: 'Something went wrong. Please try again.' },
  // Only the private test site: it is behind a code, and can be closed.
  LOCKED: { status: 401, retryable: true, message: 'Open the page again and enter the code.' },
  CLOSED: { status: 503, retryable: true, message: 'The test site is closed for now.' },
  TOO_MANY: { status: 429, retryable: true, message: 'Too many requests. Please wait a minute.' },
  STORAGE_TRANSIENT: { status: 503, retryable: true, message: 'The service is busy. Please try again.' },
});

export class SubmissionError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}
