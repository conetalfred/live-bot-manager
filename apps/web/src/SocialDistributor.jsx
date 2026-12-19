import './social-distributor.css';
import React from 'react';
import { Upload, Video, Instagram, Youtube, Facebook, Music2, MessageCircle, Clock3, Share2, ShieldCheck, AlertTriangle } from 'lucide-react';

const NETWORKS = [
  { id: 'tiktok', label: 'TikTok', Icon: Music2 },
  { id: 'youtube', label: 'YouTube', Icon: Youtube },
  { id: 'instagram', label: 'Instagram', Icon: Instagram },
  { id: 'facebook', label: 'Facebook', Icon: Facebook },
  { id: 'whatsapp', label: 'WhatsApp', Icon: MessageCircle }
];

export default function SocialDistributor({ API, token }) {
  const [file, setFile] = React.useState(null);
  const [title, setTitle] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [hashtags, setHashtags] = React.useState('');
  const [selected, setSelected] = React.useState(['tiktok', 'youtube', 'instagram', 'facebook']);
  const [schedule, setSchedule] = React.useState('');
  const [notice, setNotice] = React.useState('');
  const [previewUrl, setPreviewUrl] = React.useState('');
  const [accounts, setAccounts] = React.useState([]);
  const [providerStatus, setProviderStatus] = React.useState({});
  const [connecting, setConnecting] = React.useState('');
  const [connectionError, setConnectionError] = React.useState('');

  const authHeaders = React.useMemo(() => ({ Authorization: 'Bearer ' + token }), [token]);
  const refreshConnections = React.useCallback(async () => {
    try {
      const [accountResponse, statusResponse] = await Promise.all([
        fetch(API + '/api/v1/social/accounts', { headers: authHeaders }),
        fetch(API + '/api/v1/social/status')
      ]);
      if (accountResponse.ok) setAccounts((await accountResponse.json()).accounts || []);
      if (statusResponse.ok) {
        const data = await statusResponse.json();
        setProviderStatus(Object.fromEntries((data.providers || []).map(item => [item.provider, item])));
      }
    } catch { setConnectionError('No se pudo consultar el estado de las conexiones.'); }
  }, [API, authHeaders]);

  React.useEffect(() => { refreshConnections(); }, [refreshConnections]);

  async function connectProvider(provider) {
    setConnecting(provider); setConnectionError('');
    try {
      const response = await fetch(API + '/api/v1/social/connect/' + provider, { method: 'POST', headers: authHeaders });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'No se pudo iniciar la conexión.');
      window.location.assign(data.authorizationUrl);
    } catch (error) { setConnectionError(error.message || 'Error de conexión.'); setConnecting(''); }
  }

  async function disconnectAccount(id) {
    setConnectionError('');
    try {
      const response = await fetch(API + '/api/v1/social/accounts/' + id, { method: 'DELETE', headers: authHeaders });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'No se pudo desconectar la cuenta.');
      await refreshConnections();
    } catch (error) { setConnectionError(error.message || 'No se pudo desconectar.'); }
  }

  React.useEffect(() => {
    if (!file) { setPreviewUrl(''); return; }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function toggle(id) {
    setSelected(current => current.includes(id) ? current.filter(x => x !== id) : [...current, id]);
  }

  async function shareVideo() {
    setNotice('');
    if (!file) { setNotice('Primero selecciona un video.'); return; }
    const shareText = [title, description, hashtags].filter(Boolean).join('\n\n');
    try {
      if (navigator.share && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
        await navigator.share({ title: title || file.name, text: shareText, files: [file] });
        setNotice('Se abrió el menú para compartir del dispositivo. Elige la aplicación y confirma la publicación allí.');
      } else {
        const url = URL.createObjectURL(file);
        const link = document.createElement('a');
        link.href = url; link.download = file.name; document.body.appendChild(link); link.click(); link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 30000);
        await navigator.clipboard?.writeText(shareText).catch(() => {});
        setNotice('El video se descargó y el texto se copió si el navegador permitió el acceso. La publicación debe completarse en cada red.');
      }
    } catch (error) {
      if (error?.name !== 'AbortError') setNotice(error?.message || 'No se pudo abrir el menú para compartir.');
    }
  }

  return <div className="admin-section social-distributor">
    <div className="admin-section-head">
      <div><span className="hero-tag">A SOCIAL DISTRIBUTOR</span><h2>Distribuidor de videos</h2><p>Prepara un solo video y organiza el contenido para tus redes sociales.</p></div>
      <span className="state-pill">MÓDULO EN CONFIGURACIÓN</span>
    </div>
    <div className="social-grid">
      <section className="panel social-compose">
        <div className="clip-section-title"><Video size={20}/><div><h3>Una sola carga</h3><p className="muted">Selecciona el video que quieres distribuir.</p></div></div>
        <label className="social-upload">
          <Upload size={25}/>
          <b>{file ? file.name : 'Seleccionar video'}</b>
          <small>{file ? (file.size / 1024 / 1024).toFixed(1) + ' MB' : 'MP4, MOV o WebM'}</small>
          <input type="file" accept="video/mp4,video/quicktime,video/webm,video/*" onChange={e=>{setFile(e.target.files?.[0] || null);setNotice('');}}/>
        </label>
        {previewUrl && <video className="social-preview" src={previewUrl} controls playsInline/>}
        <label className="clip-field">Título<input value={title} maxLength={100} onChange={e=>setTitle(e.target.value)} placeholder="Título de la publicación"/></label>
        <label className="clip-field">Descripción<textarea value={description} maxLength={2200} onChange={e=>setDescription(e.target.value)} rows={4} placeholder="Escribe el mensaje para acompañar el video."/></label>
        <label className="clip-field">Hashtags<input value={hashtags} onChange={e=>setHashtags(e.target.value)} placeholder="#AlfredIOS #TikTok"/></label>
        <label className="clip-field"><span><Clock3 size={15}/> Programar (opcional)</span><input type="datetime-local" value={schedule} min={new Date(Date.now()+60000).toISOString().slice(0,16)} onChange={e=>setSchedule(e.target.value)}/></label>
        <div className="social-selected"><b>Redes seleccionadas</b><small>{selected.length} seleccionadas</small></div>
        <div className="social-networks">{NETWORKS.map(({id,label,Icon})=><button type="button" key={id} className={selected.includes(id)?'social-network selected':'social-network'} onClick={()=>toggle(id)}><Icon size={19}/><span>{label}</span><i>{selected.includes(id)?'✓':'+'}</i></button>)}</div>
        <button className="auth-submit" type="button" disabled={!file || !selected.length} onClick={shareVideo}><Share2 size={17}/> Compartir video desde el dispositivo</button>
        {notice && <div className="admin-feedback">{notice}</div>}
      </section>
      <aside className="panel social-status">
        <div className="clip-section-title"><ShieldCheck size={20}/><div><h3>Conecta tus cuentas</h3><p className="muted">Autoriza cada servicio desde su página oficial.</p></div></div>
        {[
          {id:'tiktok',label:'TikTok',Icon:Music2},
          {id:'youtube',label:'YouTube',Icon:Youtube},
          {id:'meta',label:'Facebook + Instagram',Icon:Facebook}
        ].map(({id,label,Icon})=>{
          const connected=accounts.filter(account=>account.provider===id);
          const configured=providerStatus[id]?.configured;
          return <div className="social-connect-row" key={id}>
            <div className="social-connect-heading"><Icon size={19}/><b>{label}</b><span className={'state-pill '+(connected.length?'is-active':'')}>{connected.length?'Conectada':configured?'Disponible':'Falta configurar'}</span></div>
            {connected.map(account=><div className="social-account" key={account.id}><span>{account.account_name}</span><button type="button" onClick={()=>disconnectAccount(account.id)}>Desconectar</button></div>)}
            {!connected.length && <button type="button" className="refresh-button" disabled={!configured||connecting===id} onClick={()=>connectProvider(id)}>{connecting===id?'Abriendo autorización…':'Conectar '+label}</button>}
          </div>;
        })}
        <div className="social-status-row"><MessageCircle size={19}/><b>WhatsApp Status</b><span className="state-pill">Manual</span></div>
        {connectionError && <div className="auth-error">{connectionError}</div>}
        <button type="button" className="refresh-button" onClick={refreshConnections}>Actualizar conexiones</button>
        <div className="social-warning"><AlertTriangle size={18}/><p>Conectar una cuenta no significa que ya pueda publicar. La publicación automática requiere completar los permisos, revisión de las aplicaciones y las funciones de subida de cada plataforma.</p></div>
        <div className="social-warning"><MessageCircle size={18}/><p>WhatsApp Status se compartirá manualmente desde el menú del teléfono; la API oficial de WhatsApp no ofrece una función general para publicar estados.</p></div>
        {schedule && <p className="muted">Fecha elegida: {new Date(schedule).toLocaleString()}</p>}
      </aside>
    </div>
  </div>;
}
