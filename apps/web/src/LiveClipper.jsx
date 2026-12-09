import React from 'react';
import { Scissors, RadioTower, MonitorPlay, CircleHelp, Download, Square, Play, ShieldCheck, Smartphone, AlertTriangle } from 'lucide-react';

const DURATIONS = [15, 30, 60, 90];

export default function LiveClipper() {
  const [platform, setPlatform] = React.useState('youtube');
  const [duration, setDuration] = React.useState(30);
  const [state, setState] = React.useState('idle');
  const [message, setMessage] = React.useState('');
  const [clips, setClips] = React.useState([]);
  const [preview, setPreview] = React.useState(null);
  const [supported, setSupported] = React.useState(false);
  const recorderRef = React.useRef(null);
  const streamRef = React.useRef(null);
  const chunksRef = React.useRef([]);
  const mimeRef = React.useRef('video/webm');
  const timerRef = React.useRef(null);

  React.useEffect(() => {
    setSupported(!!(navigator.mediaDevices?.getDisplayMedia && window.MediaRecorder));
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (recorderRef.current && recorderRef.current.state !== 'inactive') recorderRef.current.stop();
      streamRef.current?.getTracks().forEach(track => track.stop());
      clips.forEach(clip => URL.revokeObjectURL(clip.url));
    };
  }, []);

  async function startCapture() {
    setMessage('');
    if (!navigator.mediaDevices?.getDisplayMedia || !window.MediaRecorder) {
      setMessage('Este navegador no permite capturar la pantalla. Prueba Chrome o Edge en Android/PC. En iPhone, iOS limita esta función desde el navegador.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: true });
      streamRef.current = stream;
      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus') ? 'video/webm;codecs=vp9,opus' :
        MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus') ? 'video/webm;codecs=vp8,opus' :
        MediaRecorder.isTypeSupported('video/webm') ? 'video/webm' : '';
      if (!mime) throw new Error('Este navegador no ofrece un formato de grabación compatible.');
      mimeRef.current = mime;
      chunksRef.current = [];
      const recorder = new MediaRecorder(stream, { mimeType: mime });
      recorderRef.current = recorder;
      recorder.ondataavailable = event => { if (event.data?.size) { const now = Date.now(); chunksRef.current.push({ blob: event.data, at: now }); chunksRef.current = chunksRef.current.filter(item => item.at >= now - 120000); } };
      recorder.onerror = () => { setState('error'); setMessage('La captura se interrumpió. Comprueba los permisos del navegador.'); };
      recorder.onstop = () => { setState('idle'); if (timerRef.current) window.clearInterval(timerRef.current); };
      recorder.start(1000);
      stream.getVideoTracks()[0].addEventListener('ended', () => stopCapture());
      setState('recording');
      setMessage('Captura activa. Cambia a la pestaña o ventana del LIVE autorizado y vuelve aquí para marcar un clip.');
    } catch (error) {
      setMessage(error.name === 'NotAllowedError' ? 'No concediste el permiso para compartir pantalla.' : error.message || 'No se pudo iniciar la captura.');
      setState('idle');
    }
  }

  function stopCapture() {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') recorderRef.current.stop();
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    setState('idle');
  }

  function makeClip() {
    const cutoff = Date.now() - duration * 1000;
    const selected = chunksRef.current.filter(item => item.at >= cutoff).map(item => item.blob);
    if (!selected.length) {
      setMessage('Todavía no hay suficiente grabación. Espera unos segundos y vuelve a intentarlo.');
      return;
    }
    const blob = new Blob(selected, { type: mimeRef.current });
    const url = URL.createObjectURL(blob);
    const clip = { id: Date.now(), url, blob, duration, platform, createdAt: new Date() };
    setClips(items => [clip, ...items]);
    setPreview(clip);
    setMessage('Clip creado en este dispositivo. Puedes previsualizarlo y guardarlo.');
  }

  function downloadClip(clip) {
    const a = document.createElement('a');
    a.href = clip.url;
    a.download = 'live-clip-' + clip.platform + '-' + clip.id + '.webm';
    document.body.appendChild(a); a.click(); a.remove();
  }

  return <div className="admin-section live-clipper">
    <div className="admin-section-head"><div><span className="hero-tag">YOUTUBE LIVE · TIKTOK LIVE</span><h2>Sacar Clips</h2><p>Marca momentos destacados de transmisiones que tengas autorización para capturar.</p></div><span className={'clip-status '+(state==='recording'?'active':'')}>{state==='recording'?'CAPTURANDO':'LISTO'}</span></div>
    <div className="clip-platforms">
      <button className={platform==='youtube'?'selected':''} onClick={()=>setPlatform('youtube')}><MonitorPlay/> YouTube LIVE</button>
      <button className={platform==='tiktok'?'selected':''} onClick={()=>setPlatform('tiktok')}><RadioTower/> TikTok LIVE</button>
    </div>
    <div className="clip-layout">
      <section className="panel clip-control">
        <div className="clip-section-title"><div className="module-icon violet"><Scissors/></div><div><h3>Captura del LIVE</h3><p className="muted">La grabación se procesa en el navegador y no se envía a Railway.</p></div></div>
        <div className="clip-instructions"><b>Cómo funciona</b><ol><li>Abre el LIVE autorizado en otra pestaña o ventana.</li><li>Pulsa «Iniciar captura» y comparte esa pestaña o ventana, incluyendo audio si el navegador lo permite.</li><li>Vuelve aquí y pulsa «Sacar clip» para guardar los últimos segundos.</li></ol></div>
        <label className="clip-field">Duración del clip<select value={duration} onChange={e=>setDuration(Number(e.target.value))}>{DURATIONS.map(n=><option value={n} key={n}>{n} segundos</option>)}</select></label>
        {state==='recording' ? <div className="clip-actions"><button className="auth-submit danger" onClick={stopCapture}><Square size={17}/> Detener captura</button><button className="auth-submit" onClick={makeClip}><Scissors size={17}/> Sacar clip</button></div> : <button className="auth-submit" onClick={startCapture}><Play size={17}/> Iniciar captura autorizada</button>}
        {message&&<div className="admin-feedback">{message}</div>}
        {!supported&&<div className="clip-warning"><AlertTriangle size={17}/> Este navegador no admite captura de pantalla. En iPhone, la captura desde Safari tiene limitaciones importantes; no se debe asumir compatibilidad.</div>}
      </section>
      <section className="panel clip-preview">
        <div className="clip-section-title"><div className="module-icon cyan"><MonitorPlay/></div><div><h3>Vista previa</h3><p className="muted">Elige un clip de tu sesión para revisarlo.</p></div></div>
        {preview ? <><video controls playsInline src={preview.url}/><div className="clip-preview-meta"><span>{preview.platform==='youtube'?'YouTube LIVE':'TikTok LIVE'} · {preview.duration}s</span><button className="refresh-button" onClick={()=>downloadClip(preview)}><Download size={16}/> Guardar clip</button></div></> : <div className="clip-empty"><Scissors size={30}/><b>Tu próximo clip aparecerá aquí</b><span>Inicia una captura y marca un momento destacado.</span></div>}
      </section>
    </div>
    <section className="panel clip-library"><div className="section-heading"><h3>Clips de esta sesión</h3><span>{clips.length} CREADOS</span></div>
      {clips.length ? <div className="clip-list">{clips.map(clip=><div className="clip-list-item" key={clip.id}><div><b>{clip.platform==='youtube'?'YouTube':'TikTok'} · {clip.duration}s</b><small>{clip.createdAt.toLocaleTimeString()}</small></div><button className="refresh-button" onClick={()=>{setPreview(clip);window.scrollTo({top:0,behavior:'smooth'});}}>Ver clip</button><button className="refresh-button" onClick={()=>downloadClip(clip)}><Download size={15}/> Guardar</button></div>)}</div> : <p className="muted">Todavía no has creado clips en esta sesión.</p>}
    </section>
    <div className="panel clip-notice"><ShieldCheck size={18}/><p><b>Uso autorizado.</b> Captura únicamente transmisiones propias o aquellas para las que el titular te haya dado permiso. Esta primera versión graba la pantalla compartida; no inicia sesión en TikTok/YouTube ni descarga directamente sus streams. El archivo queda en memoria temporal del navegador hasta que lo guardes.</p></div>
  </div>;
}
