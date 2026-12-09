import React from 'react';
import {
  Activity, LayoutDashboard, Smartphone, RadioTower, Scissors, Users,
  CreditCard, Settings, Menu, Bell, CircleHelp, Monitor, Eye, EyeOff,
  ArrowRight, ShieldCheck, Zap, LogOut, LockKeyhole, Mail, UserRound
} from 'lucide-react';

const API = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const navigation = [
  [LayoutDashboard, 'Panel principal'],
  [Smartphone, 'Laboratorio Android'],
  [RadioTower, 'Gestión de LIVE'],
  [Scissors, 'LIVE Clipper'],
  [Users, 'Usuarios'],
  [CreditCard, 'Suscripciones'],
  [Settings, 'Configuración']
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
      const response = await fetch(API + '/api/v1/auth/' + (mode === 'login' ? 'login' : 'register'), {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ name, email, password })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'No se pudo completar la solicitud.');
      localStorage.setItem('lbm_token', data.token);
      onAuthenticated(data);
    } catch (err) { setError(err.message || 'No se pudo conectar con el servidor.'); }
    finally { setBusy(false); }
  }

  return <div className="auth-shell">
    <div className="auth-visual">
      <div className="auth-brand"><div className="brand-mark"><Activity /></div><div><b>LIVE BOT</b><span>MANAGER</span></div></div>
      <div className="auth-copy">
        <div className="auth-kicker"><span className="live-pulse" /> CONTROL CENTER · NEXT GENERATION</div>
        <h1>Tu universo LIVE.<br/><em>Bajo tu control.</em></h1>
        <p>Administra tus herramientas, automatizaciones y transmisiones desde una plataforma creada para crecer contigo.</p>
        <div className="auth-feature"><span><Zap size={17}/></span><div><b>Un espacio. Todo conectado.</b><small>Organización inteligente de tus herramientas LIVE.</small></div></div>
        <div className="auth-feature"><span><ShieldCheck size={17}/></span><div><b>Acceso protegido</b><small>Tu cuenta y tus operaciones en un solo lugar.</small></div></div>
      </div>
      <div className="auth-visual-footer">LIVE BOT MANAGER <span>·</span> PLATAFORMA SaaS</div>
      <div className="auth-glow glow-a"/><div className="auth-glow glow-b"/>
    </div>
    <div className="auth-side">
      <div className="auth-side-top"><span className={apiStatus === 'online' ? 'api-indicator online' : 'api-indicator'} /> {apiStatus === 'online' ? 'SISTEMA CONECTADO' : apiStatus === 'checking' ? 'CONECTANDO…' : 'SERVIDOR NO DISPONIBLE'}</div>
      <div className="auth-card">
        <div className="auth-mobile-brand"><div className="brand-mark"><Activity /></div><b>LIVE BOT MANAGER</b></div>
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
      <div className="auth-bottom">© 2026 LIVE BOT MANAGER <span>·</span> Todos los derechos reservados</div>
    </div>
  </div>;
}

function App() {
  const [session, setSession] = React.useState(null);
  const [active, setActive] = React.useState('Panel principal');
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [apiState, setApiState] = React.useState('checking');

  React.useEffect(() => {
    const token = localStorage.getItem('lbm_token');
    if (!token || !API) return;
    fetch(API + '/api/v1/auth/me', { headers: { Authorization: 'Bearer ' + token } })
      .then(async r => { const data = await r.json(); if (!r.ok) throw new Error(); setSession(data); })
      .catch(() => localStorage.removeItem('lbm_token'));
  }, []);

  React.useEffect(() => {
    if (!API) { setApiState('missing'); return; }
    fetch(API + '/health').then(r => r.json()).then(d => setApiState(d.status === 'ok' ? 'online' : 'error')).catch(() => setApiState('error'));
  }, []);

  function logout() { localStorage.removeItem('lbm_token'); setSession(null); setActive('Panel principal'); }

  if (!session) return <AuthScreen onAuthenticated={setSession}/>;

  const user = session.user || {};
  const initials = (user.name || 'LB').split(' ').map(x=>x[0]).join('').slice(0,2).toUpperCase();
  const hasAccess = session.access ?? user.role === 'superadmin';

  return <div className="shell">
    <aside className={`sidebar ${menuOpen ? 'open' : ''}`}>
      <div className="brand"><div className="brand-mark"><Activity /></div><div><b>LIVE BOT</b><span>MANAGER</span></div></div>
      <div className="workspace"><span className="dot" /> ESPACIO DE TRABAJO</div>
      <nav>{navigation.map(([Icon,label])=><button key={label} className={active===label?'nav-item active':'nav-item'} onClick={()=>{setActive(label);setMenuOpen(false);}}><Icon size={18}/><span>{label}</span></button>)}</nav>
      <div className="sidebar-bottom"><div className="profile"><div className="avatar">{initials}</div><div><b>{user.name || 'Usuario'}</b><small>{user.role==='superadmin'?'Superadministrador':'Cuenta personal'}</small></div></div></div>
    </aside>
    <main className="main">
      <header className="topbar"><button className="mobile-menu icon-button" onClick={()=>setMenuOpen(!menuOpen)} aria-label="Abrir menú"><Menu/></button><div className="breadcrumb">LIVE BOT MANAGER <span>/</span> {active}</div><div className="top-actions"><button className="icon-button" aria-label="Ayuda"><CircleHelp/></button><button className="icon-button" aria-label="Notificaciones"><Bell/></button><button className="avatar small account-avatar" onClick={logout} title="Cerrar sesión">{initials}</button><button className="icon-button logout-button" onClick={logout} title="Cerrar sesión"><LogOut size={17}/></button></div></header>
      <section className="content">
        <div className="welcome-row"><div><p className="eyebrow">CENTRO DE CONTROL</p><h1>{active}</h1><p className="muted">Hola, {user.name || 'bienvenido'}. Administra tu plataforma desde aquí.</p></div><div className={`status api-status ${apiState}`}><span className="dot"/>{apiState==='online'?'API conectada':apiState==='checking'?'Comprobando API…':apiState==='missing'?'Falta configurar API':'API sin conexión'}</div></div>
        {!hasAccess && <div className="subscription-notice"><CreditCard size={20}/><div><b>Activa tu suscripción para desbloquear la plataforma.</b><p>Tu cuenta está creada. El acceso a las herramientas requiere un plan activo.</p></div></div>}
        {active==='Panel principal'?<>
          <div className="hero"><div><span className="hero-tag">PLATAFORMA MULTIPLATAFORMA</span><h2>Todo tu entorno LIVE,<br/><em>en un solo panel.</em></h2><p>Dispositivos, transmisiones y clips organizados en un espacio de trabajo.</p></div><div className="hero-art"><div className="orb orb-one"/><div className="orb orb-two"/><Monitor size={72} strokeWidth={1.1}/></div></div>
          <div className="section-heading"><h3>Módulos principales</h3><span>LIVE BOT MANAGER</span></div>
          <div className="module-grid">
            <article className="module-card"><div className="module-icon blue"><Smartphone/></div><h4>Laboratorio Android</h4><p>Organiza dispositivos físicos y virtuales para pruebas y supervisión autorizada.</p><span className="coming">EN DESARROLLO</span></article>
            <article className="module-card"><div className="module-icon violet"><RadioTower/></div><h4>Gestión de LIVE</h4><p>Administra fuentes compatibles, OBS y monitoreo de transmisiones.</p><span className="coming">EN DESARROLLO</span></article>
            <article className="module-card"><div className="module-icon cyan"><Scissors/></div><h4>LIVE Clipper</h4><p>Prepara clips de transmisiones propias o contenido autorizado.</p><span className="coming">EN DESARROLLO</span></article>
          </div>
          <div className="bottom-grid"><div className="panel"><h3>Tu suscripción</h3><p className="muted">Planes de la plataforma</p><div className="plan-row"><span>Moneda</span><b>USD · Dólares</b></div><div className="plan-row"><span>Facturación</span><b>Mensual y anual</b></div><div className="plan-row"><span>Prueba gratuita</span><b>No disponible</b></div><div className="plan-row"><span>Estado</span><b>{hasAccess?'Activa':'Pendiente'}</b></div></div><div className="panel"><h3>Tu cuenta</h3><p className="muted">Información de acceso</p><div className="plan-row"><span>Nombre</span><b>{user.name}</b></div><div className="plan-row"><span>Correo</span><b>{user.email}</b></div><div className="plan-row"><span>Tipo de cuenta</span><b>{user.role==='superadmin'?'Superadministrador':'Usuario'}</b></div></div></div>
        </>:<div className="empty-panel"><div className="module-icon blue"><Activity/></div><h2>{active}</h2><p>Estamos preparando este módulo para su funcionamiento. Las opciones aparecerán aquí cuando estén listas.</p><button onClick={()=>setActive('Panel principal')}>Volver al panel principal</button></div>}
        <footer>LIVE BOT MANAGER <span>·</span> Versión 0.3.0 <span>·</span> <button onClick={logout}>Cerrar sesión</button></footer>
      </section>
    </main>
  </div>;
}
export default App;
