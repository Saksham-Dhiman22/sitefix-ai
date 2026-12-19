import React from 'react';

interface ScoreRingProps {
  score: number;
  label: string;
  size?: 'sm' | 'md' | 'lg';
}

export function getScoreTone(score: number): {
  stroke: string;
  text: string;
  statusLabel: string;
} {
  if (score >= 80) {
    return { stroke: '#16A34A', text: 'text-emerald-700', statusLabel: 'Strong' };
  }
  if (score >= 55) {
    return { stroke: '#D97706', text: 'text-amber-700', statusLabel: 'Needs Work' };
  }
  return { stroke: '#DC2626', text: 'text-red-700', statusLabel: 'Critical' };
}

export const ScoreRing: React.FC<ScoreRingProps> = ({ score, label, size = 'md' }) => {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const tone = getScoreTone(clamped);

  const dims =
    size === 'lg'
      ? { box: 120, radius: 50, strokeWidth: 8, numberClass: 'text-3xl font-bold' }
      : size === 'sm'
      ? { box: 64, radius: 26, strokeWidth: 5, numberClass: 'text-base font-semibold' }
      : { box: 84, radius: 34, strokeWidth: 6, numberClass: 'text-xl font-bold' };

  const circumference = 2 * Math.PI * dims.radius;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className="flex flex-col items-center text-center">
      <div className="relative flex items-center justify-center" style={{ width: dims.box, height: dims.box }}>
        <svg width={dims.box} height={dims.box} className="-rotate-90" aria-hidden="true">
          <circle
            cx={dims.box / 2}
            cy={dims.box / 2}
            r={dims.radius}
            fill="none"
            stroke="#E2E8F0"
            strokeWidth={dims.strokeWidth}
          />
          <circle
            cx={dims.box / 2}
            cy={dims.box / 2}
            r={dims.radius}
            fill="none"
            stroke={tone.stroke}
            strokeWidth={dims.strokeWidth}
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            strokeLinecap="round"
          />
        </svg>
        <span className={`absolute font-mono tabular-nums text-slate-900 ${dims.numberClass}`}>
          {clamped}
        </span>
      </div>
      <span className="mt-2 text-xs font-medium text-slate-700">{label}</span>
      <span className={`text-[11px] font-medium ${tone.text}`}>{tone.statusLabel}</span>
    </div>
  );
};
