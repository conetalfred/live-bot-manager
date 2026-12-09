import React from 'react';
import {
  Scissors, RadioTower, MonitorPlay, Download, Square, Play, ShieldCheck,
  AlertTriangle, Smartphone, Film, Trash2, Clock3, Save, Upload, CircleStop
} from 'lucide-react';

const DURATIONS = [15, 30, 60, 90];
const DB_NAME = 'lbm-live-clipper';
const STORE = 'clips';

function openClipDb() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('El almacenamiento local no está disponible en este navegador.'));
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('No se pudo abrir el almacenamiento local.'));
  });
}

async function saveClipLocal(clip) {
  const db = await openClipDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(clip);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error || new Error('No se pudo guardar el clip.')); };
  });
}

async function loadClipsLocal() {
  const db = await openClipDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const request = tx.objectStore(STORE).getAll();
    request.onsuccess = () => { db.close(); resolve(request.result || []); };
    request.onerror = () => { db.close(); reject(request.error || new Error('No se pudieron cargar los clips.')); };
  });
}

async function deleteClipLocal(id) {
  const db = await openClipDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error || new Error('No se pudo eliminar el clip.')); };
  });
}

function formatTime(seconds) {
  const value = Math.max(0, Math.floor(seconds || 0));
  return String(Math.floor(value / 60)).padStart(2, '0') + ':' + String(value % 60).padStart(2, '0');
}

function chooseMime() {
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
    'video/mp4'
  ];
  return candidates.find(type => window.MediaRecorder?.isTypeSupported?.(type)) || '';
}

export default function LiveClipper() {
  const [platform, setPlatform] = React.useState('youtube');
  const [duration, setDuration] = React.useState(30);
  const [captureState, setCaptureState] = React.useState('idle');
  const [clipState, setClipState] = React.useState('idle');
  const [message, setMessage] = React.useState('');
  const [clips, setClips] = React.useState([]);
  const [preview, setPreview] = React.useState(null);
  const [elapsed, setElapsed] = React.useState(0);
  const [remaining, setRemaining] = React.useState(0);
  const [capabilities, setCapabilities] = React.useState({ screen: false, recorder: false, indexedDb: false, platform: 'unknown' });
  const [hasAudio, setHasAudio] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [autoDetect, setAutoDetect] = React.useState(false);
  const [audioLevel, setAudioLevel] = React.useState(0);
  const streamRef = React.useRef(null);
  const clipRecorderRef = React.useRef(null);
  const clipChunksRef = React.useRef([]);
  const clipTimerRef = React.useRef(null);
  const clockRef = React.useRef(null);
  const captureStartedRef = React.useRef(0);
  const clipsRef = React.useRef([]);
  const audioContextRef = React.useRef(null);
  const audioFrameRef = React.useRef(null);
  const autoDetectRef = React.useRef(false);
  const durationRef = React.useRef(duration);
  const platformRef = React.useRef(platform);
  const lastAutoClipRef = React.useRef(0);
  autoDetectRef.current = autoDetect;
  durationRef.current = duration;
  platformRef.current = platform;

  React.useEffect(() => {
    setCapabilities({
      screen: !!navigator.mediaDevices?.getDisplayMedia,
      recorder: !!window.MediaRecorder,
      indexedDb: 'indexedDB' in window,
      platform: /iPhone|iPad|iPod/i.test(navigator.userAgent) ? 'ios' : /Android/i.test(navigator.userAgent) ? 'android' : 'desktop'
    });
    let alive = true;
    loadClipsLocal().then(items => {
      if (!alive) return;
      const sorted = items.sort((a, b) => b.createdAt - a.createdAt);
      clipsRef.current = sorted;
      setClips(sorted);
      if (sorted.length) setPreview(sorted[0]);
    }).catch(() => {
      if (alive) setMessage('No se pudo leer el almacenamiento local. Podrás usar la captura mientras esta pestaña permanezca abierta.');
    });
    return () => {
      alive = false;
      if (clipTimerRef.current) window.clearTimeout(clipTimerRef.current);
      if (clockRef.current) window.clearInterval(clockRef.current);
      if (clipRecorderRef.current && clipRecorderRef.current.state !== 'inactive') clipRecorderRef.current.stop();
      streamRef.current?.getTracks().forEach(track => track.stop());
      if (audioFrameRef.current) cancelAnimationFrame(audioFrameRef.current);
      audioContextRef.current?.close?.();
      clipsRef.current.forEach(clip => { if (clip.url) URL.revokeObjectURL(clip.url); });
    };
  }, []);

  function stopCapture() {
    if (clipTimerRef.current) window.clearTimeout(clipTimerRef.current);
    if (clockRef.current) window.clearInterval(clockRef.current);
    if (clipRecorderRef.current && clipRecorderRef.current.state !== 'inactive') {
      try { clipRecorderRef.current.stop(); } catch {}
    }
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    if (audioFrameRef.current) cancelAnimationFrame(audioFrameRef.current);
    audioFrameRef.current = null;
    audioContextRef.current?.close?.();
    audioContextRef.current = null;
    setAudioLevel(0);
    setCaptureState('idle');
    setElapsed(0);
    setRemaining(0);
  }

  async function startCapture() {
    setMessage('');
    if (!navigator.mediaDevices?.getDisplayMedia || !window.MediaRecorder) {
      const explanation = capabilities.platform === 'ios'
        ? 'En iPhone/iPad Safari no ofrece captura de pantalla desde esta página. Usa Grabación de pantalla del Centro de control y luego importa el video aquí.'
        : 'Este navegador no admite captura de pantalla. Prueba un navegador compatible o importa una grabación del LIVE.';
      setMessage(explanation);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 30, max: 30 } },
        audio: true
      });
      if (!stream.getVideoTracks().length) throw new Error('No se recibió imagen de la pantalla compartida.');
      streamRef.current = stream;
      setHasAudio(stream.getAudioTracks().length > 0);
      if (stream.getAudioTracks().length) startAudioMonitor(stream.getAudioTracks()[0]);
      captureStartedRef.current = Date.now();
      setCaptureState('recording');
      setElapsed(0);
      clockRef.current = window.setInterval(() => setElapsed(Math.floor((Date.now() - captureStartedRef.current) / 1000)), 1000);
      stream.getVideoTracks()[0].addEventListener('ended', stopCapture, { once: true });
      setMessage('LIVE compartido. Pulsa «Grabar clip» cuando ocurra el momento que quieras guardar. Cada clip se graba como un archivo independiente.');
    } catch (error) {
      streamRef.current = null;
      setCaptureState('idle');
      setMessage(error.name === 'NotAllowedError' ? 'No se concedió el permiso para compartir la pantalla.' : error.message || 'No se pudo iniciar la captura.');
    }
  }

  function startAudioMonitor(audioTrack) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    try {
      const context = new AudioContextClass();
      const source = context.createMediaStreamSource(new MediaStream([audioTrack]));
      const analyser = context.createAnalyser();
      analyser.fftSize = 2048;
      source.connect(analyser);
      audioContextRef.current = context;
      const samples = new Float32Array(analyser.fftSize);
      let loudFrames = 0;
      const scan = () => {
        if (!streamRef.current || context.state === 'closed') return;
        analyser.getFloatTimeDomainData(samples);
        let sum = 0;
        for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
        const rms = Math.sqrt(sum / samples.length);
        setAudioLevel(Math.min(100, Math.round(rms * 300)));
        if (rms > 0.16) loudFrames += 1;
        else loudFrames = Math.max(0, loudFrames - 1);
        const now = Date.now();
        if (autoDetectRef.current && loudFrames >= 8 && now - lastAutoClipRef.current > Math.max(60000, durationRef.current * 2000) && !clipRecorderRef.current) {
          lastAutoClipRef.current = now;
          loudFrames = 0;
          recordClip(true);
        }
        audioFrameRef.current = requestAnimationFrame(scan);
      };
      scan();
    } catch {
      setMessage('No se pudo activar el detector de audio en este navegador. Puedes seguir creando clips manualmente.');
    }
  }

  function finishClip(recorder, mime) {
    const blob = new Blob(clipChunksRef.current, { type: mime || 'video/webm' });
    clipChunksRef.current = [];
    clipRecorderRef.current = null;
    if (!blob.size) {
      setClipState('idle');
      setMessage('La grabación quedó vacía. Comprueba que compartiste la pestaña del LIVE.');
      return;
    }
    const clip = {
      id: String(Date.now()) + '-' + Math.random().toString(36).slice(2, 8),
      blob,
      name: 'live-clip-' + platform + '-' + new Date().toISOString().replace(/[:.]/g, '-'),
      platform: platformRef.current,
      duration: durationRef.current,
      mime: blob.type || mime || 'video/webm',
      size: blob.size,
      createdAt: Date.now(),
      source: 'screen'
    };
    setSaving(true);
    saveClipLocal(clip).then(() => {
      const next = [clip, ...clipsRef.current];
      clipsRef.current = next;
      setClips(next);
      setPreview(clip);
      setMessage('Clip guardado en el almacenamiento de este dispositivo.');
    }).catch(error => {
      const temporary = { ...clip, url: URL.createObjectURL(blob) };
      const next = [temporary, ...clipsRef.current];
      clipsRef.current = next;
      setClips(next);
      setPreview(temporary);
      setMessage(error.message + ' El clip queda disponible mientras esta pestaña siga abierta; descárgalo para conservarlo.');
    }).finally(() => {
      setSaving(false);
      setClipState('idle');
      setRemaining(0);
    });
  }

  function recordClip(automatic = false) {
    if (!streamRef.current || clipRecorderRef.current) return;
    const mime = chooseMime();
    if (!mime) {
      setMessage('Este navegador no ofrece un formato de video compatible para grabar el clip.');
      return;
    }
    try {
      clipChunksRef.current = [];
      const recorder = new MediaRecorder(streamRef.current, { mimeType: mime });
      clipRecorderRef.current = recorder;
      recorder.ondataavailable = event => { if (event.data?.size) clipChunksRef.current.push(event.data); };
      recorder.onerror = () => {
        setClipState('idle');
        setMessage('La grabación del clip falló. Comprueba que la captura siga activa.');
      };
      recorder.onstop = () => finishClip(recorder, mime);
      recorder.start(1000);
      setClipState('recording');
      const clipDuration = durationRef.current;
      setRemaining(clipDuration);
      const started = Date.now();
      const tick = () => {
        const left = Math.max(0, Math.ceil(clipDuration - (Date.now() - started) / 1000));
        setRemaining(left);
        if (left > 0 && clipRecorderRef.current === recorder) clipTimerRef.current = window.setTimeout(tick, 250);
        else if (clipRecorderRef.current === recorder && recorder.state !== 'inactive') recorder.stop();
      };
      clipTimerRef.current = window.setTimeout(tick, 250);
      setMessage(automatic ? 'El detector encontró un pico de audio y está guardando un clip automáticamente.' : 'Grabando clip. No cierres esta pantalla ni detengas la captura hasta que termine.');
    } catch (error) {
      setClipState('idle');
      setMessage(error.message || 'No se pudo crear el clip.');
    }
  }

  function stopClipNow() {
    if (clipTimerRef.current) window.clearTimeout(clipTimerRef.current);
    if (clipRecorderRef.current && clipRecorderRef.current.state !== 'inactive') clipRecorderRef.current.stop();
  }

  function downloadClip(clip) {
    const url = clip.url || URL.createObjectURL(clip.blob);
    const extension = clip.mime?.includes('mp4') ? 'mp4' : 'webm';
    const a = document.createElement('a');
    a.href = url;
    a.download = (clip.name || 'live-clip') + '.' + extension;
    document.body.appendChild(a);
    a.click();
    a.remove();
    if (!clip.url) window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  async function removeClip(clip) {
    try {
      await deleteClipLocal(clip.id);
      const next = clipsRef.current.filter(item => item.id !== clip.id);
      clipsRef.current = next;
      setClips(next);
      if (preview?.id === clip.id) setPreview(next[0] || null);
      if (clip.url) URL.revokeObjectURL(clip.url);
      setMessage('Clip eliminado del almacenamiento local.');
    } catch (error) { setMessage(error.message); }
  }

  async function importRecording(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('video/')) { setMessage('Selecciona un archivo de video válido.'); return; }
    const clip = {
      id: String(Date.now()) + '-' + Math.random().toString(36).slice(2, 8),
      blob: file,
      name: file.name.replace(/\.[^.]+$/, '') || 'live-importado',
      platform,
      duration: 0,
      mime: file.type,
      size: file.size,
      createdAt: Date.now(),
      source: 'import'
    };
    try {
      await saveClipLocal(clip);
      const next = [clip, ...clipsRef.current];
      clipsRef.current = next;
      setClips(next);
      setPreview(clip);
      setMessage('Grabación importada y guardada localmente. En iPhone puedes crearla con Grabación de pantalla y seleccionarla desde Fotos/Archivos.');
    } catch (error) {
      const temporary = { ...clip, url: URL.createObjectURL(file) };
      const next = [temporary, ...clipsRef.current];
      clipsRef.current = next;
      setClips(next);
      setPreview(temporary);
      setMessage(error.message + ' La grabación solo estará disponible en esta sesión; descárgala para conservarla.');
    }
  }

  function previewUrl(clip) {
    return clip.url || (clip.blob ? URL.createObjectURL(clip.blob) : '');
  }

  const canCapture = capabilities.screen && capabilities.recorder;
  const previewSrc = React.useMemo(() => preview ? (preview.url || URL.createObjectURL(preview.blob)) : '', [preview]);
  React.useEffect(() => {
    if (!preview || preview.url || !previewSrc) return undefined;
    return () => URL.revokeObjectURL(previewSrc);
  }, [preview, previewSrc]);

  return <div className="admin-section live-clipper">
    <div className="admin-section-head">
      <div><span className="hero-tag">YOUTUBE LIVE · TIKTOK LIVE</span><h2>Sacar Clips</h2><p>Captura momentos de transmisiones propias o autorizadas y guarda los archivos en tu dispositivo.</p></div>
      <span className={'clip-status ' + (captureState === 'recording' ? 'active' : '')}>{captureState === 'recording' ? 'LIVE CONECTADO' : 'ESPERANDO LIVE'}</span>
    </div>

    <div className="clip-platforms">
      <button className={platform === 'youtube' ? 'selected' : ''} disabled={captureState === 'recording' || clipState === 'recording'} onClick={() => setPlatform('youtube')}><MonitorPlay/> YouTube LIVE</button>
      <button className={platform === 'tiktok' ? 'selected' : ''} disabled={captureState === 'recording' || clipState === 'recording'} onClick={() => setPlatform('tiktok')}><RadioTower/> TikTok LIVE</button>
    </div>

    <div className="clip-layout">
      <section className="panel clip-control">
        <div className="clip-section-title"><div className="module-icon violet"><Scissors/></div><div><h3>Capturar transmisión</h3><p className="muted">El video se procesa en el dispositivo; no se sube a Railway.</p></div></div>
        <div className="clip-capability-row">
          <span className={capabilities.screen ? 'cap-ok' : 'cap-no'}>{capabilities.screen ? 'Captura de pantalla disponible' : 'Captura de pantalla no disponible'}</span>
          <span className={capabilities.recorder ? 'cap-ok' : 'cap-no'}>{capabilities.recorder ? 'Grabador compatible' : 'Grabador no compatible'}</span>
          <span className={capabilities.indexedDb ? 'cap-ok' : 'cap-no'}>{capabilities.indexedDb ? 'Guardado local disponible' : 'Guardado local limitado'}</span>
        </div>
        <div className="clip-instructions"><b>Flujo de captura</b><ol>
          <li>Abre el LIVE autorizado de YouTube o TikTok.</li>
          <li>Inicia la captura y selecciona la pestaña/ventana donde se reproduce el LIVE. Activa «Compartir audio» si aparece.</li>
          <li>Cuando ocurra el momento, pulsa «Grabar clip». Se guardará un archivo independiente al terminar el tiempo elegido.</li>
        </ol></div>
        <label className="clip-auto-toggle"><input type="checkbox" checked={autoDetect} onChange={e => setAutoDetect(e.target.checked)} disabled={!hasAudio || captureState !== 'recording'}/> <span><b>Detección automática experimental</b><small>Graba un clip cuando detecta un pico fuerte de audio. Requiere audio compartido; no interpreta el contenido ni garantiza que sea un momento destacado.</small></span></label>
        {captureState === 'recording' && hasAudio && <div className="clip-audio-meter"><span>Actividad de audio</span><div><i style={{ width: audioLevel + '%' }}/></div><b>{audioLevel}%</b></div>}
        <label className="clip-field">Duración de cada clip<select value={duration} disabled={clipState === 'recording'} onChange={e => setDuration(Number(e.target.value))}>{DURATIONS.map(n => <option value={n} key={n}>{n} segundos</option>)}</select></label>
        {captureState !== 'recording'
          ? <button className="auth-submit" disabled={!canCapture} onClick={startCapture}><Play size={17}/> Iniciar captura del LIVE</button>
          : <div className="clip-actions">
              <button className="auth-submit danger" disabled={clipState === 'recording'} onClick={stopCapture}><Square size={17}/> Detener LIVE</button>
              {clipState === 'idle'
                ? <button className="auth-submit" onClick={recordClip}><Scissors size={17}/> Grabar clip de {duration}s</button>
                : <button className="auth-submit danger" onClick={stopClipNow}><CircleStop size={17}/> Finalizar clip ({remaining}s)</button>}
            </div>}
        {captureState === 'recording' && <div className="clip-live-meta"><span><i/> CAPTURANDO PANTALLA</span><b><Clock3 size={14}/> {formatTime(elapsed)}</b><small>{hasAudio ? 'Audio compartido' : 'Sin pista de audio detectada'}</small></div>}
        {message && <div className="admin-feedback" role="status">{message}</div>}
        {capabilities.platform === 'ios' && <div className="clip-warning"><Smartphone size={17}/> En iPhone/iPad, Safari no permite capturar otra app o pantalla desde esta página. Usa el botón de abajo para importar la grabación hecha con el Centro de control.</div>}
        {!canCapture && capabilities.platform !== 'ios' && <div className="clip-warning"><AlertTriangle size={17}/> Este navegador no admite captura de pantalla. Prueba un navegador compatible o importa un video grabado.</div>}
      </section>

      <section className="panel clip-preview">
        <div className="clip-section-title"><div className="module-icon cyan"><Film/></div><div><h3>Vista previa</h3><p className="muted">Reproduce y guarda tus clips.</p></div></div>
        {preview ? <><video controls playsInline preload="metadata" src={previewSrc}/><div className="clip-preview-meta"><span>{preview.platform === 'youtube' ? 'YouTube LIVE' : 'TikTok LIVE'} · {preview.source === 'import' ? 'Importado' : preview.duration + 's'}</span><button className="refresh-button" onClick={() => downloadClip(preview)}><Download size={16}/> Descargar</button></div></> : <div className="clip-empty"><Scissors size={30}/><b>Tu clip aparecerá aquí</b><span>Captura un momento o importa una grabación del LIVE.</span></div>}
      </section>
    </div>

    <section className="panel clip-import">
      <div className="clip-section-title"><div className="module-icon blue"><Upload/></div><div><h3>Importar grabación del teléfono</h3><p className="muted">Alternativa para iPhone y dispositivos que no permiten compartir pantalla desde el navegador.</p></div></div>
      <label className="clip-import-button"><Upload size={17}/> Seleccionar video desde Fotos o Archivos<input type="file" accept="video/*" onChange={importRecording}/></label>
      <p className="clip-import-hint">En iPhone: inicia «Grabación de pantalla» desde el Centro de control mientras ves el LIVE autorizado; al terminar, vuelve aquí e importa el video.</p>
    </section>

    <section className="panel clip-library">
      <div className="section-heading"><h3>Biblioteca de clips</h3><span>{clips.length} ARCHIVOS LOCALES</span></div>
      {clips.length ? <div className="clip-list">{clips.map(clip => <div className={'clip-list-item ' + (preview?.id === clip.id ? 'chosen' : '')} key={clip.id}>
        <div><b>{clip.platform === 'youtube' ? 'YouTube' : 'TikTok'} · {clip.source === 'import' ? 'Grabación importada' : clip.duration + ' segundos'}</b><small>{new Date(clip.createdAt).toLocaleString()} · {(clip.size / (1024 * 1024)).toFixed(1)} MB</small></div>
        <button className="refresh-button" onClick={() => setPreview(clip)}>Ver</button>
        <button className="refresh-button" onClick={() => downloadClip(clip)}><Download size={15}/> Guardar</button>
        <button className="refresh-button clip-delete" onClick={() => removeClip(clip)} aria-label="Eliminar clip"><Trash2 size={15}/></button>
      </div>)}</div> : <p className="muted">Todavía no hay clips guardados en este dispositivo.</p>}
    </section>

    <div className="panel clip-notice"><ShieldCheck size={18}/><p><b>Permisos y límites.</b> Captura solo transmisiones para las que tengas autorización. Esta función no inicia sesión ni descarga directamente streams privados: utiliza la pantalla que tú compartes o un video que importes. El navegador y el sistema operativo deciden si permiten capturar audio/video. Los clips se guardan en IndexedDB local y no se envían al servidor.</p></div>
  </div>;
}
