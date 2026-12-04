import { useEffect, useRef } from 'react';
import type { FloatingPopup, HudSnapshot } from '../game/types';
import { ElementIcon } from './ElementIcons';
import { MovementJoystick } from './MovementJoystick';

interface GameHudProps {
  hud: HudSnapshot;
  popups: FloatingPopup[];
  onSwitchChar: (slot: 1 | 2 | 3) => void;
  onSkill: () => void;
  onBurst: () => void;
  onInteract: () => void;
  onPause: () => void;
  onToggleMute: () => void;
  onMoveInput: (right: number, forward: number) => void;
}

const ELEMENT_HEX: Record<string, string> = {
  anemo: '#38d9a9',
  pyro: '#ff6b4a',
  cryo: '#63d2ff',
};

export function GameHud({
  hud,
  popups,
  onSwitchChar,
  onSkill,
  onBurst,
  onInteract,
  onPause,
  onToggleMute,
  onMoveInput,
}: GameHudProps) {
  const activeMember = hud.party.find((m) => m.slot === hud.activeSlot) || hud.party[0];
  const ghostHpRef = useRef<number>(activeMember.hp);
  const ghostBossHpRef = useRef<number>(hud.boss.hp);

  useEffect(() => {
    const id = window.setTimeout(() => {
      ghostHpRef.current = activeMember.hp;
    }, 320);
    return () => clearTimeout(id);
  }, [activeMember.hp]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      ghostBossHpRef.current = hud.boss.hp;
    }, 320);
    return () => clearTimeout(id);
  }, [hud.boss.hp]);

  const hpPct = Math.max(0, Math.min(100, (activeMember.hp / activeMember.maxHp) * 100));
  const ghostHpPct = Math.max(
    hpPct,
    Math.min(100, (ghostHpRef.current / activeMember.maxHp) * 100)
  );
  const energyPct = Math.max(
    0,
    Math.min(100, (activeMember.energy / activeMember.burstCost) * 100)
  );
  const burstReady = activeMember.energy >= activeMember.burstCost && activeMember.burstCd <= 0;

  const bossHpPct = Math.max(0, Math.min(100, (hud.boss.hp / hud.boss.maxHp) * 100));
  const bossGhostPct = Math.max(
    bossHpPct,
    Math.min(100, (ghostBossHpRef.current / hud.boss.maxHp) * 100)
  );

  // Minimap coordinate mapping (radar radius = 48px, world range = 52m)
  const mapRange = 54;
  const mapRadius = 46;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none">
      {/* Low-HP subtle peripheral vignette */}
      {hpPct < 30 && activeMember.hp > 0 ? (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            boxShadow: 'inset 0 0 90px rgba(220, 42, 42, 0.55)',
          }}
        />
      ) : null}

      {/* 3D Projected Floating Damage & Elemental Reaction Numbers */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        {popups.map((p) => {
          if (p.x < 0 || p.y < 0) return null;
          const opacity = Math.max(0, 1 - p.age / 0.95);
          const scale = p.isReaction || p.isCrit ? 1.15 : 1.0;
          return (
            <div
              key={p.id}
              className="absolute font-mono-num font-bold hud-stroke-num whitespace-nowrap"
              style={{
                left: `${p.x}px`,
                top: `${p.y}px`,
                color: p.color,
                opacity,
                fontSize: p.isReaction ? '20px' : p.isCrit ? '18px' : '15px',
                transform: `translate(-50%, -50%) scale(${scale})`,
              }}
            >
              {p.text}
            </div>
          );
        })}
      </div>

      {/* TOP-LEFT: Circular Minimap + Quest Objective Summary */}
      <div className="absolute top-4 left-4 flex items-start gap-3">
        {/* Circular Radar Minimap */}
        <div className="relative w-[108px] h-[108px] rounded-full bg-[#0d1726]/85 border-2 border-[#d9b968]/70 shadow-[0_6px_24px_rgba(0,0,0,0.45)] overflow-hidden shrink-0">
          <svg width="104" height="104" viewBox="0 0 104 104" className="block">
            <circle cx="52" cy="52" r="46" fill="#132236" />
            <circle cx="52" cy="52" r="30" stroke="#2c4463" strokeWidth="1" fill="none" />
            <circle cx="52" cy="52" r="15" stroke="#2c4463" strokeWidth="1" fill="none" />
            {/* N compass tick */}
            <text
              x="52"
              y="11"
              textAnchor="middle"
              fill="#e5c16c"
              fontSize="8"
              fontWeight="700"
            >
              N
            </text>

            {/* Projected world markers */}
            {hud.minimapEntities.map((ent, idx) => {
              const dx = ent.x - hud.playerX;
              const dz = ent.z - hud.playerZ;
              const dist = Math.hypot(dx, dz);
              const clamped = Math.min(dist, mapRange);
              const scale = dist > 0.01 ? (clamped / mapRange) * mapRadius / dist : 0;
              const mx = 52 + dx * scale;
              const my = 52 + dz * scale;

              if (ent.kind === 'sanctuary') {
                return <circle key={idx} cx={mx} cy={my} r="3.5" fill="#5efce0" stroke="#0c1626" strokeWidth="1" />;
              }
              if (ent.kind === 'shrine') {
                return (
                  <rect
                    key={idx}
                    x={mx - 3}
                    y={my - 3}
                    width="6"
                    height="6"
                    fill={ELEMENT_HEX[ent.element || 'anemo']}
                    stroke="#fff"
                    strokeWidth="1"
                  />
                );
              }
              if (ent.kind === 'shrine_done') {
                return <circle key={idx} cx={mx} cy={my} r="2.6" fill="#e5c16c" />;
              }
              if (ent.kind === 'anemoculus') {
                return <circle key={idx} cx={mx} cy={my} r="2.2" fill="#8dfbe6" />;
              }
              if (ent.kind === 'boss') {
                return <circle key={idx} cx={mx} cy={my} r="4.2" fill="#ff4d3d" stroke="#ffd166" strokeWidth="1" />;
              }
              return <circle key={idx} cx={mx} cy={my} r="2" fill="#ff7266" />;
            })}

            {/* Player directional chevron at center */}
            <g transform={`translate(52, 52) rotate(${(-hud.playerYaw * 180) / Math.PI + 180})`}>
              <polygon points="0,-6 4,4 0,2 -4,4" fill="#ffe28a" stroke="#0d1726" strokeWidth="1" />
            </g>
          </svg>
        </div>

        {/* Compact Quest Objectives */}
        <div className="bg-[#0d1726]/82 border border-[#d9b968]/40 rounded-lg px-3.5 py-2.5 text-xs space-y-1 shadow-[0_6px_20px_rgba(0,0,0,0.4)]">
          <div className="font-display text-[11px] tracking-wider text-[#e5c16c] uppercase">
            Vale Purification
          </div>
          <div className="flex items-center justify-between gap-4 text-[#f3ecdc]">
            <span>Shrines Purified</span>
            <span className="font-mono-num font-bold text-[#5efce0]">
              {hud.shrinesPurified}/{hud.totalShrines}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4 text-[#d3deec]">
            <span>Ruin Sentinel</span>
            <span className="font-mono-num font-bold text-[#ffb366]">
              {hud.boss.defeated ? 'Defeated' : 'North Altar'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4 text-[#b8c7da]">
            <span>Anemoculi · Score</span>
            <span className="font-mono-num">
              {hud.anemoculiCollected}/{hud.totalAnemoculi} · {hud.score}
            </span>
          </div>
        </div>
      </div>

      {/* TOP-RIGHT: Utility Square Icon Buttons (Mute [M] & Pause [P]) */}
      <div className="absolute top-4 right-4 flex items-center gap-2 pointer-events-auto">
        <button
          type="button"
          tabIndex={-1}
          aria-label={hud.muted ? 'Unmute audio (M)' : 'Mute audio (M)'}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleMute();
          }}
          className="w-10 h-10 rounded-lg bg-[#0d1726]/85 border border-[#d9b968]/50 hover:border-[#f2d488] flex items-center justify-center text-[#f5efe0] cursor-pointer transition-colors"
        >
          {hud.muted ? (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M11 5L6 9H2v6h4l5 4V5z" />
              <line x1="23" y1="9" x2="17" y2="15" />
              <line x1="17" y1="9" x2="23" y2="15" />
            </svg>
          ) : (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M11 5L6 9H2v6h4l5 4V5z" />
              <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
              <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
            </svg>
          )}
        </button>

        <button
          type="button"
          tabIndex={-1}
          aria-label="Pause game (P)"
          onClick={(e) => {
            e.currentTarget.blur();
            onPause();
          }}
          className="w-10 h-10 rounded-lg bg-[#0d1726]/85 border border-[#d9b968]/50 hover:border-[#f2d488] flex items-center justify-center text-[#f5efe0] cursor-pointer transition-colors"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
            <rect x="6" y="5" width="4" height="14" rx="1" />
            <rect x="14" y="5" width="4" height="14" rx="1" />
          </svg>
        </button>
      </div>

      {/* TOP-CENTER: Boss Health Bar OR Active Shrine Purification Progress */}
      {hud.boss.active ? (
        <div className="absolute top-5 left-1/2 -translate-x-1/2 w-[min(440px,62vw)] bg-[#0d1726]/82 border border-[#d9b968]/50 rounded-lg px-4 py-2">
          <div className="flex items-center justify-between text-xs mb-1">
            <span className="font-display font-semibold text-[#ffe0a3] tracking-wider flex items-center gap-2">
              {hud.boss.name}
              {hud.boss.aura ? <ElementIcon element={hud.boss.aura} size={16} /> : null}
            </span>
            <span className="font-mono-num text-[#f5efe0]">
              {Math.round(hud.boss.hp)} / {hud.boss.maxHp}
            </span>
          </div>
          <div className="relative h-2.5 bg-[#1b273a] rounded-full overflow-hidden">
            <div
              className="absolute inset-y-0 left-0 bg-[#ffe4a0]/65 transition-all duration-300"
              style={{ width: `${bossGhostPct}%` }}
            />
            <div
              className="absolute inset-y-0 left-0 bg-[#e64a3b]"
              style={{ width: `${bossHpPct}%` }}
            />
          </div>
        </div>
      ) : hud.activeShrineProgress ? (
        <div className="absolute top-5 left-1/2 -translate-x-1/2 w-[min(340px,55vw)] bg-[#0d1726]/82 border border-[#d9b968]/45 rounded-lg px-4 py-2">
          <div className="flex items-center justify-between text-xs mb-1">
            <span className="font-display text-[#f5efe0] flex items-center gap-1.5">
              <ElementIcon element={hud.activeShrineProgress.element} size={15} />
              {hud.activeShrineProgress.name}
            </span>
            <span className="font-mono-num text-[#5efce0]">
              {hud.activeShrineProgress.progress > 0
                ? `${Math.round(hud.activeShrineProgress.progress * 100)}%`
                : 'Clear Guardians'}
            </span>
          </div>
          <div className="h-2 bg-[#1b273a] rounded-full overflow-hidden">
            <div
              className="h-full bg-[#38d9a9]"
              style={{ width: `${Math.round(hud.activeShrineProgress.progress * 100)}%` }}
            />
          </div>
        </div>
      ) : null}

      {/* CENTER-RIGHT GAZE CUE: Stamina Bar when draining or gliding */}
      {(hud.stamina < hud.maxStamina || hud.isGliding || hud.isSprinting) && (
        <div className="absolute left-[56%] top-[48%] w-24 pointer-events-none">
          <div className="text-[10px] font-mono-num text-[#ffe9a8] hud-text-shadow mb-0.5">
            {hud.isGliding ? 'GLIDE' : 'STAMINA'} {hud.stamina}
          </div>
          <div className="h-2 bg-[#0d1726]/85 border border-[#e5c16c]/50 rounded-full overflow-hidden">
            <div
              className="h-full transition-all duration-75"
              style={{
                width: `${(hud.stamina / hud.maxStamina) * 100}%`,
                backgroundColor: hud.stamina < 25 ? '#ff6b4a' : '#f4cf76',
              }}
            />
          </div>
        </div>
      )}

      {/* INTERACT PROMPT [F] */}
      {hud.interactPrompt ? (
        <div className="absolute left-1/2 top-[63%] -translate-x-1/2 pointer-events-auto">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onInteract();
            }}
            className="flex items-center gap-2.5 px-4 py-2 rounded-lg bg-[#0d1726]/90 border border-[#e5c16c]/70 text-sm text-[#f9f1de] shadow-[0_4px_16px_rgba(0,0,0,0.5)] cursor-pointer hover:bg-[#17263d]"
          >
            <span className="font-mono-num text-xs font-bold px-1.5 py-0.5 rounded bg-[#e5c16c] text-[#101826]">
              F
            </span>
            <span>{hud.interactPrompt}</span>
          </button>
        </div>
      ) : null}

      {/* BOTTOM-CENTER: Active Hero HP Bar + Skill (E) & Burst (Q) Badges */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2.5">
        {/* Skill & Burst Vision Buttons */}
        <div className="flex items-center gap-4 pointer-events-auto">
          {/* Elemental Skill [E] */}
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onSkill();
            }}
            title={`${activeMember.skillName} (E)`}
            className="relative w-14 h-14 rounded-full bg-[#0d1726]/90 border-2 flex flex-col items-center justify-center cursor-pointer transition-transform active:scale-95"
            style={{
              borderColor:
                activeMember.skillCd > 0 ? '#475569' : activeMember.accentHex,
            }}
          >
            <ElementIcon element={activeMember.element} size={24} />
            {activeMember.skillCd > 0 ? (
              <span className="absolute inset-0 rounded-full bg-[#09111d]/80 flex items-center justify-center font-mono-num text-sm font-bold text-[#f8fafc]">
                {activeMember.skillCd.toFixed(1)}
              </span>
            ) : null}
            <span className="absolute -bottom-1.5 px-1.5 py-0.5 rounded bg-[#142033] border border-[#d9b968]/50 font-mono-num text-[10px] font-bold text-[#f5efe0]">
              E
            </span>
          </button>

          {/* Elemental Burst [Q] */}
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onBurst();
            }}
            title={`${activeMember.burstName} (Q)`}
            className="relative w-16 h-16 rounded-full bg-[#0d1726]/90 border-2 flex flex-col items-center justify-center cursor-pointer transition-transform active:scale-95"
            style={{
              borderColor: burstReady ? '#ffe082' : '#475569',
              boxShadow: burstReady ? `0 0 18px ${activeMember.accentHex}88` : 'none',
            }}
          >
            <svg className="absolute inset-0 w-full h-full -rotate-90" viewBox="0 0 64 64">
              <circle
                cx="32"
                cy="32"
                r="28"
                fill="none"
                stroke="#1e293b"
                strokeWidth="3.5"
              />
              <circle
                cx="32"
                cy="32"
                r="28"
                fill="none"
                stroke={activeMember.accentHex}
                strokeWidth="3.5"
                strokeDasharray={`${(energyPct / 100) * 175.9} 175.9`}
              />
            </svg>
            <ElementIcon element={activeMember.element} size={28} />
            {activeMember.burstCd > 0 ? (
              <span className="absolute inset-0 rounded-full bg-[#09111d]/80 flex items-center justify-center font-mono-num text-sm font-bold text-[#f8fafc]">
                {activeMember.burstCd.toFixed(1)}
              </span>
            ) : null}
            <span className="absolute -bottom-1.5 px-1.5 py-0.5 rounded bg-[#142033] border border-[#d9b968]/60 font-mono-num text-[10px] font-bold text-[#ffe28a]">
              Q
            </span>
          </button>
        </div>

        {/* Active Character HP Bar with Ghost Trail */}
        <div className="w-[min(320px,60vw)]">
          <div className="flex items-center justify-between text-xs mb-1 px-0.5">
            <span className="font-semibold text-[#f8f3e6] hud-text-shadow">
              {activeMember.name}
            </span>
            <span className="font-mono-num text-[#f8f3e6] hud-text-shadow">
              {Math.round(activeMember.hp)} / {activeMember.maxHp}
            </span>
          </div>
          <div className="relative h-3 rounded-full bg-[#0c1422]/90 border border-[#d9b968]/50 overflow-hidden shadow-[0_2px_10px_rgba(0,0,0,0.45)]">
            <div
              className="absolute inset-y-0 left-0 bg-[#ffe69a]/75 transition-all duration-300"
              style={{ width: `${ghostHpPct}%` }}
            />
            <div
              className="absolute inset-y-0 left-0 bg-[#52d97b]"
              style={{ width: `${hpPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* BOTTOM-RIGHT: 3-Character Party Switcher */}
      <div className="absolute bottom-4 right-4 flex flex-col gap-2 pointer-events-auto">
        {hud.party.map((member) => {
          const isActive = member.slot === hud.activeSlot;
          const isKo = member.hp <= 0;
          const pct = Math.max(0, Math.min(100, (member.hp / member.maxHp) * 100));
          const ready = member.energy >= member.burstCost && member.burstCd <= 0 && !isKo;
          return (
            <button
              key={member.id}
              type="button"
              tabIndex={-1}
              disabled={isKo}
              onClick={(e) => {
                e.currentTarget.blur();
                onSwitchChar(member.slot);
              }}
              aria-label={`Switch to ${member.name} (${member.slot})`}
              className={`flex items-center gap-2.5 px-3 py-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
                isActive
                  ? 'bg-[#17263d]/95 border-[#e5c16c]'
                  : 'bg-[#0d1726]/82 border-white/15 hover:border-[#d9b968]/60'
              } ${isKo ? 'opacity-45 cursor-not-allowed' : ''}`}
            >
              <span className="font-mono-num text-xs font-bold text-[#e5c16c] w-3">
                {member.slot}
              </span>
              <ElementIcon element={member.element} size={18} />
              <div className="w-24">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#f5efe0] truncate">{member.name}</span>
                  {ready ? (
                    <span className="font-mono-num text-[10px] font-bold text-[#ffe082]">
                      Q
                    </span>
                  ) : null}
                </div>
                <div className="h-1.5 mt-1 rounded-full bg-[#1a2639] overflow-hidden">
                  <div
                    className="h-full"
                    style={{
                      width: `${pct}%`,
                      backgroundColor: isKo ? '#64748b' : '#52d97b',
                    }}
                  />
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* BOTTOM-LEFT: Virtual Analog Movement Joystick */}
      <MovementJoystick onMove={onMoveInput} />
    </div>
  );
}
