# Repository guidance

## Upstream configuration first

For mechanism research and behavior changes, begin with the locked source data in `TurnBasedGameData`. Trace the relevant Ability, Modifier, Callback, Predicate, dynamic values, task templates, and cross-file references before choosing a runtime model.

Combine configuration evidence with existing engine investigations, runtime behavior, maintained observations, and skill text. Record the exact repository revision, source path, and JSON pointer or line range for evidence. Keep observed facts separate from derived interpretations and inferred runtime behavior.

State uncertainty explicitly when a task cannot be decoded, a field has multiple plausible meanings, or runtime behavior cannot be established from static data. Ask the maintainer when an unresolved mechanism materially affects the implementation, and propose the smallest experiment that distinguishes the candidate explanations. Continue work that does not depend on the answer.

Use an abstraction that preserves logically meaningful events, conditions, ordering, and observable state. Avoid reducing a mechanism to names or final action order when its causal or lifecycle behavior matters.
