import React from 'react';

const emptyPlan = { code: '', name: '', description: '', duration_days: 30, price_usd: 0, active: false };

export default function IpaSigner({ api, token, isAdmin }) {
  const [plans, setPlans] = React.useState([]);
  const [codes, setCodes] = React.useState([]);
  const [activations, setActivations] = React.useState([]);
  const [adminActivations, setAdminActivations] = React.useState([]);
  const [draft, setDraft] = React.useState(emptyPlan);
  const [email, setEmail] = React.useState('');
  const [planId, setPlanId] = React.useState('');
  const [code, setCode] = React.useState('');
  const [udid, setUdid] = React.useState('');
  const [issuedCode, setIssuedCode] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [notice, setNotice] = React.useState('');
  const [error, setError] = React.useState('');
  const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };

  async function load() {
    setError('');
    try {
      const endpoints = isAdmin
        ? ['/api/v1/ipa-signer/admin/plans', '/api/v1/ipa-signer/admin/codes', '/api/v1/ipa-signer/admin/activations']
        : ['/api/v1/ipa-signer/plans', '/api/v1/ipa-signer/status'];
      const responses = await Promise.all(endpoints.map(path => fetch(api + path, { headers })));
      const bodies = await Promise.all(responses.map(response => response.json().catch(() => ({}))));
      const failed = responses.findIndex(response => !response.ok);
      if (failed >= 0) throw new Error(bodies[failed].message || 'No se pudo cargar ALFRED IPA SIGNER.');
      setPlans(bodies[0].plans || []);
      if (isAdmin) { setCodes(bodies[1].codes || []); setAdminActivations(bodies[2].activations || []); }
      else setActivations(bodies[1].activations || []);
    } catch (e) { setError(e.message); }
  }
  React.useEffect(() => { load(); }, [isAdmin]);

  async function request(path, method, body) {
    const response = await fetch(api + path, { method, headers, body: JSON.stringify(body) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.message || 'No se pudo completar la operación.');
    return result;
  }
  async function savePlan(e) {
    e.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      await request('/api/v1/ipa-signer/admin/plans', 'POST', { ...draft, duration_days: Number(draft.duration_days), price_usd: Number(draft.price_usd) });
      setDraft(emptyPlan); setNotice('Plan creado correctamente.'); await load();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  async function issueCode(e) {
    e.preventDefault(); setBusy(true); setError(''); setNotice(''); setIssuedCode('');
    try {
      const result = await request('/api/v1/ipa-signer/admin/codes', 'POST', { plan_id: Number(planId), email });
      setIssuedCode(result.code); setNotice(result.message); setEmail(''); await load();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  async function activate(e) {
    e.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      const result = await request('/api/v1/ipa-signer/activate', 'POST', { code, udid });
      setNotice(result.message); setCode(''); await load();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  async function changeActivation(item, status) {
    setBusy(true); setError(''); setNotice('');
    try {
      await request('/api/v1/ipa-signer/admin/activations/' + item.id + '/status', 'PATCH', { status });
      setNotice(status === 'suspended' ? 'Activación suspendida.' : 'Activación reactivada.');
      await load();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  async function revokeCode(item) {
    if (!window.confirm('¿Revocar este código?')) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await request('/api/v1/ipa-signer/admin/codes/' + item.id + '/revoke', 'PATCH', {});
      setNotice('Código revocado.'); await load();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }

  async function togglePlan(plan) {
    setBusy(true); setError(''); setNotice('');
    try {
      await request('/api/v1/ipa-signer/admin/plans/' + plan.id, 'PATCH', { name: plan.name, description: plan.description || '', duration_days: plan.duration_days, price_usd: Number(plan.price_usd), active: !plan.active });
      setNotice('Estado del plan actualizado.'); await load();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }

  return <div className="admin-section">
    <div className="admin-section-head"><div><span className="hero-tag">SERVICIO DE FIRMA Y ACTIVACIÓN</span><h2>ALFRED IPA SIGNER</h2><p>Planes, códigos individuales y registro de UDID.</p></div><button className="refresh-button" onClick={load}>Actualizar</button></div>
    {error && <div className="admin-feedback">{error}</div>}
    {notice && <div className="admin-feedback">{notice}</div>}
    {issuedCode && <div className="panel"><h3>Código creado · copiar ahora</h3><p className="muted">Por seguridad, el código completo solo se muestra una vez.</p><code style={{fontSize:18,wordBreak:'break-all'}}>{issuedCode}</code><button className="auth-submit" type="button" onClick={()=>navigator.clipboard?.writeText(issuedCode)}>Copiar código</button></div>}
    {isAdmin ? <>
      <div className="admin-plan-grid">{plans.map(plan=><article className="panel admin-plan" key={plan.id}><div className="plan-period">{plan.active?'ACTIVO':'OCULTO'}</div><h3>{plan.name}</h3><p className="muted">{plan.description || 'Plan de ALFRED IPA SIGNER'}</p><strong>US$ {Number(plan.price_usd).toFixed(2)}</strong><p>{plan.duration_days} días</p><button className="auth-submit" disabled={busy} onClick={()=>togglePlan(plan)}>{plan.active?'Desactivar':'Activar'} plan</button></article>)}</div>
      <form className="panel assign-form" onSubmit={savePlan}><h3>Crear plan de firma</h3><div className="android-create-fields">
        <label>Código único<input required value={draft.code} onChange={e=>setDraft(p=>({...p,code:e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g,'')}))} placeholder="ipa-30-days"/></label>
        <label>Nombre<input required minLength="2" value={draft.name} onChange={e=>setDraft(p=>({...p,name:e.target.value}))} placeholder="Plan 30 días"/></label>
        <label>Duración en días<input required type="number" min="1" max="3660" value={draft.duration_days} onChange={e=>setDraft(p=>({...p,duration_days:e.target.value}))}/></label>
        <label>Precio USD<input required type="number" min="0" step="0.01" value={draft.price_usd} onChange={e=>setDraft(p=>({...p,price_usd:e.target.value}))}/></label>
      </div><label>Descripción<input value={draft.description} onChange={e=>setDraft(p=>({...p,description:e.target.value}))}/></label><label className="admin-toggle"><input type="checkbox" checked={draft.active} onChange={e=>setDraft(p=>({...p,active:e.target.checked}))}/> Publicar plan</label><button className="auth-submit" disabled={busy}>Crear plan</button></form>
      <form className="panel assign-form" onSubmit={issueCode}><h3>Generar código de cliente</h3><label>Plan<select required value={planId} onChange={e=>setPlanId(e.target.value)}><option value="">Selecciona un plan</option>{plans.filter(p=>p.active).map(p=><option key={p.id} value={p.id}>{p.name} · {p.duration_days} días · US$ {Number(p.price_usd).toFixed(2)}</option>)}</select></label><label>Correo del cliente (opcional)<input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="cliente@correo.com"/></label><button className="auth-submit" disabled={busy || !planId}>Generar código</button><p className="muted">El envío por correo se conectará cuando configuremos el servicio de email. Por ahora copia el código y entrégalo manualmente.</p></form>
      <div className="panel admin-table-wrap"><h3>Códigos generados</h3><div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>Plan</th><th>Correo</th><th>Estado</th><th>Fecha</th><th>Acción</th></tr></thead><tbody>{codes.map(item=><tr key={item.id}><td>{item.plan_name} · {item.duration_days} días</td><td>{item.user_email || 'Sin asignar'}</td><td>{item.status}</td><td>{new Date(item.created_at).toLocaleDateString()}</td><td>{item.status === 'available' ? <button type="button" className="auth-submit" disabled={busy} onClick={()=>revokeCode(item)}>Revocar</button> : '—'}</td></tr>)}</tbody></table></div></div>
      <div className="panel admin-table-wrap"><h3>Dispositivos y activaciones</h3><div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>Cliente</th><th>Plan</th><th>UDID</th><th>Estado</th><th>Vence</th><th>Acción</th></tr></thead><tbody>{adminActivations.map(item=><tr key={item.id}><td>{item.user_email}</td><td>{item.plan_name}</td><td>{item.udid}</td><td>{item.status}</td><td>{new Date(item.ends_at).toLocaleDateString()}</td><td>{item.status === 'active' ? <button type="button" className="auth-submit" disabled={busy} onClick={()=>changeActivation(item,'suspended')}>Suspender</button> : item.status === 'suspended' && new Date(item.ends_at) > new Date() ? <button type="button" className="auth-submit" disabled={busy} onClick={()=>changeActivation(item,'active')}>Reactivar</button> : '—'}</td></tr>)}</tbody></table></div>{!adminActivations.length && <p className="muted">Todavía no hay activaciones registradas.</p>}</div>
    </> : <>
      <section className="ipa-gbox-shell">
        <header className="ipa-gbox-header">
          <div className="ipa-gbox-brand"><span className="ipa-gbox-mark">A</span><div><strong>ALFRED <em>IPA SIGNER</em></strong><small>LIVE BOT MANAGER</small></div></div>
          <span className="ipa-gbox-pill">FIRMA Y ACTIVACIÓN</span>
        </header>
        <div className="ipa-gbox-content">
          <h1>Activación personalizada de ALFRED IPA SIGNER</h1>
          <p className="ipa-gbox-intro">Administra la activación de tu dispositivo iPhone o iPad con un código individual. Selecciona un plan disponible y registra el UDID de tu dispositivo para validar tu acceso.</p>
          <div className="ipa-gbox-links">
            <a href="#ipa-plans">➜ Ver planes disponibles</a>
            <a href="#ipa-activation">➜ Activar mi dispositivo</a>
          </div>
          <section className="ipa-gbox-plans" id="ipa-plans">
            <h2>Planes disponibles</h2>
            {plans.filter(p=>p.active).length ? <div className="ipa-gbox-plan-list">{plans.filter(p=>p.active).map(p=><article className="ipa-gbox-plan" key={p.id}><div><strong>{p.name}</strong><small>{p.description || 'Acceso a ALFRED IPA SIGNER'}</small></div><b>US$ {Number(p.price_usd).toFixed(2)}</b><span>{p.duration_days} días</span></article>)}</div> : <p className="ipa-gbox-muted">No hay planes publicados en este momento.</p>}
            <p className="ipa-gbox-muted">Adquiere tu código mediante el canal de venta indicado por el administrador. El pago en línea todavía no está conectado.</p>
          </section>
          <form className="ipa-gbox-form" id="ipa-activation" onSubmit={activate}>
            <h2>Registrar dispositivo</h2>
            <label htmlFor="ipa-udid">UDID del iPhone o iPad</label>
            <input id="ipa-udid" required value={udid} onChange={e=>setUdid(e.target.value.trim())} placeholder="Introduce el UDID de tu dispositivo" autoCapitalize="characters"/>
            <label htmlFor="ipa-code">Código de autorización</label>
            <input id="ipa-code" required value={code} onChange={e=>setCode(e.target.value.toUpperCase())} placeholder="Introduce tu código de activación" autoCapitalize="characters"/>
            <button className="ipa-gbox-submit" disabled={busy}>{busy?'Validando…':'Comenzar activación'}</button>
          </form>
          <div className="ipa-gbox-note"><strong>Importante</strong><p>La activación valida tu código y registra el UDID. La firma e instalación de archivos IPA requiere una integración adicional con credenciales de distribución autorizadas de Apple.</p></div>
          <section className="ipa-gbox-history"><h2>Mis activaciones</h2>{activations.length ? <div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>Plan</th><th>UDID</th><th>Estado</th><th>Vence</th></tr></thead><tbody>{activations.map(item=><tr key={item.id}><td>{item.plan_name}</td><td>{item.udid}</td><td>{item.status}</td><td>{item.ends_at?new Date(item.ends_at).toLocaleDateString():'—'}</td></tr>)}</tbody></table></div> : <p className="ipa-gbox-muted">Todavía no tienes dispositivos activados.</p>}</section>
        </div>
      </section>
    </>}
    <div className="panel"><h3>Estado de la firma</h3><p className="muted">Esta primera fase administra planes, códigos y dispositivos. La firma e instalación de IPA se conectará con credenciales de distribución autorizadas; no se comparten certificados empresariales ni se promete instalación universal.</p></div>
  </div>;
}
