import { useEffect, useMemo, useRef, useState } from 'react';
import { Radio, Satellite, Search, Trash2 } from 'lucide-react';
import { CATEGORY_COLORS, CATEGORY_LABELS } from '../lib/orbital';
import type { CatalogResponse, Category, TrackedObject } from '../types';

interface CatalogPanelProps {
  catalog: CatalogResponse | null;
  objects: TrackedObject[];
  selectedId: string | null;
  visibleCount: number;
  categoryFilters: Record<Category, boolean>;
  groupFilters: Record<string, boolean>;
  onSelect: (id: string) => void;
  onToggleCategory: (category: Category) => void;
  onToggleGroup: (groupId: string) => void;
}

const categoryIcons = {
  station: Radio,
  satellite: Satellite,
  debris: Trash2,
};

export function CatalogPanel({
  catalog,
  objects,
  selectedId,
  visibleCount,
  categoryFilters,
  groupFilters,
  onSelect,
  onToggleCategory,
  onToggleGroup,
}: CatalogPanelProps) {
  const [search, setSearch] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.key === '/' && target?.tagName !== 'INPUT' && target?.tagName !== 'TEXTAREA') {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  const filteredObjects = useMemo(() => {
    const query = search.trim().toLowerCase();
    const order: Record<Category, number> = { station: 0, satellite: 1, debris: 2 };
    return objects
      .filter((object) => !query || `${object.name} ${object.noradId} ${object.groupLabel}`.toLowerCase().includes(query))
      .sort((a, b) => order[a.category] - order[b.category] || a.name.localeCompare(b.name));
  }, [objects, search]);

  return (
    <aside className="side-panel catalog-panel">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">LIVE CATALOG</span>
          <h2>Tracked objects</h2>
        </div>
        <span className="count-badge">{visibleCount}</span>
      </div>

      <label className="search-field">
        <Search size={15} />
        <input
          ref={searchRef}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Find object or NORAD ID"
          aria-label="Find object or NORAD ID"
        />
        <kbd>/</kbd>
      </label>

      <section className="filter-section">
        <div className="section-label">OBJECT CLASS</div>
        <div className="category-filters">
          {(Object.keys(categoryIcons) as Category[]).map((category) => {
            const Icon = categoryIcons[category];
            const count = objects.filter((object) => object.category === category).length;
            return (
              <button
                key={category}
                className={`category-filter ${categoryFilters[category] ? 'active' : ''}`}
                style={{ '--category-color': CATEGORY_COLORS[category] } as React.CSSProperties}
                onClick={() => onToggleCategory(category)}
                aria-pressed={categoryFilters[category]}
              >
                <Icon size={15} />
                <span>{CATEGORY_LABELS[category]}</span>
                <small>{count}</small>
              </button>
            );
          })}
        </div>
      </section>

      <details className="source-filter" open>
        <summary>
          <span className="section-label">CATALOG SOURCES</span>
          <span className="summary-meta">{catalog?.groups.length ?? 0}</span>
        </summary>
        <div className="source-list">
          {catalog?.groups.map((group) => {
            const enabled = groupFilters[group.id] !== false;
            return (
              <button
                key={group.id}
                className={`source-filter-row ${enabled ? 'active' : ''}`}
                onClick={() => onToggleGroup(group.id)}
                aria-pressed={enabled}
              >
                <span className="check-box">{enabled ? '✓' : ''}</span>
                <span>{group.label}</span>
                <small>{group.records.length}</small>
              </button>
            );
          })}
        </div>
      </details>

      <div className="object-list-heading">
        <span className="section-label">OBJECT REGISTRY</span>
        <span>{filteredObjects.length} MATCHES</span>
      </div>
      <div className="object-list">
        {filteredObjects.slice(0, 60).map((object) => (
          <button
            key={object.id}
            className={`object-row ${selectedId === object.id ? 'selected' : ''}`}
            style={{ '--category-color': CATEGORY_COLORS[object.category] } as React.CSSProperties}
            onClick={() => onSelect(object.id)}
          >
            <span className="object-status-dot" />
            <span className="object-row-copy">
              <strong>{object.name}</strong>
              <small>NORAD {object.noradId} · {object.groupLabel}</small>
            </span>
            <span className="object-row-id">{object.id}</span>
          </button>
        ))}
        {filteredObjects.length === 0 && (
          <div className="empty-list">No catalog objects match “{search}”.</div>
        )}
      </div>
      {filteredObjects.length > 60 && (
        <div className="list-footer">REFINE SEARCH · FIRST 60 OF {filteredObjects.length} SHOWN</div>
      )}
    </aside>
  );
}
