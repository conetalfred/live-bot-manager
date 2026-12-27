import React from 'react';
import LiveClipper from './LiveClipper.jsx';
import PatchManagerAdmin from './PatchManagerAdmin.jsx';
import IpaSigner from './IpaSigner.jsx';
import { ChevronRight,
  Activity, LayoutDashboard, Smartphone, RadioTower, Scissors, Users, FolderOpen,
  CreditCard, Settings, Menu, Bell, Search, CircleHelp, Monitor, Eye, EyeOff, Home,
  ArrowRight, ShieldCheck, Zap, LogOut, LockKeyhole, Mail, UserRound, Package, Sun, Moon
} from 'lucide-react';

const configuredApi = (import.meta.env.VITE_API_URL || 'https://live-bot-managerapi-production-328864f4.up.railway.app').trim().split(/[?#]/, 1)[0];
const API = configuredApi.replace(/^https:\/\/live-bot-managerapi-production\.up\.railway\.app(?=\/|$)/i, 'https://live-bot-managerapi-production-328864f4.up.railway.app').replace(/\/+$/, '').replace(/\/api\/v1$/i, '');
import { FreeFireStore, NexPoxyStore } from './Store.jsx';
import { UabeExplorer, UIcon, UabeMenuBar } from './UabeParts.jsx';
import { listZipImages, readZipImage, describeDumps, findDumps, uploadName } from './uabeZip.js';
const navigation = [
  [LayoutDashboard, 'Panel principal'],
  [CreditCard, 'VENTAS FREE FIRE'],
  [Zap, 'VENTAS NEX POXY'],
  [Smartphone, 'Laboratorio Android'],
  [FolderOpen, 'UNITY WORKSPACE'],
  [RadioTower, 'Gestión de LIVE'],
  [Scissors, 'LIVE Clipper'],
  [CreditCard, 'Mi suscripción'],
  [Smartphone, 'ALFRED IPA SIGNER']
];

function AuthScreen({ onAuthenticated }) {
  const [mode, setMode] = React.useState('login');
  const [name, setName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const [apiStatus, setApiStatus] = React.useState('checking');
  const [previewProducts, setPreviewProducts] = React.useState([]);
  const [catalogExpanded, setCatalogExpanded] = React.useState(false);
  const [catalogLoading, setCatalogLoading] = React.useState(true);
  const [catalogError, setCatalogError] = React.useState(false);
  const [catalogSlide, setCatalogSlide] = React.useState(0);
  const [unityPublicImage, setUnityPublicImage] = React.useState(null);
  const catalogItems = React.useMemo(() => [...previewProducts, ...(unityPublicImage ? [{id:'unity-workspace-preview',name:'Unity Workspace',unityImage:unityPublicImage}] : [])], [previewProducts, unityPublicImage]);

  React.useEffect(() => {
    if (catalogItems.length < 2) return;
    const timer = setInterval(() => setCatalogSlide(current => (current + 1) % catalogItems.length), 3200);
    return () => clearInterval(timer);
  }, [catalogItems.length]);

  React.useEffect(() => {
    let alive = true;
    fetch(API + '/api/v1/store/free-fire', { headers: { Accept: 'application/json' } })
      .then(r => r.ok ? r.json() : Promise.reject(new Error('catalog_unavailable')))
      .then(data => { if (alive) { setPreviewProducts(Array.isArray(data.products) ? data.products : []); setCatalogError(false); } })
      .catch(() => { if (alive) { setPreviewProducts([]); setCatalogError(true); } })
      .finally(() => { if (alive) setCatalogLoading(false); });
    return () => { alive = false; };
  }, []);

  React.useEffect(() => { let alive=true; fetch(API+'/api/v1/store/unity-presentation',{cache:'no-store'}).then(r=>r.ok?r.json():Promise.reject()).then(data=>{if(alive)setUnityPublicImage(data.image||null);}).catch(()=>{}); return()=>{alive=false;}; }, []);

  React.useEffect(() => {
    if (!API) { setApiStatus('missing'); return; }
    fetch(API + '/health').then(r => { if (!r.ok) throw new Error(); return r.json(); })
      .then(d => setApiStatus(d.status === 'ok' ? 'online' : 'error'))
      .catch(() => setApiStatus('error'));
  }, []);

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (!API) { setError('La dirección de la API no está configurada.'); return; }
    setBusy(true);
    try {
      const endpoint = API + '/api/v1/auth/' + (mode === 'login' ? 'login' : 'register');
      const response = await fetch(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ name, email, password })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const detail = data.message || data.error || 'No se pudo completar la solicitud.';
        throw new Error(detail + ' (HTTP ' + response.status + ' · ' + endpoint + ')');
      }
      localStorage.setItem('lbm_token', data.token);
      onAuthenticated(data);
    } catch (err) { setError(err.message || 'No se pudo conectar con el servidor.'); }
    finally { setBusy(false); }
  }

  return <div className="auth-shell">
    <div className="auth-visual">
      <div className="auth-brand"><img className="auth-logo-image" src="/assets/alfred_ios/icons/logo.webp" alt="Alfred"/><div><b>Alfred <em>iOS</em></b><span>LIVE BOT MANAGER</span></div></div>
      <div className="auth-copy">
        <div className="auth-kicker"><span className="live-pulse" /> ALFRED iOS · ACCESO A LA PLATAFORMA</div>
        <h1>Administra tu plataforma.<br/><em>Todo en un solo lugar.</em></h1>
        <p>Administra tus herramientas, automatizaciones y transmisiones desde una plataforma creada para crecer contigo.</p>
        <div className="auth-feature"><span><Zap size={17}/></span><div><b>Un espacio. Todo conectado.</b><small>Organización inteligente de tus herramientas LIVE.</small></div></div>
        <div className="auth-feature"><span><ShieldCheck size={17}/></span><div><b>Acceso protegido</b><small>Tu cuenta y tus operaciones en un solo lugar.</small></div></div>
      </div>
      <div className="auth-visual-footer">LIVE BOT MANAGER <span>·</span> PLATAFORMA SaaS</div>
      <div className="auth-glow glow-a"/><div className="auth-glow glow-b"/>
    </div>
    <div className="auth-side">
      <div className="auth-side-top"><span className={apiStatus === 'online' ? 'api-indicator online' : 'api-indicator'} /> {apiStatus === 'online' ? 'SISTEMA CONECTADO' : apiStatus === 'checking' ? 'CONECTANDO…' : 'SERVIDOR NO DISPONIBLE'}</div>
      <div className="auth-mobile-hero"><div className="auth-mobile-emblem"><img src="/assets/alfred_ios/icons/logo.webp" alt="Logo oficial Alfred"/></div><div className="auth-mobile-eyebrow">ALFRED · TU CENTRO DE CONTROL</div><h1>Tu mundo digital.<br/><em>Bajo tu control.</em></h1><p>Tus herramientas, servicios y espacios de trabajo. Todo conectado en una sola plataforma.</p></div>
      <section className="unity-public-preview" aria-label="Vista previa pública de Unity Workspace">
        <div className="unity-public-heading"><span>UNITY WORKSPACE</span><h2>Conoce el espacio de trabajo antes de suscribirte</h2><p>Así se ve la herramienta que tendrás al activar tu plan.</p></div>
        {unityPublicImage
          ? <img className="unity-public-image" src={unityPublicImage} alt="Vista previa pública de Unity Workspace" loading="eager"/>
          : <div className="unity-public-placeholder">La imagen de presentación de Unity Workspace se está cargando.</div>}
      </section>
      <section className="auth-catalog" aria-label="Catálogo de productos">
        <div className="auth-catalog-heading"><div><span>ALFRED STORE</span><h2>Descubre nuestros productos</h2><p>Explora lo que tenemos disponible antes de crear tu cuenta.</p></div><b>{catalogLoading ? 'Cargando…' : `${catalogItems.length} ${catalogItems.length === 1 ? 'producto' : 'productos'}`}</b></div>
        {catalogLoading && catalogItems.length === 0 ? <p className="auth-catalog-empty">Cargando catálogo…</p> : catalogItems.length === 0 ? <p className="auth-catalog-empty">{catalogError ? 'No se pudo cargar el catálogo. Inténtalo de nuevo en unos momentos.' : 'Próximamente encontrarás aquí nuestros productos.'}</p> : <div className="auth-carousel">
          <div className="auth-carousel-window">
            <div className="auth-carousel-track" style={{transform: `translateX(-${catalogSlide * 100}%)`}}>
              {catalogItems.map(product => {
                const preview = product.previews?.find(item => item?.url);
                return <article className="auth-catalog-item auth-carousel-card" key={product.id}>
                  <div className="auth-catalog-media">
                    {product.unityImage
                      ? <img src={product.unityImage} alt="Vista previa de Unity Workspace" loading="eager"/>
                      : preview?.kind === 'video'
                      ? <video src={preview.url} muted playsInline autoPlay loop preload="metadata"/>
                      : preview?.url
                        ? <img src={preview.url} alt={product.name} loading="lazy"/>
                        : <img src="/assets/alfred_ios/icons/logo.webp" alt="" />}
                  </div>
                  <div className="auth-catalog-info"><strong>{product.name}</strong></div>
                </article>;
              })}
            </div>
          </div>
          {catalogItems.length > 1 && <div className="auth-carousel-controls">
            <button type="button" aria-label="Producto anterior" onClick={() => setCatalogSlide(current => (current - 1 + catalogItems.length) % catalogItems.length)}>‹</button>
            <div>{catalogItems.map((product,index) => <button type="button" key={product.id} aria-label={`Ver producto ${index+1}`} className={index === catalogSlide ? 'active' : ''} onClick={() => setCatalogSlide(index)}/>)}</div>
            <button type="button" aria-label="Producto siguiente" onClick={() => setCatalogSlide(current => (current + 1) % catalogItems.length)}>›</button>
          </div>}
        </div>}
        <p className="auth-catalog-note">Crea tu cuenta para continuar con tus compras.</p>
      </section>
      <div className="auth-card">
        <div className="auth-overline">{mode === 'login' ? 'BIENVENIDO DE NUEVO' : 'EMPIEZA AHORA'}</div>
        <h2>{mode === 'login' ? 'Inicia sesión' : 'Crea tu cuenta'}</h2>
        <p className="auth-subtitle">{mode === 'login' ? 'Ingresa tus datos para continuar.' : 'Regístrate para acceder a tu espacio de trabajo.'}</p>
        <form onSubmit={submit}>
          {mode === 'register' && <label className="field-label">Nombre completo<div className="field-wrap"><UserRound size={17}/><input value={name} onChange={e=>setName(e.target.value)} placeholder="Tu nombre" autoComplete="name" required minLength={2}/></div></label>}
          <label className="field-label">Correo electrónico<div className="field-wrap"><Mail size={17}/><input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="nombre@correo.com" autoComplete="email" required/></div></label>
          <label className="field-label">Contraseña<div className="field-wrap"><LockKeyhole size={17}/><input type={showPassword?'text':'password'} value={password} onChange={e=>setPassword(e.target.value)} placeholder="Mínimo 10 caracteres" autoComplete={mode==='login'?'current-password':'new-password'} minLength={mode==='register'?10:1} required/><button className="show-password" type="button" onClick={()=>setShowPassword(!showPassword)} aria-label="Mostrar contraseña">{showPassword?<EyeOff size={17}/>:<Eye size={17}/>}</button></div></label>
          {error && <div className="auth-error">{error}</div>}
          <button className="auth-submit" disabled={busy}>{busy ? 'Procesando…' : mode === 'login' ? 'Entrar a mi cuenta' : 'Crear cuenta'} <ArrowRight size={17}/></button>
        </form>
        <div className="auth-switch">{mode === 'login' ? '¿Todavía no tienes cuenta?' : '¿Ya tienes una cuenta?'} <button onClick={()=>{setMode(mode==='login'?'register':'login');setError('');}}>{mode === 'login' ? 'Regístrate' : 'Inicia sesión'}</button></div>
        <div className="auth-divider"><span>ACCESO SEGURO</span></div>
        <div className="auth-terms"><ShieldCheck size={14}/> Tus datos se transmiten de forma protegida.</div>
      </div>
      <div className="auth-bottom">© 2026 ALFRED iOS <span>·</span> Todos los derechos reservados</div>
    </div>
  </div>;
}


const adminNavigation = [
  [Package, 'PATCH MANAGER'],
  [ShieldCheck, 'Administración'],
  [Users, 'Usuarios'],
  [CreditCard, 'Planes y suscripciones'],
  [Package, 'Imagen de Unity']
];

function AdminSection({ section, token }) {
  const [data, setData] = React.useState(null);
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [prices, setPrices] = React.useState({});
  const [assign, setAssign] = React.useState({ email: '', plan_code: 'monthly', days: 30 });
  const [subscriptions, setSubscriptions] = React.useState([]);
  const [newPlan, setNewPlan] = React.useState({ code:'unity-monthly', name:'Unity mensual', billing_period:'monthly', price_usd:'', max_live_connections:1, max_stored_events:300, unity_enabled:true, active:false });
  const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
  const load = React.useCallback(async () => {
    setError('');
    try {
      const paths = section === 'Administración'
        ? ['/api/v1/admin/overview']
        : section === 'Usuarios'
          ? ['/api/v1/admin/users']
          : ['/api/v1/admin/plans', '/api/v1/admin/subscriptions'];
      const results = await Promise.all(paths.map(path => fetch(API + path, { headers })));
      const bodies = await Promise.all(results.map(r => r.json()));
      const failed = results.findIndex(r => !r.ok);
      if (failed >= 0) throw new Error(bodies[failed].message || 'No se pudieron cargar los datos.');
      setData(bodies[0]);
      if (bodies[1]?.subscriptions) setSubscriptions(bodies[1].subscriptions);
      if (bodies[0].plans) {
        const activePaidPlans = bodies[0].plans.filter(p => p.unity_enabled && Number(p.price_usd) > 0);
        setPrices(Object.fromEntries(bodies[0].plans.map(p => [p.code, { name: p.name, price_usd: p.price_usd, max_live_connections: p.max_live_connections ?? 1, max_stored_events: p.max_stored_events ?? 300, unity_enabled: !!p.unity_enabled, active: p.active }])));
        setAssign(current => ({
          ...current,
          plan_code: activePaidPlans.some(p => p.code === current.plan_code) ? current.plan_code : (activePaidPlans[0]?.code || '')
        }));
      }
    } catch (e) { setError(e.message); }
  }, [section, token]);
  React.useEffect(() => { load(); }, [load]);
  async function createPlan(e) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const response=await fetch(API+'/api/v1/admin/plans',{method:'POST',headers,body:JSON.stringify({...newPlan,price_usd:Number(newPlan.price_usd)})});
      const body=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(body.message||'No se pudo crear el plan.');
      setNewPlan({code:'',name:'',billing_period:'monthly',price_usd:'',max_live_connections:1,max_stored_events:300,unity_enabled:true,active:false});
      await load();
    } catch(e){setError(e.message);} finally{setBusy(false);}
  }
  async function savePlan(code) {
    setBusy(true); setError('');
    try {
      const response = await fetch(API + '/api/v1/admin/plans/' + encodeURIComponent(code), { method: 'PATCH', headers, body: JSON.stringify(prices[code]) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || 'No se pudo guardar el plan.');
      await load();
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  async function updateSubscription(id, action, days = 30) {
    setBusy(true); setError('');
    try {
      const response = await fetch(API + '/api/v1/admin/subscriptions/' + id, { method: 'PATCH', headers, body: JSON.stringify({ action, days }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || 'No se pudo actualizar la suscripción.');
      await load();
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  async function activateSubscription(e) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const response = await fetch(API + '/api/v1/admin/subscriptions', { method: 'POST', headers, body: JSON.stringify(assign) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || 'No se pudo activar la suscripción.');
      setAssign({ ...assign, email: '' });
      await load();
      setError('Suscripción activada correctamente.');
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  return <div className="admin-section">
    <div className="admin-section-head"><div><span className="hero-tag">CONTROL DEL PROPIETARIO</span><h2>{section}</h2><p>Gestiona el funcionamiento comercial de LIVE BOT MANAGER.</p></div><button className="refresh-button" onClick={load}>Actualizar</button></div>
    {error && <div className="admin-feedback">{error}</div>}
    {!data && !error && <div className="panel">Cargando información…</div>}
    {data && section === 'Administración' && <div className="admin-stats">
      <article><small>USUARIOS REGISTRADOS</small><strong>{data.users}</strong></article>
      <article><small>SUSCRIPCIONES ACTIVAS</small><strong>{data.activeSubscriptions}</strong></article>
      <article><small>PENDIENTES</small><strong>{data.pendingSubscriptions}</strong></article>
      <article><small>VALOR DE PLANES ACTIVOS</small><strong>US$ {Number(data.activePlanValueUsd).toFixed(2)}</strong></article>
    </div>}
    {data && section === 'Usuarios' && <div className="panel admin-table-wrap"><h3>Usuarios registrados</h3><div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>Usuario</th><th>Correo</th><th>Plan</th><th>Estado</th><th>Registro</th></tr></thead><tbody>{data.users.map(u=><tr key={u.id}><td>{u.name}</td><td>{u.email}</td><td>{u.plan_name || 'Sin plan'}</td><td><span className={'state-pill '+(u.subscription_status==='active'?'is-active':'')}>{u.subscription_status || 'Sin suscripción'}</span></td><td>{new Date(u.created_at).toLocaleDateString()}</td></tr>)}</tbody></table></div></div>}
    {data && section === 'Planes y suscripciones' && <>
      <div className="admin-plan-grid">{data.plans.map(plan=><article className="panel admin-plan" key={plan.code}>
        <div className="plan-period">{plan.billing_period === 'monthly' ? 'MENSUAL' : 'ANUAL'}</div>
        <label>Nombre del plan<input value={prices[plan.code]?.name ?? plan.name} onChange={e=>setPrices(p=>({...p,[plan.code]:{...p[plan.code],name:e.target.value}}))}/></label>
        <label>Precio (USD)<input type="number" min="0" step="0.01" value={prices[plan.code]?.price_usd ?? plan.price_usd} onChange={e=>setPrices(p=>({...p,[plan.code]:{...p[plan.code],price_usd:e.target.value}}))}/></label>
        <label>Conexiones LIVE permitidas<input type="number" min="1" max="100" step="1" value={prices[plan.code]?.max_live_connections ?? plan.max_live_connections ?? 1} onChange={e=>setPrices(p=>({...p,[plan.code]:{...p[plan.code],max_live_connections:Number(e.target.value)}}))}/></label>
        <label>Eventos guardados en historial<input type="number" min="50" max="10000" step="50" value={prices[plan.code]?.max_stored_events ?? plan.max_stored_events ?? 300} onChange={e=>setPrices(p=>({...p,[plan.code]:{...p[plan.code],max_stored_events:Number(e.target.value)}}))}/></label>
        <label className="admin-toggle"><input type="checkbox" checked={prices[plan.code]?.unity_enabled ?? !!plan.unity_enabled} onChange={e=>setPrices(p=>({...p,[plan.code]:{...p[plan.code],unity_enabled:e.target.checked}}))}/> Incluye acceso a Unity Workspace</label>
        <label className="admin-toggle"><input type="checkbox" checked={prices[plan.code]?.active ?? plan.active} onChange={e=>setPrices(p=>({...p,[plan.code]:{...p[plan.code],active:e.target.checked}}))}/> Plan visible para compra</label>
        <button className="auth-submit" disabled={busy} onClick={()=>savePlan(plan.code)}>Guardar cambios</button>
      </article>)}</div>

      <form className="panel assign-form" onSubmit={createPlan}>
        <h3>Crear un nuevo plan</h3><p className="muted">Configura un plan mensual o anual. Marca Unity Workspace para que las suscripciones de este plan desbloqueen el editor.</p>
        <div className="android-create-fields">
          <label>Código único<input required pattern="[a-zA-Z0-9_-]{2,40}" value={newPlan.code} onChange={e=>setNewPlan(p=>({...p,code:e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g,'')}))} placeholder="unity-monthly"/></label>
          <label>Nombre del plan<input required minLength="2" maxLength="100" value={newPlan.name} onChange={e=>setNewPlan(p=>({...p,name:e.target.value}))} placeholder="Unity mensual"/></label>
          <label>Período<select value={newPlan.billing_period} onChange={e=>setNewPlan(p=>({...p,billing_period:e.target.value}))}><option value="monthly">Mensual</option><option value="yearly">Anual</option></select></label>
          <label>Precio (USD)<input required type="number" min="0.01" max="100000" step="0.01" value={newPlan.price_usd} onChange={e=>setNewPlan(p=>({...p,price_usd:e.target.value}))}/></label>
        </div>
        <label className="admin-toggle"><input type="checkbox" checked={newPlan.unity_enabled} onChange={e=>setNewPlan(p=>({...p,unity_enabled:e.target.checked}))}/> Incluye Unity Workspace</label>
        <label className="admin-toggle"><input type="checkbox" checked={newPlan.active} onChange={e=>setNewPlan(p=>({...p,active:e.target.checked}))}/> Publicar plan para compra</label>
        <button className="auth-submit" disabled={busy}>Crear plan</button>
      </form>
      <div className="panel admin-table-wrap"><h3>Solicitudes y suscripciones</h3><div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>Usuario</th><th>Plan</th><th>Referencia / nota</th><th>Estado</th><th>Vence</th><th>Acciones</th></tr></thead><tbody>{subscriptions.map(s=><tr key={s.id}><td><b>{s.user_name}</b><br/><small>{s.user_email}</small></td><td>{s.plan_name}<br/><small>US$ {Number(s.price_usd).toFixed(2)}</small><br/><small>{s.billing_period==='yearly'?'Anual':'Mensual'}</small></td><td><small>{s.provider_reference || 'Sin referencia'}</small>{s.request_note && <p className="muted">{s.request_note}</p>}{s.reviewed_by_name && <small>Revisó: {s.reviewed_by_name}</small>}</td><td><span className={'state-pill '+(s.status==='active'?'is-active':'')}>{s.status==='pending'?'Pendiente':s.status==='active'?'Activa':s.status==='rejected'?'Rechazada':s.status==='cancelled'?'Cancelada':s.status}</span></td><td>{s.ends_at?new Date(s.ends_at).toLocaleDateString():'Sin fecha'}</td><td className="subscription-actions">{s.status==='pending' ? <><button disabled={busy} onClick={()=>updateSubscription(s.id,'approve')}>Aprobar</button><button disabled={busy} onClick={()=>updateSubscription(s.id,'reject')}>Rechazar</button></> : s.status==='active' ? <><button disabled={busy} onClick={()=>updateSubscription(s.id,'extend',30)}>+30 días</button><button disabled={busy} onClick={()=>updateSubscription(s.id,'cancel')}>Cancelar</button></> : ['expired','cancelled'].includes(s.status) ? <button disabled={busy} onClick={()=>updateSubscription(s.id,'activate',30)}>Reactivar 30 días</button> : <span>—</span>}</td></tr>)}</tbody></table></div></div>
      <form className="panel assign-form" onSubmit={activateSubscription}><h3>Activar Unity Workspace manualmente</h3><p className="muted">Asigna un plan Unity aunque esté oculto para la compra pública. El acceso se activa por los días que indiques.</p>
        <label>Correo del usuario<input type="email" required value={assign.email} onChange={e=>setAssign(a=>({...a,email:e.target.value}))} placeholder="usuario@correo.com"/></label>
        <label>Plan<select required disabled={!data.plans.some(p=>p.unity_enabled && Number(p.price_usd)>0)} value={assign.plan_code} onChange={e=>setAssign(a=>({...a,plan_code:e.target.value}))}>{data.plans.filter(p=>p.unity_enabled && Number(p.price_usd)>0).map(p=><option key={p.code} value={p.code}>{p.name} · US$ {Number(p.price_usd).toFixed(2)}{p.unity_enabled?' · Unity Workspace':''}</option>)}</select></label>
        {!data.plans.some(p=>p.unity_enabled && Number(p.price_usd)>0) && <p className="muted">No hay planes Unity configurados con precio. Crea uno y marca “Incluye acceso a Unity Workspace”; puedes dejarlo oculto para compra.</p>}
        <label>Duración en días<input type="number" min="1" max="3660" value={assign.days} onChange={e=>setAssign(a=>({...a,days:Number(e.target.value)}))}/></label>
        <button className="auth-submit" disabled={busy || !data.plans.some(p=>p.unity_enabled && Number(p.price_usd)>0)}>Activar Unity Workspace</button>
      </form>
    </>}
  </div>;
}



function SalesSection({ section, token }) {
  const [customers, setCustomers] = React.useState([]);
  const [sales, setSales] = React.useState([]);
  const [products, setProducts] = React.useState([]);
  const [customerForm, setCustomerForm] = React.useState({ name: '', contact: '', notes: '' });
  const [saleForm, setSaleForm] = React.useState({ customer_id: '', access_key: '', duration_days: 30, notes: '' });
  const [productForm, setProductForm] = React.useState({ name: '', description: '', price: 0 });
  const [productFile, setProductFile] = React.useState(null);
  const [productPreviews, setProductPreviews] = React.useState([]);
  const [nexMedia, setNexMedia] = React.useState([]);
  const [nexPrices, setNexPrices] = React.useState({7:0,15:0,30:0});
  const [nexMediaFiles, setNexMediaFiles] = React.useState([]);
  const [error, setError] = React.useState('');
  const [message, setMessage] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
  const load = React.useCallback(async () => {
    setError('');
    try {
      if (section === 'VENTAS NEX POXY') {
        const response = await fetch(API + '/api/v1/admin/nex-poxy', { headers });
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.message || 'No se pudieron cargar los clientes y las ventas.');
        setCustomers(body.customers || []);
        setSales(body.sales || []);
        setNexMedia(body.media || []);
        setNexPrices(body.prices || {7:0,15:0,30:0});
        setSaleForm(current => ({ ...current, customer_id: current.customer_id || String(body.customers?.[0]?.id || '') }));
      } else {
        const response = await fetch(API + '/api/v1/admin/free-fire-products', { headers });
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.message || 'No se pudo cargar el catálogo.');
        setProducts(body.products || []);
      }
    } catch (e) { setError(e.message); }
  }, [section, token]);
  React.useEffect(() => { load(); }, [load]);

  async function addNexPoxyMedia(e) {
    e.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      for(const file of nexMediaFiles) {
        const kind=file.type.startsWith('video/')?'video':file.type.startsWith('image/')?'image':'';
        if(!kind)throw new Error('Solo puedes seleccionar imágenes o videos.');
        const response=await fetch(API+'/api/v1/admin/nex-poxy/media/upload-url',{method:'POST',headers,body:JSON.stringify({kind,fileName:file.name,contentType:file.type,size:file.size})});
        const body=await response.json().catch(()=>({}));
        if(!response.ok)throw new Error(body.message||'No se pudo preparar la carga.');
        const uploaded=await fetch(body.url,{method:'PUT',headers:{'Content-Type':file.type},body:file});
        if(!uploaded.ok)throw new Error('No se pudo subir '+file.name+'.');
        const saved=await fetch(API+'/api/v1/admin/nex-poxy/media',{method:'POST',headers,body:JSON.stringify({key:body.key,kind,caption:file.name})});
        const savedBody=await saved.json().catch(()=>({}));
        if(!saved.ok)throw new Error(savedBody.message||'No se pudo guardar el medio.');
      }
      setNexMediaFiles([]);const input=document.getElementById('nex-poxy-media-input');if(input)input.value='';
      setMessage('Imágenes y videos de Nex Poxy publicados.');await load();
    } catch(e){setError(e.message);} finally{setBusy(false);}
  }
  async function deleteNexPoxyMedia(id) {
    setBusy(true);setError('');
    try {const response=await fetch(API+'/api/v1/admin/nex-poxy/media/'+id,{method:'DELETE',headers});const body=await response.json().catch(()=>({}));if(!response.ok)throw new Error(body.message||'No se pudo eliminar el medio.');await load();}
    catch(e){setError(e.message);}finally{setBusy(false);}
  }
  async function createCustomer(e) {
    e.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      const response = await fetch(API + '/api/v1/admin/nex-poxy/customers', { method: 'POST', headers, body: JSON.stringify(customerForm) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.message || 'No se pudo guardar el cliente.');
      setCustomerForm({ name: '', contact: '', notes: '' });
      setMessage('Cliente guardado correctamente.');
      await load();
      setSaleForm(current => ({ ...current, customer_id: String(body.customer.id) }));
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  async function createSale(e) {
    e.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      const response = await fetch(API + '/api/v1/admin/nex-poxy/sales', { method: 'POST', headers, body: JSON.stringify({ ...saleForm, customer_id: Number(saleForm.customer_id), duration_days: Number(saleForm.duration_days) }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.message || 'No se pudo registrar la venta.');
      setSaleForm(current => ({ ...current, access_key: '', notes: '', duration_days: 30 }));
      setMessage(body.message || 'Venta registrada.');
      await load();
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  async function saveProduct(product, addedMedia = []) {
    setBusy(true); setError(''); setMessage('');
    try {
      const previewKeys=[...(product.preview_keys||[])];
      if(previewKeys.length+addedMedia.length>5)throw new Error('Cada producto puede tener hasta 5 imágenes o videos de muestra.');
      for(const media of addedMedia)previewKeys.push({key:await uploadFreeFireAsset(media,media.type.startsWith('video/')?'video':'image'),kind:media.type.startsWith('video/')?'video':'image'});
      const response = await fetch(API + '/api/v1/admin/free-fire-products/' + product.id, { method: 'PATCH', headers, body: JSON.stringify({ name: product.name, description: product.description || '', price: Number(product.price), active: product.active, file_key: product.file_key || null, file_name: product.file_name || null, file_type: product.file_type || null, file_size: product.file_size || null, preview_keys: previewKeys }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.message || 'No se pudo actualizar el producto.');
      setMessage('Producto actualizado con sus imágenes y videos.');
      await load();
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  async function uploadFreeFireAsset(file, kind) {
    const response = await fetch(API + '/api/v1/admin/free-fire-products/upload', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': file.type || 'application/octet-stream', 'X-Upload-Kind': kind, 'X-Upload-Filename': encodeURIComponent(file.name) },
      body: file
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.message || 'No se pudo subir ' + file.name + '.');
    if (!body.key) throw new Error('El servidor no confirmó el guardado de ' + file.name + '.');
    return body.key;
  }
  async function addProduct(e) {
    e.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      let fileKey = null;
      if (productFile) fileKey = await uploadFreeFireAsset(productFile, 'file');
      const previewKeys = [];
      for (const media of productPreviews) previewKeys.push({ key: await uploadFreeFireAsset(media, media.type.startsWith('video/') ? 'video' : 'image'), kind: media.type.startsWith('video/') ? 'video' : 'image' });
      const payload = { ...productForm, price: Number(productForm.price), file_key: fileKey, file_name: productFile?.name || null, file_type: productFile?.type || null, file_size: productFile?.size || null, preview_keys: previewKeys };
      const response = await fetch(API + '/api/v1/admin/free-fire-products', { method: 'POST', headers, body: JSON.stringify(payload) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.message || 'No se pudo crear el producto.');
      setProductForm({ name: '', description: '', price: 0 }); setProductFile(null); setProductPreviews([]);
      const fileInput = document.getElementById('free-fire-product-file'); const mediaInput = document.getElementById('free-fire-product-media');
      if (fileInput) fileInput.value = ''; if (mediaInput) mediaInput.value = '';
      setMessage('Producto y archivos subidos correctamente.'); await load();
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  if (section === 'VENTAS NEX POXY') return <div className="admin-section sales-console nex-console">
    <div className="admin-section-head"><div><span className="hero-tag">CONTROL DE ACCESOS · NEX POXY</span><h2>VENTAS NEX POXY</h2><p>Registra clientes, entrega una IPA compartida y asigna una KEY individual en cada venta. Las renovaciones usan una KEY nueva.</p></div><button className="refresh-button" onClick={load}>Actualizar</button></div>
    {error && <div className="auth-error">{error}</div>}{message && <div className="admin-feedback">{message}</div>}
    <form className="panel assign-form sales-card nex-price-card" onSubmit={async e=>{e.preventDefault();setBusy(true);setError('');setMessage('');try{const response=await fetch(API+'/api/v1/admin/nex-poxy/prices',{method:'PUT',headers,body:JSON.stringify(nexPrices)});const body=await response.json().catch(()=>({}));if(!response.ok)throw new Error(body.message||'No se pudieron guardar los precios.');setNexPrices(body.prices||nexPrices);setMessage('Precios de Nex Poxy actualizados.');}catch(err){setError(err.message);}finally{setBusy(false);}}}>
      <div className="sales-card-heading"><span className="sales-card-icon">00</span><div><h3>Precios de Nex Poxy</h3><p className="muted">Configura lo que verán los clientes en la tienda.</p></div></div>
      <div className="sales-workflow-grid">{[7,15,30].map(days=><label key={days}>{days} días · Precio USD<input type="number" min="0" max="1000000" step="0.01" required value={nexPrices[days]??0} onChange={e=>setNexPrices(v=>({...v,[days]:e.target.value}))}/></label>)}</div>
      <button className="auth-submit" disabled={busy}>{busy?'Guardando…':'Guardar precios Nex Poxy'}</button>
    </form>
    <form className="panel assign-form sales-card media-manager-card" onSubmit={addNexPoxyMedia}><div className="sales-card-heading"><span className="sales-card-icon">01</span><div><h3>Contenido promocional</h3><p className="muted">Imágenes y videos visibles en la tienda de Nex Poxy.</p></div></div><p className="muted">Sube material promocional que se mostrará en la tienda pública. Imágenes: hasta 15 MB; videos: hasta 200 MB.</p><label>Seleccionar imágenes o videos<input id="nex-poxy-media-input" type="file" accept="image/*,video/*" multiple onChange={e=>setNexMediaFiles(Array.from(e.target.files||[]))}/></label>{nexMediaFiles.length>0&&<p className="muted">{nexMediaFiles.length} archivo(s) seleccionados.</p>}<button className="auth-submit" disabled={busy||!nexMediaFiles.length}>{busy?'Subiendo…':'Publicar medios Nex Poxy'}</button></form>
    {nexMedia.length>0&&<div className="panel sales-card published-media-card"><div className="sales-card-heading"><span className="sales-card-icon">02</span><div><h3>Medios publicados</h3><p className="muted">Administra el material que aparece en la tienda.</p></div></div><div className="sales-media-grid">{nexMedia.map(item=><article className="sales-media-item" key={item.id}>{item.media_kind==='video'?<video src={item.url} controls playsInline style={{width:'100%',maxHeight:'180px',objectFit:'cover'}}/>:<img src={item.url} alt={item.caption||'Nex Poxy'} style={{width:'100%',maxHeight:'180px',objectFit:'cover'}}/>}<p>{item.caption}</p><button className="refresh-button" type="button" disabled={busy} onClick={()=>deleteNexPoxyMedia(item.id)}>Eliminar</button></article>)}</div></div>}
    <div className="sales-workflow-grid">
      <form className="panel assign-form sales-card" onSubmit={createCustomer}><div className="sales-card-heading"><span className="sales-card-icon">03</span><div><h3>Registrar cliente</h3><p className="muted">Guarda los datos del comprador.</p></div></div>
        <label>Nombre del cliente<input required minLength="2" maxLength="120" value={customerForm.name} onChange={e=>setCustomerForm(v=>({...v,name:e.target.value}))} placeholder="Nombre"/></label>
        <label>Contacto / WhatsApp<input maxLength="160" value={customerForm.contact} onChange={e=>setCustomerForm(v=>({...v,contact:e.target.value}))} placeholder="Número o usuario"/></label>
        <label>Notas<textarea maxLength="1000" value={customerForm.notes} onChange={e=>setCustomerForm(v=>({...v,notes:e.target.value}))}/></label>
        <button className="auth-submit" disabled={busy}>Guardar cliente</button>
      </form>
      <form className="panel assign-form sales-card sale-entry-card" onSubmit={createSale}><div className="sales-card-heading"><span className="sales-card-icon">04</span><div><h3>Registrar venta o renovación</h3><p className="muted">Asigna una KEY individual y define su vigencia.</p></div></div>
        <label>Cliente<select required value={saleForm.customer_id} onChange={e=>setSaleForm(v=>({...v,customer_id:e.target.value}))}><option value="">Selecciona un cliente</option>{customers.map(c=><option key={c.id} value={c.id}>{c.name}{c.contact?' · '+c.contact:''}</option>)}</select></label>
        <label>KEY individual<input required maxLength="500" value={saleForm.access_key} onChange={e=>setSaleForm(v=>({...v,access_key:e.target.value}))} placeholder="Introduce la KEY manualmente"/></label>
        <div className="duration-chips">{[7,15,30].map(d=><button type="button" key={d} className={Number(saleForm.duration_days)===d?'chip active':'chip'} onClick={()=>setSaleForm(v=>({...v,duration_days:d}))}>{d} días</button>)}</div>
        <label>Duración en días<input required type="number" min="1" max="3660" value={saleForm.duration_days} onChange={e=>setSaleForm(v=>({...v,duration_days:e.target.value}))}/></label>
        <label>Notas<textarea maxLength="1000" value={saleForm.notes} onChange={e=>setSaleForm(v=>({...v,notes:e.target.value}))}/></label>
        <button className="auth-submit" disabled={busy || !customers.length}>Registrar venta / renovación</button>
        <p className="muted">La duración inicial predeterminada es de 30 días. Cada renovación guarda una KEY nueva y conserva la anterior en el historial. Si el acceso actual aún no vence, la nueva duración comienza al terminar el período vigente.</p>
      </form>
    </div>
    <div className="panel admin-table-wrap sales-card"><div className="sales-card-heading"><span className="sales-card-icon">05</span><div><h3>Clientes registrados</h3><p className="muted">Listado de clientes de Nex Poxy.</p></div></div><div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>Cliente</th><th>Contacto</th><th>Registro</th></tr></thead><tbody>{customers.map(c=><tr key={c.id}><td>{c.name}</td><td>{c.contact || '—'}</td><td>{new Date(c.created_at).toLocaleDateString()}</td></tr>)}</tbody></table></div></div>
    <div className="panel admin-table-wrap sales-card"><div className="sales-card-heading"><span className="sales-card-icon">06</span><div><h3>Historial de KEY y renovaciones</h3><p className="muted">Consulta las claves entregadas y sus fechas de vigencia.</p></div></div><div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>Cliente</th><th>KEY entregada</th><th>Tipo</th><th>Duración</th><th>Inicio</th><th>Vencimiento</th></tr></thead><tbody>{sales.map(s=><tr key={s.id}><td>{s.customer_name}</td><td style={{maxWidth:'260px',overflowWrap:'anywhere'}}>{s.access_key}</td><td>{s.sale_type==='renewal'?'Renovación':'Inicial'}</td><td>{s.duration_days} días</td><td>{new Date(s.starts_at).toLocaleDateString()}</td><td>{new Date(s.ends_at).toLocaleDateString()}</td></tr>)}</tbody></table></div></div>
  </div>;

  return <div className="admin-section sales-console freefire-console">
    <div className="admin-section-head"><div><span className="hero-tag">TU TIENDA DIGITAL · SOLO EL PROPIETARIO PUBLICA</span><h2>VENTAS FREE FIRE</h2><p>Sube los archivos que vendes y añade imágenes o videos para mostrar el producto a los compradores.</p></div><div style={{display:'flex',gap:'8px',flexWrap:'wrap'}}><button className="refresh-button" type="button" onClick={()=>window.open('/tienda','_blank','noopener')}>Ver tienda pública</button><button className="refresh-button" type="button" onClick={load}>Actualizar</button></div></div>
    {error && <div className="auth-error">{error}</div>}{message && <div className="admin-feedback">{message}</div>}
    <form className="panel assign-form sales-card product-create-card" onSubmit={addProduct}><div className="sales-card-heading"><span className="sales-card-icon">01</span><div><h3>Nuevo producto</h3><p className="muted">Completa la información, adjunta el archivo y añade material de muestra.</p></div></div><div className="product-form-grid">
      <label>Nombre<input required minLength="2" maxLength="120" value={productForm.name} onChange={e=>setProductForm(v=>({...v,name:e.target.value}))} placeholder="Nombre del archivo"/></label>
      <label>Descripción<textarea maxLength="1000" value={productForm.description} onChange={e=>setProductForm(v=>({...v,description:e.target.value}))}/></label>
      <label>Precio<input type="number" min="0" max="100000" step="0.01" required value={productForm.price} onChange={e=>setProductForm(v=>({...v,price:e.target.value}))}/></label>
      <label>Archivo que recibirá el comprador (máximo 800 MB)<input id="free-fire-product-file" type="file" onChange={e=>setProductFile(e.target.files?.[0] || null)}/></label>
      {productFile && <p className="muted">Archivo: {productFile.name} · {(productFile.size/1024/1024).toFixed(2)} MB</p>}
      <label>Imágenes o videos de muestra (hasta 5)<input id="free-fire-product-media" type="file" accept="image/*,video/*" multiple onChange={e=>setProductPreviews(Array.from(e.target.files || []).slice(0,5))}/></label>
      {productPreviews.length>0 && <p className="muted">{productPreviews.length} archivo(s) de muestra seleccionados. Imágenes: 15 MB máx.; videos: 200 MB máx. cada uno.</p>}
      <button className="auth-submit" disabled={busy}>{busy ? 'Subiendo archivos…' : 'Publicar producto en mi tienda'}</button></div>
    </form>
    <div className="panel admin-table-wrap sales-card catalog-card"><div className="sales-card-heading"><span className="sales-card-icon">02</span><div><h3>Catálogo de productos</h3><p className="muted">Edita los datos, disponibilidad y vistas previas de cada producto.</p></div></div><div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>Producto</th><th>Descripción</th><th>Precio</th><th>Visible</th><th>Imágenes / videos</th><th></th></tr></thead><tbody>{products.map(p=><ProductAdminRow key={p.id} product={p} busy={busy} onSave={saveProduct}/>)}</tbody></table></div></div>
    <p className="muted">Esta primera parte administra el catálogo. La carga del archivo descargable y el cobro al cliente se integrarán como siguiente paso, cuando definamos el método de entrega y pago.</p>
  </div>;
}

function ProductAdminRow({ product, busy, onSave }) {
  const [value, setValue] = React.useState({ ...product });
  const [newMedia,setNewMedia]=React.useState([]);
  React.useEffect(() => { setValue({ ...product }); setNewMedia([]); }, [product]);
  const currentMedia=value.preview_media||[];
  const maxReached=(value.preview_keys||[]).length+newMedia.length>=5;
  return <tr className="product-admin-row">
    <td data-label="Producto"><input value={value.name} onChange={e=>setValue(v=>({...v,name:e.target.value}))}/></td>
    <td data-label="Descripción"><input value={value.description || ''} onChange={e=>setValue(v=>({...v,description:e.target.value}))}/></td>
    <td data-label="Precio"><input type="number" min="0" step="0.01" value={value.price} onChange={e=>setValue(v=>({...v,price:e.target.value}))}/></td>
    <td data-label="Visible"><input type="checkbox" checked={value.active} onChange={e=>setValue(v=>({...v,active:e.target.checked}))}/></td>
    <td data-label="Imágenes / videos"><small>{(value.preview_keys||[]).length} de 5 publicados</small><div className="product-preview-list">{currentMedia.map((m,i)=><div className="product-preview-item" key={i}>{m.kind==="video"?<video src={m.url} muted playsInline controls/>:<img src={m.url} alt={`Vista previa ${i+1}`}/>}<button type="button" disabled={busy} aria-label={`Eliminar medio ${i+1}`} title="Eliminar imagen o video" onClick={()=>setValue(v=>({...v,preview_keys:(v.preview_keys||[]).filter((_,index)=>index!==i),preview_media:(v.preview_media||[]).filter((_,index)=>index!==i)}))}>×</button></div>)}</div><input type="file" accept="image/*,video/*" multiple disabled={busy||maxReached} onChange={e=>setNewMedia(Array.from(e.target.files||[]).slice(0,Math.max(0,5-(value.preview_keys||[]).length)))}/>{newMedia.length>0&&<small>{newMedia.length} nuevos seleccionados</small>}</td>
    <td data-label="Acción"><button className="refresh-button" disabled={busy} onClick={()=>onSave(value,newMedia)}>Guardar</button></td>
  </tr>;
}

function SubscriptionSection({ session, token, onSessionChange }) {
  const [plans, setPlans] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');
  const [requests, setRequests] = React.useState([]);
  const [requestLoading, setRequestLoading] = React.useState(true);
  const [requestError, setRequestError] = React.useState('');
  const [requestMessage, setRequestMessage] = React.useState('');
  const [requestingPlan, setRequestingPlan] = React.useState('');
  const [paymentReference, setPaymentReference] = React.useState('');
  const [requestNote, setRequestNote] = React.useState('');
  React.useEffect(() => {
    let cancelled = false;
    fetch(API + '/api/v1/plans', { headers: { Authorization: 'Bearer ' + token } })
      .then(async response => {
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.message || 'No se pudieron cargar los planes.');
        return body;
      })
      .then(body => { if (!cancelled) setPlans(body.plans || []); })
      .catch(err => { if (!cancelled) setError(err.message || 'No se pudo consultar la suscripción.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [token]);

  const loadRequests = React.useCallback(async () => {
    setRequestError('');
    try {
      const response = await fetch(API + '/api/v1/subscriptions/me', { headers: { Authorization: 'Bearer ' + token } });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.message || 'No se pudo cargar el historial de solicitudes.');
      setRequests(body.subscriptions || []);
    } catch (err) {
      setRequestError(err.message || 'No se pudo cargar el historial.');
    } finally {
      setRequestLoading(false);
    }
  }, [token]);
  React.useEffect(() => { loadRequests(); }, [loadRequests]);

  const current = session.subscription;
  const pendingRequest = requests.find(item => item.status === 'pending');
  async function requestPlan(plan) {
    setRequestingPlan(plan.code);
    setRequestError('');
    setRequestMessage('');
    try {
      const response = await fetch(API + '/api/v1/subscriptions/request', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          plan_code: plan.code,
          payment_reference: paymentReference,
          request_note: requestNote
        })
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.message || 'No se pudo enviar la solicitud.');
      setPaymentReference('');
      setRequestNote('');
      setRequestMessage('Solicitud enviada. El administrador revisará la referencia y confirmará tu acceso.');
      await loadRequests();
    } catch (err) {
      setRequestError(err.message || 'No se pudo enviar la solicitud.');
    } finally {
      setRequestingPlan('');
    }
  }
  async function refreshAccount() {
    try {
      const response = await fetch(API + '/api/v1/auth/me', { headers: { Authorization: 'Bearer ' + token } });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.message || 'No se pudo actualizar el estado de la suscripción.');
      onSessionChange(body);
      await loadRequests();
      setError('');
    } catch (err) {
      setError(err.message || 'No se pudo actualizar el estado de la suscripción.');
    }
  }
  return <div className="admin-section">
    <div className="admin-section-head"><div><span className="hero-tag">CUENTA Y FACTURACIÓN</span><h2>Mi suscripción</h2><p>Consulta tu plan actual y los planes disponibles.</p></div><button className="refresh-button" onClick={refreshAccount}>Actualizar estado</button></div>
    <div className="panel">
      <h3>Tu acceso actual</h3>
      <div className="plan-row"><span>Estado</span><b>{session.access ? 'Activo' : 'Sin suscripción activa'}</b></div>
      <div className="plan-row"><span>Plan</span><b>{current?.plan_name || (session.user?.role === 'superadmin' ? 'Acceso de propietario' : 'Ninguno')}</b></div><div className="plan-row"><span>Unity Workspace</span><b>{session.user?.role==='superadmin'?'Acceso completo':current?.unity_enabled?'Incluido en el plan':'No incluido'}</b></div>
      <div className="plan-row"><span>Facturación</span><b>{current?.billing_period === 'yearly' ? 'Anual' : current?.billing_period === 'monthly' ? 'Mensual' : '—'}</b></div>
      <div className="plan-row"><span>Vencimiento</span><b>{current?.ends_at ? new Date(current.ends_at).toLocaleDateString() : (session.user?.role === 'superadmin' ? 'Sin vencimiento' : '—')}</b></div>
    </div>
    <div className="section-heading"><h3>Planes disponibles</h3><span>PRECIOS EN USD</span></div>
    {loading && <div className="panel">Cargando planes…</div>}
    {error && <div className="admin-feedback">{error}</div>}
    {!loading && !error && !plans.length && <div className="panel"><h3>No hay planes publicados</h3><p className="muted">Todavía no hay planes pagados habilitados. Consulta con el administrador de la plataforma.</p></div>}
    {!!plans.length && <div className="admin-plan-grid">
      {plans.map(plan => <article className="panel admin-plan" key={plan.code}>
        <div className="plan-period">{plan.billing_period === 'monthly' ? 'MENSUAL' : 'ANUAL'}</div>
        <h3>{plan.name}</h3>{plan.unity_enabled&&<span className="state-pill is-active">INCLUYE UNITY WORKSPACE</span>}
        <strong>US$ {Number(plan.price_usd).toFixed(2)}</strong>
        <div className="plan-row"><span>Conexiones LIVE</span><b>{plan.max_live_connections}</b></div>
        <div className="plan-row"><span>Historial de eventos</span><b>{Number(plan.max_stored_events).toLocaleString()}</b></div>
        <button className="auth-submit" disabled={!!requestingPlan || !!pendingRequest || (session.access && session.user?.role !== 'superadmin')} onClick={()=>requestPlan(plan)}>{requestingPlan===plan.code?'Enviando…':pendingRequest?'Solicitud pendiente':session.access && session.user?.role!=='superadmin'?'Plan activo':'Solicitar activación'}</button>
      </article>)}
    </div>}
    {!!plans.length && <div className="panel assign-form">
      <h3>Datos de tu pago</h3>
      <p className="muted">Realiza el pago por el canal indicado por el administrador e incluye la referencia de la operación para que puedan identificarlo. Esta pantalla no procesa cobros.</p>
      <label>Referencia o número de transacción<input value={paymentReference} minLength={3} maxLength={160} required onChange={e=>setPaymentReference(e.target.value)} placeholder="Escribe el número de operación"/></label>
      <label>Nota adicional (opcional)<textarea rows="3" maxLength={500} value={requestNote} onChange={e=>setRequestNote(e.target.value)} placeholder="Nombre del titular, fecha del pago u otra información útil."/></label>
      {requestError && <div className="admin-feedback">{requestError}</div>}
      {requestMessage && <div className="admin-feedback">{requestMessage}</div>}
      {pendingRequest && <p className="muted">Ya tienes una solicitud pendiente para {pendingRequest.plan_name}. No necesitas enviarla otra vez.</p>}
      {session.access && session.user?.role!=='superadmin' && <p className="muted">Tu suscripción está activa. Podrás enviar una nueva solicitud cuando termine tu plan actual.</p>}
    </div>}
    <div className="panel admin-table-wrap">
      <h3>Historial de solicitudes</h3>
      {requestLoading && <p className="muted">Cargando historial…</p>}
      {requestError && <div className="admin-feedback">{requestError}</div>}
      {!requestLoading && !requests.length && <p className="muted">Todavía no has enviado solicitudes.</p>}
      {!!requests.length && <div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>Plan</th><th>Importe</th><th>Estado</th><th>Fecha</th><th>Referencia</th></tr></thead><tbody>{requests.map(item=><tr key={item.id}><td>{item.plan_name}</td><td>US$ {Number(item.price_usd).toFixed(2)}</td><td><span className={'state-pill '+(item.status==='active'?'is-active':'')}>{item.status==='pending'?'Pendiente':item.status==='active'?'Activa':item.status==='rejected'?'Rechazada':item.status==='cancelled'?'Cancelada':item.status}</span></td><td>{new Date(item.created_at).toLocaleDateString()}</td><td>{item.provider_reference || '—'}</td></tr>)}</tbody></table></div>}
    </div>
    <div className="panel"><h3>Activación y pagos</h3><p className="muted">El checkout y el cobro automático todavía no están habilitados. Por ahora, el administrador verifica el pago y activa la suscripción manualmente.</p></div>
  </div>;
}


function LiveManager({ token }) {
  const [connections, setConnections] = React.useState([]);
  const [limits, setLimits] = React.useState({ maxLiveConnections: null, maxStoredEvents: null });
  const [selected, setSelected] = React.useState(null);
  const [events, setEvents] = React.useState([]);
  const [name, setName] = React.useState('');
  const [username, setUsername] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState('');
  const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };

  const load = React.useCallback(async () => {
    try {
      const response = await fetch(API + '/api/v1/live/connections', { headers });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || 'No se pudieron cargar las conexiones.');
      setConnections(body.connections || []);
      setLimits(body.limits || { maxLiveConnections: null, maxStoredEvents: null });
      if (selected && !body.connections.some(item => item.id === selected)) setSelected(null);
    } catch (error) { setMessage(error.message); }
  }, [token, selected]);

  React.useEffect(() => { load(); }, [load]);
  React.useEffect(() => {
    if (!selected) { setEvents([]); return; }
    let cancelled = false;
    const refresh = async () => {
      try {
        const response = await fetch(API + '/api/v1/live/connections/' + selected + '/events', { headers });
        const body = await response.json();
        if (response.ok && !cancelled) setEvents(body.events || []);
      } catch {}
    };
    refresh();
    const timer = window.setInterval(refresh, 3000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [selected, token]);

  async function request(path, method = 'POST', body = {}) {
    setBusy(true); setMessage('');
    try {
      const response = await fetch(API + path, { method, headers, ...(method === 'DELETE' ? {} : { body: JSON.stringify(body) }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'No se pudo completar la operación.');
      await load();
      return data;
    } catch (error) { setMessage(error.message); return null; }
    finally { setBusy(false); }
  }
  async function addConnection(e) {
    e.preventDefault();
    const result = await request('/api/v1/live/connections', 'POST', { name, tiktok_username: username });
    if (result) { setName(''); setUsername(''); setSelected(result.connection.id); setMessage('Conexión guardada. Ahora puedes iniciarla cuando la cuenta esté en directo.'); }
  }
  async function start(id) { await request('/api/v1/live/connections/' + id + '/start'); }
  async function stop(id) { await request('/api/v1/live/connections/' + id + '/stop'); }
  async function remove(id) {
    if (!window.confirm('¿Eliminar esta conexión y su historial?')) return;
    await request('/api/v1/live/connections/' + id, 'DELETE');
    if (selected === id) setSelected(null);
  }

  return <div className="admin-section">
    <div className="admin-section-head"><div><span className="hero-tag">TIKTOK LIVE · CONECTOR DE EVENTOS</span><h2>Gestión de LIVE</h2><p>Conecta transmisiones públicas y recibe comentarios y eventos en tiempo real. Conexiones: {connections.length} / {limits.maxLiveConnections ?? '—'}.</p></div><button className="refresh-button" onClick={load}>Actualizar</button></div>
    {message && <div className="admin-feedback">{message}</div>}
    <form className="panel assign-form" onSubmit={addConnection}>
      <h3>Agregar una transmisión</h3><p className="muted">Escribe el nombre que identifica esta conexión y el usuario público de TikTok, sin necesidad de poner @.</p>
      <label>Nombre de la conexión<input required minLength="2" maxLength="80" value={name} onChange={e=>setName(e.target.value)} placeholder="Mi LIVE principal"/></label>
      <label>Usuario de TikTok<input required minLength="2" maxLength="24" value={username} onChange={e=>setUsername(e.target.value.replace(/^@/,''))} placeholder="usuario_tiktok"/></label>
      <button className="auth-submit" disabled={busy}>Guardar conexión</button>
    </form>
    <div className="section-heading"><h3>Mis conexiones</h3><span>{connections.length} REGISTRADAS</span></div>
    <div className="module-grid">
      {connections.map(item=><article className="module-card" key={item.id}>
        <div className="module-icon violet asset-icon"><span className="atlas-icon atlas-10"/></div><h4>{item.name}</h4><p>@{item.tiktok_username}</p>
        <span className={item.status==='connected'?'state-pill is-active':'state-pill'}>{item.status==='connected'?'Conectado':item.status==='connecting'?'Conectando':item.status==='error'?'Error':item.status==='disconnected'?'Desconectado':'Detenido'}</span>
        {item.last_error && <p className="muted">{item.last_error}</p>}
        <div className="subscription-actions">
          <button disabled={busy || item.status==='connected'} onClick={()=>{setSelected(item.id);start(item.id);}}>Iniciar</button>
          <button disabled={busy || item.status!=='connected'} onClick={()=>stop(item.id)}>Detener</button>
          <button disabled={busy} onClick={()=>setSelected(item.id)}>Eventos</button>
          <button disabled={busy} onClick={()=>remove(item.id)}>Eliminar</button>
        </div>
      </article>)}
      {!connections.length && <div className="panel"><h3>Aún no tienes conexiones</h3><p className="muted">Agrega una cuenta pública de TikTok para comenzar a supervisar sus transmisiones en directo.</p></div>}
    </div>
    {selected && <div className="panel admin-table-wrap"><h3>Actividad reciente</h3><p className="muted">Se actualiza automáticamente cada 3 segundos. Se guardan los últimos eventos de esta conexión.</p>
      <div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>Tipo</th><th>Usuario</th><th>Mensaje / detalle</th><th>Hora</th></tr></thead><tbody>
        {events.map(event=><tr key={event.id}><td>{event.event_type}</td><td>{event.nickname} <small>@{event.username}</small></td><td>{event.comment || (event.gift_name ? event.gift_name + ' × ' + event.gift_count : 'Evento recibido')}</td><td>{new Date(event.created_at).toLocaleTimeString()}</td></tr>)}
        {!events.length && <tr><td colSpan="4">Todavía no se han recibido eventos. La transmisión debe estar activa y conectada.</td></tr>}
      </tbody></table></div>
    </div>}
    <div className="panel"><h3>Importante sobre TikTok</h3><p className="muted">Este primer conector lee eventos de transmisiones públicas mediante una biblioteca comunitaria no oficial. No garantiza disponibilidad permanente. El envío automático de comentarios no está habilitado: requiere autenticación y autorización adicional de una cuenta emisora.</p></div>
  </div>;
}


function AndroidLab() {
  const endpoint='http://127.0.0.1:8765';
  const [agent,setAgent]=React.useState('checking'),[avds,setAvds]=React.useState([]),[running,setRunning]=React.useState([]);
  const [images,setImages]=React.useState([]),[profiles,setProfiles]=React.useState([]),[toolsReady,setToolsReady]=React.useState(false);
  const [choices,setChoices]=React.useState({}),[systemImage,setSystemImage]=React.useState(''),[deviceProfile,setDeviceProfile]=React.useState('');
  const [busy,setBusy]=React.useState({}),[error,setError]=React.useState(''),[notice,setNotice]=React.useState('');
  const [appSlot,setAppSlot]=React.useState(1),[appModes,setAppModes]=React.useState({}),[controlModes,setControlModes]=React.useState({});
  const [packages,setPackages]=React.useState([]),[appsLoading,setAppsLoading]=React.useState(false),[apkPath,setApkPath]=React.useState(''),[packageName,setPackageName]=React.useState(''),[mainApps,setMainApps]=React.useState({});
  const refresh=React.useCallback(async()=>{try{const r=await fetch(endpoint+'/api/config');if(!r.ok)throw new Error();const d=await r.json();setAvds(d.avds||[]);setRunning(d.running||[]);setImages(d.system_images||[]);setProfiles(d.device_profiles||[]);setToolsReady(!!d.avdmanager_found);setSystemImage(v=>v||(d.system_images||[])[0]||'');setDeviceProfile(v=>v||(d.device_profiles||[]).find(x=>/pixel/i.test(x))||(d.device_profiles||[])[0]||'');setAgent('online');setError('');}catch{setAgent('offline');setError('No se detecta el agente local. Ejecuta local-agent/start-agent.bat en el PC que ejecuta los Android.');}},[]);
  React.useEffect(()=>{refresh();const t=window.setInterval(refresh,7000);return()=>window.clearInterval(t);},[refresh]);
  React.useEffect(()=>{if(!running.some(x=>x.slot===appSlot)){setPackages([]);setAppsLoading(false);return;}loadApps(appSlot);},[appSlot,running]);
  async function loadApps(slot=appSlot){setAppsLoading(true);setError('');try{const controller=new AbortController();const timer=window.setTimeout(()=>controller.abort(),20000);let r;try{r=await fetch(endpoint+'/api/apps?slot='+encodeURIComponent(slot),{signal:controller.signal,cache:'no-store'});}finally{window.clearTimeout(timer);}const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'El agente rechazó la consulta (HTTP '+r.status+').');setPackages(Array.isArray(d.packages)?d.packages:[]);if(!packageName&&d.packages?.length)setPackageName(d.packages[0]);}catch(e){setPackages([]);setError(e.name==='AbortError'?'El agente tardó demasiado en responder. Reinicia start-agent.bat y vuelve a intentarlo.':(e.message||'No se pudo consultar ADB.'));}finally{setAppsLoading(false);}}
  async function appAction(action,extra={}){setBusy(p=>({...p,apps:true}));setError('');setNotice('');try{const r=await fetch(endpoint+'/api/apps/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({slot:appSlot,...extra})});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'No se pudo completar la acción.');setNotice(action==='install'?'APK instalado correctamente.':action==='launch'?'Aplicación abierta en la ventana del emulador.':'Aplicación cerrada.');await loadApps();}catch(e){setError(e.message);}finally{setBusy(p=>({...p,apps:false}));}}
  async function act(action,slot){const avd=choices[slot]||running.find(x=>x.slot===slot)?.avd;if(action==='start'&&!avd){setError('Selecciona un AVD para este espacio.');return;}setBusy(p=>({...p,[slot]:true}));setError('');setNotice('');try{const payload=action==='create'?{slot,system_image:systemImage,device:deviceProfile}:{avd,slot};const r=await fetch(endpoint+'/api/devices/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'No se pudo completar la operación.');setNotice(action==='create'?'Dispositivo '+d.avd+' creado correctamente.':action==='start'?'Inicio solicitado para '+avd+'. Android puede tardar en abrir.':'Se solicitó detener el emulador.');await refresh();if(action==='create')setChoices(p=>({...p,[slot]:d.avd}));}catch(e){setError(e.message);}finally{setBusy(p=>({...p,[slot]:false}));}}
  const selectedRunning=running.some(x=>x.slot===appSlot);
  const appMode=appModes[appSlot]||'flexible', controlMode=controlModes[appSlot]||'both';
  return <div className="admin-section android-lab">
    <div className="admin-section-head"><div><span className="hero-tag">ANDROID · EJECUCIÓN LOCAL</span><h2>Laboratorio Android</h2><p>Administra dispositivos independientes y sus aplicaciones. La instalación y ejecución se realizan en el Android seleccionado.</p></div><button className="refresh-button" onClick={refresh}>Buscar dispositivos</button></div>
    <div className="android-status-grid"><div className="panel"><small>AGENTE LOCAL</small><strong className={agent==='online'?'local-online':'local-offline'}>{agent==='online'?'Conectado':agent==='checking'?'Comprobando…':'Desconectado'}</strong></div><div className="panel"><small>AVD DETECTADOS</small><strong>{avds.length}</strong></div><div className="panel"><small>EN EJECUCIÓN</small><strong>{running.length} / 10</strong></div></div>
    {error&&<div className="auth-error">{error}</div>}{notice&&<div className="admin-feedback">{notice}</div>}
    {agent!=='online'&&<div className="panel android-help"><h3>Conectar tu PC</h3><ol><li>Instala <a href="https://developer.android.com/studio" target="_blank" rel="noreferrer">Android Studio</a>.</li><li>En SDK Manager instala Android Emulator, Android SDK Command-line Tools y Android SDK Platform-Tools.</li><li>Ejecuta <b>local-agent/start-agent.bat</b> en el PC que ejecutará los emuladores.</li><li>Vuelve aquí y pulsa «Buscar dispositivos».</li></ol><p className="muted">El agente escucha en 127.0.0.1. En esta versión, el navegador debe estar en el mismo PC que ejecuta el agente; el control remoto desde otro lugar requiere conectar el agente de forma segura a la nube.</p></div>}
    {agent==='online'&&<div className="panel android-create-panel"><div><h3>Crear dispositivos desde aquí</h3><p className="muted">Elige una versión Android y un modelo. Cada espacio tendrá su propio dispositivo virtual.</p></div><div className="android-create-fields"><label>Imagen Android<select value={systemImage} onChange={e=>setSystemImage(e.target.value)}><option value="">Seleccionar imagen instalada…</option>{images.map(x=><option key={x} value={x}>{x.replaceAll(';',' / ')}</option>)}</select></label><label>Modelo de dispositivo<select value={deviceProfile} onChange={e=>setDeviceProfile(e.target.value)}><option value="">Seleccionar modelo…</option>{profiles.map(x=><option key={x} value={x}>{x.replaceAll('_',' ')}</option>)}</select></label></div>{!toolsReady&&<p className="android-warning">Faltan Android SDK Command-line Tools. Instálalas desde SDK Manager → SDK Tools.</p>}{images.length===0&&<p className="android-warning">No se encontraron imágenes Android instaladas. Instala una desde SDK Manager → SDK Platforms.</p>}</div>}
    <div className="android-device-grid">{Array.from({length:10},(_,i)=>{const slot=i+1,current=running.find(x=>x.slot===slot),selected=choices[slot]||current?.avd||('LBM_Slot_'+slot),used=running.filter(x=>x.slot!==slot).map(x=>x.avd),exists=avds.includes(selected);return <article className="panel android-device" key={slot}><div className="android-device-head"><div className="android-phone-icon"><Smartphone size={22}/></div><div><b>Espacio Android {slot}</b><small>{current?'En ejecución':exists?'Dispositivo creado':'Sin dispositivo'}</small></div><span className={'android-led '+(current?'on':'')}/></div><label>Dispositivo virtual<select value={selected} disabled={!!current||agent!=='online'} onChange={e=>setChoices(p=>({...p,[slot]:e.target.value}))}><option value="">Seleccionar AVD…</option>{avds.map(name=><option key={name} value={name} disabled={used.includes(name)}>{name}</option>)}</select></label>{current&&<p className="muted">Puerto {current.port} · {current.avd}</p>}<div className="subscription-actions">{!exists&&!current&&<button disabled={agent!=='online'||busy[slot]||!toolsReady||!systemImage||!deviceProfile} onClick={()=>act('create',slot)}>Crear dispositivo</button>}{exists&&!current&&<button disabled={agent!=='online'||busy[slot]} onClick={()=>act('start',slot)}>Iniciar</button>}<button disabled={agent!=='online'||!current||busy[slot]} onClick={()=>act('stop',slot)}>Detener</button><button disabled={!current} onClick={()=>{setAppSlot(slot);document.getElementById('android-app-manager')?.scrollIntoView({behavior:'smooth',block:'start'});}}>Administrar apps</button></div></article>;})}</div>
    <div id="android-app-manager" className="panel android-create-panel">
      <div><span className="hero-tag">APP MANAGER · ADB</span><h3>Aplicaciones Android</h3><p className="muted">Elige si cada espacio tendrá una app principal o varias aplicaciones. Puedes cambiar el modo por dispositivo.</p></div>
      <div className="android-create-fields">
        <label>Espacio Android<select value={appSlot} onChange={e=>setAppSlot(Number(e.target.value))}>{Array.from({length:10},(_,i)=><option key={i+1} value={i+1}>Espacio Android {i+1}</option>)}</select></label>
        <label>Organización<select value={appMode} onChange={e=>setAppModes(p=>({...p,[appSlot]:e.target.value}))}><option value="single">Una aplicación principal</option><option value="multiple">Varias aplicaciones</option><option value="flexible">Flexible por espacio</option></select></label>
        <label>Forma de control<select value={controlMode} onChange={e=>setControlModes(p=>({...p,[appSlot]:e.target.value}))}><option value="web">Controles desde la web</option><option value="windows">Ventana independiente en Windows</option><option value="both">Ambas modalidades</option></select></label>
      </div>
      {!selectedRunning?<p className="android-warning">Inicia el Espacio Android {appSlot} para administrar sus aplicaciones.</p>:<>
        <div className="android-create-fields">
          {appMode!=='multiple'&&<label>Aplicación principal<select value={mainApps[appSlot]||''} onChange={e=>{setMainApps(p=>({...p,[appSlot]:e.target.value}));setPackageName(e.target.value);}}><option value="">Seleccionar app principal…</option>{packages.map(p=><option key={p} value={p}>{p}</option>)}</select></label>}
          <label>Identificador de paquete<input value={packageName} onChange={e=>setPackageName(e.target.value)} placeholder="com.example.app"/></label>
        </div>
        <div className="subscription-actions"><button disabled={busy.apps||!packageName.trim()} onClick={()=>appAction('launch',{package:packageName.trim()})}>Abrir aplicación</button><button disabled={busy.apps||!packageName.trim()} onClick={()=>appAction('stop',{package:packageName.trim()})}>Cerrar aplicación</button><button disabled={busy.apps||appsLoading} onClick={()=>loadApps()}>{appsLoading?'Consultando…':'Actualizar lista'}</button></div>
        <label>Instalar APK (ruta del archivo en el PC del agente)<input value={apkPath} onChange={e=>setApkPath(e.target.value)} placeholder="C:\\Users\\Usuario\\Downloads\\aplicacion.apk"/></label>
        <div className="subscription-actions"><button disabled={busy.apps||!apkPath.trim()} onClick={()=>appAction('install',{apk_path:apkPath.trim()})}>Instalar APK</button></div>
        <h4>Aplicaciones de terceros instaladas ({appsLoading?'consultando…':packages.length})</h4>
        <div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>Paquete</th><th>Acciones</th></tr></thead><tbody>{packages.map(p=><tr key={p}><td>{p}</td><td><button disabled={busy.apps} onClick={()=>{setPackageName(p);appAction('launch',{package:p});}}>Abrir</button> <button disabled={busy.apps} onClick={()=>{setPackageName(p);appAction('stop',{package:p});}}>Cerrar</button> <button disabled={busy.apps} onClick={()=>setMainApps(v=>({...v,[appSlot]:p}))}>Principal</button></td></tr>)}{appsLoading&&<tr><td colSpan="2">Consultando aplicaciones en Android mediante ADB…</td></tr>}{!appsLoading&&!packages.length&&<tr><td colSpan="2">No hay aplicaciones de terceros detectadas o la lista está vacía.</td></tr>}</tbody></table></div>
      </>}
      <p className="muted">“Ventana independiente” abre la aplicación dentro de la ventana propia del emulador Android. Los controles web de esta primera entrega permiten listar, instalar, abrir y cerrar apps; todavía no transmiten la pantalla ni permiten manejarla con ratón/teclado dentro de la página. La instalación APK usa una ruta local del PC donde corre el agente.</p>
    </div>
    <div className="panel"><h3>Rendimiento y seguridad</h3><p className="muted">Cada AVD conserva sus datos y sesiones por separado. No instales APK de fuentes desconocidas. Con 16 GB de RAM empieza con uno o dos emuladores: diez simultáneos requieren más memoria y CPU. No expongas el agente local directamente a Internet.</p></div>
  </div>;
}

function UnityTextEditor({ onBack }) {
  const [fileName, setFileName] = React.useState('');
  const [originalBytes, setOriginalBytes] = React.useState(null);
  const [editorText, setEditorText] = React.useState('');
  const [lineEnding, setLineEnding] = React.useState('\n');
  const [hasBom, setHasBom] = React.useState(false);
  const [message, setMessage] = React.useState('Selecciona un archivo de texto para comenzar.');
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const inputRef = React.useRef(null);
  const maxFileSize = 20 * 1024 * 1024;
  const textExtensions = /\.(cs|txt|json|xml|shader|hlsl|yaml|yml|ini|cfg|config|mat|asset|meta|prefab|unity|asmdef|uxml|uss|cginc|compute)$/i;

  async function loadFile(file) {
    setError('');
    setMessage('');
    setFileName('');
    setOriginalBytes(null);
    setEditorText('');
    if (!file) return;
    if (!textExtensions.test(file.name)) {
      setError('Este tipo de archivo no está habilitado para edición de texto. Los archivos binarios de Unity (.assets, .bundle, .dat y similares) requieren UABEA para no dañarlos.');
      return;
    }
    if (file.size > maxFileSize) {
      setError('El archivo supera el límite de 20 MB de esta edición desde el navegador. No se ha modificado.');
      return;
    }
    setBusy(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const bom = bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
      const contentBytes = bom ? bytes.subarray(3) : bytes;
      const decoded = new TextDecoder('utf-8', { fatal: true }).decode(contentBytes);
      const crlf = (decoded.match(/\r\n/g) || []).length;
      const lf = (decoded.match(/(?<!\r)\n/g) || []).length;
      const cr = (decoded.match(/\r(?!\n)/g) || []).length;
      const eol = crlf >= lf && crlf >= cr && crlf > 0 ? '\r\n' : cr > lf && cr > 0 ? '\r' : '\n';
      setFileName(file.name);
      setOriginalBytes(bytes);
      setHasBom(bom);
      setLineEnding(eol);
      setEditorText(decoded.replace(/\r\n|\r/g, '\n'));
      setMessage('Archivo cargado. Edita el contenido y verifica que el tamaño final sea idéntico al original.');
    } catch {
      setError('El archivo no es texto UTF-8 válido. Para protegerlo, no se abrió ni se modificó. Los archivos binarios deben editarse con una herramienta compatible como UABEA.');
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  const serializedText = editorText.replace(/\n/g, lineEnding);
  const modifiedSize = originalBytes
    ? new TextEncoder().encode(serializedText).length + (hasBom ? 3 : 0)
    : 0;
  const originalSize = originalBytes?.length ?? 0;
  const sizeMatches = !!originalBytes && modifiedSize === originalSize;

  function downloadModified() {
    if (!originalBytes || !sizeMatches) return;
    const body = new TextEncoder().encode(serializedText);
    const output = new Uint8Array(body.length + (hasBom ? 3 : 0));
    if (hasBom) output.set([0xef, 0xbb, 0xbf], 0);
    output.set(body, hasBom ? 3 : 0);
    const blob = new Blob([output], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    setMessage('Descarga preparada. Tamaño comprobado: ' + output.length + ' bytes.');
  }

  function clearFile() {
    setFileName('');
    setOriginalBytes(null);
    setEditorText('');
    setError('');
    setMessage('Selecciona otro archivo para comenzar.');
  }

  return <div className="admin-section">
    <div style={{display:'flex',gap:'8px',flexWrap:'wrap'}}><button className="refresh-button" type="button" onClick={onBack}>Volver a integración Mesh</button></div>
    <div className="admin-section-head">
      <div><span className="hero-tag">UNITY FILE WORKSPACE</span><h2>Editor de archivos Unity</h2><p>Abre archivos desde tu PC o teléfono, edita y descarga una copia con el mismo tamaño exacto.</p></div>
      <span className="state-pill is-active">CONTROL DE BYTES ACTIVO</span>
    </div>
    <div className="panel" style={{display:'grid',gap:'14px'}}>
      <div style={{display:'flex',gap:'10px',flexWrap:'wrap',alignItems:'center'}}>
        <button className="auth-submit" type="button" onClick={()=>inputRef.current?.click()} disabled={busy}>{busy?'Leyendo archivo…':'Abrir archivo'} <FolderOpen size={17}/></button>
        {fileName && <button className="refresh-button" type="button" onClick={clearFile}>Cerrar archivo</button>}
        <input ref={inputRef} type="file" accept=".cs,.txt,.json,.xml,.shader,.hlsl,.yaml,.yml,.ini,.cfg,.config,.mat,.asset,.meta,.prefab,.unity,.asmdef,.uxml,.uss,.cginc,.compute" style={{display:'none'}} onChange={e=>loadFile(e.target.files?.[0])}/>
      </div>
      {fileName && <div style={{display:'grid',gap:'8px'}}>
        <div className="plan-row"><span>Archivo</span><b style={{overflowWrap:'anywhere'}}>{fileName}</b></div>
        <div className="plan-row"><span>Tamaño original</span><b>{originalSize.toLocaleString()} bytes</b></div>
        <div className="plan-row"><span>Tamaño modificado</span><b>{modifiedSize.toLocaleString()} bytes</b></div>
        <div className="plan-row"><span>Diferencia</span><b>{modifiedSize-originalSize===0?'0 bytes':(modifiedSize-originalSize>0?'+':'')+(modifiedSize-originalSize).toLocaleString()+' bytes'}</b></div>
        <span className={'state-pill '+(sizeMatches?'is-active':'')} style={{alignSelf:'start'}}>{sizeMatches?'TAMAÑO EXACTO · LISTO PARA DESCARGAR':'TAMAÑO DIFERENTE · DESCARGA BLOQUEADA'}</span>
        <textarea aria-label="Contenido del archivo" spellCheck="false" value={editorText} onChange={e=>setEditorText(e.target.value)} style={{width:'100%',minHeight:'380px',resize:'vertical',boxSizing:'border-box',padding:'14px',borderRadius:'10px',border:'1px solid var(--border, #334155)',background:'var(--input-bg, #0f172a)',color:'inherit',fontFamily:'Consolas, Monaco, monospace',fontSize:'13px',lineHeight:1.5}}/>
        <div style={{display:'flex',gap:'10px',flexWrap:'wrap'}}>
          <button className="auth-submit" type="button" onClick={downloadModified} disabled={!sizeMatches}>Descargar archivo modificado <ArrowRight size={17}/></button>
          <button className="refresh-button" type="button" onClick={()=>setEditorText(new TextDecoder('utf-8').decode(hasBom?originalBytes.subarray(3):originalBytes).replace(/\r\n|\r/g,'\n'))}>Restaurar contenido original</button>
        </div>
      </div>}
      {message && <div className="admin-feedback">{message}</div>}
      {error && <div className="auth-error">{error}</div>}
    </div>
    <div className="panel">
      <h3>Regla de conservación</h3>
      <p className="muted">El editor conserva UTF-8, la marca BOM si existe y el tipo de salto de línea detectado. La descarga solo se habilita cuando el número de bytes coincide exactamente con el original. El archivo original no se sobrescribe: siempre se descarga una copia.</p>
      <p className="muted">Compatible con archivos de texto como .cs, .txt, .json, .xml, .shader, .hlsl, .mat, .meta, .prefab, .unity y configuraciones UTF-8. Los archivos binarios .assets, .bundle, .resS, .resource y .dat no se deben abrir como texto; necesitan UABEA u otro editor binario especializado.</p>
      <p className="muted">La edición se realiza directamente en el navegador del dispositivo. No requiere que tu PC esté encendida ni guarda automáticamente el archivo en el servidor.</p>
    </div>
  </div>;
}
function UnityPresentationAdmin({ token }) {
  const [image,setImage]=React.useState(null);
  const [file,setFile]=React.useState(null);
  const [busy,setBusy]=React.useState(false);
  const [error,setError]=React.useState('');
  const [message,setMessage]=React.useState('');
  const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
  const load=React.useCallback(async()=>{
    setError('');
    try{const response=await fetch(API+'/api/v1/store/unity-presentation',{cache:'no-store'});const body=await response.json().catch(()=>({}));if(!response.ok)throw new Error(body.message||'No se pudo cargar la imagen.');setImage(body.image||null);}
    catch(e){setError(e.message);}
  },[]);
  React.useEffect(()=>{load();},[load]);
  async function save(e){
    e.preventDefault();if(!file)return;setBusy(true);setError('');setMessage('');
    try{
      if(!file.type.startsWith('image/')||file.size>15*1024*1024)throw new Error('Selecciona una imagen de hasta 15 MB.');
      const uploaded=await fetch(API+'/api/v1/admin/unity/presentation/upload',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':file.type,'X-Upload-Filename':encodeURIComponent(file.name)},body:file});
      const uploadedBody=await uploaded.json().catch(()=>({}));if(!uploaded.ok)throw new Error(uploadedBody.message||'No se pudo subir la imagen.');
      const saved=await fetch(API+'/api/v1/admin/unity/presentation',{method:'PUT',headers,body:JSON.stringify({key:uploadedBody.key})});const savedBody=await saved.json().catch(()=>({}));if(!saved.ok)throw new Error(savedBody.message||'No se pudo publicar la imagen.');
      setFile(null);const input=document.getElementById('unity-presentation-file');if(input)input.value='';setMessage('Imagen de Unity Workspace publicada.');await load();
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  async function remove(){if(!window.confirm('¿Quieres borrar la imagen de presentación de Unity?'))return;setBusy(true);setError('');setMessage('');try{const response=await fetch(API+'/api/v1/admin/unity/presentation',{method:'DELETE',headers});const body=await response.json().catch(()=>({}));if(!response.ok)throw new Error(body.message||'No se pudo borrar la imagen.');setMessage('Imagen eliminada.');await load();}catch(e){setError(e.message);}finally{setBusy(false);}}
  return <div className="admin-section"><div className="admin-section-head"><div><span className="hero-tag">PRESENTACIÓN DEL PRODUCTO</span><h2>Imagen de Unity Workspace</h2><p>Sube la imagen que verán todos los clientes en el catálogo público, antes de comprar o activar la suscripción de Unity Workspace. Se mostrará completa. Máximo 15 MB.</p></div><button className="refresh-button" type="button" onClick={load}>Actualizar</button></div>{error&&<div className="auth-error">{error}</div>}{message&&<div className="admin-feedback">{message}</div>}<form className="panel assign-form" onSubmit={save}><h3>Vista previa para clientes</h3>{image?<img src={image} alt="Presentación de Unity Workspace" style={{display:'block',width:'100%',maxHeight:'520px',objectFit:'contain',borderRadius:'12px',background:'#111'}}/>:<p className="muted">Todavía no hay una imagen publicada.</p>}<label>Seleccionar imagen<input id="unity-presentation-file" type="file" accept="image/*" onChange={e=>setFile(e.target.files?.[0]||null)}/></label>{file&&<p className="muted">{file.name} · {(file.size/1024/1024).toFixed(2)} MB</p>}<div style={{display:'flex',gap:'10px',flexWrap:'wrap'}}><button className="auth-submit" type="submit" disabled={busy||!file}>{busy?'Guardando…':image?'Reemplazar imagen':'Publicar imagen'}</button>{image&&<button className="refresh-button" type="button" disabled={busy} onClick={remove}>Borrar imagen</button>}</div></form></div>;
}

function UnityWorkspace({ token }) {
  const MAX_UPLOAD_BYTES = 800 * 1024 * 1024;
  const [originalForEqualizer, setOriginalForEqualizer] = React.useState(null);
  const [modifiedForEqualizer, setModifiedForEqualizer] = React.useState(null);
  const [equalizerBusy, setEqualizerBusy] = React.useState(false);
  const [equalizerError, setEqualizerError] = React.useState('');
  const [equalizerMessage, setEqualizerMessage] = React.useState('');

  const [compareOriginal, setCompareOriginal] = React.useState(null);
  const [compareModified, setCompareModified] = React.useState(null);
  const [compareBusy, setCompareBusy] = React.useState(false);
  const [compareError, setCompareError] = React.useState('');
  const [compareResult, setCompareResult] = React.useState(null);
  const [mode, setMode] = React.useState('extract');
  const [bundle, setBundle] = React.useState(null);
  const [femaleDump, setFemaleDump] = React.useState(null);
  const [maleDump, setMaleDump] = React.useState(null);
  const [engine, setEngine] = React.useState('checking');
  const [unityPresentationImage, setUnityPresentationImage] = React.useState(null);
  React.useEffect(() => { let alive=true; fetch(API+'/api/v1/store/unity-presentation',{cache:'no-store'}).then(r=>r.ok?r.json():Promise.reject()).then(body=>{if(alive)setUnityPresentationImage(body.image||null);}).catch(()=>{}); return()=>{alive=false;}; }, []);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const [message, setMessage] = React.useState('Selecciona el original y los dos Mesh modificados.');
  const [resultInfo, setResultInfo] = React.useState(null);
  const [dumpBundle, setDumpBundle] = React.useState(null);
  const [dumpBusy, setDumpBusy] = React.useState(false);
  const [dumpError, setDumpError] = React.useState('');
  const [dumpMessage, setDumpMessage] = React.useState('');
  const [dumpDownload, setDumpDownload] = React.useState(null);
  const [dumpSaveBusy, setDumpSaveBusy] = React.useState(false);
  const [dumpIndex, setDumpIndex] = React.useState([]);
  const [uabeType, setUabeType] = React.useState('');
  const [uabeFile, setUabeFile] = React.useState('');
  const [uabeMenu, setUabeMenu] = React.useState('');
  const [uabeSort, setUabeSort] = React.useState('orig');
  const [uabeShowTypes, setUabeShowTypes] = React.useState(false);
  const [uabeMin, setUabeMin] = React.useState(false);
  const [uabeFull, setUabeFull] = React.useState(true);
  const [uabeTab, setUabeTab] = React.useState('files');
  const [uabeNotice, setUabeNotice] = React.useState('');
  const [uabePending, setUabePending] = React.useState(null);
  const [zipImages, setZipImages] = React.useState([]);
  const [imagePick, setImagePick] = React.useState(0);
  const [dumpPick, setDumpPick] = React.useState('');
  const [preview, setPreview] = React.useState(null);
  const [dumpFiles, setDumpFiles] = React.useState([]);
  const [dumpDownloadToken, setDumpDownloadToken] = React.useState('');
  const [dumpSearch, setDumpSearch] = React.useState('');
  const [selectedDump, setSelectedDump] = React.useState(null);
  const [importBundle, setImportBundle] = React.useState(null);
  const [importDumps, setImportDumps] = React.useState([]);
  const [importBusy, setImportBusy] = React.useState(false);
  const [importError, setImportError] = React.useState('');
  const [importMessage, setImportMessage] = React.useState('');
  const importDumpsInput = React.useRef(null);
  const [editingDump, setEditingDump] = React.useState(null);
  const [editingDumpText, setEditingDumpText] = React.useState('');
  const [editingDumpError, setEditingDumpError] = React.useState('');
  const [editingDumpMessage, setEditingDumpMessage] = React.useState('');
  const [editingDumpBusy, setEditingDumpBusy] = React.useState(false);


  React.useEffect(() => {
    let cancelled = false;
    fetch(API + '/api/v1/unity/engine', {
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
      cache: 'no-store'
    }).then(async response => {
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'No se pudo comprobar el motor UABEA.');
      if (!cancelled) setEngine(data.status === 'ready' ? 'ready' : 'missing');
    }).catch(() => { if (!cancelled) setEngine('error'); });
    return () => { cancelled = true; };
  }, [token]);

  async function processBundle() {
    setError('');
    setMessage('');
    setResultInfo(null);
    if (!bundle || !femaleDump || !maleDump) {
      setError('Selecciona el AssetBundle original y los dos dumps modificados.');
      return;
    }
    if (bundle.size + femaleDump.size + maleDump.size > MAX_UPLOAD_BYTES) {
      setError('El tamaño combinado del AssetBundle y los dos dumps supera el máximo de 800 MB.');
      return;
    }
    if (engine !== 'ready') {
      setError('El motor UABEA no está disponible en este momento.');
      return;
    }
    const form = new FormData();
    form.append('bundle', bundle, bundle.name);
    form.append('femaleDump', femaleDump, femaleDump.name);
    form.append('maleDump', maleDump, maleDump.name);
    setBusy(true);
    try {
      const response = await fetch(API + '/api/v1/unity/patch-mesh-bundle', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token },
        body: form
      });
      if (!response.ok) {
        const detail = await response.json().catch(() => ({}));
        const sizeNote = detail.originalBytes && detail.resultBytes
          ? ' Original: ' + Number(detail.originalBytes).toLocaleString() + ' bytes; resultado: ' + Number(detail.resultBytes).toLocaleString() + ' bytes.'
          : '';
        throw new Error((detail.message || 'No se pudo integrar el AssetBundle.') + sizeNote);
      }
      const blob = await response.blob();
      const originalSize = Number(response.headers.get('X-Original-Size') || bundle.size);
      const resultSize = Number(response.headers.get('X-Result-Size') || blob.size);
      if (blob.size !== originalSize || resultSize !== originalSize) {
        throw new Error('El servidor devolvió un tamaño distinto al original. La descarga se bloqueó.');
      }
      const disposition = response.headers.get('Content-Disposition') || '';
      const filenameMatch = disposition.match(/filename="?([^";]+)"?/i);
      const filename = filenameMatch ? filenameMatch[1] : 'assetindexer-modificado.bundle';
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      setResultInfo({ originalSize, resultSize, filename });
      setMessage('Integración verificada. Los dos Mesh se volvieron a exportar correctamente y el tamaño coincide byte por byte.');
    } catch (err) {
      setError(err.message || 'No se pudo completar la integración.');
    } finally {
      setBusy(false);
    }
  }


  const importInputRef = React.useRef(null);
  const openInputRef = React.useRef(null);
  const extractedFor = React.useRef(null);
  React.useEffect(() => {
    if (!dumpBundle || engine !== 'ready' || extractedFor.current === dumpBundle) return;
    extractedFor.current = dumpBundle;
    extractAllDumps();
  }, [dumpBundle, engine]);

  React.useEffect(() => {
    let off = false;
    setZipImages([]);
    if (dumpDownload?.blob) listZipImages(dumpDownload.blob).then(list => describeDumps(dumpDownload.blob, list)).then(list => { if (!off) setZipImages(list); }).catch(() => {});
    return () => { off = true; };
  }, [dumpDownload?.blob]);

  const imageMatches = React.useMemo(() => {
    if (!selectedDump?.name || !/texture|sprite/i.test(String(selectedDump.type))) return [];
    const wanted = String(selectedDump.name).toLowerCase();
    const exact = zipImages.filter(image => !image.dump && image.stem === wanted);
    return exact.length ? exact : zipImages.filter(image => !image.dump && image.stem.startsWith(wanted + '_') && /^\d+$/.test(image.stem.slice(wanted.length + 1)));
  }, [zipImages, selectedDump]);

  React.useEffect(() => { setImagePick(0); setDumpPick(''); }, [selectedDump?.key]);

  const zipDumps = React.useMemo(() => zipImages.filter(entry => entry.dump), [zipImages]);
  const dumpMatches = React.useMemo(() => selectedDump ? findDumps(zipDumps, selectedDump) : [], [zipDumps, selectedDump]);
  const dumpEntry = (dumpPick && zipDumps.find(entry => entry.path === dumpPick)) || (dumpMatches.length === 1 ? dumpMatches[0] : null);

  React.useEffect(() => {
    let off = false, url = '';
    setPreview(null);
    const entry = imageMatches[imagePick] || imageMatches[0];
    if (entry && dumpDownload?.blob) readZipImage(dumpDownload.blob, entry).then(file => {
      if (off) return;
      url = URL.createObjectURL(file);
      setPreview({ file, url });
    }).catch(() => { if (!off) setDumpError('No se pudo leer esa imagen del ZIP.'); });
    return () => { off = true; if (url) URL.revokeObjectURL(url); };
  }, [imageMatches, imagePick]);

  React.useEffect(() => {
    if (!uabePending) return;
    const warn = event => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [uabePending]);

  function saveToDevice(file, name) {
    const url = URL.createObjectURL(file);
    const link = document.createElement('a'); link.href = url; link.download = name || file.name;
    document.body.appendChild(link); link.click(); link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  function savePendingFile() {
    if (!uabePending) return;
    saveToDevice(uabePending.file, uabePending.filename);
    setUabePending(null);
    setDumpMessage('Archivo guardado: ' + uabePending.filename);
  }

  function discardOk() {
    return !uabePending || window.confirm('Hay cambios aplicados sin guardar. ¿Descartarlos?');
  }

  function notifyUabe(text) {
    setDumpError(''); setUabeNotice(text);
    window.setTimeout(() => setUabeNotice(current => current === text ? '' : current), 6000);
  }

  function closeWorkFile() {
    if (!discardOk()) return;
    setUabePending(null);
    extractedFor.current = null;
    setDumpBundle(null); setDumpIndex([]); setDumpFiles([]); setDumpDownload(null); setDumpDownloadToken('');
    setSelectedDump(null); setEditingDump(null); setEditingDumpText('');
    setUabeType(''); setUabeFile(''); setDumpSearch(''); setUabeMenu(''); setUabeMin(false); setUabeNotice('');
    setDumpError(''); setDumpMessage('');
  }

  async function exportSelectedDump() {
    try { saveToDevice(await fetchSelectedDumpFile()); }
    catch (err) { setDumpError(err.message || 'No se pudo exportar la dump.'); }
  }

  function openWorkFile(file) {
    if (!file || !discardOk()) return;
    setUabePending(null);
    extractedFor.current = null;
    setDumpIndex([]); setSelectedDump(null); setEditingDump(null); setEditingDumpText('');
    setUabeType(''); setUabeFile(''); setDumpSearch('');
    setDumpError(''); setDumpMessage('');
    setDumpBundle(file);
  }

  async function applyDumpToWork(file, label) {
    setDumpError(''); setDumpMessage('');
    if (!dumpBundle) { setDumpError('Abre primero un archivo.'); return false; }
    if (engine !== 'ready') { setDumpError('El motor UABEA no está disponible.'); return false; }
    if (dumpBundle.size + file.size > MAX_UPLOAD_BYTES) { setDumpError('El tamaño combinado supera el máximo de 800 MB.'); return false; }
    const form = new FormData();
    form.append('bundle', dumpBundle, dumpBundle.name);
    form.append('dump0', file, file.name);
    setDumpBusy(true);
    try {
      const response = await fetch(API + '/api/v1/unity/import-dumps', { method:'POST', headers:{Authorization:'Bearer '+token}, body:form });
      if (!response.ok) { const detail = await response.json().catch(() => ({})); throw new Error(detail.message || 'No se pudo aplicar la dump.'); }
      const blob = await response.blob();
      const expected = Number(response.headers.get('X-Original-Size') || dumpBundle.size);
      if (blob.size !== expected || Number(response.headers.get('X-Result-Size') || blob.size) !== expected) throw new Error('La verificación del tamaño final falló; no se guardó nada.');
      const disposition = response.headers.get('Content-Disposition') || '';
      const match = disposition.match(/filename="?([^";]+)"?/i);
      const filename = match ? match[1] : dumpBundle.name;
      setUabePending({ file: blob, filename: dumpBundle.name });
      extractedFor.current = null;
      setDumpBundle(new File([blob], dumpBundle.name, { type: 'application/octet-stream' }));
      setDumpMessage((label || 'Listo.') + ' Cambios aplicados al archivo. Pulsa «Guardar archivo» para descargarlo.');
      return true;
    } catch (err) {
      setDumpError(err.message || 'No se pudo aplicar la dump.');
      return false;
    } finally { setDumpBusy(false); }
  }

  async function fetchSelectedDumpFile() {
    if (!dumpEntry || !dumpDownload?.blob) throw new Error('No se encontró la dump de este objeto.');
    const file = await readZipImage(dumpDownload.blob, dumpEntry);
    return new File([file], uploadName(dumpEntry, selectedDump), { type: 'text/plain' });
  }

  async function openSelectedForEdit() {
    setDumpError('');
    try {
      const file = await fetchSelectedDumpFile();
      await openDumpEditor(file, 0);
      window.setTimeout(() => document.querySelector('.uabe-editor')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
    } catch (err) { setDumpError(err.message || 'No se pudo abrir Edit Data.'); }
  }

  function chooseDumpToImport() {
    if (!dumpEntry) { setDumpError('Selecciona un objeto que tenga dump TXT.'); return; }
    importInputRef.current?.click();
  }

  async function onImportDumpChosen(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!selectedDump) { setDumpError('Selecciona primero un objeto de la tabla.'); return; }
    const pathId = String(selectedDump.pathId);
    const match = file.name.match(/-(-?\d+)(?:\(\d+\))?\.txt$/i);
    const wantedCab = String(selectedDump.sourceFile || '').match(/[a-f0-9]{32}/i)?.[0]?.toLowerCase();
    const fileCab = file.name.match(/cab-([a-f0-9]{32})/i)?.[1]?.toLowerCase();
    if (file.name !== uploadName(dumpEntry, selectedDump) && (!match || match[1] !== pathId || (wantedCab && fileCab && wantedCab !== fileCab))) {
      setDumpError('Esa dump no corresponde al objeto seleccionado de este archivo (Path ID ' + pathId + '). Elige la dump exportada de este mismo objeto.');
      return;
    }
    await applyDumpToWork(file, 'Dump importada.');
  }

  async function saveEditedDumpToBundle() {
    if (!editingDump) return;
    const serialized = editingDumpText.replace(/\n/g, editingDump.lineEnding);
    const body = new TextEncoder().encode(serialized);
    const output = new Uint8Array(body.length + (editingDump.hasBom ? 3 : 0));
    if (editingDump.hasBom) output.set([0xef, 0xbb, 0xbf], 0);
    output.set(body, editingDump.hasBom ? 3 : 0);
    const updated = new File([output], editingDump.file.name, { type: 'text/plain' });
    const ok = await applyDumpToWork(updated, 'Cambios guardados.');
    if (ok) { setEditingDump(null); setEditingDumpText(''); }
  }

  async function extractAllDumps() {
    setDumpError(''); setDumpMessage('');
    if (!dumpBundle) { setDumpError('Selecciona el AssetBundle original.'); return; }
    if (dumpBundle.size > MAX_UPLOAD_BYTES) { setDumpError('El AssetBundle supera el máximo permitido de 800 MB.'); return; }
    if (engine !== 'ready') { setDumpError('El motor UABEA no está disponible.'); return; }
    const form = new FormData(); form.append('bundle', dumpBundle, dumpBundle.name);
    setDumpBusy(true);
    try {
      const response = await fetch(API + '/api/v1/unity/extract-dumps', { method:'POST', headers:{Authorization:'Bearer '+token}, body:form });
      if (!response.ok) { const detail=await response.json().catch(()=>({})); throw new Error(detail.message || 'No se pudieron extraer los dumps.'); }
      const blob=await response.blob();
      const dumpCount=Number(response.headers.get('X-Dump-Count') || 0);
      const bundleFileCount=Number(response.headers.get('X-Bundle-File-Count') || 0);
      const primaryAssetCount=Number(response.headers.get('X-Primary-Asset-Count') || 0);
      const decodeIndex = (header) => {
        if (!header) return [];
        try {
          const binary = atob(header);
          const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
          const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
          // PathID is a signed 64-bit integer. JSON.parse converts large JSON
          // numbers to IEEE-754 doubles and silently changes their last digits.
          // Preserve every integer outside the safe Number range as a decimal string.
          const exactIntegers = decoded.replace(
            /(^|[:,\[]\s*)(-?\d+)(?=\s*[,}\]])/g,
            (match, prefix, digits) => {
              try {
                const value = BigInt(digits);
                const limit = BigInt(Number.MAX_SAFE_INTEGER);
                return prefix + (value > limit || value < -limit ? JSON.stringify(digits) : digits);
              } catch {
                return match;
              }
            }
          );
          return JSON.parse(exactIntegers);
        } catch {
          return [];
        }
      };
      const textDumpIndex=decodeIndex(response.headers.get('X-Dump-Index') || '');
      setDumpFiles(textDumpIndex);
      setDumpDownloadToken(response.headers.get('X-Dump-Download-Token') || '');
      const assetIndex=decodeIndex(response.headers.get('X-Asset-Index') || '');
      const parsedIndex=assetIndex.map((item,index)=>{
        const samePathDumps=textDumpIndex
          .map((dump,dumpIndex)=>({dump,dumpIndex}))
          .filter(entry=>String(entry.dump.pathId)===String(item.pathId));
        const sourceCabHash=String(item.sourceFile || '').match(/[a-f0-9]{32}/i)?.[0]?.toLowerCase();
        const exactCabMatch=sourceCabHash
          ? samePathDumps.filter(entry=>String(entry.dump.filename || '').toLowerCase().includes('cab-'+sourceCabHash+'-'))
          : [];
        // Los nombres TXT normalizados contienen el hash CAB, no el nombre completo
        // del SerializedFile. Si no hay hash disponible, solo asociamos PathID único.
        // Si el hash CAB no coincide con el nombre exportado, permite asociar
        // por PathID únicamente cuando existe una sola dump candidata.
        // Nunca elige arbitrariamente entre PathID duplicados.
        const matching=samePathDumps.length
          ? (exactCabMatch.length===1
              ? exactCabMatch[0]
              : (samePathDumps.length===1 ? samePathDumps[0] : null))
          : null;
        const matchingDumpIndex=matching?.dumpIndex ?? -1;
        const matchingDump=matching?.dump || null;
        return {...item, filename:matchingDump?.filename || '', dumpSize:matchingDump?.size || 0, dumpFileIndex:matchingDumpIndex, key:(item.sourceFile || 'asset')+':'+item.fileId+':'+item.pathId+':'+index};
      });
      const visibleIndex=parsedIndex.length ? parsedIndex : textDumpIndex.map((item,index)=>({...item,dumpFileIndex:index}));
      setDumpIndex(visibleIndex);
      // Selecciona primero un objeto que tenga una dump asociada para que
      // Export / Import / Edit Data estén disponibles al abrir la lista.
      setSelectedDump(previous => visibleIndex.find(item => previous && String(item.pathId) === String(previous.pathId) && item.sourceFile === previous.sourceFile) || visibleIndex.find(item => Number.isInteger(item.dumpFileIndex) && item.dumpFileIndex >= 0) || visibleIndex[0] || null);
      const disposition=response.headers.get('Content-Disposition') || '';
      const match=disposition.match(/filename="?([^";]+)"?/i);
      const filename=match ? match[1] : 'assetbundle-exportacion-completa.zip';
      if (!blob.size) throw new Error('El servidor devolvió un ZIP vacío. No se ofrecerá una descarga.');
      if (dumpDownload?.url) URL.revokeObjectURL(dumpDownload.url);
      const url=URL.createObjectURL(blob);
      setDumpDownload({ url, filename, size: blob.size, blob });
      setDumpMessage('ZIP preparado ('+(blob.size/1024/1024).toFixed(2)+' MB): '+primaryAssetCount+' recursos convertidos, '+dumpCount+' dumps TXT y '+bundleFileCount+' archivos internos. Si quieres todo en un ZIP, usa File › Guardar ZIP completo.');
    } catch(err) { setDumpError(err.message || 'No se pudo completar la extracción.'); }
    finally { setDumpBusy(false); }
  }

  async function downloadSingleDump(item, index) {
    if (!dumpDownloadToken) { setDumpError('No hay una sesión activa para descargar las dumps. Vuelve a extraer el archivo.'); return; }
    setDumpError('');
    try {
      const response = await fetch(API + '/api/v1/unity/extract-dumps/' + encodeURIComponent(dumpDownloadToken) + '/' + index, {
        headers: { Authorization: 'Bearer ' + token }
      });
      if (!response.ok) {
        const detail = await response.json().catch(() => ({}));
        throw new Error(detail.message || 'No se pudo descargar ' + item.filename + '.');
      }
      const blob = await response.blob();
      const disposition = response.headers.get('Content-Disposition') || '';
      const match = disposition.match(/filename="([^"]+)"/i);
      const filename = match ? match[1] : item.filename;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
      setDumpMessage('Descarga iniciada: ' + filename);
    } catch (err) {
      setDumpError(err.message || 'No se pudo descargar la dump.');
    }
  }

  async function saveDumpZip() {
    if (!dumpDownload?.blob) return;
    setDumpSaveBusy(true);
    setDumpError('');
    try {
      // Use the browser's normal download flow. Avoid Web Share / file-system
      // permission prompts, which can fail with "Permission denied".
      const url = URL.createObjectURL(dumpDownload.blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = dumpDownload.filename || 'assetbundle-exportacion-completa.zip';
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
      setDumpMessage('Descarga del ZIP iniciada. Revisa la carpeta de descargas del navegador.');
    } catch (err) {
      setDumpError('No se pudo iniciar la descarga: ' + (err.message || 'inténtalo otra vez.'));
    } finally {
      setDumpSaveBusy(false);
    }
  }

  function addImportDumps(fileList) {
    const additions = Array.from(fileList || []);
    if (!additions.length) return;
    const existingNames = new Set(importDumps.map(file => file.name.toLowerCase()));
    const accepted = [];
    const duplicates = [];
    for (const file of additions) {
      const key = file.name.toLowerCase();
      if (existingNames.has(key)) duplicates.push(file.name);
      else {
        existingNames.add(key);
        accepted.push(file);
      }
    }
    const currentBytes = (importBundle?.size || 0) + importDumps.reduce((sum, file) => sum + file.size, 0);
    const incomingBytes = accepted.reduce((sum, file) => sum + file.size, 0);
    const sizeExceeded = currentBytes + incomingBytes > MAX_UPLOAD_BYTES;
    if (sizeExceeded) accepted.length = 0;
    if (accepted.length) setImportDumps(current => [...current, ...accepted]);
    setImportError(sizeExceeded
      ? 'Las dumps agregadas superan el máximo combinado de 800 MB junto con el archivo original. No se añadió esta selección.'
      : duplicates.length
        ? 'Ya está agregada una dump con este nombre: ' + duplicates.join(', ') + '.'
        : '');
    setImportMessage('');
    if (importDumpsInput.current) importDumpsInput.current.value = '';
  }

  async function openDumpEditor(file, index) {
    setEditingDumpError('');
    setEditingDumpMessage('');
    setEditingDumpBusy(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const hasBom = bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
      const content = new TextDecoder('utf-8', { fatal: true }).decode(hasBom ? bytes.subarray(3) : bytes);
      const crlf = (content.match(/\r\n/g) || []).length;
      const lf = (content.match(/(?<!\r)\n/g) || []).length;
      const cr = (content.match(/\r(?!\n)/g) || []).length;
      const lineEnding = crlf >= lf && crlf >= cr && crlf > 0 ? '\r\n' : cr > lf && cr > 0 ? '\r' : '\n';
      setEditingDump({ file, index, hasBom, lineEnding });
      setEditingDumpText(content.replace(/\r\n|\r/g, '\n'));
    } catch {
      setEditingDumpError('La dump no es texto UTF-8 válido. No se modificó.');
    } finally {
      setEditingDumpBusy(false);
    }
  }

  function saveEditedDump() {
    if (!editingDump) return;
    const serialized = editingDumpText.replace(/\n/g, editingDump.lineEnding);
    const body = new TextEncoder().encode(serialized);
    const output = new Uint8Array(body.length + (editingDump.hasBom ? 3 : 0));
    if (editingDump.hasBom) output.set([0xef, 0xbb, 0xbf], 0);
    output.set(body, editingDump.hasBom ? 3 : 0);
    const updatedFile = new File([output], editingDump.file.name, { type: 'text/plain' });
    setImportDumps(current => current.map((file, index) => index === editingDump.index ? updatedFile : file));
    setEditingDump(null);
    setEditingDumpText('');
    setEditingDumpMessage('Cambios guardados en la lista de dumps. La versión editada se usará al integrar.');
  }

  async function importModifiedDumps() {
    setImportError(''); setImportMessage('');
    if (!importBundle || !importDumps.length) { setImportError('Selecciona el archivo original y una dump TXT modificada.'); return; }
    const importTotalBytes = importBundle.size + importDumps.reduce((sum, file) => sum + file.size, 0);
    if (importTotalBytes > MAX_UPLOAD_BYTES) { setImportError('El tamaño combinado del original y las dumps supera el máximo de 800 MB.'); return; }
    if (engine !== 'ready') { setImportError('El motor UABEA no está disponible.'); return; }
    const form = new FormData();
    form.append('bundle', importBundle, importBundle.name);
    importDumps.forEach((file, index) => form.append('dump' + index, file, file.name));
    setImportBusy(true);
    try {
      const response = await fetch(API + '/api/v1/unity/import-dumps', { method:'POST', headers:{Authorization:'Bearer '+token}, body:form });
      if (!response.ok) { const detail=await response.json().catch(()=>({})); throw new Error(detail.message || 'No se pudieron importar los dumps.'); }
      const blob = await response.blob();
      const expected = Number(response.headers.get('X-Original-Size') || importBundle.size);
      if (blob.size !== expected || Number(response.headers.get('X-Result-Size') || blob.size) !== expected) throw new Error('La verificación del tamaño final falló; la descarga se bloqueó.');
      const disposition = response.headers.get('Content-Disposition') || '';
      const match = disposition.match(/filename="?([^";]+)"?/i);
      const filename = match ? match[1] : 'assetbundle-modificado.bundle';
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a'); link.href = url; link.download = filename; document.body.appendChild(link); link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      setImportMessage('Importación verificada: ' + importDumps.length + ' dump(s) integrados. Descarga: ' + filename + '.');
    } catch (err) { setImportError(err.message || 'No se pudieron importar los dumps.'); }
    finally { setImportBusy(false); }
  }

  async function compareBundles() {
    setCompareError('');
    setCompareResult(null);
    if (!compareOriginal || !compareModified) {
      setCompareError('Selecciona el archivo original y el archivo modificado.');
      return;
    }
    if (compareOriginal.size + compareModified.size > MAX_UPLOAD_BYTES) {
      setCompareError('El tamaño combinado de ambos archivos supera el máximo de 800 MB.');
      return;
    }
    if (engine !== 'ready') {
      setCompareError('El motor UABEA no está disponible en este momento.');
      return;
    }
    const form = new FormData();
    form.append('original', compareOriginal, compareOriginal.name);
    form.append('modified', compareModified, compareModified.name);
    setCompareBusy(true);
    try {
      const response = await fetch(API + '/api/v1/unity/compare-bundles', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token },
        body: form
      });
      if (!response.ok) {
        const detail = await response.json().catch(() => ({}));
        throw new Error(detail.message || 'No se pudieron comparar los archivos.');
      }
      const decodeHeader = (header) => {
        if (!header) return [];
        try {
          const binary = atob(header);
          const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
          return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
        } catch { return []; }
      };
      const contentType = response.headers.get('Content-Type') || '';
      if (contentType.includes('application/json')) {
        const detail = await response.json();
        setCompareResult({
          changedFiles: [],
          addedFiles: detail.addedFiles || [],
          removedFiles: detail.removedFiles || [],
          changedCount: Number(detail.changedCount || 0),
          addedCount: Number(detail.addedCount || 0),
          removedCount: Number(detail.removedCount || 0),
          message: detail.message || 'No se detectaron dumps modificadas.'
        });
        return;
      }
      const blob = await response.blob();
      const changedFiles = decodeHeader(response.headers.get('X-Changed-Files'));
      const addedFiles = decodeHeader(response.headers.get('X-Added-Files'));
      const removedFiles = decodeHeader(response.headers.get('X-Removed-Files'));
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'Dumps-Modificadas.zip';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      setCompareResult({
        changedFiles,
        addedFiles,
        removedFiles,
        changedCount: Number(response.headers.get('X-Changed-Count') || changedFiles.length),
        addedCount: Number(response.headers.get('X-Added-Count') || addedFiles.length),
        removedCount: Number(response.headers.get('X-Removed-Count') || removedFiles.length),
        message: 'Comparación terminada. Se descargó el ZIP con las dumps modificadas.'
      });
    } catch (err) {
      setCompareError(err.message || 'No se pudo completar la comparación.');
    } finally {
      setCompareBusy(false);
    }
  }

  const unityTabs = <div className="unity-tabs" role="tablist">{[['extract','Explorador','Abre, edita, exporta e importa'],['compare','Detectar','Encuentra lo que cambió'],['equalize','Igualar','Mismo tamaño exacto'],['text','Editor','Edita archivos de texto']].map(([m,t,d],i)=><button type="button" role="tab" aria-selected={mode===m} key={m} className={mode===m?'unity-tab on':'unity-tab'} onClick={()=>setMode(m)}><i>{i+1}</i><b>{t}</b><small>{d}</small></button>)}</div>;
  const unityPresentationPanel = unityPresentationImage ? <div className="panel unity-presentation-display" style={{padding:'12px',marginBottom:'16px'}}><img src={unityPresentationImage} alt="Contenido de Unity Workspace" style={{display:'block',width:'100%',maxHeight:'520px',objectFit:'contain',borderRadius:'10px'}}/></div> : null;
  if (mode === 'equalize') return <div className="admin-section unity-mode">{unityPresentationPanel}{unityTabs}
    <div style={{display:'flex',gap:'8px',flexWrap:'wrap'}}>
      <button className="refresh-button" type="button" onClick={()=>setMode('import')}>Volver a integración de archivos</button>
      <button className="refresh-button" type="button" onClick={()=>setMode('extract')}>Extraer dumps</button>
      <button className="refresh-button" type="button" onClick={()=>setMode('compare')}>Detectar dumps modificadas</button>
      <button className="refresh-button" type="button" onClick={()=>setMode('text')}>Editor de texto</button>
      <button className="refresh-button" type="button" onClick={()=>setMode('compare')}>Detectar dumps modificadas</button>
    </div>
    <div className="admin-section-head"><div><span className="hero-tag">UNITY ASSET WORKSPACE</span><h2>Igualador de archivos</h2><p>Compara ambos archivos y ajusta el modificado al tamaño exacto del original. Tamaño combinado máximo: 800 MB.</p></div></div>
    <div className="panel" style={{display:'grid',gap:'16px'}}>
      <div style={{display:'grid',gap:'6px'}}><h3>1. Archivo original</h3><input type="file" onChange={e=>{setOriginalForEqualizer(e.target.files?.[0]||null);setEqualizerError('');setEqualizerMessage('');}}/>{originalForEqualizer&&<div className="plan-row"><span>{originalForEqualizer.name}</span><b>{originalForEqualizer.size.toLocaleString()} bytes</b></div>}</div>
      <div style={{display:'grid',gap:'6px'}}><h3>2. Archivo modificado</h3><input type="file" onChange={e=>{setModifiedForEqualizer(e.target.files?.[0]||null);setEqualizerError('');setEqualizerMessage('');}}/>{modifiedForEqualizer&&<div className="plan-row"><span>{modifiedForEqualizer.name}</span><b>{modifiedForEqualizer.size.toLocaleString()} bytes</b></div>}</div>
      {originalForEqualizer&&modifiedForEqualizer&&<div className="plan-row"><span>Diferencia de tamaño</span><b>{(modifiedForEqualizer.size-originalForEqualizer.size).toLocaleString()} bytes</b></div>}
      <button className="auth-submit" type="button" disabled={equalizerBusy||!originalForEqualizer||!modifiedForEqualizer} onClick={async()=>{
        if (originalForEqualizer.size + modifiedForEqualizer.size > MAX_UPLOAD_BYTES) { setEqualizerError('El tamaño combinado de ambos archivos supera el máximo de 800 MB.'); return; }
        setEqualizerBusy(true);setEqualizerError('');setEqualizerMessage('');
        try {
          const form=new FormData();form.append('original',originalForEqualizer,originalForEqualizer.name);form.append('modified',modifiedForEqualizer,modifiedForEqualizer.name);
          const response=await fetch(API+'/api/v1/unity/equalize-size',{method:'POST',headers:{Authorization:'Bearer '+token},body:form});
          if(!response.ok){const detail=await response.json().catch(()=>({}));throw new Error(detail.message||'No se pudo igualar el tamaño.');}
          const contentType=response.headers.get('Content-Type')||'';
          if(contentType.includes('application/json')){const detail=await response.json();setEqualizerMessage(detail.message||'Los archivos tienen el mismo tamaño. Son iguales en tamaño.');return;}
          const blob=await response.blob();const expected=Number(response.headers.get('X-Original-Size')||originalForEqualizer.size);
          const disposition=response.headers.get('Content-Disposition')||'';const match=disposition.match(/filename="?([^";]+)"?/i);const filename=match?match[1]:'archivo-igualado';
          const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download=filename;document.body.appendChild(link);link.click();link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),30000);
          const operation=response.headers.get('X-Equalizer-Operation');
          setEqualizerMessage('Archivo igualado y descargado: '+blob.size.toLocaleString()+' bytes.'+(operation==='padding-00'?' Se agregaron bytes 00.':operation==='trim-end'?' Se quitaron bytes del final.':''));
        }catch(err){setEqualizerError(err.message||'No se pudo igualar el archivo.');}finally{setEqualizerBusy(false);}
      }}>{equalizerBusy?'Verificando…':'Verificar tamaño y descargar'}</button>
      {equalizerMessage&&<div className="admin-feedback">{equalizerMessage}</div>}{equalizerError&&<div className="auth-error">{equalizerError}</div>}
    </div>
    
  </div>;

  if (mode === 'extract') return <div className={'admin-section unity-mode unity-explorer' + (dumpIndex.length ? ' has-file' : '')}>{unityPresentationPanel}{!dumpIndex.length && unityTabs}
    <div style={{display:'flex',gap:'8px',flexWrap:'wrap'}}>
      <button className="refresh-button" type="button" onClick={()=>setMode('import')}>Volver a integración de archivos</button>
      <button className="refresh-button" type="button" onClick={()=>setMode('text')}>Abrir editor de texto</button>
      <button className="refresh-button" type="button" onClick={()=>setMode('compare')}>Detectar dumps modificadas</button>
      <button className="refresh-button" type="button" onClick={()=>setMode('import')}>Importar dumps</button>
    </div>
    <div className="admin-section-head">
      <div><span className="hero-tag">UNITY ASSET WORKSPACE · UABEA</span><h2>Unity Workspace</h2><p>Abre un archivo, elige un objeto y usa Export, Import o Edit Data. Todo se guarda en tu dispositivo.</p></div>
      <span className={'state-pill ' + (engine === 'ready' ? 'is-active' : '')}>{engine === 'ready' ? 'MOTOR UABEA LISTO' : engine === 'checking' ? 'COMPROBANDO MOTOR…' : 'MOTOR NO DISPONIBLE'}</span>
    </div>
    <div className="panel" style={{display:'grid',gap:'16px'}}>
      {!dumpIndex.length && <div className="uabe-open"><label className="refresh-button uabe-open-btn">Abrir archivo<input type="file" hidden accept=".bundle,.assets,.unity3d,.dat,*/*" onChange={e=>{openWorkFile(e.target.files?.[0]);e.target.value='';}}/></label><span>{dumpBundle ? dumpBundle.name + ' · ' + (dumpBundle.size/1024/1024).toFixed(2) + ' MB' : 'Selecciona un AssetBundle (.bundle, .assets, .unity3d…) para abrirlo aquí.'}</span>{dumpBusy && <em>Procesando…</em>}</div>}
      {!dumpIndex.length && dumpMessage && <div className="admin-feedback">{dumpMessage}</div>}
      {dumpIndex.length > 0 && <div className={'ua-win' + (uabeMin ? ' min' : '') + (uabeFull ? ' full' : '')} onClick={()=>uabeMenu&&setUabeMenu('')}>
        <input ref={openInputRef} type="file" hidden accept=".bundle,.assets,.unity3d,.dat,*/*" onChange={e=>{openWorkFile(e.target.files?.[0]);e.target.value='';}}/>
        <header className="ua-top">
          <div className="ua-app"><img src="/assets/alfred_ios/icons/logo.webp" alt=""/><div><b>Alfred <em>iOS</em></b><span>LIVE BOT MANAGER</span></div></div>
          <div className="ua-brand"><img src="/assets/alfred_ios/icons/logo.webp" alt=""/><div><b>UABE<em>Avalonia</em></b><span>Unity Asset Explorer</span></div></div>
          <UabeMenuBar open={uabeMenu} setOpen={setUabeMenu} menus={{
            file:[{label:'Abrir archivo…',onClick:()=>openInputRef.current?.click()},{label:'Guardar ZIP completo',onClick:saveDumpZip,disabled:!dumpDownload?.blob||dumpSaveBusy},{label:'Cerrar archivo',onClick:closeWorkFile}],
            view:[{label:'Orden original',checked:uabeSort==='orig',onClick:()=>setUabeSort('orig')},{label:'Ordenar por nombre',checked:uabeSort==='name',onClick:()=>setUabeSort('name')},{label:'Ordenar por tamaño',checked:uabeSort==='size',onClick:()=>setUabeSort('size')},{label:'Ordenar por Path ID',checked:uabeSort==='path',onClick:()=>setUabeSort('path')},{label:'Filtros por tipo',checked:uabeShowTypes,onClick:()=>setUabeShowTypes(v=>!v)}],
            tools:[{label:'Detectar dumps modificadas',onClick:()=>setMode('compare')},{label:'Igualar tamaño',onClick:()=>setMode('equalize')},{label:'Editor de texto',onClick:()=>setMode('text')}]
          }}/>
          <div className="ua-title">UABE<em>Avalonia</em></div>
          <div className="ua-ctl"><button type="button" aria-label="Minimizar" onClick={e=>{e.stopPropagation();setUabeFull(false);setUabeMin(v=>!v);}}><span className="ua-minus"/></button><button type="button" className="ua-max" aria-label={uabeFull?'Salir de pantalla completa':'Pantalla completa'} onClick={e=>{e.stopPropagation();setUabeMin(false);setUabeFull(v=>!v);}}><span/></button><button type="button" className="ua-x" aria-label="Cerrar archivo" onClick={e=>{e.stopPropagation();closeWorkFile();}}>×</button></div>
        </header>
        {!uabeMin && <>
        <div className="ua-body">
          <UabeExplorer bundleName={dumpBundle?.name} files={[...new Set(dumpIndex.map(i=>i.sourceFile).filter(Boolean))]} value={uabeFile} onChange={setUabeFile} tab={uabeTab} types={[...new Set(dumpIndex.map(i=>i.type))].sort().map(t=>[t,dumpIndex.filter(i=>i.type===t).length])} type={uabeType} onType={setUabeType}/>
          <section className="ua-main">
            <div className="ua-tools" role="toolbar" aria-label="UABEA asset actions">
              <button className="ua-btn" type="button" onClick={()=>notifyUabe('View Scene necesita el visor 3D de UABEA de escritorio; aquí todavía no está disponible.')}><UIcon k="scene"/>View Scene</button>
              <button className="ua-btn" type="button" disabled={!preview && !dumpEntry} onClick={()=>preview?saveToDevice(preview.file):exportSelectedDump()}><UIcon k="export"/>Export</button>
              <button className="ua-btn" type="button" disabled={!dumpEntry || !dumpBundle || dumpBusy} onClick={chooseDumpToImport}><UIcon k="import"/>Import</button><input ref={importInputRef} type="file" accept=".txt,text/plain" hidden onChange={onImportDumpChosen}/>
              <button className="ua-btn" type="button" disabled={!dumpEntry || editingDumpBusy || dumpBusy} onClick={openSelectedForEdit}><UIcon k="edit"/>Edit Data</button>
              <button className="ua-btn" type="button" onClick={()=>notifyUabe('Los plugins de UABEA (DLL) todavía no se pueden cargar en el servidor.')}><UIcon k="plugins"/>Plugins</button>
              <button className="ua-btn" type="button" onClick={()=>notifyUabe('Add todavía no está disponible: el motor del servidor no puede agregar objetos al bundle.')}><UIcon k="add"/>Add</button>
              <button className="ua-btn" type="button" onClick={()=>notifyUabe('Remove todavía no está disponible: el motor del servidor no puede eliminar objetos del bundle.')}><UIcon k="remove"/>Remove</button>
            </div>
            <div className="ua-search"><label htmlFor="ua-q">Search:</label><input id="ua-q" value={dumpSearch} onChange={e=>setDumpSearch(e.target.value)} placeholder="Buscar archivo…"/><button type="button" aria-label="Buscar" onClick={()=>document.querySelector('.ua-search input')?.focus()}><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg></button></div>
            {uabeShowTypes && <div className="uabe-chips">{['', ...[...new Set(dumpIndex.map(i=>i.type))].sort()].map(t=><button type="button" key={t||'all'} className={uabeType===t?'on':''} onClick={()=>setUabeType(t)}>{t||'Todos'}</button>)}</div>}
            {(dumpError || uabeNotice || dumpMessage) && <div className={'ua-note' + (dumpError ? ' err' : '')}>{dumpError || uabeNotice || dumpMessage}</div>}
            {selectedDump && (preview || uabePending || !dumpEntry || dumpPick) && <div className="ua-sel">
              {preview && <img src={preview.url} alt={'Vista previa de ' + preview.file.name}/>}
              <b>{selectedDump.name || (selectedDump.type + ' #' + selectedDump.pathId)}</b>
              {imageMatches.length > 1 && <select aria-label="Imagen con este nombre" value={imagePick} onChange={e=>setImagePick(Number(e.target.value))}>{imageMatches.map((image,i)=><option key={image.path} value={i}>{image.filename} ({i+1})</option>)}</select>}
              {!preview && zipDumps.length > 0 && (!dumpEntry || dumpPick) && <select aria-label="Elegir dump" value={dumpPick} onChange={e=>setDumpPick(e.target.value)}><option value="">Elegir dump…</option>{(dumpMatches.length ? dumpMatches : zipDumps).map(entry=><option key={entry.path} value={entry.path}>{entry.filename}</option>)}</select>}
              {!dumpEntry && !preview && <span>{dumpBusy ? 'Procesando…' : zipDumps.length ? 'Elige la dump de este objeto en la lista.' : 'El ZIP no trae dumps.'}</span>}
              {uabePending && <button type="button" className="save" disabled={dumpBusy} onClick={savePendingFile}>Guardar archivo</button>}
            </div>}
            {(()=>{const sorters={name:(a,b)=>String(a.name).localeCompare(String(b.name)),size:(a,b)=>Number(b.size)-Number(a.size),path:(a,b)=>String(a.pathId).localeCompare(String(b.pathId),undefined,{numeric:true})};
              const rows=dumpIndex.filter(item=>(item.name+' '+item.type+' '+item.filename+' '+item.pathId+' '+(item.sourceFile||'')).toLowerCase().includes(dumpSearch.toLowerCase())&&(!uabeType||item.type===uabeType)&&(!uabeFile||item.sourceFile===uabeFile));
              if(sorters[uabeSort]) rows.sort(sorters[uabeSort]);
              return <div className="ua-table"><table><thead><tr><th>Name</th><th>Type</th><th>File Name</th><th>Path ID</th><th>Size</th><th className="ua-lg">Modif</th></tr></thead><tbody>
                {rows.map((item,index)=><tr key={item.key || item.filename} className={(selectedDump?.key===item.key?'sel ':'')+(index%2?'odd':'even')} onClick={()=>setSelectedDump(item)}>
                  <td className="c-name"><i className={'tico '+(item.type==='Shader'?'Shader':item.type==='Material'?'Material':'other')}/>{item.name || (item.type + ' #' + item.pathId)}</td><td>{item.type}</td><td className="c-file">{item.sourceFile || item.container || '—'}</td><td className="c-path">{item.pathId ?? '—'}</td><td>{Number(item.size).toLocaleString('en-US').replace(/,/g,'')}</td><td className="ua-lg">{item.modified || ''}</td>
                </tr>)}
                {!rows.length && <tr><td colSpan="6" className="ua-empty">No hay objetos que coincidan.</td></tr>}
              </tbody></table></div>;})()}
            {selectedDump && <div className="uabe-detail"><span>Name<b>{selectedDump.name || (selectedDump.type + ' #' + selectedDump.pathId)}</b></span><span>Type<b>{selectedDump.type}</b></span><span>Path ID<b>{selectedDump.pathId ?? '—'}</b></span><span>File ID<b>{selectedDump.fileId ?? '—'}</b></span><span>Size<b>{Number(selectedDump.size).toLocaleString()} B</b></span></div>}
                      {editingDump && <div className="uabe-editor" style={{display:'grid',gap:'9px',marginTop:'8px',minWidth:0}}>
              <div><b>Editar dump en esta ventana</b><p className="muted" style={{fontSize:'12px',overflowWrap:'anywhere'}}>{editingDump.file.name}</p></div>
              <textarea aria-label={'Contenido de '+editingDump.file.name} spellCheck="false" value={editingDumpText} onChange={e=>{setEditingDumpText(e.target.value);setEditingDumpMessage('');setEditingDumpError('');}} style={{width:'100%',minHeight:'360px',resize:'vertical',boxSizing:'border-box',padding:'12px',borderRadius:'10px',border:'1px solid var(--border, #334155)',background:'var(--input-bg, #0f172a)',color:'inherit',fontFamily:'Consolas, Monaco, monospace',fontSize:'12px',lineHeight:1.5}}/>
              <div style={{display:'flex',gap:'8px',flexWrap:'wrap'}}><button className="auth-submit" type="button" onClick={saveEditedDumpToBundle} disabled={dumpBusy}>{dumpBusy ? 'Aplicando…' : 'Aplicar al archivo'}</button><button className="refresh-button" type="button" onClick={()=>{setEditingDump(null);setEditingDumpText('');setEditingDumpError('');}}>Cancelar</button></div>
              {editingDumpMessage && <div className="admin-feedback">{editingDumpMessage}</div>}
              {(editingDumpError || dumpError) && <div className="auth-error">{editingDumpError || dumpError}</div>}
              <p className="muted" style={{fontSize:'12px'}}>Aplica los cambios al archivo abierto y después pulsa «Guardar archivo» para descargarlo. Se conserva el nombre, Path ID, BOM y saltos de línea.</p>
            </div>}
            <p className="muted" style={{fontSize:'11px'}}>{!selectedDump ? 'Selecciona un objeto de la tabla para habilitar las acciones compatibles.' : selectedDump.dumpFileIndex < 0 ? 'Este objeto no tiene un dump TXT asociado (por ejemplo sprites o texturas), por eso Export, Import y Edit Data no están disponibles. Elige otro objeto de la tabla.' : !dumpDownloadToken ? 'No hay una extracción activa. Vuelve a extraer el archivo para usar Export, Import y Edit Data.' : 'Export, Import y Edit Data están disponibles para el objeto seleccionado. Plugins y Remove todavía no están implementados.'}</p>
          </section>
        </div>
        <div className="ua-tabs">{[['files','Workspace Explorer'],['tree','Hierarchy']].map(([k,l])=><button type="button" key={k} className={uabeTab===k?'on':''} aria-pressed={uabeTab===k} onClick={()=>setUabeTab(k)}>{l}</button>)}</div>
        <footer className="ua-status"><span className="ua-total"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#ff2a3f" strokeWidth="2.2"><ellipse cx="12" cy="5.5" rx="7.5" ry="3"/><path d="M4.5 5.5v6c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-6M4.5 11.5v6c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-6"/></svg>Total Items: {dumpIndex.length}</span><span className="ua-ready"><i><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></i>{dumpBusy ? 'Procesando…' : 'Done'}</span></footer>
        </>}
      </div>}
      {!dumpIndex.length && dumpError && <div className="auth-error">{dumpError}</div>}
    </div>
  </div>;

  if (mode === 'compare') return <div className="admin-section unity-mode">{unityPresentationPanel}{unityTabs}
    <div style={{display:'flex',gap:'8px',flexWrap:'wrap'}}>
      <button className="refresh-button" type="button" onClick={()=>setMode('import')}>Volver a integración</button>
      <button className="refresh-button" type="button" onClick={()=>setMode('extract')}>Extraer dumps</button>
      <button className="refresh-button" type="button" onClick={()=>setMode('equalize')}>Igualador de archivos</button>
    </div>
    <div className="admin-section-head">
      <div><span className="hero-tag">UNITY WORKSPACE · COMPARACIÓN UABEA</span><h2>Detectar dumps modificadas</h2><p>Sube el AssetBundle original y el modificado. UABEA extraerá los objetos de ambos y comparará sus dumps.</p></div>
      <span className={'state-pill ' + (engine === 'ready' ? 'is-active' : '')}>{engine === 'ready' ? 'MOTOR UABEA LISTO' : engine === 'checking' ? 'COMPROBANDO MOTOR…' : 'MOTOR NO DISPONIBLE'}</span>
    </div>
    <div className="panel" style={{display:'grid',gap:'16px'}}>
      <div style={{display:'grid',gap:'6px'}}>
        <h3>1. Archivo original</h3>
        <p className="muted">Selecciona el AssetBundle o archivo Assets original, sin modificaciones.</p>
        <input type="file" accept=".bundle,.assets,.unity3d,.dat,*/*" onChange={e=>{setCompareOriginal(e.target.files?.[0]||null);setCompareError('');setCompareResult(null);}}/>
        {compareOriginal && <div className="plan-row"><span>{compareOriginal.name}</span><b>{compareOriginal.size.toLocaleString()} bytes</b></div>}
      </div>
      <div style={{display:'grid',gap:'6px'}}>
        <h3>2. Archivo modificado</h3>
        <p className="muted">Selecciona la copia del mismo archivo después de realizar tus modificaciones.</p>
        <input type="file" accept=".bundle,.assets,.unity3d,.dat,*/*" onChange={e=>{setCompareModified(e.target.files?.[0]||null);setCompareError('');setCompareResult(null);}}/>
        {compareModified && <div className="plan-row"><span>{compareModified.name}</span><b>{compareModified.size.toLocaleString()} bytes</b></div>}
      </div>
      <p className="muted">Tamaño combinado máximo: 800 MB. Se comparan los objetos exportados por UABEA, no solamente el tamaño o el hash del archivo.</p>
      <button className="auth-submit" type="button" disabled={compareBusy||engine!=='ready'||!compareOriginal||!compareModified} onClick={compareBundles}>{compareBusy?'Extrayendo y comparando objetos…':'Detectar dumps modificadas y descargar ZIP'} <ArrowRight size={17}/></button>
      {compareError && <div className="auth-error">{compareError}</div>}
      {compareResult && <div className="panel" style={{display:'grid',gap:'10px'}}>
        <h3>Resultado de la comparación</h3>
        <div className="plan-row"><span>Dumps modificadas</span><b>{compareResult.changedCount}</b></div>
        <div className="plan-row"><span>Dumps nuevas</span><b>{compareResult.addedCount}</b></div>
        <div className="plan-row"><span>Dumps eliminadas</span><b>{compareResult.removedCount}</b></div>
        <p className="muted">{compareResult.message}</p>
        {compareResult.changedFiles.length>0 && <div style={{display:'grid',gap:'6px'}}><b>Incluidas en Dumps-Modificadas.zip</b>{compareResult.changedFiles.map((name,index)=><div className="plan-row" key={name+':'+index}><span style={{overflowWrap:'anywhere'}}>{name}</span></div>)}</div>}
        {compareResult.addedFiles.length>0 && <div style={{display:'grid',gap:'6px'}}><b>Dumps nuevas</b>{compareResult.addedFiles.map((name,index)=><div className="plan-row" key={name+':'+index}><span style={{overflowWrap:'anywhere'}}>{name}</span></div>)}</div>}
        {compareResult.removedFiles.length>0 && <div style={{display:'grid',gap:'6px'}}><b>Dumps eliminadas</b>{compareResult.removedFiles.map((name,index)=><div className="plan-row" key={name+':'+index}><span style={{overflowWrap:'anywhere'}}>{name}</span></div>)}</div>}
      </div>}
    </div>
  </div>;

  if (mode === 'import') return <div className="admin-section unity-mode">{unityPresentationPanel}{unityTabs}
    <div style={{display:'flex',gap:'8px',flexWrap:'wrap'}}>
      <button className="refresh-button" type="button" onClick={()=>setMode('extract')}>Extraer dumps</button>
      <button className="refresh-button" type="button" onClick={()=>setMode('equalize')}>Igualador de archivos</button>
      <button className="refresh-button" type="button" onClick={()=>setMode('text')}>Editor de texto</button>
    </div>
    <div className="admin-section-head">
      <div><span className="hero-tag">UNITY WORKSPACE · INTEGRACIÓN</span><h2>Integrar dump modificada</h2><p>Sube el archivo original y agrega todas las dumps modificadas que necesites. UABEA las integra en una sola operación.</p></div>
      <span className={'state-pill ' + (engine === 'ready' ? 'is-active' : '')}>{engine === 'ready' ? 'MOTOR UABEA LISTO' : engine === 'checking' ? 'COMPROBANDO MOTOR…' : 'MOTOR NO DISPONIBLE'}</span>
    </div>
    <div className="panel" style={{display:'grid',gap:'16px'}}>
      <div style={{display:'grid',gap:'6px'}}>
        <h3>1. Archivo original para modificar</h3>
        <p className="muted">Selecciona el archivo de Unity al que quieres integrar los cambios.</p>
        <input type="file" accept=".bundle,.assets,.unity3d,.dat,*/*" onChange={e=>{setImportBundle(e.target.files?.[0]||null);setImportError('');setImportMessage('');}}/>
        {importBundle && <div className="plan-row"><span>{importBundle.name}</span><b>{importBundle.size.toLocaleString()} bytes</b></div>}
      </div>
      <div style={{display:'grid',gap:'10px'}}>
        <div style={{display:'grid',gap:'6px'}}>
          <h3>2. Dump modificada</h3>
          <p className="muted">Pulsa “Añadir dumps” todas las veces que necesites. Cada selección se suma a la lista anterior; puedes agregar una dump o cientos, sin límite fijo de cantidad. Cada TXT debe conservar su Path ID en el nombre, por ejemplo objeto-123.txt.</p>
          <input ref={importDumpsInput} type="file" accept=".txt,text/plain" multiple style={{display:'none'}} onChange={e=>addImportDumps(e.target.files)}/>
          <div style={{display:'flex',gap:'8px',flexWrap:'wrap'}}>
            <button className="refresh-button" type="button" onClick={()=>importDumpsInput.current?.click()}>+ Añadir dumps</button>
            {importDumps.length>0 && <button className="refresh-button" type="button" onClick={()=>setImportDumps([])}>Quitar todas</button>}
          </div>
          <div className="plan-row"><span>Dumps agregadas</span><b>{importDumps.length}</b></div>
          {importDumps.length>0 && <div className="plan-row"><span>Tamaño total de las dumps</span><b>{importDumps.reduce((total,file)=>total+file.size,0).toLocaleString()} bytes</b></div>}
        </div>
        {importDumps.map((file,index)=><div key={file.name.toLowerCase()} style={{display:'grid',gap:'10px',padding:'12px',border:'1px solid var(--border, #d8dce5)',borderRadius:'10px'}}>
          <div className="plan-row" style={{gap:'10px',flexWrap:'wrap'}}>
            <span style={{overflowWrap:'anywhere',flex:1,minWidth:'150px'}}>{file.name}</span>
            <b>{file.size.toLocaleString()} bytes</b>
            <button className="refresh-button" type="button" onClick={()=>editingDump?.index===index?(setEditingDump(null),setEditingDumpText(''),setEditingDumpError('')):openDumpEditor(file,index)} disabled={editingDumpBusy}>{editingDump?.index===index?'Cerrar editor':'Editar'}</button>
            <button className="refresh-button" type="button" onClick={()=>{setImportDumps(current=>current.filter((_,i)=>i!==index));if(editingDump?.index===index){setEditingDump(null);setEditingDumpText('');}}}>Quitar</button>
          </div>
          {editingDump?.index===index && <div style={{display:'grid',gap:'10px'}}>
            <div className="plan-row"><span>Tamaño al guardar</span><b>{new TextEncoder().encode(editingDumpText.replace(/\n/g, editingDump.lineEnding)).length + (editingDump.hasBom ? 3 : 0)} bytes</b></div>
            <textarea aria-label={'Contenido de '+file.name} spellCheck="false" value={editingDumpText} onChange={e=>{setEditingDumpText(e.target.value);setEditingDumpMessage('');setEditingDumpError('');}} style={{width:'100%',minHeight:'420px',resize:'vertical',boxSizing:'border-box',padding:'14px',borderRadius:'10px',border:'1px solid var(--border, #334155)',background:'var(--input-bg, #0f172a)',color:'inherit',fontFamily:'Consolas, Monaco, monospace',fontSize:'13px',lineHeight:1.5}}/>
            <div style={{display:'flex',gap:'10px',flexWrap:'wrap'}}>
              <button className="auth-submit" type="button" onClick={saveEditedDump}>Guardar cambios</button>
              <button className="refresh-button" type="button" onClick={()=>{setEditingDump(null);setEditingDumpText('');setEditingDumpError('');}}>Cancelar</button>
            </div>
            <p className="muted">La edición se aplica a esta dump de la lista. Se conserva el nombre, PathID, codificación UTF-8, BOM y saltos de línea detectados.</p>
          </div>}
        </div>)}
        {editingDumpMessage && <div className="admin-feedback">{editingDumpMessage}</div>}
        {editingDumpError && <div className="auth-error">{editingDumpError}</div>}
        <p className="muted">No hay límite por cantidad de dumps. El tamaño combinado del archivo original y todas las dumps no puede superar 800 MB.</p>
      </div>
      <button className="auth-submit" type="button" disabled={importBusy||engine!=='ready'||!importBundle||!importDumps.length} onClick={importModifiedDumps}>{importBusy?'Integrando y verificando…':'Integrar dumps modificadas y descargar archivo final'} <ArrowRight size={17}/></button>
      {importMessage && <div className="admin-feedback">{importMessage}</div>}
      {importError && <div className="auth-error">{importError}</div>}
    </div>
    <div className="panel">
      <h3>Comprobación del resultado</h3>
      <p className="muted">UABEA importa todas las dumps agregadas, incluso si las añadiste en selecciones separadas, en una copia temporal del archivo original. Después vuelve a exportar el objeto para comprobar que el cambio quedó aplicado y verifica que el archivo final tenga exactamente el mismo tamaño en bytes que el original.</p>
      <p className="muted">La dump debe corresponder al archivo original y conservar su Path ID. Si el formato no permite integrar el cambio manteniendo la estructura y el tamaño, el sistema lo indicará en lugar de cortar bytes arbitrariamente y entregar un archivo dañado.</p>
    </div>
  </div>;

  if (mode === 'text') return <div className="unity-mode">{unityPresentationPanel}{unityTabs}<UnityTextEditor onBack={() => setMode('import')}/></div>;

  return <div className="admin-section unity-mode">{unityPresentationPanel}{unityTabs}
    <div style={{display:'flex',gap:'8px',flexWrap:'wrap'}}><button className="refresh-button" type="button" onClick={()=>setMode('extract')}>Extraer dumps de cualquier recurso</button><button className="refresh-button" type="button" onClick={()=>setMode('equalize')}>Igualador de archivos</button><button className="refresh-button" type="button" onClick={()=>setMode('import')}>Importar dumps</button><button className="refresh-button" type="button" onClick={()=>setMode('text')}>Abrir editor de texto</button></div>
    <div className="admin-section-head">
      <div><span className="hero-tag">UNITY ASSET WORKSPACE · UABEA</span><h2>Integración automática de Mesh</h2><p>Sube el AssetBundle original y los dos dumps modificados. El servidor realiza la importación sin depender de tu PC.</p></div>
      <span className={'state-pill ' + (engine === 'ready' ? 'is-active' : '')}>{engine === 'ready' ? 'MOTOR UABEA LISTO' : engine === 'checking' ? 'COMPROBANDO MOTOR…' : engine === 'missing' ? 'MOTOR NO INSTALADO' : 'MOTOR SIN CONEXIÓN'}</span>
    </div>
    <div className="panel" style={{display:'grid',gap:'16px'}}>
      <div style={{display:'grid',gap:'6px'}}>
        <h3>1. AssetBundle original</h3>
        <p className="muted">Selecciona el archivo UnityFS original, por ejemplo assetindexer.</p>
        <input type="file" accept=".bundle,.assets,.unity3d,.dat,*/*" onChange={e=>{setBundle(e.target.files?.[0]||null);setResultInfo(null);setError('');}}/>
        {bundle && <div className="plan-row"><span>{bundle.name}</span><b>{bundle.size.toLocaleString()} bytes</b></div>}
      </div>
      <div style={{display:'grid',gap:'6px'}}>
        <h3>2. Mesh Female modificado</h3>
        <p className="muted">Dump TXT exportado por UABEA. Conserva el PathID en el nombre del archivo.</p>
        <input type="file" accept=".txt,text/plain" onChange={e=>{setFemaleDump(e.target.files?.[0]||null);setResultInfo(null);setError('');}}/>
        {femaleDump && <div className="plan-row"><span>{femaleDump.name}</span><b>{femaleDump.size.toLocaleString()} bytes</b></div>}
      </div>
      <div style={{display:'grid',gap:'6px'}}>
        <h3>3. Mesh Male modificado</h3>
        <p className="muted">Dump TXT exportado por UABEA. Conserva el PathID en el nombre del archivo.</p>
        <input type="file" accept=".txt,text/plain" onChange={e=>{setMaleDump(e.target.files?.[0]||null);setResultInfo(null);setError('');}}/>
        {maleDump && <div className="plan-row"><span>{maleDump.name}</span><b>{maleDump.size.toLocaleString()} bytes</b></div>}
      </div>
      <div style={{display:'flex',gap:'10px',flexWrap:'wrap',alignItems:'center'}}>
        <button className="auth-submit" type="button" onClick={processBundle} disabled={busy || engine !== 'ready' || !bundle || !femaleDump || !maleDump}>{busy ? 'Integrando y verificando…' : 'Integrar los dos Mesh'} <ArrowRight size={17}/></button>
        <span className="muted">Tamaño combinado máximo del original y los dos dumps: 800 MB.</span>
      </div>
      {message && <div className="admin-feedback">{message}</div>}
      {error && <div className="auth-error">{error}</div>}
      {resultInfo && <div className="panel">
        <h3>Archivo generado</h3>
        <div className="plan-row"><span>Descarga</span><b>{resultInfo.filename}</b></div>
        <div className="plan-row"><span>Tamaño original</span><b>{resultInfo.originalSize.toLocaleString()} bytes</b></div>
        <div className="plan-row"><span>Tamaño final</span><b>{resultInfo.resultSize.toLocaleString()} bytes</b></div>
        <span className="state-pill is-active">INTEGRIDAD Y TAMAÑO VERIFICADOS</span>
      </div>}
    </div>
    <div className="panel">
      <h3>Validaciones automáticas</h3>
      <p className="muted">Comprueba que los dumps sean los objetos BaseBoneFemale_Mesh y BaseBoneMale_Mesh, identifica sus PathID, importa ambos en una copia temporal del AssetBundle, vuelve a exportarlos y verifica las modificaciones. La descarga se bloquea si el resultado cambia de tamaño o falla la comprobación.</p>
      <p className="muted">Los archivos originales no se sobrescriben. El procesamiento se realiza en el servidor y los archivos temporales se eliminan al terminar.</p>
    </div>
  </div>;
}
function FreeFireStorefront() {
  const [products, setProducts] = React.useState([]); const [loading, setLoading] = React.useState(true); const [error, setError] = React.useState('');
  React.useEffect(() => { fetch(API + '/api/v1/store/free-fire').then(async response => { const body = await response.json().catch(() => ({})); if (!response.ok) throw new Error(body.message || 'No se pudo cargar la tienda.'); setProducts(body.products || []); }).catch(e => setError(e.message)).finally(() => setLoading(false)); }, []);
  return <main style={{minHeight:'100vh',background:'#090d16',color:'#f8fafc',padding:'28px 18px',fontFamily:'Inter,system-ui,sans-serif'}}><div style={{maxWidth:'1120px',margin:'0 auto'}}>
    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:'12px',flexWrap:'wrap',marginBottom:'28px'}}><div><div style={{color:'#f87171',fontSize:'12px',fontWeight:800,letterSpacing:'2px'}}>TIENDA OFICIAL</div><h1 style={{margin:'6px 0',fontSize:'clamp(28px,5vw,42px)'}}>FREE FIRE</h1><p style={{color:'#94a3b8',margin:0}}>Archivos digitales publicados por el propietario.</p></div><a href="/" style={{color:'#cbd5e1',textDecoration:'none',border:'1px solid #334155',borderRadius:'10px',padding:'10px 14px'}}>Acceso a mi cuenta</a></div>
    {loading && <p>Cargando productos…</p>}{error && <p style={{background:'#451a1a',padding:'12px',borderRadius:'10px'}}>{error}</p>}
    {!loading && !error && products.length===0 && <div style={{border:'1px solid #263244',borderRadius:'16px',padding:'28px',color:'#94a3b8'}}>Todavía no hay productos publicados.</div>}
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,280px),1fr))',gap:'18px'}}>{products.map(product=><article key={product.id} style={{background:'#111827',border:'1px solid #263244',borderRadius:'16px',overflow:'hidden'}}>
      {product.previews?.length>0 ? <div style={{display:'grid',gridTemplateColumns:product.previews.length>1?'repeat(2,minmax(0,1fr))':'1fr',gap:'3px',background:'#05070c'}}>{product.previews.map((media,i)=>media.kind==='video' ? <video key={i} src={media.url} controls playsInline style={{width:'100%',height:'190px',objectFit:'cover'}}/> : <img key={i} src={media.url} alt={product.name} style={{width:'100%',height:'190px',objectFit:'cover'}}/>)}</div> : <div style={{height:'150px',display:'grid',placeItems:'center',background:'#0b1220',color:'#64748b',fontSize:'13px'}}>Sin imágenes de muestra</div>}
      <div style={{padding:'18px'}}><h2 style={{fontSize:'20px',margin:'0 0 8px'}}>{product.name}</h2><p style={{color:'#94a3b8',minHeight:'42px',lineHeight:1.5,margin:'0 0 14px'}}>{product.description || 'Archivo digital para Free Fire.'}</p><div style={{fontSize:'22px',fontWeight:800,color:'#fca5a5'}}>US$ {Number(product.price).toFixed(2)}</div><p style={{fontSize:'12px',color:'#64748b',margin:'10px 0 0'}}>Archivo digital · Entrega después de confirmar el pago</p></div>
    </article>)}</div><footer style={{borderTop:'1px solid #263244',marginTop:'36px',paddingTop:'18px',color:'#64748b',fontSize:'12px'}}>VENTAS FREE FIRE · Tienda digital</footer>
  </div></main>;
}

function DashboardStoreCarousel({ onSelect }) {
  const [items, setItems] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [slide, setSlide] = React.useState(0);

  React.useEffect(() => {
    let alive = true;
    const load = async () => {
      const requests = [
        fetch(API + '/api/v1/store/free-fire').then(r => r.ok ? r.json() : Promise.reject()),
        fetch(API + '/api/v1/store/nex-poxy').then(r => r.ok ? r.json() : Promise.reject()),
        fetch(API + '/api/v1/plans').then(r => r.ok ? r.json() : Promise.reject()),
        fetch(API + '/api/v1/ipa-signer/plans').then(r => r.ok ? r.json() : Promise.reject())
      ];
      const results = await Promise.allSettled(requests);
      if (!alive) return;
      const next = [];
      const freeFire = results[0].status === 'fulfilled' ? results[0].value.products || [] : [];
      freeFire.forEach(product => {
        const preview = product.previews?.find(item => item?.url);
        next.push({ id:'file-'+product.id, title:product.name, type:preview?.kind || 'image', image:preview?.url || '', target:'VENTAS FREE FIRE', group:'VENTA DE ARCHIVOS' });
      });
      const nex = results[1].status === 'fulfilled' ? results[1].value.media || [] : [];
      nex.forEach(media => next.push({ id:'nex-'+media.id, title:media.caption || 'NEX POXY · COMBO COMPLETO', type:media.media_kind, image:media.url, target:'VENTAS NEX POXY', group:'NEX POXY' }));
      const unityPlans = results[2].status === 'fulfilled' ? results[2].value.plans || [] : [];
      unityPlans.filter(plan => plan.unity_enabled).forEach(plan => next.push({ id:'unity-'+plan.code, title:plan.name, type:'unity', image:'', target:'UNITY WORKSPACE', group:'UNITY WORKSPACE' }));
      const ipaPlans = results[3].status === 'fulfilled' ? results[3].value.plans || [] : [];
      ipaPlans.forEach(plan => next.push({ id:'ipa-'+plan.id, title:plan.name, type:'ipa', image:'', target:'ALFRED IPA SIGNER', group:'ALFRED IPA SIGNER' }));
      setItems(next);
      setLoading(false);
    };
    load().catch(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  React.useEffect(() => {
    if (items.length < 2) return;
    const timer = window.setInterval(() => setSlide(current => (current + 1) % items.length), 3200);
    return () => window.clearInterval(timer);
  }, [items.length]);
  React.useEffect(() => { if (slide >= items.length) setSlide(0); }, [items.length, slide]);

  const current = items[slide];
  return <div className="dashboard-store-hero" aria-label="Productos y servicios activos de Alfred">
    {loading
      ? <span className="dashboard-store-hero-message">Cargando catálogo…</span>
      : !items.length
        ? <span className="dashboard-store-hero-message">Explora las herramientas Alfred</span>
        : <>
            <div className="dashboard-store-hero-window">
              <div className="dashboard-store-hero-track" style={{ transform: `translateX(-${slide * 100}%)` }}>
                {items.map(item => <button type="button" className="dashboard-store-hero-slide" key={item.id} onClick={() => onSelect?.(item.target)} aria-label={`Ver todos: ${item.group}`}>
                  <div className="dashboard-store-hero-media">
                    {item.type === 'video'
                      ? <video src={item.image} muted playsInline autoPlay loop preload="metadata" onLoadedMetadata={e=>{const video=e.currentTarget;const media=video.parentElement;if(video.videoWidth&&video.videoHeight)media.style.aspectRatio=`${video.videoWidth} / ${video.videoHeight}`;}}/>
                      : item.image
                        ? <img src={item.image} alt={item.title} loading="lazy" onLoad={e=>{const image=e.currentTarget;const media=image.parentElement;if(image.naturalWidth&&image.naturalHeight)media.style.aspectRatio=`${image.naturalWidth} / ${image.naturalHeight}`;}}/>
                        : <span className={'dashboard-store-hero-fallback '+(item.type==='unity'?'unity':'service')}>{item.type==='unity'?'◆':item.type==='ipa'?'IPA':item.group==='NEX POXY'?'N':'A'}</span>}
                  </div>
                  <span className="dashboard-store-hero-group">{item.group}</span>
                  <strong>{item.title}</strong>
                </button>)}
              </div>
            </div>
            {items.length > 1 && <div className="dashboard-store-hero-controls">
              <button type="button" aria-label="Anterior" onClick={() => setSlide(current => (current - 1 + items.length) % items.length)}>‹</button>
              <span>{slide + 1} / {items.length}</span>
              <button type="button" aria-label="Siguiente" onClick={() => setSlide(current => (current + 1) % items.length)}>›</button>
            </div>}
            {current && <span className="dashboard-store-hero-hint">Toca para ver todos</span>}
          </>}
  </div>;
}

function App() {
  const [theme, setTheme] = React.useState(() => { try { return localStorage.getItem('lbm_theme') || 'dark'; } catch { return 'dark'; } });
  const toggleTheme = () => setTheme(current => { const next = current === 'dark' ? 'light' : 'dark'; try { localStorage.setItem('lbm_theme', next); } catch {} return next; });
  const [session, setSession] = React.useState(null);
  const [checkingSession, setCheckingSession] = React.useState(true);
  const [showEntryLoader, setShowEntryLoader] = React.useState(true);
  React.useEffect(() => {
    const timer = window.setTimeout(() => setShowEntryLoader(false), 1300);
    return () => window.clearTimeout(timer);
  }, []);
  const [active, setActive] = React.useState('Panel principal');
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [dockSearchOpen, setDockSearchOpen] = React.useState(false);
  const [dockSearch, setDockSearch] = React.useState('');
  const [apiState, setApiState] = React.useState('checking');
  const [unityAccess, setUnityAccess] = React.useState(false);
  const [notifications, setNotifications] = React.useState([]);
  const [notificationOpen, setNotificationOpen] = React.useState(false);
  const [notificationError, setNotificationError] = React.useState('');

  React.useEffect(() => {
    let cancelled = false;
    const token = localStorage.getItem('lbm_token');
    if (!token || !API) {
      setCheckingSession(false);
      return () => { cancelled = true; };
    }
    fetch(API + '/api/v1/auth/me', { headers: { Authorization: 'Bearer ' + token } })
      .then(async response => {
        const data = await response.json().catch(() => ({}));
        if (response.status === 401) {
          localStorage.removeItem('lbm_token');
          return;
        }
        if (!response.ok) throw new Error(data.message || 'No se pudo verificar la sesión.');
        if (!cancelled) setSession(data);
      })
      .catch(error => {
        // Keep the saved token during temporary network/API failures.
        console.warn('Session restoration failed:', error.message);
      })
      .finally(() => {
        if (!cancelled) setCheckingSession(false);
      });
    return () => { cancelled = true; };
  }, []);

  React.useEffect(() => {
    if (!API) { setApiState('missing'); return; }
    fetch(API + '/health').then(r => r.json()).then(d => setApiState(d.status === 'ok' ? 'online' : 'error')).catch(() => setApiState('error'));
  }, []);

  React.useEffect(() => {
    if (!session) { setUnityAccess(false); setNotifications([]); return; }
    const token=localStorage.getItem('lbm_token')||'';
    let alive=true;
    const load=async()=>{
      try {
        const [accessResponse,notificationResponse]=await Promise.all([
          fetch(API+'/api/v1/unity/access',{headers:{Authorization:'Bearer '+token},cache:'no-store'}),
          fetch(API+'/api/v1/notifications',{headers:{Authorization:'Bearer '+token},cache:'no-store'})
        ]);
        const access=await accessResponse.json().catch(()=>({}));
        const notice=await notificationResponse.json().catch(()=>({}));
        if(!alive)return;
        setUnityAccess(accessResponse.ok&&access.enabled===true);
        if(notificationResponse.ok)setNotifications(notice.notifications||[]);
        else setNotificationError(notice.message||'No se pudieron cargar las notificaciones.');
      } catch(e){if(alive)setNotificationError(e.message||'No se pudieron cargar las notificaciones.');}
    };
    load();
    const timer=window.setInterval(load,30000);
    return()=>{alive=false;window.clearInterval(timer);};
  },[session]);
  async function markNotificationRead(item) {
    const token=localStorage.getItem('lbm_token')||'';
    try {
      const response=await fetch(API+'/api/v1/notifications/'+encodeURIComponent(item.key)+'/read',{method:'POST',headers:{Authorization:'Bearer '+token}});
      if(!response.ok)throw new Error('No se pudo marcar como leída.');
      setNotifications(current=>current.map(n=>n.key===item.key?{...n,read:true}:n));
      if(item.href)setActive(item.href);
      setNotificationOpen(false);
    } catch(e){setNotificationError(e.message);}
  }
  function logout() { localStorage.removeItem('lbm_token'); setSession(null); setActive('Panel principal'); }

  if (showEntryLoader || checkingSession) return <div className="entry-loader" role="status" aria-label="Cargando Alfred"><div className="entry-loader-mark"><img src="/assets/alfred_ios/icons/logo.webp" alt="A"/></div><div className="entry-loader-track"><span/></div><p>ALFRED · LIVE BOT MANAGER</p></div>;
  if (window.location.pathname.replace(/\/$/, '') === '/tienda') return <FreeFireStorefront/>;
  if (!session) return <AuthScreen onAuthenticated={setSession}/>;

  const user = session.user || {};
  const initials = (user.name || 'LB').split(' ').map(x=>x[0]).join('').slice(0,2).toUpperCase();
  const hasAccess = session.access ?? user.role === 'superadmin';

  return <div className={`shell theme-${theme}`} data-theme={theme}>
    {menuOpen && <button type="button" className="sidebar-backdrop" aria-label="Cerrar menú" onClick={()=>setMenuOpen(false)}/>}
    <aside id="mobile-navigation" className={`sidebar ${menuOpen ? 'open' : ''}`} aria-label="Menú principal" aria-hidden={undefined}>
      <div className="brand"><div className="brand-mark"><Activity /></div><div><b>Alfred <em>iOS</em></b><span>LIVE BOT MANAGER</span></div></div>
      <div className="workspace"><span className="dot" /> ESPACIO DE TRABAJO</div>
      <nav>{(user.role === 'superadmin' ? [...navigation, ...adminNavigation] : navigation).map(([Icon,label])=><button key={label} className={active===label?'nav-item active':'nav-item'} onClick={()=>{setActive(label);setMenuOpen(false);setDockSearchOpen(false);}}><Icon size={18}/><span>{label}</span></button>)}</nav>
      <div className="sidebar-bottom"><div className="profile"><div className="avatar">{initials}</div><div><b>{user.name || 'Usuario'}</b><small>{user.role==='superadmin'?'Superadministrador':'Cuenta personal'}</small></div></div></div>
    </aside>
    <main className="main">
      <header className="topbar"><button className="mobile-menu icon-button" onClick={()=>setMenuOpen(!menuOpen)} aria-label={menuOpen?'Cerrar menú':'Abrir menú'} aria-expanded={menuOpen} aria-controls="mobile-navigation"><span className="atlas-icon atlas-1"/></button><div className="breadcrumb"><span className="header-a atlas-icon atlas-0"/><div><b>Alfred <em>iOS</em></b><span>LIVE BOT MANAGER</span></div></div><div className="top-actions" style={{position:'relative'}}><button className="icon-button theme-toggle" type="button" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Activar modo claro' : 'Activar modo oscuro'} title={theme === 'dark' ? 'Modo claro' : 'Modo oscuro'}>{theme === 'dark' ? <Sun size={19}/> : <Moon size={19}/>}</button><button className="icon-button notification-button" aria-label="Notificaciones" aria-expanded={notificationOpen} onClick={()=>setNotificationOpen(v=>!v)}><Bell size={19}/>{notifications.some(n=>!n.read)&&<i>{notifications.filter(n=>!n.read).length>99?'99+':notifications.filter(n=>!n.read).length}</i>}</button>{notificationOpen&&<div className="notification-panel" style={{position:'absolute',right:0,top:'calc(100% + 10px)',width:'min(360px, calc(100vw - 28px))',maxHeight:'min(70vh,520px)',overflowY:'auto',zIndex:1000,background:'#fff',color:'#172033',border:'1px solid #e2e8f0',borderRadius:'14px',boxShadow:'0 18px 48px rgba(15,23,42,.18)',padding:'12px'}}><div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:'8px',padding:'4px 4px 10px'}}><b>Notificaciones</b><span className="muted">{notifications.filter(n=>!n.read).length} sin leer</span></div>{notificationError&&<p className="auth-error">{notificationError}</p>}{notifications.length===0?<p className="muted" style={{padding:'12px 4px'}}>No tienes notificaciones nuevas.</p>:notifications.map(item=><button type="button" key={item.key} onClick={()=>markNotificationRead(item)} style={{display:'block',width:'100%',textAlign:'left',padding:'11px 9px',border:0,borderTop:'1px solid #edf0f4',background:item.read?'#fff':'#f5f8ff',color:'#172033',cursor:'pointer',borderRadius:'8px'}}><span style={{display:'flex',justifyContent:'space-between',gap:'8px'}}><b style={{fontSize:'13px'}}>{item.title}</b>{!item.read&&<i style={{width:7,height:7,borderRadius:'50%',background:'#e11d48',flex:'0 0 auto',marginTop:5}}/>}</span><span style={{display:'block',fontSize:'12px',color:'#64748b',marginTop:4,lineHeight:1.45}}>{item.message}</span><small style={{display:'block',color:'#94a3b8',marginTop:5}}>{new Date(item.created_at).toLocaleString()}</small></button>)}</div>}<button className="avatar small account-avatar" onClick={()=>{setActive('Mi suscripción');setMenuOpen(false);}} title="Mi cuenta"><span className="atlas-icon atlas-5"/></button><button className="icon-button logout-button" onClick={logout} title="Cerrar sesión"><LogOut size={17}/></button></div></header>
      {dockSearchOpen && <div className="dock-search-panel" role="dialog" aria-label="Buscar en Alfred"><div className="dock-search-field"><Search size={18}/><input autoFocus value={dockSearch} onChange={e=>setDockSearch(e.target.value)} placeholder="Buscar módulos y herramientas…"/><button type="button" onClick={()=>{setDockSearch('');setDockSearchOpen(false);}} aria-label="Cerrar búsqueda">×</button></div><div className="dock-search-results">{(user.role==='superadmin'?[...navigation,...adminNavigation]:navigation).filter(([,label])=>label.toLowerCase().includes(dockSearch.trim().toLowerCase())).slice(0,8).map(([Icon,label])=><button type="button" key={label} onClick={()=>{setActive(label);setDockSearchOpen(false);setDockSearch('');}}><Icon size={17}/><span>{label}</span><ChevronRight size={16}/></button>)}{!(user.role==='superadmin'?[...navigation,...adminNavigation]:navigation).some(([,label])=>label.toLowerCase().includes(dockSearch.trim().toLowerCase()))&&<p>No encontramos módulos con ese nombre.</p>}</div></div>}<section className="content">
        <div className="welcome-row dashboard-welcome"><div><p className="eyebrow">{user.role==='superadmin'?'CENTRO DE CONTROL':'MI ESPACIO'}</p><h1>{user.role!=='superadmin' && active==='VENTAS FREE FIRE' ? 'Venta de Archivos' : user.role!=='superadmin' && active==='VENTAS NEX POXY' ? 'Ventas Nex Poxy' : active}</h1></div><div className={`status api-status ${apiState}`}><span className="dot"/>{apiState==='online'?'Sistema conectado':apiState==='checking'?'Comprobando sistema…':'Sistema sin conexión'}</div></div>
        {!hasAccess && active!=='Panel principal' && active!=='VENTAS FREE FIRE' && active!=='VENTAS NEX POXY' && <div className="subscription-notice"><CreditCard size={20}/><div><b>Activa tu suscripción para desbloquear la plataforma.</b><p>Tu cuenta está creada. El acceso a las herramientas requiere un plan activo.</p></div></div>}
        {active==='PATCH MANAGER' && user.role==='superadmin' ? <PatchManagerAdmin API={API} token={localStorage.getItem('lbm_token') || ''}/> : active==='VENTAS FREE FIRE' || active==='VENTAS NEX POXY' ? (user.role==='superadmin' ? <SalesSection key={active} section={active} token={localStorage.getItem('lbm_token')}/> : active==='VENTAS FREE FIRE' ? <FreeFireStore api={API}/> : <NexPoxyStore api={API}/>) : active==='Imagen de Unity' && user.role==='superadmin' ? <UnityPresentationAdmin token={localStorage.getItem('lbm_token') || ''}/> : (active==='Administración' || active==='Usuarios' || active==='Planes y suscripciones') && user.role==='superadmin' ? <AdminSection key={active} section={active} token={localStorage.getItem('lbm_token')}/> : active==='Mi suscripción' ? <SubscriptionSection session={session} token={localStorage.getItem('lbm_token')} onSessionChange={setSession}/> : active==='Gestión de LIVE' ? <LiveManager token={localStorage.getItem('lbm_token')}/> : active==='Laboratorio Android' ? <AndroidLab/> : active==='UNITY WORKSPACE' ? ((user.role==='superadmin'||unityAccess) ? <UnityWorkspace token={localStorage.getItem('lbm_token') || ''}/> : <div className="panel" style={{display:'grid',gap:'12px',maxWidth:'680px'}}><span className="hero-tag">ACCESO BLOQUEADO · UNITY WORKSPACE</span><h2>Activa un plan para utilizar UNITY</h2><p className="muted">Esta herramienta está disponible únicamente para cuentas con una suscripción pagada y vigente. Activa un plan para desbloquear la integración, extracción, comparación y edición de archivos Unity.</p><button className="auth-submit" type="button" onClick={()=>setActive('Mi suscripción')}>Ver planes y activar mi suscripción <ArrowRight size={17}/></button></div>) : active==='LIVE Clipper' ? <LiveClipper/> : active==='ALFRED IPA SIGNER' ? <IpaSigner api={API} token={localStorage.getItem('lbm_token') || ''} isAdmin={user.role==='superadmin'}/> : active==='Panel principal'?<>
          <section className="alfred-hero" id="dashboard-hero">
            <div className="alfred-hero-copy">
              <span className="hero-tag"><i className="red-pulse"/> SISTEMA CONECTADO</span>
              <h2>Bienvenido a<br/><strong>Alfred <em>iOS</em></strong></h2>
              <p>Tu centro de control para administrar tus herramientas.</p>
              <button className="explore-button" onClick={()=>document.getElementById('dashboard-modules')?.scrollIntoView({behavior:'smooth'})}>Explorar Módulos <ArrowRight size={18}/></button>
            </div>
            <div className="alfred-hero-mark"><DashboardStoreCarousel onSelect={setActive}/></div>
            
          </section>
          <div id="dashboard-modules" className="section-heading alfred-section-heading"><div><h3>Ventas y Herramientas</h3></div><span className="section-count">04 Herramientas</span></div>
          <div className="module-grid alfred-module-grid alfred-primary-grid">
            <article className="module-card alfred-module red-edge" role="button" tabIndex={0} onClick={()=>setActive('VENTAS FREE FIRE')} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setActive('VENTAS FREE FIRE');}}}><div className="module-icon red asset-icon"><img src="/assets/alfred_ios/icons/file_sales.webp" alt="Venta de archivos"/></div><div className="module-copy"><h4>Venta de Archivos</h4><p>Publica tus archivos de Free Fire, añade imágenes o videos de muestra y administra tus productos.</p><span className="state-pill is-active">TIENDA DIGITAL</span></div><button className="module-open" onClick={()=>setActive('VENTAS FREE FIRE')} aria-label="Abrir Venta de archivos"><ChevronRight/></button></article>
            <article className="module-card alfred-module gold-edge" role="button" tabIndex={0} onClick={()=>setActive('VENTAS NEX POXY')} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setActive('VENTAS NEX POXY');}}}><div className="module-icon gold asset-icon"><img src="/assets/alfred_ios/icons/nex_poxy_logo.webp" alt="NEX POXY"/></div><div className="module-copy"><h4>Ventas Nex Poxy</h4><p>Registra clientes, entrega IPA y KEY individuales, y controla ventas, renovaciones y duración del acceso.</p><span className="state-pill is-active">GESTIÓN DE KEY</span></div><button className="module-open" onClick={()=>setActive('VENTAS NEX POXY')} aria-label="Abrir Ventas NEX POXY"><ChevronRight/></button></article>
            <article className="module-card alfred-module silver-edge" role="button" tabIndex={0} onClick={()=>setActive('UNITY WORKSPACE')} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setActive('UNITY WORKSPACE');}}}><div className="module-icon silver asset-icon"><img src="/assets/alfred_ios/icons/unity.webp" alt="Unity"/></div><div className="module-copy"><h4>Unity Workspace</h4><p>Integra, compara, extrae y edita archivos de Unity desde el navegador.</p><span className="state-pill">UABEA WORKSPACE</span></div><button className="module-open" onClick={()=>setActive('UNITY WORKSPACE')} aria-label="Abrir Unity Workspace"><ChevronRight/></button></article>
            <article className="module-card alfred-module violet-edge" role="button" tabIndex={0} onClick={()=>setActive('ALFRED IPA SIGNER')} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setActive('ALFRED IPA SIGNER');}}}><div className="module-icon violet asset-icon"><Smartphone size={25}/></div><div className="module-copy"><h4>ALFRED IPA SIGNER</h4><p>Firma y administra tus archivos IPA con las credenciales de distribución autorizadas.</p><span className="state-pill">IPA SIGNER</span></div><button className="module-open" onClick={()=>setActive('ALFRED IPA SIGNER')} aria-label="Abrir ALFRED IPA SIGNER"><ChevronRight/></button></article>
          </div>
          <div className="section-heading alfred-section-heading" style={{marginTop:'28px'}}><div><h3>Otros Módulos</h3></div><span className="section-count">04 Herramientas</span></div>
          <div className="module-grid alfred-module-grid alfred-secondary-grid">
            <article className="module-card alfred-module red-edge" role="button" tabIndex={0} onClick={()=>setActive('Laboratorio Android')} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setActive('Laboratorio Android');}}}><div className="module-icon red asset-icon"><span className="atlas-icon atlas-9"/></div><div className="module-copy"><h4>Laboratorio Android</h4><p>Administra espacios Android virtuales ejecutados localmente en tu PC.</p><span className="state-pill">AGENTE LOCAL</span></div><button className="module-open" onClick={()=>setActive('Laboratorio Android')} aria-label="Abrir Laboratorio Android"><ChevronRight/></button></article>
            <article className="module-card alfred-module violet-edge" role="button" tabIndex={0} onClick={()=>setActive('Gestión de LIVE')} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setActive('Gestión de LIVE');}}}><div className="module-icon violet asset-icon"><img className="live-tower-img" src="/assets/alfred_ios/icons/live_tower.webp" alt="Gestión de LIVE"/></div><div className="module-copy"><h4>Gestión de LIVE</h4><p>Monitorea comentarios, regalos, follows y actividad de transmisiones públicas.</p><span className="state-pill is-active">LECTURA LIVE</span></div><button className="module-open" onClick={()=>setActive('Gestión de LIVE')} aria-label="Abrir Gestión de LIVE"><ChevronRight/></button></article>
            <article className="module-card alfred-module red-edge" role="button" tabIndex={0} onClick={()=>setActive('LIVE Clipper')} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setActive('LIVE Clipper');}}}><div className="module-icon cyan asset-icon"><span className="atlas-icon atlas-11"/></div><div className="module-copy"><h4>LIVE Clipper</h4><p>Crea clips de transmisiones autorizadas desde tu navegador.</p><span className="state-pill is-active">CAPTURA LOCAL</span></div><button className="module-open" onClick={()=>setActive('LIVE Clipper')} aria-label="Abrir LIVE Clipper"><ChevronRight/></button></article>
            <article className="module-card alfred-module gold-edge" onClick={()=>setActive('Mi suscripción')}><div className="module-icon gold asset-icon"><span className="atlas-icon atlas-12"/></div><div className="module-copy"><h4>Tu suscripción</h4><p>Consulta tu plan y activa el acceso a las herramientas.</p><span className="state-pill">MI CUENTA</span></div><button className="module-open" onClick={()=>setActive('Mi suscripción')} aria-label="Abrir suscripción"><ChevronRight/></button></article>
          </div>
          <div className="bottom-grid"><div className="panel"><h3>Tu suscripción</h3><p className="muted">Planes de la plataforma</p><div className="plan-row"><span>Plan contratado</span><b>{session.subscription?.plan_name || (user.role==='superadmin'?'Acceso de propietario':'Sin plan activo')}</b></div><div className="plan-row"><span>Facturación</span><b>{session.subscription?.billing_period==='yearly'?'Anual':session.subscription?.billing_period==='monthly'?'Mensual':'—'}</b></div><div className="plan-row"><span>Moneda</span><b>USD · Dólares</b></div><div className="plan-row"><span>Vencimiento</span><b>{session.subscription?.ends_at?new Date(session.subscription.ends_at).toLocaleDateString():(user.role==='superadmin'?'Sin vencimiento':'—')}</b></div><div className="plan-row"><span>Prueba gratuita</span><b>No disponible</b></div><div className="plan-row"><span>Estado</span><b>{hasAccess?'Activa':'Pendiente'}</b></div></div><div className="panel"><h3>Tu cuenta</h3><p className="muted">Información de acceso</p><div className="plan-row"><span>Nombre</span><b>{user.name}</b></div><div className="plan-row"><span>Correo</span><b>{user.email}</b></div><div className="plan-row"><span>Tipo de cuenta</span><b>{user.role==='superadmin'?'Superadministrador':'Usuario'}</b></div></div></div>
        </>:<div className="empty-panel"><div className="module-icon blue"><Activity/></div><h2>{active}</h2><p>Estamos preparando este módulo para su funcionamiento. Las opciones aparecerán aquí cuando estén listas.</p><button onClick={()=>setActive('Panel principal')}>Volver al panel principal</button></div>}
        <footer>ALFRED iOS <span>·</span> LIVE BOT MANAGER <span>·</span> Versión 0.3.0 <span>·</span> <button onClick={logout}>Cerrar sesión</button></footer>
      </section>
    </main>
    <nav className={`mobile-dock ${menuOpen?'menu-open':''}`} aria-label="Navegación principal" aria-hidden={menuOpen}>
  <button className={active==='Panel principal'?'selected':''} onClick={()=>{setActive('Panel principal');setDockSearchOpen(false);setNotificationOpen(false);}} aria-label="Inicio"><span className="atlas-icon atlas-13"/><span>Inicio</span></button>
  <button className={dockSearchOpen?'selected':''} onClick={()=>{setDockSearchOpen(v=>!v);setNotificationOpen(false);setMenuOpen(false);}} aria-label="Buscar" aria-expanded={dockSearchOpen}><Search size={23}/><span>Buscar</span></button>
  <button className={notificationOpen?'selected':''} onClick={()=>{setNotificationOpen(v=>!v);setDockSearchOpen(false);setMenuOpen(false);}} aria-label="Avisos" aria-expanded={notificationOpen}><Bell size={22}/>{notifications.some(n=>!n.read)&&<i className="dock-notification-dot"/>}<span>Avisos</span></button>
  <button className={active==='VENTAS FREE FIRE'?'selected':''} onClick={()=>{setActive('VENTAS FREE FIRE');setDockSearchOpen(false);setNotificationOpen(false);}} aria-label="Mis archivos"><FolderOpen size={23}/><span>Archivos</span></button>
  <button className={active==='Mi suscripción'?'selected':''} onClick={()=>{setActive('Mi suscripción');setDockSearchOpen(false);setNotificationOpen(false);}} aria-label="Cuenta"><span className="atlas-icon atlas-16"/><span>Cuenta</span></button>
</nav>
  </div>;
}
export default App;
