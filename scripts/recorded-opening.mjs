export function recordedOpening({ techniques, entry }) {
  return {
    techniques: techniques.map(({ actor, target }) => target === undefined ? { actor } : { actor, target }),
    initiation: { kind: entry.kind === 'fieldBasic' ? 'attack' : 'technique', actor: entry.actor },
  };
}
