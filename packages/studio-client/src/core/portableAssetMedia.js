const MAX_ASSET_ATTACHMENT_BYTES = 20 * 1024 * 1024;
const MAX_ASSET_TOTAL_BYTES = 100 * 1024 * 1024;
const MAX_ASSET_ATTACHMENT_COUNT = 10;
export const MAX_PORTABLE_ASSET_FILE_BYTES = 140 * 1024 * 1024;
//
function dataUrlInfo(value) {
  const match = /^data:([^;,]+);base64,([A-Za-z0-9+/]*={0,2})$/i.exec(String(value || ''));
  if (!match) return null;
  const base64 = match[2];
  const bytes = Math.floor(base64.length * 3 / 4) - (base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0);
  return { contentType: match[1].toLowerCase(), base64, bytes };
}

export function referencedAttachmentNames(values) {
  const names = new Map();
  const visit = (value) => {
    if (typeof value === 'string') {
      const pattern = /attachment:\/\/([^\s?#]+)/gi;
      let match;
      while ((match = pattern.exec(value))) names.set(match[1].toLowerCase(), match[1]);
      return;
    }
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (value && typeof value === 'object') Object.values(value).forEach(visit);
  };
  values.forEach(visit);
  return [...names.values()];
}

export async function createPortableAttachments(references, attachments = [], mediaAssets = [], onLoadMediaContent) {
  if (references.length > MAX_ASSET_ATTACHMENT_COUNT) throw new Error('An asset can include up to 10 uploaded files.');
  const candidates = new Map([...mediaAssets, ...attachments].map((asset) => [String(asset.filename || '').toLowerCase(), asset]));
  const portable = [];
  let totalBytes = 0;
  for (const filename of references) {
    const asset = candidates.get(filename.toLowerCase());
    if (!asset) throw new Error(`Uploaded file “${filename}” is missing from project media.`);
    let data = asset.data;
    if (!data && (asset.id || asset.assetId) && onLoadMediaContent) {
      const loaded = await onLoadMediaContent({ id: asset.assetId || asset.id });
      data = loaded?.data;
    }
    const info = dataUrlInfo(data);
    if (!info) throw new Error(`Could not include uploaded file “${filename}” in the asset export.`);
    if (info.bytes <= 0 || info.bytes > MAX_ASSET_ATTACHMENT_BYTES) throw new Error(`Uploaded file “${filename}” exceeds the 20 MiB asset limit.`);
    totalBytes += info.bytes;
    if (totalBytes > MAX_ASSET_TOTAL_BYTES) throw new Error('The uploaded files exceed the 100 MiB asset export limit.');
    portable.push({ ...asset, filename, contentType: asset.contentType || info.contentType, size: info.bytes, data });
  }
  return portable;
}

export async function restorePortableAttachments(attachments = [], onUploadMedia) {
  if (!Array.isArray(attachments) || attachments.length > MAX_ASSET_ATTACHMENT_COUNT) throw new Error('This asset contains more than 10 uploaded files.');
  let totalBytes = 0;
  const restored = [];
  const filenameMap = new Map();
  let mediaUploadFailed = false;
  for (const attachment of attachments) {
    const info = dataUrlInfo(attachment?.data);
    if (!info) {
      restored.push(attachment);
      continue;
    }
    if (info.bytes <= 0 || info.bytes > MAX_ASSET_ATTACHMENT_BYTES) throw new Error(`Uploaded file “${attachment.filename || 'file'}” exceeds the 20 MiB asset limit.`);
    totalBytes += info.bytes;
    if (totalBytes > MAX_ASSET_TOTAL_BYTES) throw new Error('This asset contains more than 100 MiB of uploaded files.');
    if (onUploadMedia) {
      try {
        const binary = atob(info.base64);
        const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
        const file = new File([bytes], attachment.filename || 'asset-file', { type: attachment.contentType || info.contentType });
        const uploaded = await onUploadMedia(file);
        if (uploaded) {
          filenameMap.set(String(attachment.filename || '').toLowerCase(), uploaded.filename);
          restored.push({ ...uploaded, description: attachment.description || '' });
          continue;
        }
      } catch {
        mediaUploadFailed = true;
      }
    }
    restored.push({ ...attachment, contentType: attachment.contentType || info.contentType, size: info.bytes });
  }
  return {
    attachments: restored,
    filenameMap,
    mediaUploadFailed
  };
}

export function rewriteAttachmentReferences(value, filenameMap) {
  if (!filenameMap?.size) return value;
  if (typeof value === 'string') {
    return value.replace(/attachment:\/\/([^\s?#]+)/gi, (reference, filename) => {
      const replacement = filenameMap.get(filename.toLowerCase());
      return replacement ? `attachment://${replacement}` : reference;
    });
  }
  if (Array.isArray(value)) return value.map((item) => rewriteAttachmentReferences(item, filenameMap));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, rewriteAttachmentReferences(item, filenameMap)]));
  return value;
}
