# Profile audit matrix

| Profile or mechanism | Existing expression | Scheduling concern | Audit result |
| --- | --- | --- | --- |
| Silver Wolf LV.999 | `src/battle/profiles/allies/silver-wolf-lv999.ts`, grouped attacks use `completion: 'action'`, then a later `chainEnd` | Attack identity persists over grouped hits, boxes, and continuation choices | Covered by shared deferred-attack guard. Keep grouped attack ID and defeat batching intact. |
| Archer | `src/battle/profiles/allies/archer.ts`, each manual shot uses an independent skill-use attack followed by a continuation choice with `ultimateWindow: 'interrupt'` | Preserve legal insertion between distinct shots | Not a continuous attack. Existing insertion boundary remains open. Focused regression required. |
| Castorice | `src/battle/profiles/allies/castorice.ts`, deferred Breath phases and explicit completion values | Settle shared attack records and defeats at actual completion or interruption | Existing tests cover continuous phase settlement, no premature `attackEnded`, and cleanup. Add/retain suite validation. |
| Break turbulence | `src/battle/profiles/break-turbulence.ts`, separate staged attacks share completion until final `chainEnd` | Intermediate AttackFrames may not end the logical sequence | Generic guard only covers frames carrying deferred attack state. Existing staged sequence remains boundary-driven and requires its exclusive request frame. |
| Acheron | `src/battle/profiles/allies/acheron.ts`, deferred defeats across Ultimate attacks and `chainEnd` finale | Preserve callbacks, defeat batching, and final attack identity | Existing wave and damage tests remain regression gates. |
| Cyrene and Demiurge | `src/battle/profiles/allies/cyrene.ts`, Story and extra-turn requests use chain priority | Distinguish generation, qualification, and start | Current Profile generates extra turn in Ultimate plan and Story request in `skillEnded` callback. This does not reproduce Tribbie, whose Profile is absent. |
| Tribbie | No Profile in `src/battle/profiles/allies.ts` | Cannot compare generated request timing or queue UI in local Runtime | Upstream configuration documented. Maintainer confirmed no Profile should be added in this audit. OBS-AS-002's exact callback/render timing remains unverified. |
| Mortenax continuous breath | `src/battle/profiles/allies/mortenax-blade.ts` uses a selectable continue/end flow | Ultimate reservation allowed while unrelated action start remains protected | Covered by generic guard behavior. Preserve input acceptance and action identity. |
| Extra turns and compounds | `hyacine.ts`, `Step.kind='compound'`, and request `exclusive` frames | Parent action restoration and natural-turn clock | Existing scheduler, Hyacine, and composition suites remain regression gates. |
| Hearse and Nikadory | Alternating actionFollower | Same AV and adjustment batch | AS-006 order confirmed by the maintainer. D frame 12990 remains historical evidence. |
| Hearse and conquest units | Phase owner `phaseDepleted` and dependent `entityDeparted` | Release on depletion and remove linked modifiers before the next input | AS-007. Forced self-destruction rewards beyond the observed cleanup remain a research question. |

This matrix audits current abstractions and regression exposure. It does not claim every named game ability is fully modeled.

## Zero-AG initialization and post-spawn adjustment scan

| Classification | Location | Evidence and disposition |
| --- | --- | --- |
| Supported explicit zero-ratio spawn | `src/battle/profiles/allies/evernight.ts:69` | Evernight's Longnight is spawned with ratio 0. Upstream `Avatar_Evernight_00_Ability.json` provides fixed `DV_Delay=-1` and a template forwarding unresolved dynamic `Init_Delay`; a servant BattleCry separately uses `SetActionDelay(0)`. These operations have not been proven equivalent to Castorice's ordered post-create `ModifyActionDelay(-1)`, so leave as modeled pending fuller dynamic-template/runtime evidence. |
| Confirmed lost post-create adjustment, fixed | Former `src/battle/profiles/allies/castorice.ts` summon used `initialAgRatio: 0` | Upstream Castorice creates the servant and then applies `ModifyActionDelay(-1)` in the same OnStart chain. Replaced collapsed zero seed with ordinary spawn and generic `advanceBatch` ratio 1. Timeline adjustment event and ordering regressions cover the distinction. |
| Other zero initialization | `rg 'initialAgRatio|kind: \'spawn\'.*ratio' src/battle` | No other explicit zero-valued `initialAgRatio` or spawn ratio was found. Other profile/data seeds are positive fractional or full AG and are not treated as this defect. |
