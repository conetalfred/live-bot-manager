import './social-distributor.css';
import React from 'react';
import { Upload, Video, Instagram, Youtube, Facebook, Music2, MessageCircle, Clock3, Share2, ShieldCheck, AlertTriangle, X } from 'lucide-react';

const NETWORKS = [
  { id: 'tiktok', label: 'TikTok', Icon: Music2 },
  { id: 'youtube', label: 'YouTube', Icon: Youtube },
  { id: 'instagram', label: 'Instagram', Icon: Instagram },
  { id: 'facebook', label: 'Facebook', Icon: Facebook },
  { id: 'whatsapp', label: 'WhatsApp', Icon: MessageCircle }
];

export default function SocialDistributor() {
  const [file, setFile] = React.useState(null);
  const [title, setTitle] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [hashtags, setHashtags] = React.useState('');
  const [selected, setSelected] = React.useState(['tiktok', 'youtube', 'instagram', 'facebook']);
  const [schedule, setSchedule] = React.useState('');
  const [notice, setNotice] = React.useState('');
  const [previewUrl, setPreviewUrl] = React.useState('');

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
        <div className="clip-section-title"><ShieldCheck size={20}/><div><h3>Estado de las integraciones</h3><p className="muted">Conexión oficial por autorizar.</p></div></div>
        {NETWORKS.map(({id,label,Icon})=><div className="social-status-row" key={id}><Icon size={19}/><b>{label}</b><span className="state-pill">Pendiente</span></div>)}
        <div className="social-warning"><AlertTriangle size={18}/><p>La publicación automática y la programación todavía no están activas. Cada red requiere conectar y autorizar su cuenta mediante sus APIs oficiales. No se enviará ninguna publicación ni se cobrará por esta función hasta validar las integraciones.</p></div>
        <div className="social-warning"><MessageCircle size={18}/><p>WhatsApp Status se compartirá manualmente desde el menú del teléfono; la API oficial de WhatsApp no ofrece una función general para publicar estados.</p></div>
        {schedule && <p className="muted">Fecha elegida: {new Date(schedule).toLocaleString()}</p>}
      </aside>
    </div>
  </div>;
}
