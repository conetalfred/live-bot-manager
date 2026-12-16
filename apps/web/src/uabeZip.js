// Lee las imágenes convertidas (Primary-Assets) del ZIP que ya está en el navegador.
export async function listZipImages(blob) {
  const tailStart = Math.max(0, blob.size - 65557);
  const tail = new DataView(await blob.slice(tailStart).arrayBuffer());
  let end = tail.byteLength - 22;
  while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < 0) return [];
  const count = tail.getUint16(end + 10, true);
  const size = tail.getUint32(end + 12, true);
  const offset = tail.getUint32(end + 16, true);
  const dir = new DataView(await blob.slice(offset, offset + size).arrayBuffer());
  const images = [];
  let p = 0;
  for (let i = 0; i < count && p + 46 <= dir.byteLength; i += 1) {
    const nameLength = dir.getUint16(p + 28, true);
    const path = new TextDecoder().decode(new Uint8Array(dir.buffer, p + 46, nameLength));
    if (path.includes('/Primary-Assets/') && /\.(png|jpe?g|webp|tga|bmp)$/i.test(path)) {
      const filename = path.split('/').pop();
      images.push({ dump: false, path, filename, stem: filename.replace(/\.[^.]+$/, '').toLowerCase(), method: dir.getUint16(p + 10, true), size: dir.getUint32(p + 20, true), offset: dir.getUint32(p + 42, true) });
    }
    if (path.includes('/Dumps-TXT/') && /\.(txt|json)$/i.test(path)) {
      const filename = path.split('/').pop();
      images.push({ dump: true, path, filename, stem: '', method: dir.getUint16(p + 10, true), size: dir.getUint32(p + 20, true), offset: dir.getUint32(p + 42, true) });
    }
    p += 46 + nameLength + dir.getUint16(p + 30, true) + dir.getUint16(p + 32, true);
  }
  return images;
}

export async function readZipImage(blob, entry) {
  const head = new DataView(await blob.slice(entry.offset, entry.offset + 30).arrayBuffer());
  const start = entry.offset + 30 + head.getUint16(26, true) + head.getUint16(28, true);
  let data = blob.slice(start, start + entry.size);
  if (entry.method === 8) data = await new Response(data.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
  else if (entry.method !== 0) throw new Error('Compresión de ZIP no compatible.');
  if (entry.dump) return new File([data], entry.filename, { type: 'text/plain' });
  const ext = entry.filename.split('.').pop().toLowerCase();
  return new File([data], entry.filename, { type: ext === 'jpg' ? 'image/jpeg' : 'image/' + ext });
}
