import type { PillageReward } from '../engine/types';

interface Look {
  bg: string;
  edge: string;
  glyph: React.ReactNode;
}

const STROKE = { fill: 'none', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

/** Looks modelled on the icons printed on the board: red claw (Rage), grey helmet (Horns), blue axe (Axes), glory diamond. */
function look(reward: PillageReward): Look {
  if (reward.kind === 'glory') {
    return {
      bg: '#ece5d4',
      edge: '#8a7b5a',
      glyph: (
        <>
          <polygon points="14,3.5 24.5,14 14,24.5 3.5,14" fill="#1d4f7a" stroke="#0f2c46" strokeWidth="1" />
          <text x="14" y="17.2" textAnchor="middle" fontSize="9" fontWeight="700" fill="#fff" fontFamily="system-ui, sans-serif">
            +{reward.amount}
          </text>
        </>
      ),
    };
  }
  if (reward.kind === 'all') {
    return {
      bg: '#2f4d2a',
      edge: '#17280f',
      glyph: (
        <>
          <circle cx="14" cy="8.5" r="4.2" fill="#d9463d" />
          <circle cx="9" cy="18.5" r="4.2" fill="#3a86d1" />
          <circle cx="19" cy="18.5" r="4.2" fill="#aeb6c2" />
        </>
      ),
    };
  }
  switch (reward.stat) {
    case 'rage':
      return {
        bg: '#7a1414',
        edge: '#450a0a',
        glyph: (
          <g stroke="#ff5a4d" {...STROKE}>
            <circle cx="14" cy="14" r="10" strokeWidth="1.2" />
            <path d="M9.5 7.5 L13 20.5" />
            <path d="M13.5 6.5 L17 21" />
            <path d="M17.5 7.5 L19.5 19" />
          </g>
        ),
      };
    case 'horns':
      return {
        bg: '#2d3440',
        edge: '#141a22',
        glyph: (
          <g stroke="#d0d6df" {...STROKE}>
            <circle cx="14" cy="14" r="10" strokeWidth="1.2" />
            <path d="M9 17 a5 5 0 0 1 10 0 v2.5 h-10 z" />
            <path d="M14 15 v4.5" />
            <path d="M9 14 q-3 -1.5 -2.5 -6" />
            <path d="M19 14 q3 -1.5 2.5 -6" />
          </g>
        ),
      };
    case 'axes':
      return {
        bg: '#1d4f7a',
        edge: '#0b2a45',
        glyph: (
          <g stroke="#6fb4f0" {...STROKE}>
            <circle cx="14" cy="14" r="10" strokeWidth="1.2" />
            <path d="M8.5 20 L18.5 8.5" />
            <path d="M15.5 7.5 q6 0.5 5.5 6.5 q-3.5 0.5 -6 -1.5 z" fill="#6fb4f0" fillOpacity="0.35" />
          </g>
        ),
      };
  }
}

interface Props {
  reward: PillageReward;
  pillaged?: boolean;
  /** Burned province: a dark crossed-out stand-in that hides the printed icon. */
  destroyed?: boolean;
  size?: number;
}

/** Our own pillage reward token. Drawn over the printed icon of the board art, so the shuffled reward is always the one shown. */
export function RewardToken({ reward, pillaged, destroyed, size = 30 }: Props) {
  const l = look(reward);
  return (
    <div
      className="relative overflow-hidden rounded-[4px] shadow-[0_2px_5px_rgba(0,0,0,0.7)]"
      style={{
        width: size,
        height: size,
        background: destroyed ? '#120b0b' : l.bg,
        border: `2px solid ${destroyed ? '#5b1c1c' : l.edge}`,
        filter: pillaged && !destroyed ? 'grayscale(0.85) brightness(0.65)' : undefined,
      }}
    >
      {!destroyed && (
        <svg viewBox="0 0 28 28" width="100%" height="100%" aria-hidden>
          {l.glyph}
        </svg>
      )}
      {destroyed && <div className="absolute inset-0 grid place-items-center text-[16px] font-bold text-red-500">✖</div>}
      {pillaged && !destroyed && (
        <div className="absolute inset-0 grid place-items-center text-[17px] font-bold text-white [text-shadow:0_1px_3px_#000]">✔</div>
      )}
    </div>
  );
}
