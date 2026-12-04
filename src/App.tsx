import { useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { StatusModal } from './components/StatusModal';
import { TitleOverlay } from './components/TitleOverlay';
import { AetherwindEngine } from './game/engine';
import { createInitialParty, PLAYER_SPAWN } from './game/mechanics';
import type { FloatingPopup, GamePhase, HudSnapshot } from './game/types';

function createInitialHudSnapshot(phase: GamePhase): HudSnapshot {
  const party = createInitialParty();
  return {
    phase,
    victory: false,
    activeSlot: 1,
    party: party.map((m) => ({
      slot: m.config.slot,
      id: m.config.id,
      name: m.config.name,
      element: m.config.element,
      hp: m.hp,
      maxHp: m.config.maxHp,
      energy: m.energy,
      burstCost: m.config.burstCost,
      skillCd: 0,
      skillMaxCd: m.config.skillCooldown,
      burstCd: 0,
      burstMaxCd: m.config.burstCooldown,
      skillName: m.config.skillName,
      burstName: m.config.burstName,
      accentHex: m.config.accentHex,
    })),
    stamina: 100,
    maxStamina: 100,
    isGliding: false,
    isSprinting: false,
    playerX: PLAYER_SPAWN.x,
    playerZ: PLAYER_SPAWN.z,
    playerYaw: Math.PI,
    shrinesPurified: 0,
    totalShrines: 3,
    anemoculiCollected: 0,
    totalAnemoculi: 4,
    enemiesDefeated: 0,
    reactionsTriggered: 0,
    score: 0,
    bestScore: 0,
    elapsedTime: 0,
    damageTaken: 0,
    boss: {
      active: false,
      name: 'Ruin Sentinel',
      hp: 2400,
      maxHp: 2400,
      aura: null,
      defeated: false,
    },
    interactPrompt: null,
    activeShrineProgress: null,
    minimapEntities: [],
    muted: false,
  };
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<AetherwindEngine | null>(null);

  const autoStart =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('autostart') === '1';

  const [hud, setHud] = useState<HudSnapshot>(() =>
    createInitialHudSnapshot(autoStart ? 'playing' : 'title')
  );
  const [popups, setPopups] = useState<FloatingPopup[]>([]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const engine = new AetherwindEngine(
      mount,
      {
        onHudUpdate: (snapshot) => setHud(snapshot),
        onPopupsUpdate: (nextPopups) => setPopups(nextPopups),
        onPhaseChange: (phase) => {
          document.body.dataset.state = phase;
        },
      },
      autoStart
    );

    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [autoStart]);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#0e1726]">
      {/* Isolated WebGL Viewport Container */}
      <div
        ref={mountRef}
        data-testid="game-canvas"
        className="w-full h-full"
      />

      {hud.phase === 'title' ? (
        <TitleOverlay
          bestScore={hud.bestScore}
          onStart={() => engineRef.current?.startGame()}
        />
      ) : null}

      {hud.phase === 'playing' ? (
        <GameHud
          hud={hud}
          popups={popups}
          onSwitchChar={(slot) => engineRef.current?.switchCharacter(slot)}
          onSkill={() => engineRef.current?.triggerSkill()}
          onBurst={() => engineRef.current?.triggerBurst()}
          onInteract={() => engineRef.current?.triggerInteract()}
          onPause={() => engineRef.current?.pauseGame()}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onMoveInput={(right, forward) => engineRef.current?.setMoveInput(right, forward)}
        />
      ) : null}

      <StatusModal
        hud={hud}
        onResume={() => engineRef.current?.resumeGame()}
        onRestart={() => engineRef.current?.startGame()}
        onReturnTitle={() => engineRef.current?.returnToTitle()}
      />
    </main>
  );
}
