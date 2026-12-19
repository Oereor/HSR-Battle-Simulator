# Repository guidance

## Upstream configuration first

For mechanism research and behavior changes, begin with the locked source data in `TurnBasedGameData`. Trace the relevant Ability, Modifier, Callback, Predicate, dynamic values, task templates, and cross-file references before choosing a runtime model.

Combine configuration evidence with existing engine investigations, runtime behavior, maintained observations, and skill text. Record the exact repository revision, source path, and JSON pointer or line range for evidence. Keep observed facts separate from derived interpretations and inferred runtime behavior.

State uncertainty explicitly when a task cannot be decoded, a field has multiple plausible meanings, or runtime behavior cannot be established from static data. Ask the maintainer when an unresolved mechanism materially affects the implementation, and propose the smallest experiment that distinguishes the candidate explanations. Continue work that does not depend on the answer.

Use an abstraction that preserves logically meaningful events, conditions, ordering, and observable state. Avoid reducing a mechanism to names or final action order when its causal or lifecycle behavior matters.

## Acceptance and preserved evidence

Correct current rules take precedence over agreement with prior implementations. Preserve raw observations, Replay inputs, witnesses, and rule identities. Record revised interpretations when stronger evidence supersedes a historical conclusion. Keep confirmed generic defects covered by robust automated regressions.

Routine CI requires code quality, architecture, core engine contracts, legal inputs and invariants, all six scenes, current-version determinism, core UI and CLI interactions, Replay, assets, and builds. Run targeted mechanic checks according to the change. Full historical routes, large witness searches, migration digests, and legacy Replay prefixes belong to manual research.

Identical rules, seed, and legal inputs must reproduce the same result. Rule changes can invalidate old routes, so preserve historical Replay identities and use the matching version for strict playback. Never loosen engine legality to replay an obsolete route.
