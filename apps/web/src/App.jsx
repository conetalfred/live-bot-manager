import React from 'react';
import {
  Activity, LayoutDashboard, Smartphone, RadioTower, Scissors,
  Users, CreditCard, Settings, Menu, Bell, CircleHelp, Monitor
} from 'lucide-react';

const items = [
  [LayoutDashboard, 'Panel principal'],
  [Smartphone, 'Laboratorio Android'],
  [RadioTower, 'Gestión de LIVE'],
  [Scissors, 'LIVE Clipper'],
  [Users, 'Usuarios'],
  [CreditCard, 'Suscripciones'],
  [Settings, 'Configuración']
];

function App() {
  const [active, setActive] = React.useState('Panel principal');
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [apiState, setApiState] = React.useState('checking');
  const apiUrl = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

  React.useEffect(() => {
    let cancelled = false;
    const checkApi = async () => {
      if (!apiUrl) { setApiState('missing'); return; }
      try {
        const response = await fetch(`${apiUrl}/health`, { headers: { Accept: 'application/json' } });
        if (!response.ok) throw new Error('API unavailable');
        const data = await response.json();
        if (!cancelled) setApiState(data.status === 'ok' ? 'online' : 'error');
      } catch {
        if (!cancelled) setApiState('error');
      }
    };
    checkApi();
    return () => { cancelled = true; };
  }, [apiUrl]);

  return <div className="shell">
    <aside className={`sidebar ${menuOpen ? 'open' : ''}`}>
      <div className="brand"><div className="brand-mark"><Activity /></div><div><b>LIVE BOT</b><span>MANAGER</span></div></div>
      <div className="workspace"><span className="dot" /> ESPACIO DE TRABAJO</div>
      <nav>{items.map(([Icon, label]) =>
        <button key={label} className={active === label ? 'nav-item active' : 'nav-item'} onClick={() => { setActive(label); setMenuOpen(false); }}>
          <Icon size={18} /><span>{label}</span>
        </button>
      )}</nav>
      <div className="sidebar-bottom"><div className="profile"><div className="avatar">SA</div><div><b>Superadministrador</b><small>Cuenta principal</small></div></div></div>
    </aside>

    <main className="main">
      <header className="topbar">
        <button className="mobile-menu icon-button" onClick={() => setMenuOpen(!menuOpen)} aria-label="Abrir menú"><Menu /></button>
        <div className="breadcrumb">LIVE BOT MANAGER <span>/</span> {active}</div>
        <div className="top-actions"><button className="icon-button" aria-label="Ayuda"><CircleHelp /></button><button className="icon-button" aria-label="Notificaciones"><Bell /></button><div className="avatar small">SA</div></div>
      </header>

      <section className="content">
        <div className="welcome-row"><div><p className="eyebrow">CENTRO DE CONTROL</p><h1>{active}</h1><p className="muted">Administra tu plataforma desde un solo lugar.</p></div><div className={`status api-status ${apiState}`}><span className="dot" /> {apiState === 'online' ? 'API conectada' : apiState === 'checking' ? 'Comprobando API…' : apiState === 'missing' ? 'Falta configurar API' : 'API sin conexión'}</div></div>

        {active === 'Panel principal' ? <>
          <div className="hero"><div><span className="hero-tag">PLATAFORMA MULTIPLATAFORMA</span><h2>Todo tu entorno LIVE,<br/><em>en un solo panel.</em></h2><p>Dispositivos, transmisiones y clips organizados en un espacio de trabajo.</p></div><div className="hero-art"><div className="orb orb-one"></div><div className="orb orb-two"></div><Monitor size={72} strokeWidth={1.1}/></div></div>
          <div className="section-heading"><h3>Módulos principales</h3><span>ESTRUCTURA INICIAL</span></div>
          <div className="module-grid">
            <article className="module-card"><div className="module-icon blue"><Smartphone /></div><h4>Laboratorio Android</h4><p>Organiza dispositivos físicos y virtuales para pruebas y supervisión autorizada.</p><span className="coming">MÓDULO PLANIFICADO</span></article>
            <article className="module-card"><div className="module-icon violet"><RadioTower /></div><h4>Gestión de LIVE</h4><p>Administra fuentes compatibles, OBS y monitoreo de transmisiones.</p><span className="coming">MÓDULO PLANIFICADO</span></article>
            <article className="module-card"><div className="module-icon cyan"><Scissors /></div><h4>LIVE Clipper</h4><p>Prepara clips de transmisiones propias o contenido autorizado.</p><span className="coming">MÓDULO PLANIFICADO</span></article>
          </div>
          <div className="bottom-grid"><div className="panel"><h3>Suscripciones</h3><p className="muted">Configuración comercial definida</p><div className="plan-row"><span>Moneda</span><b>USD · Dólares</b></div><div className="plan-row"><span>Facturación</span><b>Mensual y anual</b></div><div className="plan-row"><span>Prueba gratuita</span><b>Desactivada</b></div></div><div className="panel"><h3>Acceso desde dispositivos</h3><p className="muted">Interfaz web adaptable</p><div className="device-pills"><span>iPhone</span><span>Android</span><span>Windows</span><span>Mac</span></div><small className="note">El procesamiento intensivo se ejecutará en servidores o equipos compatibles.</small></div></div>
        </> : <div className="empty-panel"><div className="module-icon blue"><Activity /></div><h2>{active}</h2><p>Este módulo está incluido en el diseño y se desarrollará en la siguiente etapa.</p><button onClick={() => setActive('Panel principal')}>Volver al panel principal</button></div>}
        <footer>LIVE BOT MANAGER <span>·</span> Versión 0.1.1 <span>·</span> API: {apiUrl || 'VITE_API_URL pendiente'}</footer>
      </section>
    </main>
  </div>;
}

export default App;
