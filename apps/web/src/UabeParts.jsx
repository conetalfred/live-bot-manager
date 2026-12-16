import React from 'react';

export function UabeSidebar({ items, value, onChange, fileName }) {
  const counts = {};
  items.forEach(i => { counts[i.type] = (counts[i.type] || 0) + 1; });
  const types = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  return <aside className="uabe-side">
    <h4>Archivo y componentes</h4>
    <div className="uabe-file" title={fileName}>▣ {fileName || 'AssetBundle'}</div>
    <button type="button" className={!value ? 'on' : ''} onClick={() => onChange('')}>Todos los objetos<i>{items.length}</i></button>
    {types.map(([t, n]) => <button type="button" key={t} className={value === t ? 'on' : ''} onClick={() => onChange(t)}>{t}<i>{n}</i></button>)}
  </aside>;
}

export function UIcon({ k }) {
  const g = { scene: '▣', export: '⇪', import: '⇩', edit: '☰', plugins: '⚙', add: '＋', remove: '✕', zip: '▤' }[k] || '•';
  return <i className={'uicon ' + k} aria-hidden="true">{g}</i>;
}

export function UabeExplorer({ bundleName, files, value, onChange }) {
  return <aside className="uabe-explorer">
    <div className="uabe-exp-head">Workspace Explorer</div>
    <div className="uabe-tree">
      <button type="button" className={'uabe-root' + (!value ? ' on' : '')} title={bundleName} onClick={() => onChange('')}>{bundleName || 'AssetBundle'}</button>
      {files.map(f => <button type="button" key={f} className={'uabe-leaf' + (value === f ? ' on' : '')} title={f} onClick={() => onChange(f)}>{f}</button>)}
    </div>
  </aside>;
}
