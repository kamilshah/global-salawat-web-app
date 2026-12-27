// [fault, scenarios that must fail when that protection is off, whether a seeded random run must also fail]
export const MUTANTS = [
  ['no-unique', ['duplicateRetryReturnsOriginalAndChangesNothing', 'simultaneousSameKeyAcceptedOnce', 'interruptedAfterCommitThenRetryIsSafe'], true],
  ['no-payload-check', ['sameKeyDifferentPayloadIsRejected'], true],
  ['no-tx', ['partialBatchFailureRollsBackEverything', 'interruptedBeforeCommitLeavesNothing', 'quotaRefusalMidBatchRollsBack'], true],
  ['app-aggregate', ['failureDuringAggregateUpdateLeavesNoDrift'], true],
  ['no-overcorrect-guard', ['correctionIsLinkedAppendOnlyAndAggregateFollows'], true],
  ['no-append-only', ['entriesCannotBeOverwrittenOrDeleted'], false],
  ['blind-reconcile', ['reconciliationDetectsInjectedDrift'], false],
  ['false-confirm', ['quotaRefusalBeforeBatchIsTypedAndLeavesNothing', 'quotaRefusalMidBatchRollsBack', 'partialBatchFailureRollsBackEverything'], true],
];
