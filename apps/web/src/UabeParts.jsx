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
