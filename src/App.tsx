import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Database,
  Grid3X3,
  Navigation,
  Orbit,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { CatalogPanel } from './components/CatalogPanel';
import { TelemetryPanel } from './components/TelemetryPanel';
import { TimeControls } from './components/TimeControls';
import { loadCatalog, parseCatalog } from './lib/catalog';
import { CATEGORY_COLORS, getOrbitSamples, propagateObject } from './lib/orbital';
import { OrbitalScene } from './scene/OrbitalScene';
import type { CatalogResponse, Category, TrackedObject } from './types';

interface TimeAnchor {
  anchorReal: number;
  anchorSimulation: number;
  paused: boolean;
  speed: number;
}

function dataAge(milliseconds: number): string {
  const minutes = Math.max(0, milliseconds) / 60_000;
  if (minutes < 1) return 'JUST NOW';
  if (minutes < 60) return `${Math.floor(minutes)}M AGO`;
  return `${Math.floor(minutes / 60)}H ${Math.floor(minutes % 60)}M AGO`;
}

export default function App() {
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<OrbitalScene | null>(null);
  const requestRef = useRef<AbortController | null>(null);
  const timeRef = useRef<TimeAnchor>({
    anchorReal: Date.now(),
    anchorSimulation: Date.now(),
    paused: false,
    speed: 1,
  });
  const [catalog, setCatalog] = useState<CatalogResponse | null>(null);
  const [objects, setObjects] = useState<TrackedObject[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sceneError, setSceneError] = useState<string | null>(null);
  const [categoryFilters, setCategoryFilters] = useState<Record<Category, boolean>>({
    station: true,
    satellite: true,
    debris: true,
  });
  const [groupFilters, setGroupFilters] = useState<Record<string, boolean>>({});
  const [showOrbits, setShowOrbits] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [autoRotate, setAutoRotate] = useState(false);
  const [following, setFollowing] = useState(false);
  const [timeControl, setTimeControl] = useState({ paused: false, speed: 1 });

  const getTime = useCallback(() => {
    const anchor = timeRef.current;
    return anchor.paused
      ? anchor.anchorSimulation
      : anchor.anchorSimulation + (Date.now() - anchor.anchorReal) * anchor.speed;
  }, []);

  const [clock, setClock] = useState(() => ({ simulation: getTime(), real: Date.now() }));

  useEffect(() => {
    const interval = window.setInterval(() => {
      setClock({ simulation: getTime(), real: Date.now() });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [getTime]);

  useEffect(() => {
    if (!containerRef.current) return;
    try {
      const scene = new OrbitalScene({
        container: containerRef.current,
        getTime,
        onSelect: (id) => {
          setSelectedId(id);
          setFollowing(false);
        },
      });
      sceneRef.current = scene;
    } catch (cause) {
      setSceneError(cause instanceof Error ? cause.message : 'WebGL could not be initialized');
    }
    return () => {
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, [getTime]);

  const refreshCatalog = useCallback(async () => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setLoading(true);
    setError(null);
    try {
      const response = await loadCatalog(controller.signal);
      const parsed = parseCatalog(response);
      if (parsed.length === 0) throw new Error('The catalog returned no valid TLE element sets');
      setCatalog(response);
      setObjects(parsed);
      setSelectedId((current) => {
        if (current && parsed.some((object) => object.id === current)) return current;
        return parsed.find((object) => object.noradId === '25544')?.id ?? parsed[0].id;
      });
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === 'AbortError') return;
      setError(cause instanceof Error ? cause.message : 'Unable to acquire live orbital data');
    } finally {
      if (requestRef.current === controller) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshCatalog();
    return () => requestRef.current?.abort();
  }, [refreshCatalog]);

  useEffect(() => {
    sceneRef.current?.setObjects(objects);
  }, [objects]);

  const visibleIds = useMemo(() => new Set(
    objects
      .filter((object) => categoryFilters[object.category] && groupFilters[object.groupId] !== false)
      .map((object) => object.id),
  ), [objects, categoryFilters, groupFilters]);

  useEffect(() => {
    sceneRef.current?.setVisibleIds(visibleIds);
    if (selectedId && objects.length > 0 && !visibleIds.has(selectedId)) setSelectedId(null);
  }, [visibleIds, selectedId, objects.length]);

  useEffect(() => {
    sceneRef.current?.setSelected(selectedId);
    setFollowing(false);
  }, [selectedId]);

  useEffect(() => sceneRef.current?.setShowOrbits(showOrbits), [showOrbits]);
  useEffect(() => sceneRef.current?.setShowGrid(showGrid), [showGrid]);
  useEffect(() => sceneRef.current?.setAutoRotate(autoRotate), [autoRotate]);

  const selectedObject = objects.find((object) => object.id === selectedId) ?? null;
  const selectedState = useMemo(
    () => selectedObject ? propagateObject(selectedObject, new Date(clock.simulation)) : null,
    [selectedObject, clock.simulation],
  );
  const trackBucket = Math.floor(clock.simulation / 30_000) * 30_000;
  const orbitSamples = useMemo(
    () => selectedObject ? getOrbitSamples(selectedObject, new Date(trackBucket), 96) : [],
    [selectedObject, trackBucket],
  );

  const anchorSimulation = () => {
    const current = getTime();
    timeRef.current.anchorSimulation = current;
    timeRef.current.anchorReal = Date.now();
    return current;
  };

  const togglePause = () => {
    const current = anchorSimulation();
    const paused = !timeRef.current.paused;
    timeRef.current.paused = paused;
    setTimeControl({ paused, speed: timeRef.current.speed });
    setClock({ simulation: current, real: Date.now() });
  };

  const changeSpeed = (speed: number) => {
    const current = anchorSimulation();
    timeRef.current.paused = false;
    timeRef.current.speed = speed;
    setTimeControl({ paused: false, speed });
    setClock({ simulation: current, real: Date.now() });
  };

  const goLive = () => {
    const now = Date.now();
    timeRef.current = { anchorReal: now, anchorSimulation: now, paused: false, speed: 1 };
    setTimeControl({ paused: false, speed: 1 });
    setClock({ simulation: now, real: now });
  };

  const toggleFollow = () => {
    if (!selectedId) return;
    const next = !following;
    setFollowing(next);
    sceneRef.current?.setFollow(next ? selectedId : null);
  };

  const resetView = () => {
    setFollowing(false);
    sceneRef.current?.resetView();
  };

  const feedStatus = error && objects.length === 0
    ? 'OFFLINE'
    : loading && !catalog
      ? 'SYNCING'
      : catalog?.stale
        ? 'CACHED TLE'
        : catalog?.errors.length
          ? 'PARTIAL DATA'
          : 'LIVE TLE';
  const warning = error && objects.length > 0
    ? error
    : catalog?.warning ?? (catalog?.errors.length ? `${catalog.errors.length} catalog source${catalog.errors.length > 1 ? 's' : ''} unavailable` : null);
  const updatedAt = catalog ? new Date(catalog.updatedAt) : null;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <span /><span /><span /><span /><span />
          </div>
          <div className="brand-copy">
            <strong>MISTRAL</strong>
            <span>ORBITAL COMMAND</span>
          </div>
        </div>
        <div className="mission-divider" />
        <div className="mission-ident">
          <span>EARTH ORBITAL PICTURE</span>
          <strong>MISSION CONTROL / 01</strong>
        </div>
        <div className="topbar-right">
          <div className={`feed-status ${feedStatus.toLowerCase().replaceAll(' ', '-')}`}>
            <i />
            <div>
              <strong>{feedStatus}</strong>
              <span>{updatedAt ? `UPDATED ${dataAge(clock.real - updatedAt.getTime())}` : 'CONTACTING CELESTRAK'}</span>
            </div>
          </div>
          <div className="header-clock">
            <strong>{new Date(clock.simulation).toISOString().slice(11, 19)}</strong>
            <span>UTC · {new Date(clock.simulation).toISOString().slice(0, 10)}</span>
          </div>
          <button className="refresh-button" onClick={() => void refreshCatalog()} disabled={loading} title="Refresh CelesTrak catalog">
            <RefreshCw size={16} className={loading ? 'spinning' : ''} />
            <span>SYNC</span>
          </button>
        </div>
      </header>

      <div className="workspace">
        <CatalogPanel
          catalog={catalog}
          objects={objects}
          selectedId={selectedId}
          visibleCount={visibleIds.size}
          categoryFilters={categoryFilters}
          groupFilters={groupFilters}
          onSelect={setSelectedId}
          onToggleCategory={(category) => setCategoryFilters((current) => ({ ...current, [category]: !current[category] }))}
          onToggleGroup={(groupId) => setGroupFilters((current) => ({ ...current, [groupId]: current[groupId] === false }))}
        />

        <main className="viewport">
          <div className="scene-container" ref={containerRef} />
          <div className="viewport-vignette" />
          <div className="viewport-heading">
            <span className="eyebrow">EARTH-CENTRIC / ECEF</span>
            <strong>ORBITAL PICTURE</strong>
            <small>WGS 84 · SGP4 PROPAGATION</small>
          </div>
          <div className="viewport-telemetry">
            <span>OBJECTS IN VIEW</span>
            <strong>{visibleIds.size.toLocaleString()}</strong>
            <small>{objects.length.toLocaleString()} CATALOGUED</small>
          </div>

          <div className="viewport-tools">
            <button onClick={() => sceneRef.current?.zoomBy(0.82)} title="Zoom in"><ZoomIn size={17} /></button>
            <button onClick={() => sceneRef.current?.zoomBy(1.22)} title="Zoom out"><ZoomOut size={17} /></button>
            <span />
            <button className={showOrbits ? 'active' : ''} onClick={() => setShowOrbits((value) => !value)} title="Toggle orbit and ground tracks" aria-pressed={showOrbits}><Orbit size={17} /></button>
            <button className={showGrid ? 'active' : ''} onClick={() => setShowGrid((value) => !value)} title="Toggle coordinate grid" aria-pressed={showGrid}><Grid3X3 size={16} /></button>
            <button className={autoRotate ? 'active' : ''} onClick={() => setAutoRotate((value) => !value)} title="Toggle automatic camera rotation" aria-pressed={autoRotate}><Navigation size={16} /></button>
            <span />
            <button onClick={resetView} title="Reset camera"><RotateCcw size={16} /></button>
          </div>

          <div className="scene-legend">
            {(Object.keys(CATEGORY_COLORS) as Category[]).map((category) => (
              <span key={category}><i style={{ background: CATEGORY_COLORS[category], boxShadow: `0 0 8px ${CATEGORY_COLORS[category]}` }} />{category.toUpperCase()}</span>
            ))}
          </div>
          <div className="scale-note">RADIAL ALTITUDE COMPRESSED<br />FOR VISUAL CLARITY</div>

          {warning && objects.length > 0 && (
            <div className="warning-toast"><AlertTriangle size={14} /><span>{warning}</span></div>
          )}

          <TimeControls
            paused={timeControl.paused}
            speed={timeControl.speed}
            now={clock.simulation}
            onTogglePause={togglePause}
            onSpeedChange={changeSpeed}
            onLive={goLive}
          />

          {loading && objects.length === 0 && (
            <div className="loading-overlay">
              <div className="radar-loader"><span /><i /></div>
              <span className="eyebrow">MISTRAL ORBITAL COMMAND</span>
              <h2>Acquiring orbital data</h2>
              <p>Contacting CelesTrak and decoding live element sets…</p>
              <div className="loading-track"><span /></div>
            </div>
          )}

          {(error && objects.length === 0 && !loading) || sceneError ? (
            <div className="loading-overlay error-overlay">
              <ShieldAlert size={34} />
              <span className="eyebrow">ACQUISITION FAILURE</span>
              <h2>{sceneError ? '3D view unavailable' : 'Unable to acquire catalog'}</h2>
              <p>{sceneError ?? error}</p>
              {!sceneError && <button onClick={() => void refreshCatalog()}><RefreshCw size={14} /> RETRY CONNECTION</button>}
            </div>
          ) : null}
        </main>

        <TelemetryPanel
          object={selectedObject}
          state={selectedState}
          samples={orbitSamples}
          now={clock.simulation}
          following={following}
          onFollow={toggleFollow}
        />
      </div>

      <footer className="statusbar">
        <span><i className="status-ok" /> SGP4 PROPAGATION NOMINAL</span>
        <span><Database size={11} /> SOURCE: CELESTRAK.ORG</span>
        <span>{catalog?.stale ? 'CACHED ELEMENT SETS' : 'EARTH FIXED FRAME'} · {objects.length.toLocaleString()} OBJECTS</span>
      </footer>
    </div>
  );
}
