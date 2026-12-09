import {useCallback, useEffect, useRef, useState} from 'react';

/**
 * 虛擬搖桿：左側底座，拇指拖曳產生 -1..1 向量。
 * 桌面端也可滑鼠拖曳；觸控與滑鼠共用 Pointer 事件。
 */
interface JoystickProps {
  onChange: (x: number, z: number) => void;
  baseSize?: number;
}

const RADIUS = 44; // 搖桿活動半徑 px

export function Joystick({onChange, baseSize = 128}: JoystickProps) {
  const baseRef = useRef<HTMLDivElement>(null);
  const activeId = useRef<number | null>(null);
  const [knob, setKnob] = useState({x: 0, y: 0});

  const emit = useCallback(
    (dx: number, dy: number) => {
      // 畫面 Y 向下，移動向前 = -z，故 z = dy
      const len = Math.hypot(dx, dy);
      const clamped = len > RADIUS ? RADIUS / len : 1;
      const x = (dx * clamped) / RADIUS;
      const z = (dy * clamped) / RADIUS;
      onChange(x, z);
    },
    [onChange],
  );

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    activeId.current = e.pointerId;
    baseRef.current?.setPointerCapture(e.pointerId);
    move(e);
  };

  const move = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (activeId.current !== e.pointerId) return;
    const rect = baseRef.current!.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = e.clientX - cx;
    let dy = e.clientY - cy;
    const len = Math.hypot(dx, dy);
    if (len > RADIUS) {
      dx = (dx / len) * RADIUS;
      dy = (dy / len) * RADIUS;
    }
    setKnob({x: dx, y: dy});
    emit(dx, dy);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    move(e);
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (activeId.current !== e.pointerId) return;
    activeId.current = null;
    setKnob({x: 0, y: 0});
    onChange(0, 0);
  };

  useEffect(() => {
    return () => onChange(0, 0);
  }, [onChange]);

  return (
    <div
      ref={baseRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      className="relative touch-none select-none rounded-full border border-[#2c423b]/70 bg-[#13201d]/50 backdrop-blur-sm"
      style={{width: baseSize, height: baseSize}}
    >
      <div
        className="absolute left-1/2 top-1/2 rounded-full bg-[#34d399]/80 shadow-lg"
        style={{
          width: 52,
          height: 52,
          transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))`,
        }}
      />
    </div>
  );
}
