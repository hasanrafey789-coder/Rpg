import { useRef, useState } from 'react';

interface MovementJoystickProps {
  onMove: (right: number, forward: number) => void;
}

const MAX_RADIUS = 40;
const DEADZONE = 0.08;

export function MovementJoystick({ onMove }: MovementJoystickProps) {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knob, setKnob] = useState<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  const updateFromClientPos = (clientX: number, clientY: number) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;

    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);

    if (dist > MAX_RADIUS) {
      const scale = MAX_RADIUS / dist;
      dx *= scale;
      dy *= scale;
    }

    setKnob({ x: dx, y: dy, active: true });

    const nx = dx / MAX_RADIUS;
    const ny = -dy / MAX_RADIUS; // Screen up -> forward (+1)
    const mag = Math.hypot(nx, ny);
    if (mag < DEADZONE) {
      onMove(0, 0);
    } else {
      onMove(nx, ny);
    }
  };

  const resetStick = () => {
    pointerIdRef.current = null;
    setKnob({ x: 0, y: 0, active: false });
    onMove(0, 0);
  };

  return (
    <div className="absolute bottom-5 left-5 pointer-events-auto select-none touch-none">
      <div
        ref={baseRef}
        role="slider"
        aria-label="Movement joystick"
        aria-valuetext={`${Math.round((knob.x / MAX_RADIUS) * 100)}, ${Math.round((-knob.y / MAX_RADIUS) * 100)}`}
        data-testid="movement-joystick"
        onPointerDown={(e) => {
          e.stopPropagation();
          e.preventDefault();
          if (pointerIdRef.current !== null) return;
          pointerIdRef.current = e.pointerId;
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // ignore capture errors in synthetic test environments
          }
          updateFromClientPos(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (pointerIdRef.current !== e.pointerId) return;
          e.stopPropagation();
          updateFromClientPos(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (pointerIdRef.current !== e.pointerId) return;
          e.stopPropagation();
          try {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId);
            }
          } catch {
            // ignore
          }
          resetStick();
        }}
        onPointerCancel={(e) => {
          if (pointerIdRef.current !== e.pointerId) return;
          resetStick();
        }}
        onLostPointerCapture={() => {
          if (pointerIdRef.current !== null) {
            resetStick();
          }
        }}
        className={`relative w-28 h-28 sm:w-32 sm:h-32 rounded-full bg-[#0d1726]/80 border-2 transition-colors flex items-center justify-center shadow-[0_6px_24px_rgba(0,0,0,0.45)] cursor-grab active:cursor-grabbing ${
          knob.active ? 'border-[#ffe082]' : 'border-[#d9b968]/55'
        }`}
      >
        {/* Inner guidance ring */}
        <div className="absolute inset-3 rounded-full border border-[#d9b968]/25 pointer-events-none" />

        {/* Subtle cardinal direction markers */}
        <span className="absolute top-1.5 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-[#e5c16c]/55 pointer-events-none" />
        <span className="absolute bottom-1.5 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-[#e5c16c]/40 pointer-events-none" />
        <span className="absolute left-1.5 top-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-[#e5c16c]/40 pointer-events-none" />
        <span className="absolute right-1.5 top-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-[#e5c16c]/40 pointer-events-none" />

        {/* Movable thumbstick knob */}
        <div
          data-testid="joystick-knob"
          className={`w-12 h-12 rounded-full border-2 shadow-[0_3px_12px_rgba(0,0,0,0.55)] flex items-center justify-center pointer-events-none ${
            knob.active
              ? 'bg-[#e5c16c] border-[#fff3cc]'
              : 'bg-[#1a2b44] border-[#e5c16c]/80'
          }`}
          style={{
            transform: `translate(${knob.x}px, ${knob.y}px)`,
            transition: knob.active ? 'none' : 'transform 120ms ease-out',
          }}
        >
          <div
            className={`w-4 h-4 rounded-full ${
              knob.active ? 'bg-[#0d1726]/75' : 'bg-[#5efce0]/70'
            }`}
          />
        </div>
      </div>
    </div>
  );
}
