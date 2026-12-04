import type { HudSnapshot } from '../game/types';

interface StatusModalProps {
  hud: HudSnapshot;
  onResume: () => void;
  onRestart: () => void;
  onReturnTitle: () => void;
}

function formatTime(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function StatusModal({ hud, onResume, onRestart, onReturnTitle }: StatusModalProps) {
  if (hud.phase === 'playing' || hud.phase === 'title') return null;

  const isPaused = hud.phase === 'paused';
  const isVictory = hud.phase === 'gameover' && hud.victory;

  const heading = isPaused
    ? 'Journey Paused'
    : isVictory
    ? 'Vale of Zephyr Purified'
    : 'Party Fallen';

  const subtitle = isPaused
    ? 'Take a breath beneath the Four Winds.'
    : isVictory
    ? 'All Elemental Shrines shine anew and the Ruin Sentinel has fallen.'
    : 'The elements overwhelmed your party. Rise again at the promenade.';

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#060b14]/72 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={heading}
        className="w-full max-w-md rounded-2xl bg-[#0e1828] border border-[#e5c16c]/55 p-6 md:p-7 shadow-[0_24px_64px_rgba(0,0,0,0.7)] text-[#f5efe0]"
      >
        <h2 className="font-display text-2xl md:text-3xl font-bold text-[#ffe5a3] text-center tracking-wide">
          {heading}
        </h2>
        <p className="text-sm text-[#c7d5e6] text-center mt-2">{subtitle}</p>

        {/* 3 Tabular-Numeral Stat Tiles */}
        <div className="grid grid-cols-3 gap-3 my-6">
          <div className="rounded-lg bg-[#142238] border border-white/10 p-3 text-center">
            <div className="text-[11px] uppercase tracking-wider text-[#9db1c9]">
              {isVictory ? 'Clear Time' : 'Time'}
            </div>
            <div className="font-mono-num text-lg font-bold text-[#f5efe0] mt-1">
              {formatTime(hud.elapsedTime)}
            </div>
          </div>

          <div className="rounded-lg bg-[#142238] border border-white/10 p-3 text-center">
            <div className="text-[11px] uppercase tracking-wider text-[#9db1c9]">Shrines</div>
            <div className="font-mono-num text-lg font-bold text-[#5efce0] mt-1">
              {hud.shrinesPurified}/{hud.totalShrines}
            </div>
          </div>

          <div className="rounded-lg bg-[#142238] border border-white/10 p-3 text-center">
            <div className="text-[11px] uppercase tracking-wider text-[#9db1c9]">Score</div>
            <div className="font-mono-num text-lg font-bold text-[#e5c16c] mt-1">
              {hud.score}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between text-xs text-[#9db1c9] px-1 mb-6">
          <span>Reactions Triggered: {hud.reactionsTriggered}</span>
          <span>Best Score: {hud.bestScore}</span>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col gap-2.5">
          {isPaused ? (
            <button
              type="button"
              onClick={onResume}
              className="w-full py-2.5 rounded-lg bg-[#e5c16c] hover:bg-[#f2d488] text-[#101826] font-semibold text-sm tracking-wide cursor-pointer transition-colors"
            >
              Resume Adventure
            </button>
          ) : null}

          <button
            type="button"
            data-start="true"
            onClick={onRestart}
            className={`w-full py-2.5 rounded-lg font-semibold text-sm tracking-wide cursor-pointer transition-colors ${
              isPaused
                ? 'bg-[#1a2b45] hover:bg-[#233859] text-[#f5efe0] border border-white/15'
                : 'bg-[#e5c16c] hover:bg-[#f2d488] text-[#101826]'
            }`}
          >
            {isPaused ? 'Restart Vale' : isVictory ? 'Play Again' : 'Try Again'}
          </button>

          <button
            type="button"
            onClick={onReturnTitle}
            className="w-full py-2.5 rounded-lg bg-transparent hover:bg-white/5 text-[#c7d5e6] text-sm cursor-pointer transition-colors"
          >
            Return to Title
          </button>
        </div>
      </div>
    </div>
  );
}
