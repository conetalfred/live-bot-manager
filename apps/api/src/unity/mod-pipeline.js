import express from 'express';
import fs from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const MAX_UPLOAD_BYTES = 800 * 1024 * 1024;
const MAX_MULTIPART_BODY_BYTES = MAX_UPLOAD_BYTES + 16 * 1024 * 1024;

function assertMultipartFileSize(files) {
  const total = [...files.values()].reduce((sum, file) => sum + file.data.length, 0);
  if (total > MAX_UPLOAD_BYTES) {
    const error = new Error('El tamaño combinado de los archivos supera el máximo permitido de 800 MB.');
    error.status = 413;
    throw error;
  }
}
const router = express.Router();
const dumpDownloadSessions = new Map();
const DUMP_DOWNLOAD_TTL_MS = 60 * 60 * 1000;

function multipartFiles(buffer, contentType) {
  const match = String(contentType || '').match(/boundary=(?:"([^"]+)"|([^;]+))/i);
  const boundary = match && (match[1] || match[2]).trim();
  if (!boundary) throw new Error('La solicitud no contiene un límite multipart válido.');

  const marker = Buffer.from('--' + boundary);
  const files = new Map();
  let cursor = buffer.indexOf(marker);
  while (cursor !== -1) {
    cursor += marker.length;
    if (buffer[cursor] === 45 && buffer[cursor + 1] === 45) break;
    if (buffer[cursor] === 13 && buffer[cursor + 1] === 10) cursor += 2;

    const headerEnd = buffer.indexOf(Buffer.from('\r\n\r\n'), cursor);
    if (headerEnd < 0) break;
    const headers = buffer.subarray(cursor, headerEnd).toString('latin1');
    const disposition = headers.match(/content-disposition:\s*form-data\s*;[^\r\n]*/i);
    const nameMatch = disposition && disposition[0].match(/(?:^|;)\s*name="([^"]+)"/i);
    const filenameMatch = disposition && disposition[0].match(/(?:^|;)\s*filename="([^"]*)"/i);

    const nextBoundary = buffer.indexOf(marker, headerEnd + 4);
    if (nextBoundary < 0) break;
    let dataEnd = nextBoundary;
    if (buffer[dataEnd - 2] === 13 && buffer[dataEnd - 1] === 10) dataEnd -= 2;

    if (nameMatch && filenameMatch) {
      const field = nameMatch[1];
      const filename = path.basename(filenameMatch[1].replace(/\\/g, '/'));
      files.set(field, { filename, data: buffer.subarray(headerEnd + 4, dataEnd) });
    }
    cursor = nextBoundary;
  }
  return files;
}

function dumpPathId(filename) {
  const match = path.basename(filename).match(/-(-?\d+)(?:\(\d+\))?\.txt$/i);
  return match ? match[1] : null;
}

function normalizeDumpFilename(filename) {
  const base = path.basename(filename);
  // UABEA puede anteponer el nombre interno del SerializedFile:
  // <prefijo>_CAB-<hash>-<objeto>-<PathID>.txt
  const match = base.match(/^.+?_CAB-([a-f0-9]{32})-(.+)-(-?\d+)(?:\(\d+\))?\.txt$/i);
  if (!match) return base;
  const [, cabHash, objectName, pathId] = match;
  return objectName + '-CAB-' + cabHash + '-' + pathId + '.txt';
}

function decompressLz4Block(input, expectedSize) {
  const output = Buffer.alloc(expectedSize);
  let sourceOffset = 0;
  let targetOffset = 0;

  while (sourceOffset < input.length) {
    const token = input[sourceOffset++];
    let literalLength = token >>> 4;
    if (literalLength === 15) {
      let length;
      do {
        if (sourceOffset >= input.length) throw new Error('La tabla de bloques LZ4 está truncada.');
        length = input[sourceOffset++];
        literalLength += length;
      } while (length === 255);
    }

    if (sourceOffset + literalLength > input.length || targetOffset + literalLength > expectedSize) {
      throw new Error('La tabla de bloques LZ4 contiene longitudes inválidas.');
    }
    input.copy(output, targetOffset, sourceOffset, sourceOffset + literalLength);
    sourceOffset += literalLength;
    targetOffset += literalLength;

    if (sourceOffset >= input.length) break;
    if (sourceOffset + 2 > input.length) throw new Error('La tabla de bloques LZ4 está incompleta.');

    const distance = input[sourceOffset] | (input[sourceOffset + 1] << 8);
    sourceOffset += 2;
    if (distance === 0 || distance > targetOffset) {
      throw new Error('La tabla de bloques LZ4 contiene una referencia inválida.');
    }

    let matchLength = (token & 0x0f) + 4;
    if ((token & 0x0f) === 15) {
      let length;
      do {
        if (sourceOffset >= input.length) throw new Error('La tabla de bloques LZ4 está truncada.');
        length = input[sourceOffset++];
        matchLength += length;
      } while (length === 255);
    }
    if (targetOffset + matchLength > expectedSize) {
      throw new Error('La tabla de bloques LZ4 excede el tamaño declarado.');
    }

    for (let i = 0; i < matchLength; i += 1) {
      output[targetOffset + i] = output[targetOffset - distance + i];
    }
    targetOffset += matchLength;
  }

  if (targetOffset !== expectedSize) {
    throw new Error('La tabla de bloques LZ4 no coincide con su tamaño declarado.');
  }
  return output;
}

function unityFsCompression(buffer) {
  if (buffer.length < 32 || buffer.subarray(0, 7).toString('ascii') !== 'UnityFS') {
    throw new Error('El archivo original no parece ser un AssetBundle UnityFS.');
  }

  const signatureEnd = buffer.indexOf(0);
  let offset = signatureEnd + 1;
  const version = buffer.readUInt32BE(offset);
  offset += 4;

  const readHeaderString = () => {
    const end = buffer.indexOf(0, offset);
    if (end < 0) throw new Error('La cabecera UnityFS está incompleta.');
    const value = buffer.subarray(offset, end).toString('utf8');
    offset = end + 1;
    return value;
  };

  const generationVersion = readHeaderString();
  const engineVersion = readHeaderString();
  if (offset + 20 > buffer.length) throw new Error('La cabecera UnityFS está incompleta.');

  const totalFileSize = Number(buffer.readBigUInt64BE(offset));
  offset += 8;
  const compressedInfoSize = buffer.readUInt32BE(offset);
  offset += 4;
  const decompressedInfoSize = buffer.readUInt32BE(offset);
  offset += 4;
  const headerFlags = buffer.readUInt32BE(offset);
  offset += 4;

  if (!Number.isSafeInteger(totalFileSize) || totalFileSize < 1) {
    throw new Error('La cabecera UnityFS declara un tamaño no válido.');
  }
  if (compressedInfoSize === 0 || decompressedInfoSize === 0) {
    throw new Error('La tabla interna de bloques UnityFS está vacía.');
  }

  const blockInfoAtEnd = (headerFlags & 0x80) !== 0;

  // 'offset' ya apunta al byte exacto posterior a los campos de la cabecera.
  // No recalcularlo con el flag 0x100: OldWebPluginCompatibility es un flag
  // de compatibilidad, no añade bytes a la cabecera UnityFS.
  const engineVersionParts = engineVersion.match(/^(\d+)\.(\d+)\.(\d+)/);
  const engineVersionTuple = engineVersionParts
    ? engineVersionParts.slice(1).map(Number)
    : null;
  const engineRequiresAlignment = engineVersionTuple && (
    engineVersionTuple[0] > 2019 ||
    (engineVersionTuple[0] === 2019 && engineVersionTuple[1] > 4) ||
    (engineVersionTuple[0] === 2019 && engineVersionTuple[1] === 4 && engineVersionTuple[2] >= 15)
  );
  const alignedHeaderOffset = version >= 7 || engineRequiresAlignment
    ? ((offset + 15) & ~15)
    : offset;

  let infoOffset;
  if (blockInfoAtEnd) {
    infoOffset = totalFileSize - compressedInfoSize;
  } else {
    infoOffset = alignedHeaderOffset;
  }

  if (
    infoOffset < 0 ||
    infoOffset < alignedHeaderOffset ||
    infoOffset + compressedInfoSize > totalFileSize ||
    totalFileSize > buffer.length
  ) {
    throw new Error('La ubicación de la tabla de bloques UnityFS no es válida.');
  }

  const infoCompression = headerFlags & 0x3f;
  const compressedInfo = buffer.subarray(infoOffset, infoOffset + compressedInfoSize);
  let infoBytes;
  if (infoCompression === 0) {
    if (compressedInfoSize !== decompressedInfoSize) {
      throw new Error('La tabla UnityFS sin compresión tiene tamaños incompatibles.');
    }
    infoBytes = compressedInfo;
  } else if (infoCompression === 2 || infoCompression === 3) {
    infoBytes = decompressLz4Block(compressedInfo, decompressedInfoSize);
  } else if (infoCompression === 1) {
    throw new Error('La tabla de metadatos UnityFS usa LZMA; no se cambiará la compresión sin poder verificarla.');
  } else {
    throw new Error('El tipo de compresión de metadatos UnityFS (' + infoCompression + ') no está soportado.');
  }

  if (infoBytes.length < 20) throw new Error('La tabla de bloques UnityFS está incompleta.');
  let infoCursor = 16;
  const blockCount = infoBytes.readInt32BE(infoCursor);
  infoCursor += 4;
  if (blockCount < 1 || blockCount > 100000 || infoCursor + blockCount * 10 > infoBytes.length) {
    throw new Error('La tabla de bloques UnityFS contiene un número de bloques no válido.');
  }

  const blockModes = new Set();
  for (let i = 0; i < blockCount; i += 1) {
    const blockFlags = infoBytes.readUInt16BE(infoCursor + 8);
    infoCursor += 10;
    const mode = blockFlags & 0x3f;
    if (![0, 1, 2, 3].includes(mode)) {
      throw new Error('Un bloque UnityFS usa una compresión no soportada: ' + mode);
    }
    blockModes.add(mode);
  }

  const hasLz4 = blockModes.has(2) || blockModes.has(3);
  const hasLzma = blockModes.has(1);
  if (hasLz4 && hasLzma) {
    throw new Error('El AssetBundle mezcla bloques LZMA y LZ4; se detuvo la integración para no cambiar su estructura.');
  }
  if (blockModes.size > 1 && !hasLz4) {
    throw new Error('El AssetBundle mezcla bloques con compresiones distintas; no se modificará automáticamente.');
  }

  const compressionArgs = hasLz4 ? ['-lz4'] : hasLzma ? ['-lzma'] : ['-none'];
  return { compressionArgs, headerFlags };
}
async function runUabea(args, cwd) {
  const executable = process.env.UABEA_CLI_PATH || '/opt/uabea/UABEAvalonia';
  const command = executable.toLowerCase().endsWith('.dll') ? 'dotnet' : executable;
  const commandArgs = command === 'dotnet' ? [executable, ...args] : args;
  try {
    const result = await execFileAsync(command, commandArgs, {
      cwd,
      timeout: 120000,
      maxBuffer: 24 * 1024 * 1024,
      windowsHide: true
    });
    return String(result.stdout || '') + '\n' + String(result.stderr || '');
  } catch (error) {
    const detail = String(error.stderr || error.stdout || error.message || 'Error desconocido').slice(-5000);
    throw new Error('UABEA no pudo completar el paso solicitado: ' + detail);
  }
}

async function runUabeaWithDirectoryRecovery(args, cwd) {
  const maxRetries = 12;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      return await runUabea(args, cwd);
    } catch (error) {
      const detail = String(error.message || '');
      const missingPath = detail.match(/Could not find a part of the path\s*['"]([^'"]+)['"]/i);
      if (!missingPath || attempt === maxRetries) throw error;

      const requestedPath = path.resolve(missingPath[1]);
      const relativePath = path.relative(path.resolve(cwd), requestedPath);
      if (!relativePath || relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
        throw new Error('UABEA solicitó una carpeta de salida fuera del directorio temporal; se bloqueó por seguridad.');
      }

      await fs.mkdir(path.dirname(requestedPath), { recursive: true });
    }
  }
  throw new Error('UABEA agotó los reintentos de creación de carpetas.');
}

async function collectDumpFiles(directory, prefix, output = []) {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      await collectDumpFiles(fullPath, prefix, output);
    } else if (entry.isFile() && entry.name.toLowerCase().startsWith(prefix.toLowerCase()) &&
      entry.name.toLowerCase().endsWith('.txt')) {
      output.push(fullPath);
    }
  }
  return output;
}

async function collectFilesRecursive(directory, output = []) {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) await collectFilesRecursive(fullPath, output);
    else if (entry.isFile()) output.push(fullPath);
  }
  return output;
}

async function engineIsReady() {
  const executable = process.env.UABEA_CLI_PATH || '/opt/uabea/UABEAvalonia';
  try {
    await fs.access(executable, constants.R_OK | constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

const ASSET_RIPPER_PORT = Number(process.env.ASSET_RIPPER_PORT || 8765);
const ASSET_RIPPER_URL = 'http://127.0.0.1:' + ASSET_RIPPER_PORT;
let assetRipperProcess = null;
let assetRipperBusy = false;

async function ensureAssetRipperReady() {
  const executable = process.env.ASSET_RIPPER_PATH || '/opt/assetripper/AssetRipper.GUI.Free';
  await fs.access(executable, constants.R_OK | constants.X_OK);

  try {
    const response = await fetch(ASSET_RIPPER_URL + '/', { signal: AbortSignal.timeout(2000) });
    if (response.ok) return;
  } catch {}

  if (!assetRipperProcess || assetRipperProcess.exitCode !== null) {
    assetRipperProcess = spawn(executable, ['--headless', '--port', String(ASSET_RIPPER_PORT)], {
      cwd: path.dirname(executable),
      env: { ...process.env, HOME: process.env.HOME || '/tmp' },
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true
    });
    let assetRipperOutput = '';
    const captureAssetRipperOutput = (chunk) => {
      assetRipperOutput = (assetRipperOutput + chunk.toString()).slice(-12000);
      for (const line of chunk.toString().split(/\\r?\\n/).filter(Boolean)) {
        console.log('[AssetRipper]', line.slice(0, 2000));
      }
    };
    assetRipperProcess.stdout?.on('data', captureAssetRipperOutput);
    assetRipperProcess.stderr?.on('data', captureAssetRipperOutput);
    assetRipperProcess.on('exit', (code, signal) => {
      console.error('[AssetRipper] process exited', { code, signal, output: assetRipperOutput.slice(-6000) });
      assetRipperProcess = null;
    });
    assetRipperProcess.on('error', (error) => {
      console.error('[AssetRipper] spawn error', error);
      assetRipperProcess = null;
    });
    assetRipperProcess.unref();
  }

  let lastError = 'AssetRipper no inició.';
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const response = await fetch(ASSET_RIPPER_URL + '/', { signal: AbortSignal.timeout(2000) });
      if (response.ok) return;
      lastError = 'AssetRipper respondió HTTP ' + response.status + '.';
    } catch (error) {
      const cause = error.cause?.code ? ' (' + error.cause.code + ')' : '';
      lastError = String(error.message || lastError) + cause;
    }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw new Error('AssetRipper no quedó listo: ' + lastError);
}

async function postAssetRipperForm(route, values, timeoutMs = 15 * 60 * 1000) {
  const response = await fetch(ASSET_RIPPER_URL + route, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(values),
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!response.ok) {
    const detail = (await response.text().catch(() => '')).slice(0, 2000);
    throw new Error('AssetRipper ' + route + ' respondió HTTP ' + response.status + (detail ? ': ' + detail : '.'));
  }
  return response;
}

async function exportPrimaryAssetsWithAssetRipper(inputPath, outputDir) {
  if (assetRipperBusy) throw new Error('AssetRipper ya está procesando otra extracción. Espera a que termine.');
  assetRipperBusy = true;
  try {
    await ensureAssetRipperReady();
    await fs.mkdir(outputDir, { recursive: true });
    await postAssetRipperForm('/Reset', {});
    await postAssetRipperForm('/LoadFile', { Path: inputPath }, 5 * 60 * 1000);
    await postAssetRipperForm('/Export/PrimaryContent', { Path: outputDir, CreateSubfolder: 'false' });
    return await collectFilesRecursive(outputDir);
  } finally {
    await postAssetRipperForm('/Reset', {}).catch(() => {});
    assetRipperBusy = false;
  }
}

async function findDumpByPathId(directory, pathId) {
  const matches = [];
  async function walk(folder) {
    const entries = await fs.readdir(folder, { withFileTypes: true });
    const suffix = '-' + pathId + '.txt';
    for (const entry of entries) {
      const fullPath = path.join(folder, entry.name);
      if (entry.isDirectory()) await walk(fullPath);
      else if (entry.isFile() && entry.name.toLowerCase().endsWith(suffix.toLowerCase())) matches.push(fullPath);
    }
  }
  await walk(directory);
  if (matches.length !== 1) {
    throw new Error(matches.length
      ? 'El PathID ' + pathId + ' aparece en más de un contenedor. Selecciona el dump del contenedor correcto.'
      : 'No se encontró el dump con PathID ' + pathId + ' dentro de las carpetas CAB de UABEA.');
  }
  return matches[0];
}

async function findExportedDump(directory, pathId) {
  return findDumpByPathId(directory, pathId);
}

async function findDumpForUpload(directory, submittedFile) {
  const expectedName = path.basename(submittedFile.filename || '').toLowerCase();
  const nameMatches = [];
  async function walk(folder) {
    const entries = await fs.readdir(folder, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(folder, entry.name);
      if (entry.isDirectory()) await walk(fullPath);
      else if (entry.isFile() && entry.name.toLowerCase() === expectedName) nameMatches.push(fullPath);
    }
  }
  await walk(directory);
  if (nameMatches.length === 1) return nameMatches[0];
  if (nameMatches.length > 1) {
    throw new Error('El nombre ' + submittedFile.filename + ' aparece en más de un contenedor. Renombra el TXT para distinguir cada dump exportada.');
  }
  return findDumpByPathId(directory, submittedFile.pathId);
}


function normalizeDumpForVerification(text) {
  return String(text)
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map(line => {
      const trimmed = line.replace(/^[ \t]+|[ \t]+$/g, '');
      // UABEA can print the same serialized IEEE-754 float32 with
      // different decimal precision. Compare the actual float32 value.
      const floatValue = trimmed.match(/(\bfloat\b[^=]*=\s*)([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)(.*)$/);
      if (!floatValue) return trimmed;
      const value = Math.fround(Number(floatValue[2]));
      const canonical = Object.is(value, -0) ? '-0' : String(value);
      return floatValue[1] + 'float32:' + canonical + floatValue[3];
    })
    .join('\n')
    .replace(/\n+$/, '');
}

function firstDumpDifference(expectedText, actualText) {
  const expected = normalizeDumpForVerification(expectedText).split('\n');
  const actual = normalizeDumpForVerification(actualText).split('\n');
  const total = Math.max(expected.length, actual.length);
  for (let index = 0; index < total; index += 1) {
    if (expected[index] !== actual[index]) {
      return {
        line: index + 1,
        submitted: expected[index] ?? '[fin del dump]',
        exported: actual[index] ?? '[fin del dump]'
      };
    }
  }
  return null;
}

function shortDumpLine(value) {
  return JSON.stringify(String(value).slice(0, 180));
}

function validateDump(file, expectedName, expectedMeshName) {
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(file.data);
  } catch {
    throw new Error(file.filename + ' no es un dump UTF-8 válido de UABEA.');
  }
  if (!text.includes('m_Name = "' + expectedName + '"') ||
      !text.includes('meshName = "' + expectedMeshName + '"') ||
      !text.includes('bone_Neck')) {
    throw new Error(file.filename + ' no coincide con el formato de referencia de ' + expectedName + ' o no contiene la modificación esperada.');
  }
  const pathId = dumpPathId(file.filename);
  if (!pathId) throw new Error('El nombre de ' + file.filename + ' debe conservar el PathID que exportó UABEA.');
  return { text, pathId };
}

router.get('/engine', async (_req, res) => {
  const uabeaReady = await engineIsReady();
  let assetRipperReady = false;
  try {
    await fs.access(process.env.ASSET_RIPPER_PATH || '/opt/assetripper/AssetRipper.GUI.Free', constants.R_OK | constants.X_OK);
    assetRipperReady = true;
  } catch {}
  const ready = uabeaReady && assetRipperReady;
  res.set('Cache-Control', 'no-store');
  res.json({
    status: ready ? 'ready' : 'missing',
    engine: 'UABEAvalonia CLI + AssetRipper',
    uabea: uabeaReady ? 'ready' : 'missing',
    assetRipper: assetRipperReady ? 'ready' : 'missing',
    workflow: 'UABEA dumps + raw bundle files + AssetRipper primary assets'
  });
});



router.post('/equalize-size', express.raw({ type: 'multipart/form-data', limit: MAX_MULTIPART_BODY_BYTES }), async (req, res) => {
  try {
    if (!Buffer.isBuffer(req.body)) return res.status(400).json({ error: 'upload_missing', message: 'Selecciona el archivo original y el modificado.' });
    const files = multipartFiles(req.body, req.headers['content-type']);
    assertMultipartFileSize(files);
    const original = files.get('original');
    const modified = files.get('modified');
    if (!original?.data.length || !modified?.data.length) return res.status(400).json({ error: 'upload_incomplete', message: 'Se necesitan los dos archivos: original y modificado.' });

    const targetSize = original.data.length;
    const sourceSize = modified.data.length;
    if (sourceSize === targetSize) {
      return res.json({ sameSize: true, message: 'Los archivos tienen el mismo tamaño. Son iguales en tamaño.', originalBytes: targetSize, modifiedBytes: sourceSize });
    }

    let result;
    let operation;
    if (sourceSize < targetSize) {
      result = Buffer.concat([modified.data, Buffer.alloc(targetSize - sourceSize, 0)]);
      operation = 'padding-00';
    } else {
      // El usuario solicita que el Igualador siempre entregue un archivo del tamaño del original.
      // En archivos mayores, conserva el prefijo y elimina el excedente final.
      result = Buffer.from(modified.data.subarray(0, targetSize));
      operation = 'trim-end';
      if (result.length >= 7 && result.subarray(0, 7).toString('ascii') === 'UnityFS') {
        const signatureEnd = result.indexOf(0);
        if (signatureEnd >= 0) {
          let offset = signatureEnd + 1 + 4;
          for (let i = 0; i < 2; i += 1) {
            const end = result.indexOf(0, offset);
            if (end < 0) break;
            offset = end + 1;
          }
          if (offset + 8 <= result.length) result.writeBigUInt64BE(BigInt(targetSize), offset);
        }
      }
    }

    const baseName = path.basename(modified.filename || 'archivo-modificado');
    const stem = baseName.replace(/\\.[^.]+$/, '') || 'archivo-modificado';
    res.set({
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(result.length),
      'Content-Disposition': 'attachment; filename="' + (stem + '-igualado' + path.extname(baseName)).replace(/["\\r\\n]/g, '_') + '"',
      'Cache-Control': 'no-store',
      'X-Original-Size': String(targetSize),
      'X-Result-Size': String(result.length),
      'X-Size-Verified': 'true',
      'X-Equalizer-Operation': operation
    });
    return res.send(result);
  } catch (error) {
    return res.status(422).json({ error: 'equalize_failed', message: String(error.message || 'No se pudo igualar el tamaño.').slice(0, 3000) });
  }
});

router.get('/extract-dumps/:token/:index', async (req, res) => {
  try {
    const session = dumpDownloadSessions.get(req.params.token);
    const index = Number(req.params.index);
    if (!session || session.expiresAt <= Date.now()) {
      if (session) {
        dumpDownloadSessions.delete(req.params.token);
        await fs.rm(session.tempDir, { recursive: true, force: true }).catch(() => {});
      }
      return res.status(404).json({ error: 'dump_download_expired', message: 'La sesión de extracción expiró. Vuelve a extraer el archivo para descargar sus dumps.' });
    }
    if (!Number.isInteger(index) || index < 0 || index >= session.files.length) {
      return res.status(404).json({ error: 'dump_not_found', message: 'No se encontró esa dump.' });
    }
    const item = session.files[index];
    const data = await fs.readFile(item.path);
    res.set({
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Length': String(data.length),
      'Content-Disposition': 'attachment; filename="' + item.filename.replace(/["\r\n]/g, '_') + '"',
      'Cache-Control': 'no-store'
    });
    return res.send(data);
  } catch (error) {
    return res.status(500).json({ error: 'dump_download_failed', message: String(error.message || 'No se pudo descargar la dump.').slice(0, 1000) });
  }
});

router.post(
  '/extract-dumps',
  express.raw({ type: 'multipart/form-data', limit: MAX_MULTIPART_BODY_BYTES }),
  async (req, res) => {
    let tempDir;
    try {
      if (!Buffer.isBuffer(req.body)) {
        return res.status(400).json({ error: 'upload_missing', message: 'Selecciona un AssetBundle original.' });
      }
      const files = multipartFiles(req.body, req.headers['content-type']);
      assertMultipartFileSize(files);
      const bundle = files.get('bundle');
      if (!bundle || bundle.data.length === 0) {
        return res.status(400).json({ error: 'upload_incomplete', message: 'Selecciona el AssetBundle original.' });
      }
      if (!(await engineIsReady())) {
        return res.status(503).json({ error: 'uabea_engine_missing', message: 'El motor UABEA todavía no está instalado en el servidor.' });
      }

      const originalFileName = path.basename(bundle.filename || 'assetbundle.bundle');
      const originalBaseName = path.parse(originalFileName).name || 'assetbundle';
      tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lbm-dumps-'));

      // Detecta si la entrada es un AssetBundle o un archivo SerializedFile (.assets/CAB).
      // Los SerializedFile se abren directamente; no deben pasar por AssetBundleHeader.Read().
      const bundleSignature = bundle.data.subarray(0, 7).toString('ascii');
      const isAssetBundle = ['UnityFS', 'UnityRaw', 'UnityWeb'].includes(bundleSignature);
      const dumpWorkDir = path.join(tempDir, 'dump-work');
      const bundleExportDir = path.join(tempDir, 'bundle-export');
      await fs.mkdir(dumpWorkDir);
      await fs.mkdir(bundleExportDir);
      const bundleForExport = path.join(bundleExportDir, originalFileName);
      await fs.writeFile(bundleForExport, bundle.data);
      const extractionWarnings = [];
      let dumpFiles = [];
      let exportedFiles = [];

      if (isAssetBundle) {
        // Extrae los SerializedFile/CAB que contiene el AssetBundle.
        try {
          await runUabeaWithDirectoryRecovery(['batchexportbundle', './bundle-export', '-md'], tempDir);
          exportedFiles = (await collectFilesRecursive(bundleExportDir))
            .filter(file => path.resolve(file) !== path.resolve(bundleForExport));
        } catch (error) {
          extractionWarnings.push('UABEA exportación del Bundle: ' + String(error.message || error).slice(0, 1200));
          console.warn('[Unity bundle export] UABEA export skipped:', String(error.message || error).slice(0, 1200));
        }
      } else {
        // Entrada directa .assets/CAB: UABEA debe cargarla como SerializedFile, no como Bundle.
        exportedFiles = [bundleForExport];
      }

      // UABEA genera <archivo-CAB>-<nombre-del-objeto>-<PathID>.txt en la misma carpeta
      // del SerializedFile. Recogemos esos archivos por prefijo, sin exigir carpetas CAB.
      for (let index = 0; index < exportedFiles.length; index += 1) {
        const serializedFile = exportedFiles[index];
        const serializedName = path.basename(serializedFile);
        const serializedDumpDir = path.join(dumpWorkDir, 'serialized-' + index);
        await fs.mkdir(serializedDumpDir, { recursive: true });
        const localSerializedFile = path.join(serializedDumpDir, serializedName);
        if (path.resolve(serializedFile) !== path.resolve(localSerializedFile)) {
          await fs.copyFile(serializedFile, localSerializedFile);
        }
        try {
          await runUabeaWithDirectoryRecovery(
            ['exportassetdumps', './' + serializedName, '-all'],
            serializedDumpDir
          );
          const namedDumps = await collectDumpFiles(serializedDumpDir, '');
          dumpFiles.push(...namedDumps);
        } catch (error) {
          extractionWarnings.push('UABEA no pudo extraer objetos de ' + serializedName + ': ' + String(error.message || error).slice(0, 1000));
          console.warn('[Unity serialized dumps] skipped', serializedName, String(error.message || error).slice(0, 1000));
        }
      }

      // Build the same object inventory shown by UABEA's Assets Info window.
      // Each serialized CAB file is inspected with AssetsTools.NET through UABEA.
      const assetIndex = [];
      const uabeaExecutable = process.env.UABEA_CLI_PATH || '/opt/uabea/UABEAvalonia';
      for (const serializedFile of exportedFiles) {
        const indexFile = path.join(tempDir, 'asset-index-' + assetIndex.length + '.json');
        try {
          await execFileAsync(uabeaExecutable, ['assetindex', serializedFile, indexFile], {
            cwd: path.dirname(serializedFile), timeout: 180000, maxBuffer: 4 * 1024 * 1024, windowsHide: true
          });
          // Los PathID de Unity son enteros de 64 bits. JSON.parse los redondea a
          // doble precisión, así que se leen como texto para conservarlos exactos.
          const rawIndex = await fs.readFile(indexFile, 'utf8');
          const indexed = JSON.parse(rawIndex.replace(/("pathId"\s*:\s*)(-?\d+)/gi, '$1"$2"'));
          for (const item of indexed) {
            assetIndex.push({ ...item, sourceFile: path.basename(serializedFile) });
          }
        } catch (error) {
          console.warn('[Unity asset index] skipped', path.basename(serializedFile), String(error.message || error).slice(0, 500));
        } finally {
          await fs.rm(indexFile, { force: true }).catch(() => {});
        }
      }

      // Convert Unity assets to usable formats (PNG, GLB, WAV, text, etc.)
      // with the official AssetRipper primary-content exporter.
      const primaryOutputDir = path.join(tempDir, 'primary-assets');
      let primaryFiles = [];
      try {
        primaryFiles = await exportPrimaryAssetsWithAssetRipper(bundleForExport, primaryOutputDir);
      } catch (error) {
        extractionWarnings.push('AssetRipper: ' + String(error.message || error).slice(0, 1200));
        console.warn('[AssetRipper] primary export skipped:', String(error.message || error).slice(0, 1200));
      }

      // Normaliza los nombres antes de crear el ZIP y la lista de descargas.
      // Los TXT dentro del ZIP y los botones individuales usan el mismo nombre.
      for (let index = 0; index < dumpFiles.length; index += 1) {
        const currentPath = dumpFiles[index];
        const normalizedName = normalizeDumpFilename(path.basename(currentPath));
        if (normalizedName !== path.basename(currentPath)) {
          const normalizedPath = path.join(path.dirname(currentPath), normalizedName);
          await fs.rename(currentPath, normalizedPath);
          dumpFiles[index] = normalizedPath;
        }
      }

      if (dumpFiles.length === 0 && exportedFiles.length === 0 && primaryFiles.length === 0) {
        return res.status(422).json({
          error: 'no_assets_found',
          message: 'No se pudieron recuperar recursos de este archivo. ' + extractionWarnings.join(' | ').slice(0, 2500)
        });
      }

      // Keep the original bundle name, container paths, dump names and PathIDs.
      const zipRoot = path.join(tempDir, originalBaseName);
      const dumpOutputDir = path.join(zipRoot, 'Dumps-TXT');
      const rawOutputDir = path.join(zipRoot, 'Bundle-Files');
      const primaryOutput = path.join(zipRoot, 'Primary-Assets');
      for (const file of dumpFiles) {
        const relative = path.relative(dumpWorkDir, file);
        const target = path.join(dumpOutputDir, relative);
        await fs.mkdir(path.dirname(target), { recursive: true });
        await fs.copyFile(file, target);
      }
      for (const file of exportedFiles) {
        const relative = path.relative(bundleExportDir, file);
        const target = path.join(rawOutputDir, relative);
        await fs.mkdir(path.dirname(target), { recursive: true });
        await fs.copyFile(file, target);
      }
      for (const file of primaryFiles) {
        const relative = path.relative(primaryOutputDir, file);
        const target = path.join(primaryOutput, relative);
        await fs.mkdir(path.dirname(target), { recursive: true });
        await fs.copyFile(file, target);
      }

      const zipPath = path.join(tempDir, 'dumps-unity.zip');
      await execFileAsync('zip', ['-q', '-r', zipPath, originalBaseName], {
        cwd: tempDir, timeout: 900000, maxBuffer: 8 * 1024 * 1024, windowsHide: true
      });
      const archive = await fs.readFile(zipPath);
      const dumpIndex = await Promise.all(dumpFiles.map(async (file) => {
        const relative = path.relative(dumpWorkDir, file).replace(/\\\\/g, '/');
        const filename = path.basename(file);
        const pathId = dumpPathId(filename);
        const name = filename.replace(/-(-?\d+)(?:\(\d+\))?\.txt$/i, '').replace(/\\.txt$/i, '');
        const stat = await fs.stat(file);
        return { name, filename, container: path.dirname(relative) === '.' ? '' : path.dirname(relative), pathId, size: stat.size, type: 'Dump TXT' };
      }));
      const dumpIndexHeader = Buffer.from(JSON.stringify(dumpIndex), 'utf8').toString('base64');
      // Keep the extracted dump files available briefly so the browser can download
      // each TXT separately, preserving the exact filename exported by UABEA.
      for (const [oldToken, session] of dumpDownloadSessions) {
        if (session.expiresAt <= Date.now()) {
          dumpDownloadSessions.delete(oldToken);
          await fs.rm(session.tempDir, { recursive: true, force: true }).catch(() => {});
        }
      }
      const downloadToken = randomUUID();
      dumpDownloadSessions.set(downloadToken, {
        tempDir,
        files: dumpFiles.map(file => ({ path: file, filename: path.basename(file) })),
        expiresAt: Date.now() + DUMP_DOWNLOAD_TTL_MS
      });
      const cleanupTimer = setTimeout(() => {
        const session = dumpDownloadSessions.get(downloadToken);
        if (session) {
          dumpDownloadSessions.delete(downloadToken);
          fs.rm(session.tempDir, { recursive: true, force: true }).catch(() => {});
        }
      }, DUMP_DOWNLOAD_TTL_MS);
      cleanupTimer.unref?.();
      res.set({
        'Content-Type': 'application/zip',
        'Content-Length': String(archive.length),
        'Content-Disposition': 'attachment; filename="' + (originalBaseName + '-exportacion-completa.zip').replace(/["\r\n]/g, '_') + '"',
        'Cache-Control': 'no-store',
        'X-Dump-Count': String(dumpFiles.length),
        'X-Bundle-File-Count': String(exportedFiles.length),
        'X-Primary-Asset-Count': String(primaryFiles.length),
        'X-Total-Extracted': String(dumpFiles.length + exportedFiles.length + primaryFiles.length),
        'X-Dump-Index': dumpIndexHeader,
        'X-Dump-Download-Token': downloadToken,
        'X-Asset-Index': Buffer.from(JSON.stringify(assetIndex), 'utf8').toString('base64'),
        'X-Extraction-Warnings': Buffer.from(JSON.stringify(extractionWarnings), 'utf8').toString('base64')
      });
      return res.send(archive);
    } catch (error) {
      return res.status(422).json({
        error: 'dump_extraction_failed',
        message: String(error.message || 'No se pudieron extraer los recursos.').slice(0, 5000)
      });
    } finally {
      if (tempDir && ![...dumpDownloadSessions.values()].some(session => session.tempDir === tempDir)) {
        await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
      }
    }
  }
);

router.post(
  '/compare-bundles',
  express.raw({ type: 'multipart/form-data', limit: MAX_MULTIPART_BODY_BYTES }),
  async (req, res) => {
    let tempDir;
    try {
      if (!Buffer.isBuffer(req.body)) {
        return res.status(400).json({ error: 'upload_missing', message: 'Selecciona el archivo original y el archivo modificado.' });
      }
      const files = multipartFiles(req.body, req.headers['content-type']);
      assertMultipartFileSize(files);
      const original = files.get('original');
      const modified = files.get('modified');
      if (!original?.data?.length || !modified?.data?.length) {
        return res.status(400).json({ error: 'upload_incomplete', message: 'Debes seleccionar los dos archivos para comparar.' });
      }
      if (!(await engineIsReady())) {
        return res.status(503).json({ error: 'uabea_engine_missing', message: 'El motor UABEA todavía no está instalado en el servidor.' });
      }

      tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lbm-compare-'));
      const extractInventory = async (upload, label) => {
        const root = path.join(tempDir, label);
        const inputDir = path.join(root, 'input');
        const exportDir = path.join(root, 'bundle-export');
        const dumpDir = path.join(root, 'dumps');
        await fs.mkdir(inputDir, { recursive: true });
        await fs.mkdir(exportDir, { recursive: true });
        await fs.mkdir(dumpDir, { recursive: true });
        const filename = path.basename(upload.filename || (label + '.bundle'));
        const inputPath = path.join(inputDir, filename);
        await fs.writeFile(inputPath, upload.data);
        const signature = upload.data.subarray(0, 7).toString('ascii');
        const isBundle = ['UnityFS', 'UnityRaw', 'UnityWeb'].includes(signature);
        let serializedFiles = [];
        if (isBundle) {
          await fs.copyFile(inputPath, path.join(exportDir, filename));
          await runUabeaWithDirectoryRecovery(['batchexportbundle', './bundle-export', '-md'], root);
          serializedFiles = await collectFilesRecursive(exportDir);
          serializedFiles = serializedFiles.filter(file => path.resolve(file) !== path.resolve(exportDir, filename));
        } else {
          serializedFiles = [inputPath];
        }
        if (!serializedFiles.length) {
          throw new Error('UABEA no encontró archivos SerializedFile dentro de ' + filename + '.');
        }
        const dumps = [];
        for (let index = 0; index < serializedFiles.length; index += 1) {
          const serialized = serializedFiles[index];
          const work = path.join(dumpDir, 'serialized-' + index);
          await fs.mkdir(work, { recursive: true });
          const localName = path.basename(serialized);
          await fs.copyFile(serialized, path.join(work, localName));
          await runUabeaWithDirectoryRecovery(['exportassetdumps', './' + localName, '-all'], work);
          const exported = await collectDumpFiles(work, '');
          for (const file of exported) {
            const filename = normalizeDumpFilename(path.basename(file));
            const key = filename.toLowerCase();
            if (dumps.some(item => item.key === key)) {
              throw new Error('UABEA produjo nombres de dump duplicados (' + filename + '). No se puede comparar sin confundir objetos.');
            }
            dumps.push({ key, filename, path: file, text: await fs.readFile(file, 'utf8') });
          }
        }
        return dumps;
      };

      const [originalDumps, modifiedDumps] = await Promise.all([
        extractInventory(original, 'original'),
        extractInventory(modified, 'modified')
      ]);
      if (!originalDumps.length || !modifiedDumps.length) {
        throw new Error('No se encontraron dumps TXT en uno de los archivos. No se puede hacer una comparación fiable.');
      }
      const originalMap = new Map(originalDumps.map(item => [item.key, item]));
      const modifiedMap = new Map(modifiedDumps.map(item => [item.key, item]));
      const changed = [];
      const added = [];
      const removed = [];
      for (const item of modifiedDumps) {
        const previous = originalMap.get(item.key);
        if (!previous) added.push(item.filename);
        else if (firstDumpDifference(previous.text, item.text)) changed.push(item);
      }
      for (const item of originalDumps) {
        if (!modifiedMap.has(item.key)) removed.push(item.filename);
      }

      if (!changed.length) {
        return res.json({
          changedCount: 0,
          addedCount: added.length,
          removedCount: removed.length,
          changedFiles: [],
          addedFiles: added,
          removedFiles: removed,
          message: 'No se detectaron dumps modificadas. Los objetos comparados son iguales.'
        });
      }

      const zipRoot = path.join(tempDir, 'Dumps-Modificadas');
      await fs.mkdir(zipRoot, { recursive: true });
      for (const item of changed) {
        await fs.copyFile(item.path, path.join(zipRoot, item.filename));
      }
      const zipPath = path.join(tempDir, 'Dumps-Modificadas.zip');
      await execFileAsync('zip', ['-q', '-r', zipPath, 'Dumps-Modificadas'], {
        cwd: tempDir, timeout: 900000, maxBuffer: 8 * 1024 * 1024, windowsHide: true
      });
      const archive = await fs.readFile(zipPath);
      return res.set({
        'Content-Type': 'application/zip',
        'Content-Length': String(archive.length),
        'Content-Disposition': 'attachment; filename="Dumps-Modificadas.zip"',
        'Cache-Control': 'no-store',
        'X-Changed-Count': String(changed.length),
        'X-Added-Count': String(added.length),
        'X-Removed-Count': String(removed.length),
        'X-Changed-Files': Buffer.from(JSON.stringify(changed.map(item => item.filename)), 'utf8').toString('base64'),
        'X-Added-Files': Buffer.from(JSON.stringify(added), 'utf8').toString('base64'),
        'X-Removed-Files': Buffer.from(JSON.stringify(removed), 'utf8').toString('base64')
      }).send(archive);
    } catch (error) {
      return res.status(422).json({
        error: 'bundle_comparison_failed',
        message: String(error.message || 'No se pudieron comparar los archivos.').slice(0, 5000)
      });
    } finally {
      if (tempDir) await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
    }
  }
);

router.post(
  '/import-dumps',
  express.raw({ type: 'multipart/form-data', limit: MAX_MULTIPART_BODY_BYTES }),
  async (req, res) => {
    let tempDir;
    try {
      if (!Buffer.isBuffer(req.body)) return res.status(400).json({ error: 'upload_missing', message: 'Selecciona el AssetBundle y al menos un dump TXT modificado.' });
      const files = multipartFiles(req.body, req.headers['content-type']);
      assertMultipartFileSize(files);
      const bundle = files.get('bundle');
      const dumps = [...files.entries()].filter(([key]) => /^dump\d+$/.test(key)).map(([, file]) => file);
      if (!bundle?.data.length || !dumps.length) return res.status(400).json({ error: 'upload_incomplete', message: 'Se necesita el AssetBundle y al menos un dump TXT.' });
      if (!(await engineIsReady())) return res.status(503).json({ error: 'uabea_engine_missing', message: 'El motor UABEA no está instalado en el servidor.' });

      const parsed = dumps.map(file => {
        const pathId = dumpPathId(file.filename);
        if (!pathId) throw new Error('El archivo ' + file.filename + ' no conserva el PathID en su nombre (ejemplo: objeto-123.txt).');
        try { new TextDecoder('utf-8', { fatal: true }).decode(file.data); }
        catch { throw new Error(file.filename + ' no es un dump TXT UTF-8 válido de UABEA.'); }
        return { ...file, pathId };
      });
      const dumpNames = parsed.map(file => path.basename(file.filename).toLowerCase());
      if (new Set(dumpNames).size !== dumpNames.length) {
        return res.status(400).json({ error: 'duplicate_dump_name', message: 'Hay dos archivos TXT con el mismo nombre. Cambia el nombre de uno para distinguirlos.' });
      }

      const isUnityFs = bundle.data.subarray(0, 7).toString('ascii') === 'UnityFS';
      const bundleFormat = isUnityFs ? unityFsCompression(bundle.data) : { compressionArgs: [], headerFlags: null };
      tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lbm-import-'));
      const bundlePath = path.join(tempDir, 'source.bundle');
      await fs.writeFile(bundlePath, bundle.data);
      await runUabeaWithDirectoryRecovery(['exportdumps', './source.bundle', '-all'], tempDir);
      for (const dump of parsed) {
        const target = await findDumpForUpload(tempDir, dump);
        await fs.writeFile(target, dump.data);
      }

      const importArgs = ['importdumps', './source.bundle', ...bundleFormat.compressionArgs];
      if (isUnityFs) importArgs.push('-target-size=' + bundle.data.length, '-original-flags=' + bundleFormat.headerFlags);
      await runUabea(importArgs, tempDir);
      const result = await fs.readFile(bundlePath);
      if (result.length !== bundle.data.length) return res.status(422).json({ error: 'size_mismatch', message: 'El tamaño final no coincide con el original. Se bloqueó la descarga.', originalBytes: bundle.data.length, resultBytes: result.length });
      if (result.equals(bundle.data)) return res.status(422).json({ error: 'no_binary_change', message: 'El resultado es idéntico al original; no se descargará un archivo sin cambios.' });

      const verifyDir = path.join(tempDir, 'verify');
      await fs.mkdir(verifyDir);
      await fs.writeFile(path.join(verifyDir, 'verify.bundle'), result);
      await runUabeaWithDirectoryRecovery(['exportdumps', './verify.bundle', '-all'], verifyDir);
      for (const dump of parsed) {
        const verifiedPath = await findDumpForUpload(verifyDir, dump);
        const verifiedText = await fs.readFile(verifiedPath, 'utf8');
        const submittedText = new TextDecoder('utf-8', { fatal: true }).decode(dump.data);
        const difference = firstDumpDifference(submittedText, verifiedText);
        if (difference) {
          return res.status(422).json({
            error: 'verification_failed',
            message: 'El dump con PathID ' + dump.pathId + ' presenta una diferencia real después de volver a exportarlo. Primera diferencia en la línea ' + difference.line + '. Enviado: ' + shortDumpLine(difference.submitted) + '. Reexportado: ' + shortDumpLine(difference.exported) + '. La descarga se bloqueó para proteger el archivo.'
          });
        }
      }

      const originalName = path.basename(bundle.filename || 'assetbundle.bundle');
      const extension = path.extname(originalName) || '.bundle';
      const stem = path.basename(originalName, extension);
      const downloadName = stem + '-modificado' + extension;
      res.set({ 'Content-Type': 'application/octet-stream', 'Content-Length': String(result.length), 'Content-Disposition': 'attachment; filename="' + downloadName.replace(/["\\r\\n]/g, '_') + '"', 'Cache-Control': 'no-store', 'X-Original-Size': String(bundle.data.length), 'X-Result-Size': String(result.length), 'X-Imported-Dumps': String(parsed.length) });
      return res.send(result);
    } catch (error) {
      return res.status(422).json({ error: 'dump_import_failed', message: String(error.message || 'No se pudieron importar los dumps.').slice(0, 5000) });
    } finally {
      if (tempDir) await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
    }
  }
);

router.post(
  '/patch-mesh-bundle',
  express.raw({ type: 'multipart/form-data', limit: MAX_MULTIPART_BODY_BYTES }),
  async (req, res) => {
    let tempDir;
    try {
      if (!Buffer.isBuffer(req.body)) {
        return res.status(400).json({ error: 'upload_missing', message: 'Selecciona el AssetBundle original y los dos dumps modificados.' });
      }
      const files = multipartFiles(req.body, req.headers['content-type']);
      assertMultipartFileSize(files);
      const bundle = files.get('bundle');
      const female = files.get('femaleDump');
      const male = files.get('maleDump');
      if (!bundle || !female || !male) {
        return res.status(400).json({ error: 'upload_incomplete', message: 'Se necesitan los tres archivos: AssetBundle original, Mesh Female y Mesh Male.' });
      }
      const total = bundle.data.length + female.data.length + male.data.length;
      if (total > MAX_UPLOAD_BYTES) {
        return res.status(413).json({ error: 'upload_too_large', message: 'El conjunto supera el límite de 800 MB de este servidor.' });
      }
      if (!(await engineIsReady())) {
        return res.status(503).json({ error: 'uabea_engine_missing', message: 'El motor UABEA todavía no está instalado en el servidor.' });
      }

      const femaleMeta = validateDump(female, 'BaseBoneFemale_Mesh', 'BaseBoneFemale');
      const maleMeta = validateDump(male, 'BaseBoneMale_Mesh', 'BaseBoneMale');
      if (femaleMeta.pathId === maleMeta.pathId) {
        return res.status(400).json({ error: 'duplicate_path_id', message: 'Los dos dumps no pueden tener el mismo PathID.' });
      }
      const bundleFormat = unityFsCompression(bundle.data);
      tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lbm-unity-'));
      const bundlePath = path.join(tempDir, 'source.bundle');
      await fs.writeFile(bundlePath, bundle.data);

      await runUabea(
        ['exportdumps', './source.bundle', '-BaseBoneFemale_Mesh', '-BaseBoneMale_Mesh'],
        tempDir
      );

      const femaleExport = await findExportedDump(tempDir, femaleMeta.pathId);
      const maleExport = await findExportedDump(tempDir, maleMeta.pathId);
      await fs.writeFile(femaleExport, female.data);
      await fs.writeFile(maleExport, male.data);

      await runUabea(['importdumps', './source.bundle', ...bundleFormat.compressionArgs, '-target-size=' + bundle.data.length, '-original-flags=' + bundleFormat.headerFlags], tempDir);
      const result = await fs.readFile(bundlePath);
      if (result.length !== bundle.data.length) {
        return res.status(422).json({
          error: 'size_mismatch',
          message: 'UABEA integró los cambios, pero el AssetBundle resultante no conserva el tamaño exacto. La descarga se bloqueó para proteger el archivo.',
          originalBytes: bundle.data.length,
          resultBytes: result.length
        });
      }
      if (result.equals(bundle.data)) {
        return res.status(422).json({
          error: 'no_binary_change',
          message: 'El resultado es idéntico al original. No se entregará un archivo sin cambios.'
        });
      }

      const verifyDir = path.join(tempDir, 'verify');
      await fs.mkdir(verifyDir);
      await fs.writeFile(path.join(verifyDir, 'verify.bundle'), result);
      await runUabea(
        ['exportdumps', './verify.bundle', '-BaseBoneFemale_Mesh', '-BaseBoneMale_Mesh'],
        verifyDir
      );
      const verifiedFemale = await fs.readFile(await findVerifyDump(verifyDir, femaleMeta.pathId), 'utf8');
      const verifiedMale = await fs.readFile(await findVerifyDump(verifyDir, maleMeta.pathId), 'utf8');
      if (!verifiedFemale.includes('m_Name = "BaseBoneFemale_Mesh"') ||
          !verifiedFemale.includes('meshName = "BaseBoneFemale"') ||
          !verifiedFemale.includes('bone_Neck') ||
          !verifiedMale.includes('m_Name = "BaseBoneMale_Mesh"') ||
          !verifiedMale.includes('meshName = "BaseBoneMale"') ||
          !verifiedMale.includes('bone_Neck')) {
        return res.status(422).json({
          error: 'verification_failed',
          message: 'El AssetBundle no superó la verificación de los dos Mesh después de volver a exportarlos. La descarga se bloqueó.'
        });
      }

      const baseName = path.basename(bundle.filename || 'assetindexer.bundle');
      const stem = baseName.replace(/\.[^.]+$/, '') || 'assetindexer';
      const downloadName = stem + '-modificado.bundle';
      res.set({
        'Content-Type': 'application/octet-stream',
        'Content-Length': String(result.length),
        'Content-Disposition': 'attachment; filename="' + downloadName.replace(/["\r\n]/g, '_') + '"',
        'Cache-Control': 'no-store',
        'X-Original-Size': String(bundle.data.length),
        'X-Result-Size': String(result.length)
      });
      return res.send(result);
    } catch (error) {
      const status = /límite|too large/i.test(String(error.message)) ? 413 : 422;
      return res.status(status).json({
        error: 'unity_patch_failed',
        message: String(error.message || 'No se pudo integrar el AssetBundle.').slice(0, 5500)
      });
    } finally {
      if (tempDir) await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
    }
  }
);

async function findVerifyDump(directory, pathId) {
  return findDumpByPathId(directory, pathId);
}

export function createUnityRouter() {
  return router;
}
