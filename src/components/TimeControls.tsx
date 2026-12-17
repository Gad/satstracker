import { Pause, Play, Radio } from 'lucide-react';

interface TimeControlsProps {
  paused: boolean;
  speed: number;
  now: number;
  onTogglePause: () => void;
  onSpeedChange: (speed: number) => void;
  onLive: () => void;
}

export function TimeControls({ paused, speed, now, onTogglePause, onSpeedChange, onLive }: TimeControlsProps) {
  return (
    <div className="time-controls">
      <button className="time-play" onClick={onTogglePause} title={paused ? 'Resume simulation' : 'Pause simulation'}>
        {paused ? <Play size={15} fill="currentColor" /> : <Pause size={15} fill="currentColor" />}
      </button>
      <div className="time-readout">
        <span>{paused ? 'SIMULATION HOLD' : 'MISSION TIME · UTC'}</span>
        <strong>{new Date(now).toISOString().slice(11, 19)}</strong>
      </div>
      <div className="speed-controls" aria-label="Simulation speed">
        {[1, 10, 100].map((value) => (
          <button
            key={value}
            className={speed === value && !paused ? 'active' : ''}
            onClick={() => onSpeedChange(value)}
            aria-pressed={speed === value && !paused}
          >
            {value}×
          </button>
        ))}
      </div>
      <button className={`live-button ${!paused && speed === 1 ? 'active' : ''}`} onClick={onLive}>
        <Radio size={13} /> LIVE
      </button>
    </div>
  );
}
