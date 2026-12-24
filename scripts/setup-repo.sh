#!/usr/bin/env bash
# One-off setup for a repository made from this template: labels, the tracker issue and branch protection.
# Usage: ./scripts/setup-repo.sh OWNER/REPO   (needs the gh CLI, signed in with admin access)
# Branch protection on a private repository needs a paid GitHub plan; the script says if it is refused.
set -euo pipefail
repo="${1:?Usage: $0 OWNER/REPO}"

label() { gh label create "$1" --repo "$repo" --color "$2" --description "$3" --force; }
label Proposed fd5162 'Awaiting an Owner decision'
label Story 4bf00e 'User story'
label ready 0e8a16 'Accepted by the Owner (Owner only)'
label in-progress 5319e7 'A Builder is working on it'
label priority b60205 'Take first among ready issues (Owner only)'

gh issue create --repo "$repo" --title 'Master tracker: decisions and owner actions' \
  --body 'Index of decisions and owner actions, one line per entry, linking to the record. Keep this issue open.'

gh api -X POST "repos/$repo/rulesets" --input "$(dirname "$0")/../.github/rulesets/main.json" >/dev/null \
  || echo 'Branch protection was not applied (see the message above).' >&2
