import React from 'react';

const CONTACT = String(import.meta.env.VITE_CONTACT_WHATSAPP || '').replace(/\D/g, '');
const buyLink = text => CONTACT ? 'https://wa.me/' + CONTACT + '?text=' + encodeURIComponent(text) : '';
const money = v => { const n = Number(v); return Number.isFinite(n) && n > 0 ? '$' + n.toFixed(2) : 'Consultar'; };

function BuyButton({ text, label = 'Comprar ahora' }) {
  const href = buyLink(text);
  if (href) return <a className="store-buy" href={href} target="_blank" rel="noopener noreferrer">{label}</a>;
  return <><button className="store-buy" type="button" disabled>{label}</button><p className="store-hint">Contacta al administrador para completar tu compra.</p></>;
}

function Media({ item, controls = false }) {
  if (!item) return <div className="store-media empty">Sin vista previa</div>;
  return item.kind === 'video'
    ? <video className="store-media" src={item.url} controls={controls} muted={!controls} playsInline preload="metadata"/>
    : <img className="store-media" src={item.url} alt="" loading="lazy"/>;
}

export function FreeFireStore({ api }) {
  const [products, setProducts] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');
  const [query, setQuery] = React.useState('');
  const [sort, setSort] = React.useState('new');
  const [open, setOpen] = React.useState(null);
  const [shot, setShot] = React.useState(0);
  React.useEffect(() => {
    let alive = true;
    fetch(api + '/api/v1/store/free-fire').then(r => r.ok ? r.json() : Promise.reject()).then(d => { if (alive) setProducts(d.products || []); })
      .catch(() => { if (alive) setError('No se pudieron cargar los archivos. Inténtalo de nuevo en unos minutos.'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [api]);
  const sorters = { new: (a, b) => Number(b.id) - Number(a.id), price: (a, b) => Number(a.price) - Number(b.price), az: (a, b) => String(a.name).localeCompare(String(b.name)) };
  const list = products.filter(p => (p.name + ' ' + (p.description || '')).toLowerCase().includes(query.trim().toLowerCase())).sort(sorters[sort]);
  const pick = p => { setOpen(p); setShot(0); };
  const Cover = ({ p }) => p.previews?.[0] ? <Media item={p.previews[0]}/> : <div className="store-cover"><img src="/assets/alfred_ios/icons/logo.webp" alt=""/><b>{(p.name || '?').trim().charAt(0).toUpperCase()}</b></div>;
  return <div className="store">
    <div className="store-head"><div><span className="hero-tag">CATÁLOGO · FREE FIRE</span><h2>Venta de Archivos</h2><p>Toca un archivo para ver las imágenes, el video y el precio.</p></div></div>
    <div className="store-bar">
      <div className="store-searchbox"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><input type="search" placeholder="Buscar archivo…" value={query} onChange={e => setQuery(e.target.value)}/></div>
      <div className="store-chips">{[['new', 'Nuevos'], ['price', 'Precio'], ['az', 'A–Z']].map(([k, t]) => <button type="button" key={k} className={sort === k ? 'chip active' : 'chip'} onClick={() => setSort(k)}>{t}</button>)}<span className="store-count">{list.length} {list.length === 1 ? 'archivo' : 'archivos'}</span></div>
    </div>
    {loading && <div className="store-empty">Cargando archivos…</div>}
    {error && <div className="auth-error">{error}</div>}
    {!loading && !error && !list.length && <div className="store-empty">{products.length ? 'No hay archivos que coincidan con tu búsqueda.' : 'Todavía no hay archivos publicados.'}</div>}
    {!!list.length && <div className="store-grid">{list.map((p, i) => <article className={'store-card' + (i === 0 && !query ? ' featured' : '')} key={p.id} onClick={() => pick(p)} role="button" tabIndex={0} onKeyDown={e => e.key === 'Enter' && pick(p)}>
      <div className="store-thumb"><Cover p={p}/><span className="store-tag">{money(p.price)}</span>{i === 0 && !query && <span className="store-star">★ Destacado</span>}{p.previews?.length > 1 && <span className="store-badge">+{p.previews.length - 1}</span>}</div>
      <div className="store-body"><h3>{p.name}</h3><span className="store-mini">Comprar</span></div>
    </article>)}</div>}
    {open && <div className="store-modal" onClick={() => setOpen(null)}><div className="store-sheet" onClick={e => e.stopPropagation()}>
      <span className="store-grab"/>
      <button className="store-close" type="button" onClick={() => setOpen(null)} aria-label="Cerrar">×</button>
      <div className="store-stage">{open.previews?.[shot] ? <Media item={open.previews[shot]} controls/> : <Cover p={open}/>}</div>
      {open.previews?.length > 1 && <div className="store-strip">{open.previews.map((m, i) => <button type="button" key={i} className={i === shot ? 'on' : ''} onClick={() => setShot(i)}><Media item={m}/></button>)}</div>}
      <h3>{open.name}</h3>
      {open.description && <p>{open.description}</p>}
      <div className="store-buyrow"><div className="store-price">{money(open.price)}</div><div className="store-buywrap"><BuyButton text={'Hola, quiero comprar el archivo: ' + open.name}/></div></div>
    </div></div>}
  </div>;
}

const NEX_PRICE_FALLBACK = { 7: import.meta.env.VITE_NEXPOXY_PRICE_7, 15: import.meta.env.VITE_NEXPOXY_PRICE_15, 30: import.meta.env.VITE_NEXPOXY_PRICE_30 };

export function NexPoxyStore({ api }) {
  const [days, setDays] = React.useState(30);
  const [imgFailed, setImgFailed] = React.useState(false);
  const [media, setMedia] = React.useState([]);
  const [prices, setPrices] = React.useState({});
  const [mediaError, setMediaError] = React.useState('');
  const price = prices[days] ?? NEX_PRICE_FALLBACK[days];
  React.useEffect(() => {
    if(!api)return;
    let alive=true;
    fetch(api+'/api/v1/store/nex-poxy').then(async r=>{const body=await r.json().catch(()=>({}));if(!r.ok)throw new Error(body.message||'No se pudieron cargar los medios.');if(alive){setMedia(body.media||[]);setPrices(body.prices||{});}})
      .catch(e=>{if(alive)setMediaError(e.message);});
    return()=>{alive=false;};
  },[api]);
  return <div className="store">
    <div className="store-head"><div><span className="hero-tag">NEX POXY · COMBO COMPLETO</span><h2>Ventas Nex Poxy</h2><p>Elige cuántos días quieres y recibe tu acceso con IPA y KEY individual.</p></div></div>
    {media.length>0&&<div className="store-grid nex-media-gallery">{media.map(item=><article className="store-card" key={item.id}><div className="store-thumb">{item.media_kind==='video'?<video className="store-media" src={item.url} controls playsInline preload="metadata"/>:<img className="store-media" src={item.url} alt={item.caption||'Nex Poxy'} loading="lazy"/>}</div>{item.caption&&<div className="store-body"><h3>{item.caption}</h3></div>}</article>)}</div>}
    {mediaError&&<p className="muted">{mediaError}</p>}
    <div className="nex-layout">
      <div className="nex-combo">{imgFailed
        ? <div className="nex-fallback"><img src="/assets/alfred_ios/icons/nex_poxy_logo.webp" alt="Nex Poxy"/><b>Combo completo</b><span>IPA + KEY individual</span></div>
        : <img src="/assets/alfred_ios/nex_poxy_combo.webp" alt="Combo completo Nex Poxy" onError={() => setImgFailed(true)}/>}</div>
      <div className="nex-order">
        <h3>¿Cuántos días necesitas?</h3>
        <div className="nex-days">{[7, 15, 30].map(d => <button type="button" key={d} className={days === d ? 'nex-day on' : 'nex-day'} onClick={() => setDays(d)}><strong>{d}</strong><span>días</span><em>{money(prices[d] ?? NEX_PRICE_FALLBACK[d])}</em></button>)}</div>
        <div className="nex-summary"><span>Tu selección</span><b>Nex Poxy · {days} días</b><em>{money(price)}</em></div>
        <ul className="nex-includes"><li>IPA lista para instalar</li><li>KEY individual solo para ti</li><li>Renovaciones con KEY nueva</li></ul>
        <BuyButton text={'Hola, quiero Nex Poxy por ' + days + ' días'} label={'Comprar ' + days + ' días'}/>
      </div>
    </div>
  </div>;
}
