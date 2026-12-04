interface TitleOverlayProps {
  bestScore: number;
  onStart: () => void;
}

export function TitleOverlay({ bestScore, onStart }: TitleOverlayProps) {
  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-6 md:p-10">
      {/* Upper-Left Calm Sky Negative Space Lockup */}
      <div className="max-w-xl pt-4 md:pt-8 pointer-events-auto">
        <div className="inline-block rounded-2xl px-6 py-5 bg-[#0c1626]/72 border border-[#e5c16c]/35 shadow-[0_18px_48px_rgba(6,12,24,0.55)]">
          {/* Bespoke Inline SVG Wind-Compass Crest + Title Lockup */}
          <div className="flex items-center gap-4 mb-3">
            <svg
              width="54"
              height="54"
              viewBox="0 0 64 64"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <circle cx="32" cy="32" r="28" stroke="#e5c16c" strokeWidth="1.8" opacity="0.85" />
              <circle cx="32" cy="32" r="21" stroke="#5efce0" strokeWidth="1.2" opacity="0.55" />
              <path
                d="M32 4L36.5 27.5L60 32L36.5 36.5L32 60L27.5 36.5L4 32L27.5 27.5L32 4Z"
                fill="#f5e6c0"
                stroke="#0d1726"
                strokeWidth="1.5"
              />
              <circle cx="32" cy="32" r="6" fill="#38d9a9" stroke="#f5e6c0" strokeWidth="1.5" />
            </svg>

            <div>
              <h1 className="font-display text-4xl md:text-5xl font-bold tracking-[0.12em] text-[#f9f1de] hud-text-shadow leading-none">
                AETHERWIND
              </h1>
              <p className="text-sm text-[#c7d8e8] tracking-wide mt-1.5">
                Vale of the Four Shrines
                {bestScore > 0 ? (
                  <span className="font-mono-num text-[#e5c16c]"> · Best {bestScore}</span>
                ) : null}
              </p>
            </div>
          </div>

          <div className="mt-5 flex items-center gap-4">
            <button
              type="button"
              data-start="true"
              onClick={onStart}
              className="px-7 py-3 rounded-lg bg-[#e5c16c] hover:bg-[#f2d488] active:scale-[0.98] text-[#111927] font-semibold text-base tracking-wide transition-transform duration-150 shadow-[0_4px_20px_rgba(229,193,108,0.35)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5efce0]"
            >
              Start Adventure
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Safe-Margin Single Flat Control Hint Line */}
      <div className="flex justify-center pb-1">
        <p className="px-4 py-1.5 rounded-md bg-[#0c1626]/72 border border-white/10 text-xs md:text-sm text-[#e3ecf5] tracking-wide text-center">
          WASD Move · Drag Camera · Click Attack · E Skill · Q Burst · Space Jump/Glide · 1-3 Party · Esc Pause
        </p>
      </div>
    </div>
  );
}
