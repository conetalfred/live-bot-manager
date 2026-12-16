import React from 'react';
import { Eye, Upload, Download, List, Puzzle, Plus, Minus, Folder, FolderOpen, ChevronDown, ChevronRight, ChevronUp, Wrench } from 'lucide-react';

export function UabeSidebar() { return null; }

export function UIcon({ k }) {
  const map = {
    scene: <Eye size={18} strokeWidth={2.4}/>,
    export: <Upload size={17} strokeWidth={2.6}/>,
    import: <Download size={17} strokeWidth={2.6}/>,
    edit: <List size={18} strokeWidth={2.8}/>,
    plugins: <Puzzle size={18} strokeWidth={2.4}/>,
    add: <Plus size={18} strokeWidth={3}/>,
    remove: <Minus size={18} strokeWidth={3.4}/>,
    zip: <Download size={16} strokeWidth={2.6}/>
  };
  return <i className={'uic ' + k} aria-hidden="true">{map[k] || null}</i>;
}

export function UabeExplorer({ bundleName, files, value, onChange, tab, types, type, onType }) {
  const [open, setOpen] = React.useState(true);
  return <aside className="ua-exp">
    <button type="button" className="ua-exp-head" onClick={() => setOpen(o => !o)} aria-expanded={open}>
      <Folder size={22} className="ua-red"/><b>Workspace Explorer</b>{open ? <ChevronUp size={20} className="ua-red"/> : <ChevronDown size={20} className="ua-red"/>}
    </button>
    {open && tab === 'tree' && <div className="ua-tree">
      {types.map(([t, n]) => <button type="button" key={t} className={'ua-row' + (type === t ? ' on' : '')} onClick={() => onType(type === t ? '' : t)}><span>{t} ({n})</span></button>)}
    </div>}
    {open && tab !== 'tree' && <div className="ua-tree">
      <button type="button" className={'ua-row ua-root' + (!value ? ' on-soft' : '')} title={bundleName} onClick={() => onChange('')}><ChevronDown size={16}/><FolderOpen size={20} className="ua-yel"/><span>{bundleName || 'AssetBundle'}</span></button>
      {files.map(f => <button type="button" key={f} className={'ua-row ua-leaf' + (value === f ? ' on' : '')} title={f} onClick={() => onChange(value === f ? '' : f)}><ChevronRight size={16}/><Folder size={20} className="ua-yel"/><span>{f}</span></button>)}
    </div>}
    {open && <div className="ua-mark"><img src="/assets/alfred_ios/icons/hero_logo.webp" alt=""/><b>UABE<em>Avalonia</em></b><span>Unity • Shaders • Tools</span></div>}
  </aside>;
}

export function UabeMenuBar({ open, setOpen, menus }) {
  const defs = [['file', 'File', <FolderOpen size={22}/>], ['view', 'View', <Eye size={22}/>], ['tools', 'Tools', <Wrench size={22}/>]];
  return <nav className="ua-menu">{defs.map(([k, label, icon]) => <div className="ua-menu-item" key={k}>
    <button type="button" className={'ua-menu-btn' + (open === k ? ' on' : '')} onClick={e => { e.stopPropagation(); setOpen(open === k ? '' : k); }}>{icon}<span>{label}</span></button>
    {open === k && <div className="ua-drop" onClick={e => e.stopPropagation()}>{menus[k].map(it => <button type="button" key={it.label} disabled={it.disabled} onClick={() => { setOpen(''); it.onClick(); }}>{it.checked !== undefined && <i className={'ua-chk' + (it.checked ? ' on' : '')}/>}{it.label}</button>)}</div>}
  </div>)}</nav>;
}
