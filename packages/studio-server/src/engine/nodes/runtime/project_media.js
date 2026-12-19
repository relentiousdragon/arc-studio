import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { PROJECT_MEDIA_MAX_FILE_BYTES } from '../../ProjectMediaConstants.js';

const MEDIA_ID_PATTERN = /^media_[0-9a-f-]{36}$/i;
const MIME_TYPE_PATTERN = /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/i;
//
function setOutputs(setOutput, values) {
  for (const [pinId, value] of Object.entries(values)) setOutput(pinId, value);
}

export async function executeProjectMediaNode(node, {
  resolveInput,
  setOutput,
  context = {},
  log = () => {}
}) {
  if (node?.type !== 'action_media_to_base64') return false;

  const assetId = String(resolveInput('asset_id', node.data?.asset_id || '') ?? '').trim();
  const format = String(resolveInput('format', node.data?.format || 'base64') ?? '').trim();
  const fail = (message, metadata = {}) => {
    setOutputs(setOutput, {
      data: '',
      filename: metadata.filename || '',
      content_type: metadata.contentType || '',
      byte_size: Number(metadata.size) || 0,
      success: false,
      error: message
    });
    log(`[Media to Base64] Failed: ${message}`, 'WARN');
    return true;
  };

  if (!MEDIA_ID_PATTERN.test(assetId)) return fail('Connect a valid project media ID.');
  if (!['base64', 'data_url'].includes(format)) return fail('Choose Base64 or Data URL output format.');
  if (!context.projectDir || !(context.projectMediaById instanceof Map)) {
    return fail('Project media is unavailable outside an active project.');
  }
  if (context.projectMediaCatalogError) return fail(context.projectMediaCatalogError);

  const asset = context.projectMediaById.get(assetId);
  if (!asset) return fail('The selected media ID was not found in the active project.');
  const filename = typeof asset.filename === 'string' ? asset.filename : '';
  const contentType = typeof asset.contentType === 'string' ? asset.contentType : '';
  const size = Number(asset.size);
  const metadata = { filename, contentType, size };

  if (!MIME_TYPE_PATTERN.test(contentType)) return fail('The selected media has an invalid MIME type.', metadata);
  if (!Number.isSafeInteger(size) || size <= 0 || size > PROJECT_MEDIA_MAX_FILE_BYTES
    || !/^[a-f0-9]{64}$/i.test(String(asset.sha256 || ''))) {
    return fail('The selected media metadata is invalid.', metadata);
  }

  try {
    const filePath = path.join(context.projectDir, 'media', `${assetId}.bin`);
    const fileStat = await fs.promises.stat(filePath);
    if (!fileStat.isFile() || fileStat.size !== size || fileStat.size > PROJECT_MEDIA_MAX_FILE_BYTES) {
      return fail('The selected media file failed its integrity check.', metadata);
    }

    const bytes = await fs.promises.readFile(filePath, { signal: context.signal });
    if (bytes.length !== size || createHash('sha256').update(bytes).digest('hex') !== asset.sha256) {
      return fail('The selected media file failed its integrity check.', metadata);
    }

    const base64 = bytes.toString('base64');
    const output = format === 'data_url' ? `data:${contentType};base64,${base64}` : base64;
    context.registerRedactedRuntimeValue?.(output);
    setOutputs(setOutput, {
      data: output,
      filename,
      content_type: contentType,
      byte_size: size,
      success: true,
      error: ''
    });
    log(`[Media to Base64] Converted ${size.toLocaleString()} bytes as ${format}.`);
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    const message = error?.code === 'ENOENT'
      ? 'The selected media file is missing from the active project.'
      : 'The selected media file could not be read.';
    return fail(message, metadata);
  }

  return true;
}
