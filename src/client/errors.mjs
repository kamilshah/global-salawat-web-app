/** The device could not store or read what it holds. The screen must say "not saved" and show no count. */
export class NotSavedError extends Error {
  constructor(options) {
    super('not saved', options);
  }
}
