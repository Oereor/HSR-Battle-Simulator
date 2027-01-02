/** Topology of one enemy occurrence. A member's factory runs on its owner. */
export interface EnemyBinding {
  readonly factory: 'acheron' | 'break' | 'elation' | 'aurumaton' | 'dragonfish' | 'shell' | 'stellaronSam'
    | 'brand' | 'blackSam' | 'fallen' | 'hearse' | 'pamKing' | 'arbitrationKing' | 'member';
  /** Ordered arguments to the factory, independent of occurrence order. */
  readonly summons?: readonly number[];
  readonly markPartner?: number;
  readonly proxy?: number;
  readonly requiresSlot?: true;
  readonly occupiesFormation?: false;
  readonly natural?: false;
}

const bindings: Readonly<Record<number, EnemyBinding>> = {
  402301001: { factory: 'brand', summons: [402201001], markPartner: 402302001 },
  402302001: { factory: 'brand', markPartner: 402301001 },
  402201001: { factory: 'brand' },
  5034010: { factory: 'fallen', summons: [503201002], requiresSlot: true, natural: false },
  503201002: { factory: 'member' },

  5013010: { factory: 'break' },
  4033030: { factory: 'break', summons: [403205002] },
  403205002: { factory: 'break' },
  3024030: { factory: 'blackSam', summons: [8022012], requiresSlot: true },
  8022012: { factory: 'member' },

  5023010: { factory: 'elation', summons: [5023011] },
  5023011: { factory: 'elation', summons: [5023012] },
  5023012: { factory: 'elation' },
  3003050: { factory: 'elation' },
  5014020: { factory: 'pamKing', summons: [5012120], requiresSlot: true },
  5012120: { factory: 'member' },

  4013010: { factory: 'acheron', summons: [4012010] },
  4012010: { factory: 'acheron' },
  5023020: { factory: 'acheron' },
  4014020: { factory: 'hearse', summons: [4012060], proxy: 4014012, requiresSlot: true, occupiesFormation: false },
  4014012: { factory: 'member' },
  4012060: { factory: 'member' },

  2013010: { factory: 'aurumaton', summons: [2012010] },
  2012010: { factory: 'dragonfish' },
  3013010: { factory: 'shell' },
  3024020: { factory: 'stellaronSam' },
  503501202: { factory: 'arbitrationKing', summons: [503202201, 503203201, 503202301, 503203301], requiresSlot: true },
  503202201: { factory: 'member' },
  503203201: { factory: 'member' },
  503202301: { factory: 'member' },
  503203301: { factory: 'member' },
};

for (const binding of Object.values(bindings)) {
  if (binding.summons) Object.freeze(binding.summons);
  Object.freeze(binding);
}

export const enemyCatalog = Object.freeze({
  ids: (): readonly number[] => Object.keys(bindings).map(Number),
  get: (monsterId: number): EnemyBinding | undefined => Number.isInteger(monsterId) ? bindings[monsterId] : undefined,
});
