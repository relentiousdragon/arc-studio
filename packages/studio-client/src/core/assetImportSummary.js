const NON_TEXT_KEYS = new Set(['data', 'contentType', 'sha256', 'id', 'customId', 'format', 'version', 'type', 'url', 'assetId']);
//
function countText(value, key = '') {
  if (typeof value === 'string') return NON_TEXT_KEYS.has(key) ? 0 : value.length;
  if (Array.isArray(value)) return value.reduce((total, item) => total + countText(item), 0);
  if (!value || typeof value !== 'object') return 0;
  return Object.entries(value).reduce((total, [childKey, child]) => total + countText(child, childKey), 0);
}

function countTypedItems(value) {
  if (Array.isArray(value)) return value.reduce((total, item) => total + countTypedItems(item), 0);
  if (!value || typeof value !== 'object') return 0;
  return (typeof value.type === 'string' ? 1 : 0) + Object.values(value).reduce((total, child) => total + countTypedItems(child), 0);
}

function countModalInputs(value) {
  if (Array.isArray(value)) return value.reduce((total, item) => total + countModalInputs(item), 0);
  if (!value || typeof value !== 'object') return 0;
  const isInput = typeof value.customId === 'string' && typeof value.label === 'string';
  return (isInput ? 1 : 0) + Object.values(value).reduce((total, child) => total + countModalInputs(child), 0);
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const power = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / (1024 ** power);
  return `${value.toFixed(power === 0 ? 0 : 1)} ${units[power]}`;
}

export function getAssetImportSummary(file, payload, kind) {
  const attachments = Array.isArray(payload.attachments) ? payload.attachments : [];
  const exportedAt = payload.exportedAt && Number.isFinite(Date.parse(payload.exportedAt))
    ? new Date(payload.exportedAt).toLocaleString()
    : 'Not recorded';
  const attachmentBytes = attachments.reduce((total, item) => total + (Number(item?.size) || 0), 0);
  const content = kind === 'message'
    ? [payload.content, payload.blocks, payload.components, payload.componentsV2Layout]
    : payload.modal;
  const details = kind === 'message'
    ? [
      ['Embed blocks', Array.isArray(payload.blocks) ? payload.blocks.length : 0],
      ['Components', countTypedItems(payload.components || [])],
      ['Components V2 blocks', countTypedItems(payload.componentsV2Layout || [])],
      ['Text characters', countText(content)]
    ]
    : [
      ['Modal inputs', countModalInputs(payload.modal?.components || [])],
      ['Text characters', countText(payload.modal)]
    ];

  return {
    fileName: file.name || 'asset.arc',
    fileSize: formatBytes(file.size),
    exportedAt,
    details,
    attachments: attachments.map((item) => ({
      name: String(item?.filename || 'unnamed file'),
      size: formatBytes(Number(item?.size) || 0)
    })),
    attachmentBytes: formatBytes(attachmentBytes)
  };
}
