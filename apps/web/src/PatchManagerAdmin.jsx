import React from 'react';
import { CloudUpload, Package, KeyRound, RefreshCw, Pencil, Trash2, Eye, EyeOff, CheckCircle2, XCircle } from 'lucide-react';

const endpoint = '/api/v1/admin/patch-manager';
const emptyPatch = { name: '', description: '', category: 'Free Fire', route: '' };

export default function PatchManagerAdmin({ API, token }) {
  const [tab, setTab] = React.useState('patches');
  const [patches, setPatches] = React.useState([]);
  const [keys, setKeys] = React.useState([]);
  const [form, setForm] = React.useState(emptyPatch);
  const [file, setFile] = React.useState(null);
  const [editing, setEditing] = React.useState(null);
  const [editFile, setEditFile] = React.useState(null);
  const [keyLabel, setKeyLabel] = React.useState('');
  const [keyDays, setKeyDays] = React.useState(30);
  const [newKey, setNewKey] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const [notice, setNotice] = React.useState('');
  const headers = React.useMemo(() => ({ Authorization: 'Bearer ' + token }), [token]);

  async function request(path, options = {}) {
    const response = await fetch(API + endpoint + path, { ...options, headers: { ...headers, ...(options.headers || {}) } });
    const data = response.status === 204 ? {} : await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || data.error || 'No se pudo completar la operación.');
    return data;
  }
  const loadPatches = React.useCallback(async () => {
    const data = await request('/patches');
    setPatches(data.patches || []);
  }, [API, headers]);
  const loadKeys = React.useCallback(async () => {
    const data = await request('/keys');
    setKeys(data.keys || []);
  }, [API, headers]);
  async function refresh() {
    setError(''); setNotice('');
    try { await Promise.all([loadPatches(), loadKeys()]); }
    catch (e) { setError(e.message); }
  }
  React.useEffect(() => { refresh(); }, [loadPatches, loadKeys]);

  async function publish(e) {
    e.preventDefault();
    if (!file) { setError('Selecciona el archivo del Patch.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      const body = new FormData();
      Object.entries(form).forEach(([k, v]) => body.append(k, v));
      body.append('file', file);
      await request('/patches', { method: 'POST', body });
      setForm(emptyPatch); setFile(null);
      const input = document.getElementById('patch-upload-file'); if (input) input.value = '';
      setNotice('Patch publicado. Ya está disponible para los usuarios con KEY activa.');
      await loadPatches();
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  async function saveEdit(e) {
    e.preventDefault(); if (!editing) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await request('/patches/' + editing.id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
        name: editing.name, description: editing.description, category: editing.category, route: editing.route
      }) });
      if (editFile) {
        const body = new FormData(); body.append('file', editFile);
        await request('/patches/' + editing.id + '/file', { method: 'PUT', body });
      }
      setEditing(null); setEditFile(null); setNotice('Patch actualizado correctamente.'); await loadPatches();
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  async function togglePatch(patch, enabled) {
    setBusy(true); setError(''); setNotice('');
    try { await request('/patches/' + patch.id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled }) }); setNotice(enabled ? 'Patch activado.' : 'Patch desactivado.'); await loadPatches(); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  async function deletePatch(patch) {
    if (!window.confirm('¿Desactivar el Patch "' + patch.name + '"?')) return;
    setBusy(true); setError('');
    try { await request('/patches/' + patch.id, { method: 'DELETE' }); setNotice('Patch desactivado.'); await loadPatches(); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  async function createKey(e) {
    e.preventDefault(); setBusy(true); setError(''); setNotice('');
    try { const data = await request('/keys', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ label: keyLabel, days: Number(keyDays) }) }); setNewKey(data.key?.key || ''); setKeyLabel(''); setNotice('KEY creada. Cópiala ahora: por seguridad no se vuelve a mostrar completa.'); await loadKeys(); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  async function revokeKey(key) {
    if (!window.confirm('¿Revocar esta KEY? El usuario perderá el acceso inmediatamente.')) return;
    setBusy(true); setError('');
    try { await request('/keys/' + key.id, { method: 'DELETE' }); setNotice('KEY revocada.'); await loadKeys(); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  const field = (label, value, onChange, props = {}) => <label className="field-label">{label}<input value={value} onChange={onChange} {...props}/></label>;

  return <section className="admin-section patch-manager-admin">
    <div className="admin-section-head">
      <div><span className="hero-tag">CENTRO DE CONTROL · PATCH MANAGER</span><h2>Administrar Patches</h2><p>Publica archivos, actualiza versiones, controla su visibilidad y administra las KEY individuales desde este panel.</p></div>
      <button className="refresh-button" type="button" onClick={refresh}><RefreshCw size={15}/> Actualizar</button>
    </div>
    <div className="patch-admin-tabs">
      <button type="button" className={tab==='patches'?'active':''} onClick={()=>setTab('patches')}><Package size={17}/> Patches ({patches.length})</button>
      <button type="button" className={tab==='keys'?'active':''} onClick={()=>setTab('keys')}><KeyRound size={17}/> KEY de usuarios ({keys.length})</button>
    </div>
    {error && <div className="admin-feedback error">{error}</div>}
    {notice && <div className="admin-feedback success">{notice}</div>}
    {tab==='patches' ? <>
      <form className="panel patch-publish-form" onSubmit={publish}>
        <div className="patch-form-title"><CloudUpload size={20}/><div><h3>Publicar nuevo Patch</h3><p>El archivo aparecerá en el catálogo de la IPA al actualizar.</p></div></div>
        <div className="patch-form-grid">
          {field('Nombre del Patch',form.name,e=>setForm(v=>({...v,name:e.target.value})),{required:true,placeholder:'Ej. AIMBOT BRAVE'})}
          {field('Ruta de destino',form.route,e=>setForm(v=>({...v,route:e.target.value})),{required:true,placeholder:'Ej. files/patch/config'})}
          <label className="field-label">Juego<select value={form.category} onChange={e=>setForm(v=>({...v,category:e.target.value}))}><option>Free Fire</option><option>Free Fire Max</option></select></label>
          <label className="field-label patch-file-label">Archivo del Patch<input id="patch-upload-file" type="file" required onChange={e=>setFile(e.target.files?.[0] || null)}/><small>{file ? file.name + ' · ' + (file.size/1024).toFixed(1) + ' KB' : 'Selecciona el archivo que recibirán los usuarios.'}</small></label>
          <label className="field-label patch-description">Descripción<textarea value={form.description} onChange={e=>setForm(v=>({...v,description:e.target.value}))} rows="3" placeholder="Descripción del paquete (opcional)"/></label>
        </div>
        <button className="auth-submit" type="submit" disabled={busy || !form.name.trim() || !form.route.trim() || !file}><CloudUpload size={17}/> {busy?'Publicando…':'PUBLICAR EN CATÁLOGO'}</button>
      </form>
      <div className="patch-admin-list-head"><h3>Paquetes publicados</h3><span>{patches.length} paquetes</span></div>
      <div className="patch-admin-list">
        {patches.map(p=><article className="panel patch-admin-card" key={p.id}>
          <div className="patch-admin-card-top"><div className="patch-admin-icon"><Package size={22}/></div><div className="patch-admin-name"><h3>{p.name}</h3><small>ID {p.id.slice(0,8).toUpperCase()} · {p.original_filename}</small></div><span className={'state-pill '+(p.enabled?'is-active':'')}>{p.enabled?'ACTIVO':'OCULTO'}</span></div>
          <div className="patch-admin-meta"><span>SECCIÓN</span><b>{p.category}</b><span>VERSIÓN</span><b>v{p.version}</b><span>TAMAÑO</span><b>{(Number(p.size_bytes||0)/1024/1024).toFixed(2)} MB</b><span>RUTA</span><b className="patch-route">{p.route}</b></div>
          <div className="patch-admin-actions">
            <button type="button" onClick={()=>{setEditing({...p});setEditFile(null);}}><Pencil size={16}/> Editar</button>
            <button type="button" className="danger" onClick={()=>deletePatch(p)}><Trash2 size={16}/> Desactivar</button>
            <label className="patch-enable-toggle"><input type="checkbox" checked={!!p.enabled} onChange={e=>togglePatch(p,e.target.checked)} disabled={busy}/> {p.enabled?'Visible para usuarios':'Oculto para usuarios'}</label>
          </div>
        </article>)}
        {!patches.length && <div className="panel patch-empty">Todavía no hay Patches publicados.</div>}
      </div>
      {editing && <div className="patch-edit-backdrop"><form className="panel patch-edit-modal" onSubmit={saveEdit}>
        <h3>Editar paquete</h3>
        {field('Nombre',editing.name,e=>setEditing(v=>({...v,name:e.target.value})),{required:true})}
        {field('Ruta de destino',editing.route,e=>setEditing(v=>({...v,route:e.target.value})),{required:true})}
        <label className="field-label">Juego<select value={editing.category} onChange={e=>setEditing(v=>({...v,category:e.target.value}))}><option>Free Fire</option><option>Free Fire Max</option></select></label>
        <label className="field-label">Descripción<textarea rows="3" value={editing.description||''} onChange={e=>setEditing(v=>({...v,description:e.target.value}))}/></label>
        <label className="field-label">Reemplazar archivo (opcional)<input type="file" onChange={e=>setEditFile(e.target.files?.[0]||null)}/><small>Al subir otro archivo se crea una nueva versión.</small></label>
        <div className="patch-modal-actions"><button type="button" className="refresh-button" onClick={()=>setEditing(null)}>Cancelar</button><button className="auth-submit" disabled={busy}>Guardar cambios</button></div>
      </form></div>}
    </> : <>
      <form className="panel patch-key-form" onSubmit={createKey}>
        <div className="patch-form-title"><KeyRound size={20}/><div><h3>Crear KEY de acceso</h3><p>Cada cliente recibe su propia KEY con vencimiento independiente.</p></div></div>
        {field('Nombre del cliente (opcional)',keyLabel,e=>setKeyLabel(e.target.value),{placeholder:'Nombre del usuario'})}
        <label className="field-label">Duración<select value={keyDays} onChange={e=>setKeyDays(Number(e.target.value))}><option value="1">1 día</option><option value="7">7 días</option><option value="15">15 días</option><option value="30">30 días</option><option value="60">60 días</option><option value="90">90 días</option><option value="180">180 días</option><option value="365">365 días</option></select></label>
        <button className="auth-submit" disabled={busy}><KeyRound size={17}/> GENERAR KEY INDIVIDUAL</button>
      </form>
      {newKey && <div className="panel patch-new-key"><b>KEY creada — cópiala ahora</b><code>{newKey}</code><button type="button" className="refresh-button" onClick={()=>navigator.clipboard?.writeText(newKey)}>Copiar KEY</button></div>}
      <div className="patch-admin-list-head"><h3>KEY de usuarios</h3><span>{keys.length} registros</span></div>
      <div className="patch-admin-list">
        {keys.map(k=><article className="panel patch-key-card" key={k.id}><div><b>{k.label||'Usuario sin nombre'}</b><code>{k.key}</code><small>Vence: {k.expires_at?new Date(k.expires_at).toLocaleString():'—'}</small></div><span className={'state-pill '+(!k.revoked && new Date(k.expires_at)>new Date()?'is-active':'')}>{k.revoked?'REVOCADA':new Date(k.expires_at)>new Date()?'ACTIVA':'VENCIDA'}</span><button type="button" className="danger" onClick={()=>revokeKey(k)} disabled={k.revoked}><XCircle size={16}/> Revocar</button></article>)}
        {!keys.length && <div className="panel patch-empty">Todavía no hay KEY registradas.</div>}
      </div>
    </>}
  </section>;
}
