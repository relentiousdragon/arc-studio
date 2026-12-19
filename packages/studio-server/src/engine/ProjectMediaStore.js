import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { PROJECT_MEDIA_MAX_FILE_BYTES } from './ProjectMediaConstants.js';
import { validateArcAttachmentBytes } from '../storage/ArcArchive.js';
export { PROJECT_MEDIA_MAX_FILE_BYTES } from './ProjectMediaConstants.js';

const MAX_FILE_BYTES = PROJECT_MEDIA_MAX_FILE_BYTES;
const MAX_ASSETS = 2000;
//
function cleanFilename(value) {
  const name = path.basename(String(value || 'file')).replace(/[\u0000-\u001f\u007f]/g, '').replace(/[\\/:]/g, '_').trim().slice(0, 120);
  if (!name || name === '.' || name === '..') throw new TypeError('This filename is not allowed.');
  return name;
}

function sniffContentType(bytes, declaredType) {
  const declared = String(declaredType || '').toLowerCase();
  if (declared !== 'application/octet-stream') return declared;
  const ascii = (offset, length) => bytes.subarray(offset, offset + length).toString('ascii');
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (['GIF87a', 'GIF89a'].includes(ascii(0, 6))) return 'image/gif';
  if (bytes.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') return 'image/webp';
  if (bytes.length >= 12 && ascii(4, 4) === 'ftyp' && /^(?:avif|avis)$/.test(ascii(8, 4))) return 'image/avif';
  if (bytes.length >= 12 && ascii(4, 4) === 'ftyp') return ascii(8, 4) === 'qt  ' ? 'video/quicktime' : 'video/mp4';
  if (bytes.length >= 4 && bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) return 'video/webm';
  if (bytes.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WAVE') return 'audio/wav';
  if (bytes.length >= 4 && ascii(0, 4) === 'fLaC') return 'audio/flac';
  if ((bytes.length >= 3 && ascii(0, 3) === 'ID3') || (bytes.length >= 2 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)) return 'audio/mpeg';
  if (bytes.length >= 4 && ascii(0, 4) === 'OggS') return 'audio/ogg';
  if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) return 'application/zip';
  if (bytes.length >= 5 && ascii(0, 5) === '%PDF-') return 'application/pdf';
  return declared;
}

function contentBytes(asset) {
  if (asset?.bytes instanceof Uint8Array) {
    const bytes = Buffer.from(asset.bytes);
    if (!bytes.length || bytes.length > MAX_FILE_BYTES) throw new RangeError('Each project asset must be 20 MiB or smaller.');
    return { bytes, contentType: validateArcAttachmentBytes(sniffContentType(bytes, asset.contentType), bytes) };
  }
  const match = /^data:([a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*);base64,([A-Za-z0-9+/]*={0,2})$/i.exec(String(asset?.data || ''));
  if (!match) throw new TypeError('This file has an invalid media type.');
  const bytes = Buffer.from(match[2], 'base64');
  if (!bytes.length || bytes.length > MAX_FILE_BYTES) throw new RangeError('Each project asset must be smaller than 20 MiB.');
  if (Math.ceil(match[2].length / 4) * 3 - (match[2].endsWith('==') ? 2 : match[2].endsWith('=') ? 1 : 0) !== bytes.length) throw new TypeError('This file has invalid base64 data.');
  return { bytes, contentType: validateArcAttachmentBytes(sniffContentType(bytes, match[1]), bytes) };
}

export class ProjectMediaStore {
  constructor(projectDir) {
    this.filePath = path.join(projectDir, 'media-assets.json');
    this.mediaDirectory = path.join(projectDir, 'media');
  }

  list() {
    try {
      const value = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
      if (!Array.isArray(value) || value.length > MAX_ASSETS) throw new Error('The project media library is invalid.');
      let migrated = false;
      const metadata = [];
      for (const asset of value) {
        if (typeof asset.id !== 'string' || !/^media_[0-9a-f-]{36}$/i.test(asset.id)) throw new Error('The project media library metadata is invalid.');
        const legacyData = typeof asset.data === 'string';
        const { bytes, contentType } = legacyData
          ? contentBytes(asset)
          : { bytes: fs.readFileSync(path.join(this.mediaDirectory, `${asset.id}.bin`)), contentType: String(asset.contentType || '').toLowerCase() };
        validateArcAttachmentBytes(contentType, bytes);
        const normalizedGenericType = asset.contentType === 'application/octet-stream' && contentType !== 'application/octet-stream';
        if (cleanFilename(asset.filename) !== asset.filename || Number(asset.size) !== bytes.length || asset.contentType !== contentType && !normalizedGenericType) throw new Error('The project media library metadata is invalid.');
        if (typeof asset.id !== 'string' || !/^media_[0-9a-f-]{36}$/i.test(asset.id)
          || crypto.createHash('sha256').update(bytes).digest('hex') !== asset.sha256) throw new Error('The project media library failed its integrity check.');
        if (legacyData) {
          fs.mkdirSync(this.mediaDirectory, { recursive: true, mode: 0o700 });
          fs.writeFileSync(path.join(this.mediaDirectory, `${asset.id}.bin`), bytes, { flag: 'wx', mode: 0o600 });
          migrated = true;
        }
        if (asset.preview) {
          const thumbnail = contentBytes({ filename: 'preview.webp', data: asset.preview });
          if (!/^image\/(?:jpeg|png|webp)$/.test(thumbnail.contentType) || thumbnail.bytes.length > 256 * 1024) throw new Error('The project media thumbnail is invalid.');
        }
        const { data, ...safeMetadata } = asset;
        if (normalizedGenericType) { safeMetadata.contentType = contentType; migrated = true; }
        metadata.push(safeMetadata);
      }
      if (migrated) this.persist(metadata);
      return metadata;
    } catch (error) {
      if (error.code === 'ENOENT') return [];
      throw new Error('The project media library could not be read.');
    }
  }

  async listAsync() {
    let value;
    try {
      value = JSON.parse(await fs.promises.readFile(this.filePath, 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') return [];
      throw new Error('The project media library could not be read.');
    }
    try {
      if (!Array.isArray(value) || value.length > MAX_ASSETS) throw new Error('The project media library is invalid.');
      let migrated = false;
      const metadata = [];
      for (const asset of value) {
        if (typeof asset.id !== 'string' || !/^media_[0-9a-f-]{36}$/i.test(asset.id)) throw new Error('The project media library metadata is invalid.');
        const legacyData = typeof asset.data === 'string';
        let bytes;
        let contentType;
        if (legacyData) ({ bytes, contentType } = contentBytes(asset));
        else {
          const blobPath = path.join(this.mediaDirectory, `${asset.id}.bin`);
          const stat = await fs.promises.stat(blobPath);
          if (!stat.isFile() || stat.size > MAX_FILE_BYTES || stat.size !== Number(asset.size)) throw new Error('The project media library metadata is invalid.');
          bytes = await fs.promises.readFile(blobPath);
          contentType = String(asset.contentType || '').toLowerCase();
        }
        validateArcAttachmentBytes(contentType, bytes);
        const normalizedGenericType = asset.contentType === 'application/octet-stream' && contentType !== 'application/octet-stream';
        if (cleanFilename(asset.filename) !== asset.filename || Number(asset.size) !== bytes.length || asset.contentType !== contentType && !normalizedGenericType) throw new Error('The project media library metadata is invalid.');
        if (crypto.createHash('sha256').update(bytes).digest('hex') !== asset.sha256) throw new Error('The project media library failed its integrity check.');
        if (legacyData) {
          fs.mkdirSync(this.mediaDirectory, { recursive: true, mode: 0o700 });
          fs.writeFileSync(path.join(this.mediaDirectory, `${asset.id}.bin`), bytes, { flag: 'wx', mode: 0o600 });
          migrated = true;
        }
        if (asset.preview) {
          const thumbnail = contentBytes({ filename: 'preview.webp', data: asset.preview });
          if (!/^image\/(?:jpeg|png|webp)$/.test(thumbnail.contentType) || thumbnail.bytes.length > 256 * 1024) throw new Error('The project media thumbnail is invalid.');
        }
        const { data, ...safeMetadata } = asset;
        if (normalizedGenericType) { safeMetadata.contentType = contentType; migrated = true; }
        metadata.push(safeMetadata);
      }
      if (migrated) this.persist(metadata);
      return metadata;
    } catch {
      throw new Error('The project media library could not be read.');
    }
  }

  add(input) {
    if (!input || typeof input !== 'object') throw new TypeError('Choose a file to upload.');
    const { bytes, contentType } = contentBytes(input);
    const filename = cleanFilename(input.filename);
    const imageExtensions = new Map([['.avif', 'image/avif'], ['.gif', 'image/gif'], ['.jpeg', 'image/jpeg'], ['.jpg', 'image/jpeg'], ['.png', 'image/png'], ['.webp', 'image/webp']]);
    const expectedImageType = imageExtensions.get(path.extname(filename).toLowerCase());
    if (expectedImageType && contentType.startsWith('image/') && expectedImageType !== contentType) throw new TypeError('The image file type does not match its contents.');
    let preview = '';
    if (typeof input.preview === 'string' && input.preview) {
      const previewFile = contentBytes({ data: input.preview, filename: 'preview.webp' });
      if (!/^image\/(?:jpeg|png|webp)$/.test(previewFile.contentType) || previewFile.bytes.length > 256 * 1024) throw new TypeError('The image thumbnail is invalid.');
      preview = input.preview;
    }
    const assets = this.list();
    const digest = crypto.createHash('sha256').update(bytes).digest('hex');
    if (assets.length >= MAX_ASSETS) throw new RangeError('The project media library has reached its file limit.');
    const base = path.parse(filename);
    let uniqueName = filename;
    let suffix = 2;
    while (assets.some((item) => item.filename.toLowerCase() === uniqueName.toLowerCase())) {
      uniqueName = `${base.name} (${suffix++})${base.ext}`;
      if (suffix > 10000) throw new RangeError('Could not create a unique filename.');
    }
    const asset = { id: `media_${crypto.randomUUID()}`, filename: uniqueName, contentType, size: bytes.length, sha256: digest, ...(preview ? { preview } : {}), createdAt: new Date().toISOString() };
    fs.mkdirSync(this.mediaDirectory, { recursive: true, mode: 0o700 });
    const blobPath = path.join(this.mediaDirectory, `${asset.id}.bin`);
    fs.writeFileSync(blobPath, bytes, { flag: 'wx', mode: 0o600 });
    try { this.persist([asset, ...assets]); }
    catch (error) { try { fs.rmSync(blobPath, { force: true }); } catch {} throw error; }
    return asset;
  }

  get(id) {
    const asset = this.list().find((item) => item.id === id);
    if (!asset) return null;
    const bytes = fs.readFileSync(path.join(this.mediaDirectory, `${asset.id}.bin`));
    return { ...asset, data: `data:${asset.contentType};base64,${bytes.toString('base64')}` };
  }

  getBytes(id) {
    const asset = this.list().find((item) => item.id === id);
    if (!asset) return null;
    return { asset, bytes: fs.readFileSync(path.join(this.mediaDirectory, `${asset.id}.bin`)) };
  }

  getArchiveSource(id, expectedSha256 = '') {
    if (typeof id !== 'string' || !/^media_[0-9a-f-]{36}$/i.test(id)) throw new TypeError('The project media entry is invalid.');
    return { path: path.join(this.mediaDirectory, `${id}.bin`), expectedSha256 };
  }

  getAll() {
    return this.list().map((asset) => {
      const bytes = fs.readFileSync(path.join(this.mediaDirectory, `${asset.id}.bin`));
      return { ...asset, data: `data:${asset.contentType};base64,${bytes.toString('base64')}` };
    });
  }

  importAssets(assets = []) {
    if (!Array.isArray(assets)) throw new TypeError('The project media library is invalid.');
    for (const asset of assets) this.add(asset);
  }

  async importArchiveAssets(assets = [], sources = new Map(), { signal } = {}) {
    if (!Array.isArray(assets) || assets.length > MAX_ASSETS) throw new TypeError('The project media library is invalid.');
    const metadata = [];
    const ids = new Set();
    fs.mkdirSync(this.mediaDirectory, { recursive: true, mode: 0o700 });
    for (const asset of assets) {
      if (signal?.aborted) throw signal.reason || new Error('Project import cancelled.');
      if (!asset || typeof asset.id !== 'string' || !/^media_[0-9a-f-]{36}$/i.test(asset.id) || ids.has(asset.id)) {
        throw new TypeError('The project media library contains an invalid asset ID.');
      }
      ids.add(asset.id);
      const filename = cleanFilename(asset.filename);
      const contentType = String(asset.contentType || '').toLowerCase();
      const size = Number(asset.size);
      const sha256 = String(asset.sha256 || '').toLowerCase();
      const reference = typeof asset.data === 'string' && asset.data.startsWith('arc-attachment://') ? asset.data : '';
      const [entryName] = reference ? reference.slice('arc-attachment://'.length).split('?') : [''];
      const source = sources.get(entryName);
      if (!source || !/^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/i.test(contentType)
        || !Number.isSafeInteger(size) || size <= 0 || size > MAX_FILE_BYTES
        || !/^[a-f0-9]{64}$/.test(sha256) || source.size !== size || source.sha256 !== sha256 || source.mime !== contentType) {
        throw new TypeError('The project archive media metadata is invalid.');
      }
      let preview = '';
      if (asset.preview) {
        const thumbnail = contentBytes({ filename: 'preview.webp', data: asset.preview });
        if (!/^image\/(?:jpeg|png|webp)$/.test(thumbnail.contentType) || thumbnail.bytes.length > 256 * 1024) throw new TypeError('The project media thumbnail is invalid.');
        preview = asset.preview;
      }
      const blobPath = path.join(this.mediaDirectory, `${asset.id}.bin`);
      const hash = crypto.createHash('sha256');
      let copiedBytes = 0;
      const verifier = new Transform({
        transform(chunk, _encoding, callback) {
          copiedBytes += chunk.length;
          hash.update(chunk);
          callback(null, chunk);
        },
        flush(callback) {
          if (copiedBytes !== size || hash.digest('hex') !== sha256) callback(new Error(`Project media integrity check failed for ${filename}.`));
          else callback();
        }
      });
      try {
        await pipeline(
          fs.createReadStream(source.archivePath, { start: source.offset, end: source.offset + source.size - 1, highWaterMark: 1024 * 1024, ...(signal ? { signal } : {}) }),
          verifier,
          fs.createWriteStream(blobPath, { flags: 'wx', mode: 0o600 }),
          { signal }
        );
        validateArcAttachmentBytes(contentType, fs.readFileSync(blobPath));
      } catch (error) {
        try { fs.rmSync(blobPath, { force: true }); } catch {}
        throw error;
      }
      metadata.push({
        id: asset.id, filename, contentType, size, sha256,
        ...(preview ? { preview } : {}),
        ...(typeof asset.createdAt === 'string' ? { createdAt: asset.createdAt } : {})
      });
    }
    this.persist(metadata);
    return metadata;
  }

  delete(id) {
    const assets = this.list();
    const removed = assets.find((asset) => asset.id === id);
    if (!removed) return false;
    const graphDirectory = path.join(path.dirname(this.filePath), 'graphs');
    const graphFiles = [];
    try {
      for (const entry of fs.readdirSync(graphDirectory, { withFileTypes: true })) {
        if (entry.isFile() && /^[A-Za-z0-9_-]{1,160}\.arcgraph$/.test(entry.name)) graphFiles.push(path.join(graphDirectory, entry.name));
      }
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
    for (const filename of [...['graphs.json', 'embeds.json', 'graph-library.json'].map((name) => path.join(path.dirname(this.filePath), name)), ...graphFiles]) {
      try {
        const value = JSON.parse(fs.readFileSync(filename, 'utf8'));
        const referencesAsset = (item, depth = 0) => {
          if (!item || typeof item !== 'object' || depth > 40) return false;
          if ((item.assetId === id || item.id === id) && item.filename === removed.filename) return true;
          return Object.values(item).some((child) => referencesAsset(child, depth + 1));
        };
        if (referencesAsset(value)) throw new Error('Remove this file from graphs and saved components before deleting it from project media.');
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    }
    this.persist(assets.filter((asset) => asset.id !== id));
    try { fs.rmSync(path.join(this.mediaDirectory, `${removed.id}.bin`), { force: true }); } catch {}
    return true;
  }

  persist(assets) {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true, mode: 0o700 });
    const temporaryPath = `${this.filePath}.${crypto.randomUUID()}.tmp`;
    try {
      fs.writeFileSync(temporaryPath, JSON.stringify(assets), { flag: 'wx', mode: 0o600 });
      fs.renameSync(temporaryPath, this.filePath);
      try { fs.chmodSync(this.filePath, 0o600); } catch {}
    } finally {
      try { fs.rmSync(temporaryPath, { force: true }); } catch {}
    }
  }
}
