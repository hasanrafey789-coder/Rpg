import type { CharacterConfig, CharacterState, ElementType, ReactionType } from './types';

export const WORLD_RADIUS = 72;

export const PARTY_CONFIGS: readonly CharacterConfig[] = [
  {
    id: 'kaelen',
    slot: 1,
    name: 'Kaelen',
    title: 'Zephyr Blade',
    element: 'anemo',
    weaponType: 'sword',
    maxHp: 1200,
    baseAtk: 115,
    skillName: 'Gale Vortex',
    skillCooldown: 5.0,
    burstName: 'Tempest Ascension',
    burstCost: 60,
    burstCooldown: 10.0,
    accentHex: '#38d9a9',
    accentDarkHex: '#0d6e58',
  },
  {
    id: 'lyra',
    slot: 2,
    name: 'Lyra',
    title: 'Ember Lancer',
    element: 'pyro',
    weaponType: 'polearm',
    maxHp: 1120,
    baseAtk: 135,
    skillName: 'Blazing Dash',
    skillCooldown: 5.5,
    burstName: 'Solar Flare',
    burstCost: 60,
    burstCooldown: 11.0,
    accentHex: '#ff6b4a',
    accentDarkHex: '#8a2312',
  },
  {
    id: 'seraphina',
    slot: 3,
    name: 'Seraphina',
    title: 'Frost Weaver',
    element: 'cryo',
    weaponType: 'catalyst',
    maxHp: 1060,
    baseAtk: 125,
    skillName: 'Glacial Lotus',
    skillCooldown: 6.0,
    burstName: "Winter's Crown",
    burstCost: 60,
    burstCooldown: 11.0,
    accentHex: '#63d2ff',
    accentDarkHex: '#15597e',
  },
] as const;

export interface LandmarkSeed {
  id: string;
  name: string;
  element: ElementType;
  x: number;
  z: number;
}

export const SHRINE_SEEDS: readonly LandmarkSeed[] = [
  { id: 'shrine_anemo', name: 'Gale Obelisk', element: 'anemo', x: -28, z: -18 },
  { id: 'shrine_pyro', name: 'Ember Altar', element: 'pyro', x: 30, z: -14 },
  { id: 'shrine_cryo', name: 'Frost Sanctum', element: 'cryo', x: 4, z: -42 },
];

export const ANEMOCULUS_SEEDS: readonly { id: string; x: number; heightOffset: number; z: number }[] = [
  { id: 'oculus_1', x: 0, heightOffset: 6.2, z: -12 },
  { id: 'oculus_2', x: -28, heightOffset: 5.5, z: -18 },
  { id: 'oculus_3', x: 30, heightOffset: 5.5, z: -14 },
  { id: 'oculus_4', x: 4, heightOffset: 7.5, z: -42 },
];

export const WIND_CURRENT_SEEDS: readonly { x: number; z: number; radius: number; topHeight: number }[] = [
  { x: -12, z: 6, radius: 3.2, topHeight: 11.5 },
  { x: -23, z: -10, radius: 3.2, topHeight: 11.0 },
  { x: 22, z: -6, radius: 3.2, topHeight: 11.0 },
  { x: 4, z: -29, radius: 3.5, topHeight: 12.5 },
];

export const SANCTUARY_POS = { x: 0, z: 16 };
export const PLAYER_SPAWN = { x: 0, z: 32, yaw: 0 };
export const BOSS_ALTAR_POS = { x: 4, z: -50 };

/**
 * Analytical terrain heightfield for the Vale of Zephyr.
 * Smooth everywhere, with a raised Sanctuary terrace at (0, 16),
 * gentle meadow hills, a shallow turquoise pond basin at (-16, 18),
 * and surrounding valley ridges beyond radius 58m.
 */
export function groundHeightAt(x: number, z: number): number {
  const distFromCenter = Math.hypot(x, z);

  // Rolling meadow undulation
  let h =
    Math.sin(x * 0.055) * Math.cos(z * 0.055) * 1.15 +
    Math.sin(x * 0.11 + 0.8) * 0.35 +
    Math.cos(z * 0.09 - 0.5) * 0.35;

  // Flatten central Sanctuary & Spawn promenade around (0, 16..34)
  const distSanctuary = Math.hypot(x - SANCTUARY_POS.x, z - SANCTUARY_POS.z);
  if (distSanctuary < 11) {
    const t = Math.max(0, 1 - distSanctuary / 11);
    const smooth = t * t * (3 - 2 * t);
    h = h * (1 - smooth) + 1.4 * smooth;
  }

  // Gentle spawn clearing
  const distSpawn = Math.hypot(x - PLAYER_SPAWN.x, z - PLAYER_SPAWN.z);
  if (distSpawn < 9) {
    const t = Math.max(0, 1 - distSpawn / 9);
    const smooth = t * t * (3 - 2 * t);
    h = h * (1 - smooth) + 0.6 * smooth;
  }

  // Raised North Boss Altar plateau around (4, -50)
  const distBoss = Math.hypot(x - BOSS_ALTAR_POS.x, z - BOSS_ALTAR_POS.z);
  if (distBoss < 13) {
    const t = Math.max(0, 1 - distBoss / 13);
    const smooth = t * t * (3 - 2 * t);
    h = h * (1 - smooth) + 2.6 * smooth;
  }

  // Shallow turquoise pond depression on the western side (-18, 16)
  const distPond = Math.hypot(x + 18, z - 16);
  if (distPond < 12) {
    const t = Math.max(0, 1 - distPond / 12);
    const smooth = t * t * (3 - 2 * t);
    h -= 1.85 * smooth;
  }

  // Gentle rolling valley rim hills starting outside 56m radius (preserves open sky horizon)
  if (distFromCenter > 56) {
    const rim = (distFromCenter - 56) / 26;
    const angle = Math.atan2(z, x);
    const ridgeWave = Math.sin(angle * 5) * 0.55 + Math.cos(angle * 9) * 0.35 + 1.0;
    h += rim * rim * 3.4 * ridgeWave;
  }

  return h;
}

export const WATER_LEVEL = -0.55;

export interface ReactionResolution {
  reaction: ReactionType;
  newAura: ElementType | null;
  multiplier: number;
  bonusAoERadius: number;
  label: string;
}

/**
 * Resolves Genshin-style elemental application & reactions.
 * - Pyro + Cryo (either order) -> MELT (2.0x damage, clears aura)
 * - Anemo + (Pyro or Cryo) -> SWIRL (1.45x damage + 5.5m elemental spread, clears aura)
 * - Same element or no existing aura -> applies/refreshes aura (1.0x)
 */
export function resolveElementalReaction(
  applied: ElementType,
  currentAura: ElementType | null
): ReactionResolution {
  if (!currentAura) {
    return {
      reaction: 'none',
      newAura: applied === 'anemo' ? null : applied,
      multiplier: 1.0,
      bonusAoERadius: 0,
      label: '',
    };
  }

  if (
    (applied === 'pyro' && currentAura === 'cryo') ||
    (applied === 'cryo' && currentAura === 'pyro')
  ) {
    return {
      reaction: 'melt',
      newAura: null,
      multiplier: 2.0,
      bonusAoERadius: 2.6,
      label: 'MELT',
    };
  }

  if (applied === 'anemo' && (currentAura === 'pyro' || currentAura === 'cryo')) {
    return {
      reaction: 'swirl',
      newAura: null,
      multiplier: 1.45,
      bonusAoERadius: 5.5,
      label: 'SWIRL',
    };
  }

  // Refresh aura if same element or overwrite if non-anemo onto anemo
  return {
    reaction: 'none',
    newAura: applied === 'anemo' ? currentAura : applied,
    multiplier: 1.0,
    bonusAoERadius: 0,
    label: '',
  };
}

export function computeDamage(
  baseAtk: number,
  skillRatio: number,
  reactionMultiplier: number,
  isCrit: boolean,
  immune = false
): number {
  if (immune) return 0;
  const critMult = isCrit ? 1.55 : 1.0;
  return Math.max(1, Math.round(baseAtk * skillRatio * reactionMultiplier * critMult));
}

export function createInitialParty(): CharacterState[] {
  return PARTY_CONFIGS.map((config) => ({
    config,
    hp: config.maxHp,
    energy: 30, // Start half-charged so players experience Burst quickly
    skillCd: 0,
    burstCd: 0,
  }));
}

export function stepPartyCooldowns(party: CharacterState[], dt: number): void {
  for (const member of party) {
    if (member.skillCd > 0) {
      member.skillCd = Math.max(0, member.skillCd - dt);
    }
    if (member.burstCd > 0) {
      member.burstCd = Math.max(0, member.burstCd - dt);
    }
  }
}

export function switchPartySlot(
  party: CharacterState[],
  currentSlot: 1 | 2 | 3,
  targetSlot: 1 | 2 | 3
): 1 | 2 | 3 {
  const target = party.find((m) => m.config.slot === targetSlot);
  if (!target || target.hp <= 0) {
    return currentSlot;
  }
  return targetSlot;
}

export function applyDamageToActiveMember(
  party: CharacterState[],
  activeSlot: 1 | 2 | 3,
  rawDamage: number
): { nextSlot: 1 | 2 | 3; allDefeated: boolean; actualDamage: number } {
  const member = party.find((m) => m.config.slot === activeSlot);
  if (!member || member.hp <= 0) {
    const alive = party.find((m) => m.hp > 0);
    return {
      nextSlot: alive ? alive.config.slot : activeSlot,
      allDefeated: !alive,
      actualDamage: 0,
    };
  }

  const prevHp = member.hp;
  member.hp = Math.max(0, Math.round(member.hp - rawDamage));
  const actualDamage = prevHp - member.hp;

  if (member.hp > 0) {
    return { nextSlot: activeSlot, allDefeated: false, actualDamage };
  }

  // Active member fell — auto-swap to next alive party member
  const nextAlive = party.find((m) => m.hp > 0);
  if (!nextAlive) {
    return { nextSlot: activeSlot, allDefeated: true, actualDamage };
  }
  return { nextSlot: nextAlive.config.slot, allDefeated: false, actualDamage };
}

export function healParty(party: CharacterState[], ratioPerSecond: number, dt: number): number {
  let healedTotal = 0;
  for (const member of party) {
    if (member.hp > 0 && member.hp < member.config.maxHp) {
      const before = member.hp;
      member.hp = Math.min(
        member.config.maxHp,
        Math.round(member.hp + member.config.maxHp * ratioPerSecond * dt)
      );
      healedTotal += member.hp - before;
    }
  }
  return healedTotal;
}

export function addPartyEnergy(
  party: CharacterState[],
  activeSlot: 1 | 2 | 3,
  amount: number
): void {
  for (const member of party) {
    if (member.hp <= 0) continue;
    const share = member.config.slot === activeSlot ? amount : amount * 0.55;
    member.energy = Math.min(member.config.burstCost, member.energy + share);
  }
}

export function stepStamina(
  current: number,
  maxStamina: number,
  drainRate: number,
  regenDelayTimer: number,
  dt: number
): { stamina: number; regenDelayTimer: number; exhausted: boolean } {
  if (drainRate > 0) {
    const next = Math.max(0, current - drainRate * dt);
    return {
      stamina: next,
      regenDelayTimer: 0.65,
      exhausted: next <= 0,
    };
  }
  if (regenDelayTimer > 0) {
    return {
      stamina: current,
      regenDelayTimer: Math.max(0, regenDelayTimer - dt),
      exhausted: current <= 0,
    };
  }
  return {
    stamina: Math.min(maxStamina, current + 28 * dt),
    regenDelayTimer: 0,
    exhausted: false,
  };
}
