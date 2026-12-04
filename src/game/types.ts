export type ElementType = 'anemo' | 'pyro' | 'cryo';

export type ReactionType = 'none' | 'melt' | 'swirl';

export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type EnemyArchetype =
  | 'slime_pyro'
  | 'slime_cryo'
  | 'slime_anemo'
  | 'hilichurl_melee'
  | 'hilichurl_archer'
  | 'ruin_sentinel';

export interface CharacterConfig {
  id: string;
  slot: 1 | 2 | 3;
  name: string;
  title: string;
  element: ElementType;
  weaponType: 'sword' | 'polearm' | 'catalyst';
  maxHp: number;
  baseAtk: number;
  skillName: string;
  skillCooldown: number;
  burstName: string;
  burstCost: number;
  burstCooldown: number;
  accentHex: string;
  accentDarkHex: string;
}

export interface CharacterState {
  config: CharacterConfig;
  hp: number;
  energy: number;
  skillCd: number;
  burstCd: number;
}

export interface ShrineInfo {
  id: string;
  name: string;
  element: ElementType;
  x: number;
  z: number;
  purified: boolean;
  progress: number;
}

export interface AnemoculusInfo {
  id: string;
  x: number;
  y: number;
  z: number;
  collected: boolean;
}

export interface ChestInfo {
  id: string;
  x: number;
  z: number;
  opened: boolean;
  unlocked: boolean;
}

export interface FloatingPopup {
  id: number;
  x: number;
  y: number;
  text: string;
  subText?: string;
  color: string;
  isReaction: boolean;
  isCrit: boolean;
  age: number;
}

export interface MinimapEntity {
  x: number;
  z: number;
  kind: 'shrine' | 'shrine_done' | 'enemy' | 'boss' | 'anemoculus' | 'sanctuary' | 'chest';
  element?: ElementType;
}

export interface HudSnapshot {
  phase: GamePhase;
  victory: boolean;
  activeSlot: 1 | 2 | 3;
  party: {
    slot: 1 | 2 | 3;
    id: string;
    name: string;
    element: ElementType;
    hp: number;
    maxHp: number;
    energy: number;
    burstCost: number;
    skillCd: number;
    skillMaxCd: number;
    burstCd: number;
    burstMaxCd: number;
    skillName: string;
    burstName: string;
    accentHex: string;
  }[];
  stamina: number;
  maxStamina: number;
  isGliding: boolean;
  isSprinting: boolean;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  shrinesPurified: number;
  totalShrines: number;
  anemoculiCollected: number;
  totalAnemoculi: number;
  enemiesDefeated: number;
  reactionsTriggered: number;
  score: number;
  bestScore: number;
  elapsedTime: number;
  damageTaken: number;
  boss: {
    active: boolean;
    name: string;
    hp: number;
    maxHp: number;
    aura: ElementType | null;
    defeated: boolean;
  };
  interactPrompt: string | null;
  activeShrineProgress: {
    name: string;
    element: ElementType;
    progress: number;
  } | null;
  minimapEntities: MinimapEntity[];
  muted: boolean;
}
