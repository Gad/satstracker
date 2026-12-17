import { useState } from 'react';
import { Check, ChevronDown, Copy, Crosshair, MousePointer2, Satellite } from 'lucide-react';
import { CATEGORY_COLORS, CATEGORY_LABELS, groundTrackPath } from '../lib/orbital';
import type { OrbitSample, PropagatedState, TrackedObject } from '../types';

interface TelemetryPanelProps {
  object: TrackedObject | null;
  state: PropagatedState | null;
  samples: OrbitSample[];
  now: number;
  following: boolean;
  onFollow: () => void;
}

function coordinate(value: number, positive: string, negative: string): string {
  return `${Math.abs(value).toFixed(3)}° ${value >= 0 ? positive : negative}`;
}

function duration(milliseconds: number): string {
  const hours = Math.max(0, milliseconds) / 3_600_000;
  if (hours < 1) return `${Math.max(0, Math.round(hours * 60))}m`;
  if (hours < 48) return `${Math.floor(hours)}h ${Math.round((hours % 1) * 60)}m`;
  return `${Math.floor(hours / 24)}d ${Math.floor(hours % 24)}h`;
}

export function TelemetryPanel({ object, state, samples, now, following, onFollow }: TelemetryPanelProps) {
  const [copied, setCopied] = useState(false);

  const copyTle = async () => {
    if (!object) return;
    const text = `${object.line1}\n${object.line2}`;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        const successful = document.execCommand('copy');
        textarea.remove();
        if (!successful) throw new Error('Copy command was rejected');
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <aside className="side-panel telemetry-panel">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">OBJECT INSPECTOR</span>
          <h2>Live telemetry</h2>
        </div>
        {object && <span className="tracking-badge"><i /> TRACKING</span>}
      </div>

      {!object ? (
        <div className="inspector-empty">
          <MousePointer2 size={28} />
          <h3>No object selected</h3>
          <p>Select a marker in the orbital view or choose an object from the registry.</p>
        </div>
      ) : (
        <div className="inspector-content">
          <section className="selected-object">
            <div className="selected-object-title">
              <span
                className="selected-object-icon"
                style={{ color: CATEGORY_COLORS[object.category], borderColor: CATEGORY_COLORS[object.category] }}
              >
                <Satellite size={19} />
              </span>
              <div>
                <span className="object-category" style={{ color: CATEGORY_COLORS[object.category] }}>
                  {CATEGORY_LABELS[object.category]}
                </span>
                <h3>{object.name}</h3>
              </div>
            </div>
            <div className="object-identifiers">
              <span>NORAD <strong>{object.noradId}</strong></span>
              <span>SOURCE <strong>{object.groupId.toUpperCase()}</strong></span>
            </div>
            <div className="inspector-actions">
              <button className={following ? 'active' : ''} onClick={onFollow} aria-pressed={following}>
                <Crosshair size={14} /> {following ? 'Following' : 'Follow object'}
              </button>
              <button onClick={copyTle} title="Copy raw TLE element set">
                {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copied' : 'Copy TLE'}
              </button>
            </div>
          </section>

          <section className="telemetry-section">
            <div className="section-label">REAL-TIME STATE <span>SGP4</span></div>
            <div className="telemetry-grid">
              <div className="telemetry-cell">
                <span>ALTITUDE</span>
                <strong>{state ? Math.round(state.altitude).toLocaleString() : '—'}</strong>
                <small>KM</small>
              </div>
              <div className="telemetry-cell">
                <span>VELOCITY</span>
                <strong>{state ? state.velocity.toFixed(3) : '—'}</strong>
                <small>KM/S</small>
              </div>
              <div className="telemetry-cell">
                <span>LATITUDE</span>
                <strong className="coordinate-value">{state ? coordinate(state.latitude, 'N', 'S') : '—'}</strong>
              </div>
              <div className="telemetry-cell">
                <span>LONGITUDE</span>
                <strong className="coordinate-value">{state ? coordinate(state.longitude, 'E', 'W') : '—'}</strong>
              </div>
            </div>
          </section>

          <section className="ground-track-section">
            <div className="section-label">GROUND TRACK <span>1 ORBIT</span></div>
            <div className="ground-track-map">
              <svg viewBox="0 0 280 132" preserveAspectRatio="none" role="img" aria-label={`Ground track for ${object.name}`}>
                <defs>
                  <pattern id="map-grid" width="28" height="22" patternUnits="userSpaceOnUse">
                    <path d="M 28 0 L 0 0 0 22" fill="none" stroke="#28404a" strokeWidth="0.45" />
                  </pattern>
                </defs>
                <rect width="280" height="132" fill="#0a1117" />
                <rect width="280" height="132" fill="url(#map-grid)" />
                <path d="M0 66 H280 M140 0 V132" stroke="#38515b" strokeWidth="0.7" strokeDasharray="3 4" />
                <path d={groundTrackPath(samples)} fill="none" stroke={CATEGORY_COLORS[object.category]} strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
                {state && (
                  <circle
                    cx={((state.longitude + 180) / 360) * 280}
                    cy={((90 - state.latitude) / 180) * 132}
                    r="3.5"
                    fill="#ffd800"
                    stroke="#0a1117"
                    strokeWidth="1.5"
                    vectorEffect="non-scaling-stroke"
                  />
                )}
              </svg>
              <div className="map-coordinates"><span>180°W</span><span>0°</span><span>180°E</span></div>
            </div>
          </section>

          <section className="orbit-data-section">
            <div className="section-label">ORBITAL ELEMENTS</div>
            <dl className="orbit-data-list">
              <div><dt>Inclination</dt><dd>{object.inclination.toFixed(3)}°</dd></div>
              <div><dt>Period</dt><dd>{object.periodMinutes.toFixed(2)} min</dd></div>
              <div><dt>Eccentricity</dt><dd>{object.satrec.ecco.toFixed(5)}</dd></div>
              <div><dt>TLE age</dt><dd>{duration(now - object.epoch)}</dd></div>
              <div><dt>Epoch</dt><dd>{new Date(object.epoch).toISOString().slice(0, 16).replace('T', ' ')} UTC</dd></div>
            </dl>
          </section>

          <details className="tle-details">
            <summary>RAW ELEMENT SET <ChevronDown size={13} /></summary>
            <div>
              <code>{object.line1}</code>
              <code>{object.line2}</code>
            </div>
          </details>
        </div>
      )}
    </aside>
  );
}
