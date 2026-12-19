import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, ArrowLeft, Check, ChevronDown, ChevronLeft, ChevronRight, ExternalLink, FileVideo, Image as ImageIcon, MessageSquare, Layers, Save, Bot, Moon, Sun, Upload, Download, Send, X, Plus, ZoomIn, MoreHorizontal, Lock, Unlock } from 'lucide-react';
import { createEmbedBlock, EmbedNodeBuilder, getEmbedBlocks } from '../nodes/EmbedNodeBuilder.jsx';
import { CharacterLimit } from '../ui/Inputs.jsx';
import { createComponentRow, createMessageButton, createStringSelect, MessageComponentsBuilder, parseDiscordEmoji, renderComponentEmoji, SELECT_COMPONENT_TYPES, toDiscordComponents } from './MessageComponentsBuilder.jsx';
import { ComponentsV2Builder, countV2Attachments, countV2Components, createComponentsV2Block } from './ComponentsV2Builder.jsx';
import { TemplateSyntaxHelp } from '../ui/TemplateSyntaxHelp.jsx';
import { Modal } from '../ui/Modal.jsx';
import { Button } from '../ui/Button.jsx';
import { CustomEmoji } from '../ui/CustomEmoji.jsx';
import { notifyStudioSwitchCancelled, useStudioDiscardConfirmation, useStudioEscape, useStudioSwitchClose } from './useStudioEscape.js';
import { onPageBlur } from '../../core/pageFocus.js';
import { isSafeImageMedia } from '../ui/mediaTypes.js';
import { reserveDiscordWebhook, discordRetryAfterMilliseconds } from '../../core/webhookRateLimit.js';
import { findWebhookUnsupportedControls } from '../../core/webhookComponentRules.js';
import { createPortableAttachments, MAX_PORTABLE_ASSET_FILE_BYTES, referencedAttachmentNames, restorePortableAttachments, rewriteAttachmentReferences } from '../../core/portableAssetMedia.js';
import { getAssetImportSummary } from '../../core/assetImportSummary.js';
import { getAppIconPath } from '../../core/themeEngine.js';
import { AssetImportConfirmation } from '../ui/AssetImportConfirmation.jsx';

const EMPTY_ATTACHMENTS = [];
const STUDIO_DIVIDER_WIDTH = 6;
const STUDIO_MIN_EDITOR_WIDTH = 300;
const STUDIO_MIN_PREVIEW_WIDTH = 320;
const STUDIO_SPLIT_SNAP_POINTS = [30, 50, 70];
const STUDIO_SPLIT_SNAP_DISTANCE_PX = 14;
const EMPTY_V2_LAYOUT = [];
const V2_CONTAINER_CHILD_TYPES = new Set(['action_row', 'section', 'text_display', 'media_gallery', 'file', 'separator', 'collapsible']);
const V2_COLLAPSIBLE_CHILD_TYPES = new Set(['action_row', 'section', 'text_display', 'media_gallery', 'file', 'separator']);
const asV2Array = (value) => Array.isArray(value) ? value : [];

function normalizeOverflowMenu(menu) {
  if (!menu || typeof menu !== 'object') return menu;
  const groups = asV2Array(menu.groups).map((group) => {
    if (!group || typeof group !== 'object') return null;
    const components = asV2Array(group.components).filter((component) => component && typeof component === 'object');
    return Array.isArray(group.components) && components.length === group.components.length
      ? group
      : { ...group, components };
  }).filter(Boolean);
  return Array.isArray(menu.groups) && groups.length === menu.groups.length ? menu : { ...menu, groups };
}

function normalizeV2Layout(value) {
  if (!Array.isArray(value)) return [];
  let changed = false;
  const layout = value.flatMap((block) => {
    if (!block || typeof block !== 'object') {
      changed = true;
      return [];
    }
    let normalized = block;
    const update = (patch) => {
      normalized = { ...normalized, ...patch };
      changed = true;
    };
    if (block.type === 'container') {
      const children = normalizeV2Layout(block.children);
      if (children !== block.children) update({ children });
    } else if (block.type === 'collapsible') {
      const items = asV2Array(block.items).flatMap((item) => {
        if (!item || typeof item !== 'object') return [];
        const components = normalizeV2Layout(item.components);
        return components === item.components ? [item] : [{ ...item, components }];
      });
      if (!Array.isArray(block.items) || items.length !== block.items.length || items.some((item, index) => item !== block.items[index])) update({ items });
    } else if (block.type === 'media_gallery') {
      const items = asV2Array(block.items).filter((item) => item && typeof item === 'object');
      if (!Array.isArray(block.items) || items.length !== block.items.length) update({ items });
    } else if (block.type === 'action_row') {
      const components = asV2Array(block.components).filter((component) => component && typeof component === 'object').map((component) => (
        component.type === 'overflow_menu' ? normalizeOverflowMenu(component) : component
      ));
      if (!Array.isArray(block.components) || components.length !== block.components.length || components.some((component, index) => component !== block.components[index])) update({ components });
    } else if (block.type === 'section') {
      const patch = {};
      if (!Array.isArray(block.texts)) patch.texts = [];
      if (block.accessory?.type === 'overflow_menu') {
        const accessory = normalizeOverflowMenu(block.accessory);
        if (accessory !== block.accessory) patch.accessory = accessory;
      }
      if (Object.keys(patch).length) update(patch);
    }
    return [normalized];
  });
  return changed ? layout : value;
}

function findV2Block(nodes, targetId) {
  for (const block of asV2Array(nodes)) {
    if (block.id === targetId) return block;
    const nested = findV2Block(block.children, targetId);
    if (nested) return nested;
    for (const item of asV2Array(block.items)) {
      if (!item || typeof item !== 'object') continue;
      const itemNested = findV2Block(item.components, targetId);
      if (itemNested) return itemNested;
    }
  }
  return null;
}

function findV2ControlParent(nodes, controlId) {
  for (const block of asV2Array(nodes)) {
    if (block.accessory?.id === controlId || asV2Array(block.components).some((component) => component.id === controlId)) return block.id;
    const childParent = findV2ControlParent(block.children, controlId);
    if (childParent) return childParent;
    for (const item of asV2Array(block.items)) {
      const itemParent = findV2ControlParent(item.components, controlId);
      if (itemParent) return itemParent;
    }
  }
  return null;
}

function containsV2Block(block, targetId) {
  if (!block) return false;
  if (block.id === targetId) return true;
  return asV2Array(block.children).some((child) => containsV2Block(child, targetId))
    || asV2Array(block.items).some((item) => asV2Array(item?.components).some((child) => containsV2Block(child, targetId)));
}

function extractV2Block(nodes, targetId) {
  let extracted = null;
  const remaining = [];
  for (const block of asV2Array(nodes)) {
    if (block.id === targetId) {
      extracted = block;
      continue;
    }
    if (Array.isArray(block.children)) {
      const result = extractV2Block(block.children, targetId);
      if (result.block) extracted = result.block;
      remaining.push(result.block ? { ...block, children: result.nodes } : block);
      continue;
    }
    if (Array.isArray(block.items)) {
      let foundInItem = false;
      const items = asV2Array(block.items).map((item) => {
        const result = extractV2Block(item.components, targetId);
        if (result.block) {
          extracted = result.block;
          foundInItem = true;
          return { ...item, components: result.nodes };
        }
        return item;
      });
      remaining.push(foundInItem ? { ...block, items } : block);
    } else remaining.push(block);
  }
  return { nodes: remaining, block: extracted };
}

function getV2ParentLocation(nodes, targetId, parent = null) {
  for (const block of asV2Array(nodes)) {
    if (block.id === targetId) return parent;
    const nestedParent = getV2ParentLocation(block.children, targetId, { parentId: block.id, itemId: null });
    if (nestedParent) return nestedParent;
    for (const [index, item] of (block.type === 'collapsible' ? asV2Array(block.items) : []).entries()) {
      if (!item || typeof item !== 'object') continue;
      const itemId = item.id || `${block.id}_item_${index}`;
      const itemParent = getV2ParentLocation(item.components, targetId, { parentId: block.id, itemId });
      if (itemParent) return itemParent;
    }
  }
  return null;
}

function insertV2ListItem(list, block, markerId, placement) {
  const items = asV2Array(list);
  const markerIndex = markerId ? items.findIndex((item) => item.id === markerId) : -1;
  const index = markerIndex < 0 ? items.length : markerIndex + (placement === 'after' ? 1 : 0);
  return [...items.slice(0, index), block, ...items.slice(index)];
}

function insertV2Block(nodes, parentId, block, markerId = null, placement = 'end', collapsibleItemId = null) {
  if (!parentId) return insertV2ListItem(nodes, block, markerId, placement);
  return asV2Array(nodes).map((item) => {
    if (item.id === parentId && item.type === 'container' && !collapsibleItemId) {
      return { ...item, children: insertV2ListItem(item.children, block, markerId, placement) };
    }
    if (item.id === parentId && item.type === 'collapsible' && collapsibleItemId) {
      const items = asV2Array(item.items).map((entry, index) => (entry.id || `${item.id}_item_${index}`) === collapsibleItemId
        ? { ...entry, components: insertV2ListItem(entry.components, block, markerId, placement) }
        : entry);
      return { ...item, items };
    }
    return {
      ...item,
      ...(Array.isArray(item.children) ? { children: insertV2Block(item.children, parentId, block, markerId, placement, collapsibleItemId) } : {}),
      ...(Array.isArray(item.items) ? { items: item.items.map((entry) => ({ ...entry, components: insertV2Block(entry.components, parentId, block, markerId, placement, collapsibleItemId) })) } : {})
    };
  });
}

function moveV2Block(nodes, blockId, marker) {
  if (marker?.id === blockId) return nodes;
  const source = findV2Block(nodes, blockId);
  if (!source) return nodes;
  const destinationLocation = marker?.collapsibleItemId
    ? { parentId: marker.containerId, itemId: marker.collapsibleItemId }
    : marker?.placement === 'inside'
      ? { parentId: marker.id, itemId: null }
      : marker?.containerId
        ? { parentId: marker.containerId, itemId: null }
        : marker?.id
          ? getV2ParentLocation(nodes, marker.id)
          : null;
  const destinationParentId = destinationLocation?.parentId || null;
  if (destinationParentId && (!V2_CONTAINER_CHILD_TYPES.has(source.type) || containsV2Block(source, destinationParentId))) return nodes;
  if (destinationLocation?.itemId && !V2_COLLAPSIBLE_CHILD_TYPES.has(source.type)) return nodes;
  const { nodes: remaining, block } = extractV2Block(nodes, blockId);
  if (!block) return nodes;
  const destinationParent = destinationParentId ? findV2Block(remaining, destinationParentId) : null;
  const destination = destinationLocation?.itemId
    ? asV2Array(destinationParent?.items).find((item, index) => (item.id || `${destinationParentId}_item_${index}`) === destinationLocation.itemId)?.components
    : destinationParent?.type === 'container'
      ? destinationParent.children
      : remaining;
  if (!Array.isArray(destination)) return nodes;
  const maxItems = destinationParent?.type === 'container' ? 10 : 40;
  if (destination.length >= maxItems) return nodes;
  const markerId = marker?.placement === 'inside' ? null : marker?.id || null;
  const placement = marker?.placement === 'inside' ? 'end' : marker?.placement || 'end';
  return insertV2Block(remaining, destinationParentId, block, markerId, placement, destinationLocation?.itemId || null);
}
//
function PreviewImage({ src, className, alt, placeholderText = 'Image unavailable', onClick, onContextMenu, onLoad, onError, title, style, blockId, dragScope = 'embed', onDragStart, onDragEnd }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  const dragProps = blockId ? { draggable: true, 'data-preview-block-id': blockId, 'data-preview-scope': dragScope, onDragStart, onDragEnd } : {};
  if (!src || failed) return <div {...dragProps} className={`${className} is-placeholder`} style={style} role="img" aria-label={alt} title={title} onClick={onClick} onContextMenu={onContextMenu}><ImageIcon size={18} aria-hidden="true" /><span>{placeholderText}</span></div>;
  return <img {...dragProps} className={className} style={style} src={src} alt={alt} referrerPolicy="no-referrer" onLoad={onLoad} onError={(event) => { onError?.(event); setFailed(true); }} onClick={onClick} onContextMenu={onContextMenu} title={title} />;
}

function updateGalleryCropState(button) {
  const image = button?.querySelector('.discord-v2-gallery-image');
  if (!image || !image.naturalWidth || !image.naturalHeight || !image.clientWidth || !image.clientHeight) {
    if (button) {
      button.dataset.galleryCropped = 'false';
      button.dataset.galleryImageAvailable = 'false';
    }
    return false;
  }
  button.dataset.galleryImageAvailable = 'true';
  const singleImageGallery = button.closest('.discord-v2-gallery.is-count-1');
  const sourceRatio = image.naturalWidth / image.naturalHeight;
  const displayRatio = image.clientWidth / image.clientHeight;
  const cropped = !singleImageGallery && Math.abs(Math.log(sourceRatio / displayRatio)) > 0.025;
  button.dataset.galleryCropped = cropped ? 'true' : 'false';
  return cropped;
}

function PreviewRemoveButton({ label, disabled = false, disabledTitle = 'Disconnect this block’s wires before removing it', onClick, warning, onWarningClick, hideRemove = false }) {
  const removeButton = <button type="button" className="studio-preview-remove-button" aria-label={`Remove ${label}`} title={disabled ? disabledTitle : `Remove ${label}`} disabled={disabled} onClick={(event) => { event.preventDefault(); event.stopPropagation(); onClick?.(); }}><X size={13} /></button>;
  if (!warning) return hideRemove ? null : removeButton;
  const message = typeof warning === 'string' ? warning : warning.message;
  return <span className={`studio-preview-block-controls has-warning${hideRemove ? ' no-remove' : ''}`}>
    <button type="button" className="studio-preview-warning-button" aria-label={`Go to warning: ${message}`} title={`Go to warning: ${message}`} onClick={(event) => { event.preventDefault(); event.stopPropagation(); onWarningClick?.(); }}><AlertTriangle size={13} /></button>
    {!hideRemove && removeButton}
  </span>;
}

export function renderDiscordFormattedText(text) {
  if (!text) return null;
  const str = String(text);
  const templateLiterals = [];
  const customEmojiLiterals = [];
  const inlineMarker = /\uE000(\d+)\uE001|\uE100(\d+)\uE101/g;
  const renderPlainText = (value) => {
    const nodes = [];
    let cursor = 0;
    let marker;
    inlineMarker.lastIndex = 0;
    while ((marker = inlineMarker.exec(value)) !== null) {
      if (marker.index > cursor) nodes.push(value.slice(cursor, marker.index));
      nodes.push(marker[1] !== undefined
        ? templateLiterals[Number(marker[1])] ?? marker[0]
        : customEmojiLiterals[Number(marker[2])] ?? marker[0]);
      cursor = inlineMarker.lastIndex;
    }
    if (cursor < value.length) nodes.push(value.slice(cursor));
    return nodes;
  };
  const renderMarkdown = (value, key = 'md') => {
    value = value.replace(/(?<!\\)\{\{\s*[^{}]+?\s*\}\}/g, (literal) => {
      const index = templateLiterals.push(literal) - 1;
      return `\uE000${index}\uE001`;
    });
    const tokenPattern = /(\*\*\*[^*\n]+\*\*\*|___[^_\n]+___|\*\*[^*\n]+\*\*|__[^_\n]+__|~~[^~\n]+~~|\|\|[^|\n]+\|\||`[^`\n]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\)|\*(?!\s)[^*\n]+\*(?!\*)|_(?!\s)[^_\n]+_(?!_))/g;
    const nodes = [];
    let cursor = 0;
    let token;
    while ((token = tokenPattern.exec(value)) !== null) {
      if (token.index > cursor) nodes.push(...renderPlainText(value.slice(cursor, token.index)));
      const raw = token[0];
      const link = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(raw);
      if (link) {
        if (value[token.index - 1] === '!') {
          nodes.push(raw);
          cursor = tokenPattern.lastIndex;
          continue;
        }
        let href = '';
        try { const parsed = new URL(link[2]); if (['http:', 'https:'].includes(parsed.protocol)) href = parsed.href; } catch { /* Leave malformed links as text. */ }
        nodes.push(href ? <a key={`${key}_${token.index}`} href={href} target="_blank" rel="noreferrer">{link[1]}</a> : raw);
        cursor = tokenPattern.lastIndex;
        continue;
      }
      const isBoldItalic = raw.startsWith('***') || raw.startsWith('___');
      const inner = isBoldItalic ? raw.slice(3, -3) : raw.startsWith('**') || raw.startsWith('__') || raw.startsWith('~~') || raw.startsWith('||') ? raw.slice(2, -2) : raw.slice(1, -1);
      const child = isBoldItalic ? <strong key={`${key}_${token.index}`}><em>{renderMarkdown(inner, `${key}_${token.index}`)}</em></strong>
        : raw.startsWith('**') ? <strong key={`${key}_${token.index}`}>{renderMarkdown(inner, `${key}_${token.index}`)}</strong>
          : raw.startsWith('__') ? <u key={`${key}_${token.index}`}>{renderMarkdown(inner, `${key}_${token.index}`)}</u>
            : raw.startsWith('~~') ? <s key={`${key}_${token.index}`}>{renderMarkdown(inner, `${key}_${token.index}`)}</s>
              : raw.startsWith('||') ? <span className="discord-spoiler" key={`${key}_${token.index}`}>{renderMarkdown(inner, `${key}_${token.index}`)}</span>
                : raw.startsWith('`') ? <code key={`${key}_${token.index}`}>{inner}</code>
                  : raw.startsWith('*') ? <em key={`${key}_${token.index}`}>{renderMarkdown(inner, `${key}_${token.index}`)}</em>
                    : <em key={`${key}_${token.index}`}>{renderMarkdown(inner, `${key}_${token.index}`)}</em>;
      nodes.push(child);
      cursor = tokenPattern.lastIndex;
    }
    if (cursor < value.length) nodes.push(...renderPlainText(value.slice(cursor)));
    return nodes;
  };
  const renderLines = (value, key = 'line') => value.split('\n').map((line, index) => {
    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    const subtext = /^-#\s+(.+)$/.exec(line);
    const quote = /^>\s?(.*)$/.exec(line);
    const content = heading?.[2] || subtext?.[1] || quote?.[1] || line;
    const formatted = renderMarkdown(content, `${key}_${index}`);
    if (heading) return <React.Fragment key={`${key}_${index}`}><strong className={`discord-markdown-heading level-${heading[1].length}`}>{formatted}</strong>{index < value.split('\n').length - 1 ? '\n' : ''}</React.Fragment>;
    if (subtext) return <React.Fragment key={`${key}_${index}`}><small className="discord-markdown-subtext">{formatted}</small>{index < value.split('\n').length - 1 ? '\n' : ''}</React.Fragment>;
    if (quote) return <React.Fragment key={`${key}_${index}`}><span className="discord-markdown-quote">{formatted}</span>{index < value.split('\n').length - 1 ? '\n' : ''}</React.Fragment>;
    return <React.Fragment key={`${key}_${index}`}>{formatted}{index < value.split('\n').length - 1 ? '\n' : ''}</React.Fragment>;
  });
  const customEmojiRegex = /<(a?):([a-zA-Z0-9_]+):([0-9]+)>/g;
  const formattedText = str.replace(customEmojiRegex, (_match, animated, name, id) => {
    const index = customEmojiLiterals.length;
    const ext = animated === 'a' ? 'gif' : 'webp';
    const url = `https://cdn.discordapp.com/emojis/${id}.${ext}?size=48&quality=lossless`;
    customEmojiLiterals.push(<CustomEmoji key={`emoji_${id}_${index}`} className="discord-custom-emoji" src={url} alt={`:${name}:`} />);
    return `\uE100${index}\uE101`;
  });

  return renderLines(formattedText, 'text');
}

function SelectablePreviewText({ children }) {
  return <span className="preview-selectable-text">{children}</span>;
}
//
export function EmbedStudioView({
  name,
  content = '',
  blocks = [],
  wiredFields = {},
  hasParentNode = false,
  attachments = EMPTY_ATTACHMENTS,
  mediaAssets = [],
  onUploadMedia,
  onLoadMediaContent,
  components = [],
  componentsV2Layout: inputComponentsV2Layout = EMPTY_V2_LAYOUT,
  componentsV2Enabled = false,
  canEnableComponentsV2 = false,
  componentsV2DisabledReason = '',
  isComponentsBuilderNode = false,
  componentsOnly = false,
  debugMode = false,
  readOnly = false,
  assetNameEditable = false,
  isAssetMode = false,
  standaloneTab = false,
  initialTab = '',
  initialViewState = null,
  pendingImportFile = null,
  onPendingImportFileHandled,
  onImportResolved,
  onOpenImportedAsset,
  onViewStateChange,
  isContentWired = false,
  isEmbedWired = false,
  isComponentsWired = false,
  desktopMode = false,
  contentSourceLabel = '',
  embedSourceLabel = '',
  componentsSourceLabel = '',
  appEmojis = [],
  graphVariables = [],
  templateValuePaths = [],
  templatePreviewValues = {},
  templateSuggestions = [],
  templateFunctions = [],
  connectedTemplateArguments = [],
  botProfile = null,
  botStatus = 'DISCONNECTED',
  theme = 'dark',
  collaborators = [],
  onNameChange,
  onIssuesChange,
  onContentChange,
  onBlocksChange,
  onAttachmentsChange,
  onOpenTextStudio,
  onActiveTabChange,
  onComponentsChange,
  onComponentsV2LayoutChange,
  onEnableComponentsV2,
  onSetComponentsV2Enabled,
  onSave,
  onSaveAs,
  onSaveComponentsV2As,
  requestConfirmation,
  onClose,
  saveLabel = 'Save embed',
  saveAsLabel = 'Save to library',
  showSaveAs = true,
  showSave = true,
  saveDisabled = false
}) {
  const desktopPointerDragFallback = Boolean(desktopMode && window.__ARC_STUDIO_CONFIG__?.platform === 'macos');
  const componentsV2Layout = React.useMemo(() => normalizeV2Layout(inputComponentsV2Layout), [inputComponentsV2Layout]);
  const webhookUnsupportedControls = findWebhookUnsupportedControls({ components, componentsV2Layout, componentsV2Enabled });
  const reportedMalformedLayoutRef = useRef(null);
  useEffect(() => {
    if (readOnly) return;
    if (componentsV2Layout === inputComponentsV2Layout || reportedMalformedLayoutRef.current === inputComponentsV2Layout) return;
    reportedMalformedLayoutRef.current = inputComponentsV2Layout;
    onComponentsV2LayoutChange?.(componentsV2Layout);
    window.__arc?.events?.emit?.('toast:notify', {
      title: 'Components V2 data repaired',
      message: 'Malformed component lists were reset. Review the message before saving.',
      type: 'warning'
    });
  }, [componentsV2Layout, inputComponentsV2Layout, onComponentsV2LayoutChange, readOnly]);
  const previewMessageTime = new Date().toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const [activeTab, setActiveTab] = useState(initialViewState?.activeTab || initialTab || (componentsOnly ? 'components' : 'embed'));
  const [selectedComponentId, setSelectedComponentId] = useState(initialViewState?.selectedComponentId || null);
  const [focusedEmbedBlockId, setFocusedEmbedBlockId] = useState(initialViewState?.focusedEmbedBlockId || null);
  const [focusedV2BlockId, setFocusedV2BlockId] = useState(initialViewState?.focusedV2BlockId || null);
  const [focusedV2ItemId, setFocusedV2ItemId] = useState(initialViewState?.focusedV2ItemId || null);
  const [focusedV2SectionItem, setFocusedV2SectionItem] = useState(initialViewState?.focusedV2SectionItem || null);
  const [focusedComponentRowId, setFocusedComponentRowId] = useState(initialViewState?.focusedComponentRowId || null);
  const [editorPanePercent, setEditorPanePercent] = useState(() => {
    const saved = Number(localStorage.getItem('arc_message_studio_split'));
    return Number.isFinite(saved) && saved >= 25 && saved <= 75 ? saved : 50;
  });
  const [isStudioResizing, setIsStudioResizing] = useState(false);
  const [expandedSelectMenuId, setExpandedSelectMenuId] = useState(null);
  const [openedOverflowMenuId, setOpenedOverflowMenuId] = useState(null);
  const [overflowMenuPosition, setOverflowMenuPosition] = useState(null);
  const [expandedCollapsibleItems, setExpandedCollapsibleItems] = useState({});
  const [selectedMenuValues, setSelectedMenuValues] = useState({});
  const [previewTheme, setPreviewTheme] = useState(() => (theme === 'light' ? 'light' : 'dark'));
  const [interactivePreview, setInteractivePreview] = useState(() => localStorage.getItem('arc_message_preview_interactive') === 'true');
  const [previewImage, setPreviewImage] = useState(null);
  const [attachedFiles, setAttachedFiles] = useState(attachments);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [loadedMediaById, setLoadedMediaById] = useState({});
  const [attachmentStatuses, setAttachmentStatuses] = useState([]);
  const [attachmentStatusesExpanded, setAttachmentStatusesExpanded] = useState(false);
  const [thumbnailContextMenu, setThumbnailContextMenu] = useState(null);
  const [v2ContainerContextMenu, setV2ContainerContextMenu] = useState(null);
  const [galleryViewer, setGalleryViewer] = useState(null);
  const [galleryClosing, setGalleryClosing] = useState(false);
  const [galleryZoom, setGalleryZoom] = useState(null);
  const [galleryShiftHeld, setGalleryShiftHeld] = useState(false);
  const [revealedGallerySpoilers, setRevealedGallerySpoilers] = useState(() => new Set());
  const [revealedContainerSpoilers, setRevealedContainerSpoilers] = useState(() => new Set());
  const [previewDropTarget, setPreviewDropTarget] = useState(null);
  const [desktopPointerDrag, setDesktopPointerDrag] = useState(null);
  const [studioBodyWidth, setStudioBodyWidth] = useState(0);
  const [pendingAssetImport, setPendingAssetImport] = useState(null);
  const processedPendingImportRef = useRef(null);
  const assetFileInputRef = useRef(null);
  const restoredFocusRef = useRef(false);
  const focusedControlIndexRef = useRef(Number.isInteger(initialViewState?.focusIndex) ? initialViewState.focusIndex : null);
  const webhookInputRef = useRef(null);
  const webhookRequestRef = useRef(null);
  useEffect(() => {
    localStorage.setItem('arc_message_preview_interactive', String(interactivePreview));
  }, [interactivePreview]);
  useEffect(() => {
    const togglePreviewMode = () => {
      setInteractivePreview((current) => !current);
      setExpandedSelectMenuId(null);
      setOpenedOverflowMenuId(null);
      setOverflowMenuPosition(null);
      setPreviewDropTarget(null);
      setThumbnailContextMenu(null);
      setV2ContainerContextMenu(null);
    };
    window.addEventListener('arc:toggle-message-preview-mode', togglePreviewMode);
    return () => window.removeEventListener('arc:toggle-message-preview-mode', togglePreviewMode);
  }, []);
  useEffect(() => {
    if (!previewImage) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setPreviewImage(null);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [previewImage]);
  const [webhookUrl, setWebhookUrl] = useState('');
  const [webhookFocused, setWebhookFocused] = useState(false);
  const [webhookSending, setWebhookSending] = useState(false);
  const [webhookModalOpen, setWebhookModalOpen] = useState(false);
  const [webhookProgress, setWebhookProgress] = useState(null);
  const cancelWebhookSend = () => {
    webhookRequestRef.current?.abort();
    webhookRequestRef.current = null;
    setWebhookSending(false);
    setWebhookProgress(null);
    setWebhookModalOpen(false);
  };
  useEffect(() => {
    if (!openedOverflowMenuId) return undefined;
    const closeMenu = () => {
      setOpenedOverflowMenuId(null);
      setOverflowMenuPosition(null);
    };
    const onPointerDown = (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('[data-preview-overflow-trigger]') || target?.closest('[data-preview-overflow-menu]')) return;
      closeMenu();
    };
    const onKeyDown = (event) => { if (event.key === 'Escape') closeMenu(); };
    const onScroll = (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('[data-preview-overflow-menu]')) return;
      const scrolledPreview = target?.closest('.embed-studio-preview');
      const scrolledViewport = event.target === window
        || event.target === document
        || event.target === document.documentElement
        || event.target === document.body;
      if (scrolledPreview || scrolledViewport) closeMenu();
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', closeMenu);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', closeMenu);
    };
  }, [openedOverflowMenuId]);
  const previewDragRef = useRef(null);
  const desktopPointerDragRef = useRef(null);
  const desktopPointerDragHandlersRef = useRef({});
  const suppressStudioClickRef = useRef(false);
  const studioRootRef = useRef(null);
  const studioBodyRef = useRef(null);
  const resizingStudioRef = useRef(false);
  const activeStudioSnapRef = useRef(null);
  const v2ContainerContextMenuRef = useRef(null);
  const attachmentStatusCollapseTimerRef = useRef(null);
  const attachmentStatusDismissTimerRef = useRef(null);
  const galleryCloseTimerRef = useRef(null);
  const completedFirstAttachmentBatchRef = useRef(false);
  const downloadAsset = async () => {
    try {
      const references = referencedAttachmentNames([blocks, components, componentsV2Layout, content]);
      const portableAttachments = await createPortableAttachments(references, attachedFiles, mediaAssets, onLoadMediaContent);
      const asset = { format: 'arc-message-asset', version: 1, exportedAt: new Date().toISOString(), name, content, blocks, attachments: portableAttachments, components, componentsV2Layout, componentsV2Enabled };
      const serialized = JSON.stringify(asset, null, 2);
      if (serialized.length > MAX_PORTABLE_ASSET_FILE_BYTES) throw new Error('This asset exceeds the 140 MiB export limit.');
      const url = URL.createObjectURL(new Blob([serialized], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `${String(name || 'message').trim().replace(/[^a-z0-9_-]+/gi, '-').replace(/^-|-$/g, '') || 'message'}.asset.arc`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      window.__arc?.events?.emit?.('toast:notify', { title: 'Asset export failed', message: error.message || 'Could not package this asset.', type: 'error' });
    }
  };
  const importAsset = async (file, routeToNewTab = false) => {
    if (readOnly) return;
    try {
      if (!String(file.name || '').toLowerCase().endsWith('.asset.arc')) throw new Error('Choose an ARC asset file ending in .asset.arc.');
      if (file.size > MAX_PORTABLE_ASSET_FILE_BYTES) throw new Error('This asset exceeds the 140 MiB import limit.');
      const asset = JSON.parse(await file.text());
      if (asset?.format !== 'arc-message-asset' || asset.version !== 1) throw new Error('This is not a supported ARC message asset.');
      if (asset.attachments !== undefined && !Array.isArray(asset.attachments)) throw new Error('This asset has an invalid attachment list.');
      if ((asset.attachments || []).length > 10) throw new Error('This asset contains more than 10 uploaded files.');
      if (routeToNewTab && onOpenImportedAsset?.(file, asset.componentsV2Enabled === true ? 'components-v2' : 'embed')) return;
      setPendingAssetImport({ file, asset, summary: getAssetImportSummary(file, asset, 'message') });
    } catch (error) {
      window.__arc?.events?.emit?.('toast:notify', { title: 'Import failed', message: error.message || 'Could not read this asset.', type: 'error' });
      onImportResolved?.();
    }
  };
  useEffect(() => {
    if (readOnly || !pendingImportFile || processedPendingImportRef.current === pendingImportFile) return;
    processedPendingImportRef.current = pendingImportFile;
    void importAsset(pendingImportFile);
    onPendingImportFileHandled?.();
  }, [pendingImportFile, readOnly]);
  const confirmAssetImport = async () => {
    if (readOnly) return;
    const pending = pendingAssetImport;
    if (!pending) return;
    setPendingAssetImport(null);
    try {
      const { asset } = pending;
      const restored = await restorePortableAttachments(asset.attachments || [], onUploadMedia);
      if (typeof asset.name === 'string') onNameChange?.(asset.name);
      if (typeof asset.content === 'string') onContentChange?.(asset.content);
      if (Array.isArray(asset.blocks)) onBlocksChange?.(rewriteAttachmentReferences(asset.blocks, restored.filenameMap));
      if (Array.isArray(asset.attachments)) onAttachmentsChange?.(restored.attachments);
      if (Array.isArray(asset.components)) onComponentsChange?.(rewriteAttachmentReferences(asset.components, restored.filenameMap));
      if (Array.isArray(asset.componentsV2Layout)) onComponentsV2LayoutChange?.(rewriteAttachmentReferences(asset.componentsV2Layout, restored.filenameMap));
      if (typeof asset.componentsV2Enabled === 'boolean') {
        if (onSetComponentsV2Enabled) onSetComponentsV2Enabled(asset.componentsV2Enabled);
        else if (asset.componentsV2Enabled && !componentsV2Enabled) onEnableComponentsV2?.();
      }
      window.__arc?.events?.emit?.('toast:notify', { title: 'Asset imported', message: restored.mediaUploadFailed ? 'Message loaded. Some files remain embedded in this draft because they could not be added to project media.' : 'Message and uploaded files loaded into the studio.', type: restored.mediaUploadFailed ? 'warning' : 'success' });
    } catch (error) {
      window.__arc?.events?.emit?.('toast:notify', { title: 'Import failed', message: error.message || 'Could not import this asset.', type: 'error' });
    } finally { onImportResolved?.(); }
  };
  const sendToWebhook = async () => {
    if (!webhookUrl.trim() || webhookSending) return;
    if (componentsV2Enabled && v2ComponentErrors.length) {
      window.__arc?.events?.emit?.('toast:notify', {
        title: 'Cannot send Components V2',
        message: v2ComponentErrors.slice(0, 3).join(' '),
        type: 'error'
      });
      return;
    }
    if (webhookUnsupportedControls.length) {
      const examples = webhookUnsupportedControls.slice(0, 3).join(', ');
      const additional = webhookUnsupportedControls.length > 3 ? ` and ${webhookUnsupportedControls.length - 3} more` : '';
      window.__arc?.events?.emit?.('toast:notify', {
        title: 'Webhook cannot handle these controls',
        message: `${examples}${additional} need bot interaction handling. Webhooks can send link buttons and link-only overflow menus, but not custom ID controls or select menus.`,
        type: 'error'
      });
      return;
    }
    setWebhookSending(true);
    try {
      let target;
      try { target = new URL(webhookUrl.trim()); } catch { throw new Error('Enter a valid Discord webhook URL.'); }
      if (target.protocol !== 'https:' || target.hostname !== 'discord.com' || !/^\/api\/webhooks\/\d+\/[A-Za-z0-9._-]+\/?$/.test(target.pathname) || target.search || target.hash) throw new Error('Enter a Discord webhook URL.');
      const rateLimit = await reserveDiscordWebhook(target.href);
      const embed = {};
      for (const block of blocks || []) {
        if (block.type === 'title' && block.value) embed.title = block.value;
        else if (block.type === 'description' && block.value) embed.description = block.value;
        else if (block.type === 'url' && block.value) embed.url = block.value;
        else if (block.type === 'color' && block.value) embed.color = Number.parseInt(String(block.value).replace('#', ''), 16);
        else if (block.type === 'timestamp') {
          const value = block.now ? 'now' : block.value;
          if (value) embed.timestamp = value === 'now' ? new Date().toISOString() : value;
        }
        else if (block.type === 'field' && (block.name || block.value)) (embed.fields ||= []).push({ name: block.name || '\u200b', value: block.value || '\u200b', inline: Boolean(block.inline) });
        else if (block.type === 'author' && block.name) embed.author = { name: block.name, ...(block.url ? { url: block.url } : {}), ...(block.icon ? { icon_url: block.icon } : {}) };
        else if (block.type === 'footer' && block.text) embed.footer = { text: block.text, ...(block.icon ? { icon_url: block.icon } : {}) };
        else if (block.type === 'image' && block.url) embed.image = { url: block.url };
        else if (block.type === 'thumbnail' && block.url) embed.thumbnail = { url: block.url };
      }
      const buildControl = (control) => {
        if (control.type === 'overflow_menu') return {
          type: 25,
          groups: (control.groups || []).map((group) => ({
            ...(group.label ? { label: group.label } : {}),
            components: (group.components || []).map((item) => ({
              type: 26,
              style: ({ default: 1, danger: 2, link: 3 })[item.style] || 1,
              label: item.label || '',
              ...(item.description ? { description: item.description } : {}),
              ...(item.emoji ? { emoji: parseDiscordEmoji(item.emoji, appEmojis) } : {}),
              ...(item.style === 'link' ? { url: item.url } : { custom_id: item.customId || '' }),
              ...(item.style === 'link' ? {} : { disabled: Boolean(item.disabled) })
            }))
          }))
        };
        const selectType = ({ string_select: 3, user_select: 5, role_select: 6, mentionable_select: 7, channel_select: 8 })[control.type];
        if (selectType) return { type: selectType, custom_id: control.customId || '', ...(control.placeholder ? { placeholder: control.placeholder } : {}), min_values: Number(control.minValues ?? 0), max_values: Number(control.maxValues ?? 1), ...(control.type === 'string_select' ? { options: (control.options || []).map((option) => ({ label: option.label || '', value: option.value || '', ...(option.description ? { description: option.description } : {}) })) } : {}), ...(control.type === 'channel_select' && control.channelTypes?.length ? { channel_types: control.channelTypes.map(Number) } : {}) };
        return { type: 2, style: ({ primary: 1, secondary: 2, success: 3, danger: 4, link: 5 })[control.style] || 1, label: control.label || 'Button', ...(control.style === 'link' ? { url: control.url } : { custom_id: control.customId }), disabled: Boolean(control.disabled) };
      };
      const buildV2 = (items) => (items || []).map((item) => {
        if (item.type === 'text_display') return { type: 10, content: item.content || '' };
        if (item.type === 'separator') return { type: 14, divider: item.divider !== false, spacing: Number(item.spacing) === 2 ? 2 : 1 };
        if (item.type === 'container') return { type: 17, components: buildV2(item.children), ...(item.accentColor ? { accent_color: Number.parseInt(String(item.accentColor).replace('#', ''), 16) } : {}), ...(item.spoiler ? { spoiler: true } : {}) };
        if (item.type === 'collapsible') return { type: 24, items: (item.items || []).map((entry) => ({ label: entry.label || '', ...(entry.description ? { description: entry.description } : {}), ...(entry.expanded !== undefined ? { expanded: entry.expanded } : {}), components: buildV2(entry.components) })) };
        if (item.type === 'media_gallery') return { type: 12, items: (item.items || []).map((media) => ({ media: { url: media.url }, ...(media.description ? { description: media.description } : {}), ...(media.spoiler ? { spoiler: true } : {}) })) };
        if (item.type === 'file') return { type: 13, file: { url: item.url }, ...(item.spoiler ? { spoiler: true } : {}) };
        if (item.type === 'section') return { type: 9, components: (item.texts || []).map((text) => ({ type: 10, content: text })), ...(item.accessory?.type === 'button' || item.accessory?.type === 'overflow_menu' ? { accessory: buildControl(item.accessory) } : item.accessory?.type === 'thumbnail' ? { accessory: { type: 11, media: { url: item.accessory.url }, ...(item.accessory.description ? { description: item.accessory.description } : {}), ...(Number.isInteger(Number(item.accessory.size)) ? { size: Number(item.accessory.size) } : {}) } } : {}) };
        if (item.type === 'action_row') return { type: 1, components: (item.components || []).map(buildControl) };
        return null;
      }).filter(Boolean);
      const hasComponents = componentsV2Enabled ? componentsV2Layout.length > 0 : components.length > 0;
      const message = componentsV2Enabled
        ? { flags: 32768, components: buildV2(componentsV2Layout) }
        : { content, ...(Object.keys(embed).length ? { embeds: [embed] } : {}), ...(components.length ? { components: toDiscordComponents(components, appEmojis) } : {}) };
      target.searchParams.set('wait', 'true');
      if (hasComponents) target.searchParams.set('with_components', 'true');
      const references = referencedAttachmentNames([content, blocks, components, componentsV2Layout]);
      const portable = await createPortableAttachments(references, attachedFiles, mediaAssets, onLoadMediaContent);
      const form = new FormData();
      const files = portable.map((attachment, index) => {
        const base64 = String(attachment.data || '').split(',')[1] || '';
        const binary = atob(base64);
        const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
        const filename = attachment.filename || `upload-${index + 1}`;
        const id = String(index);
        return { id, filename, file: new File([bytes], filename, { type: attachment.contentType || 'application/octet-stream' }) };
      });
      if (files.length) {
        message.attachments = files.map(({ id, filename }) => ({ id, filename }));
        form.append('payload_json', JSON.stringify(message));
        files.forEach(({ id, file }) => form.append(`files[${id}]`, file, file.name));
      }
      const response = await new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        webhookRequestRef.current = xhr;
        xhr.open('POST', target.href);
        if (!files.length) xhr.setRequestHeader('Content-Type', 'application/json');
        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable) setWebhookProgress(Math.round(event.loaded / event.total * 100));
        };
        xhr.onload = () => resolve({ status: xhr.status, ok: xhr.status >= 200 && xhr.status < 300, text: () => Promise.resolve(xhr.responseText), getHeader: (name) => xhr.getResponseHeader(name) });
        xhr.onerror = () => reject(new TypeError('Webhook request failed.'));
        xhr.onabort = () => reject(new DOMException('Request cancelled', 'AbortError'));
        xhr.send(files.length ? form : JSON.stringify(message));
      });
      const responseText = await response.text();
      let result = {};
      try { result = responseText ? JSON.parse(responseText) : {}; } catch {}
      if (response.status === 429) {
        const retryAfter = Math.max(1000, Number(result.retry_after || 0) * 1000);
        rateLimit.applyRetryAfter(retryAfter);
        throw new Error(`Discord is rate limiting this webhook. Try again in ${Math.ceil(retryAfter / 1000)} seconds.`);
      }
      if (!response.ok) {
        const details = [];
        const collectErrors = (value, path = '') => {
          if (!value || typeof value !== 'object') return;
          if (Array.isArray(value)) {
            value.forEach((entry, index) => collectErrors(entry, path ? `${path}.${index}` : String(index)));
            return;
          }
          if (Array.isArray(value._errors)) {
            for (const entry of value._errors) {
              if (entry?.message) details.push(`${path || 'Request'}: ${entry.message}`);
            }
          }
          for (const [key, nested] of Object.entries(value)) {
            if (key !== '_errors') collectErrors(nested, path ? `${path}.${key}` : key);
          }
        };
        collectErrors(result.errors);
        const detail = details.length
          ? ` ${details.slice(0, 4).join(' ')}`
          : result.errors
            ? ` Discord validation details: ${JSON.stringify(result.errors).slice(0, 600)}`
            : '';
        const discordCode = Number.isInteger(result.code) ? ` (code ${result.code})` : '';
        throw new Error(`${result.message || `Discord rejected the message (${response.status}).`}${discordCode}${detail}`);
      }
      window.__arc?.events?.emit?.('toast:notify', { title: 'Sent to Discord', message: 'The message was delivered to the webhook.', type: 'success' });
      setWebhookModalOpen(false);
    } catch (error) {
      if (error?.name === 'AbortError') return;
      const message = error instanceof TypeError ? 'Discord could not be reached from this browser. Check the connection or browser CORS support.' : error.message || 'Could not send the message.';
      window.__arc?.events?.emit?.('toast:notify', { title: 'Webhook send failed', message, type: 'error' });
    } finally { webhookRequestRef.current = null; setWebhookSending(false); setWebhookProgress(null); }
  };
  const handleAssetDragOver = (event) => {
    if (readOnly) return;
    if (!Array.from(event.dataTransfer?.types || []).includes('Files')) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  };
  const handleAssetDrop = (event) => {
    if (readOnly) return;
    if (!Array.from(event.dataTransfer?.types || []).includes('Files')) return;
    event.preventDefault();
    event.stopPropagation();
    const file = Array.from(event.dataTransfer.files || []).find((item) => String(item.name || '').toLowerCase().endsWith('.asset.arc'));
    if (file) importAsset(file, true);
    else window.__arc?.events?.emit?.('toast:notify', { title: 'Unsupported asset', message: 'Drop a supported .asset.arc file into the studio.', type: 'error' });
  };
  useEffect(() => {
    const gallerySpoilerKeys = new Set();
    const containerSpoilerIds = new Set();
    const visitSpoilers = (blocks) => {
      for (const block of blocks || []) {
        if (block.type === 'container' && block.spoiler) containerSpoilerIds.add(block.id);
        if (block.type === 'media_gallery') {
          (block.items || []).forEach((item, index) => {
            if (item.spoiler) gallerySpoilerKeys.add(`${block.id}:${index}:${item.url || ''}`);
          });
        }
        visitSpoilers(block.children);
      }
    };
    visitSpoilers(componentsV2Layout);
    const retainCurrent = (current, allowed) => {
      const next = new Set([...current].filter((key) => allowed.has(key)));
      return next.size === current.size ? current : next;
    };
    setRevealedGallerySpoilers((current) => retainCurrent(current, gallerySpoilerKeys));
    setRevealedContainerSpoilers((current) => retainCurrent(current, containerSpoilerIds));
  }, [componentsV2Layout]);
  const openGalleryViewer = useCallback((blockId, index) => {
    window.clearTimeout(galleryCloseTimerRef.current);
    setGalleryClosing(false);
    setGalleryViewer({ blockId, index });
  }, []);
  const closeGalleryViewer = useCallback(() => {
    if (!galleryViewer || galleryClosing) return;
    setGalleryClosing(true);
    window.clearTimeout(galleryCloseTimerRef.current);
    galleryCloseTimerRef.current = window.setTimeout(() => {
      setGalleryViewer(null);
      setGalleryClosing(false);
    }, 180);
  }, [galleryClosing, galleryViewer]);
  useEffect(() => {
    const body = studioBodyRef.current;
    if (!body) return undefined;
    const updateWidth = () => setStudioBodyWidth(body.getBoundingClientRect().width);
    updateWidth();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateWidth);
      return () => window.removeEventListener('resize', updateWidth);
    }
    const observer = new ResizeObserver(updateWidth);
    observer.observe(body);
    return () => observer.disconnect();
  }, []);
  const availableStudioWidth = Math.max(0, studioBodyWidth - STUDIO_DIVIDER_WIDTH);
  const studioMinimumScale = studioBodyWidth > 0 ? Math.min(1, availableStudioWidth / (STUDIO_MIN_EDITOR_WIDTH + STUDIO_MIN_PREVIEW_WIDTH)) : 1;
  const studioEditorMinimumWidth = STUDIO_MIN_EDITOR_WIDTH * studioMinimumScale;
  const studioPreviewMinimumWidth = STUDIO_MIN_PREVIEW_WIDTH * studioMinimumScale;
  const studioEditorPercentRange = studioBodyWidth > 0 ? {
    min: studioEditorMinimumWidth / studioBodyWidth * 100,
    max: Math.max(studioEditorMinimumWidth / studioBodyWidth * 100, (studioBodyWidth - STUDIO_DIVIDER_WIDTH - studioPreviewMinimumWidth) / studioBodyWidth * 100)
  } : { min: 25, max: 75 };
  const visibleEditorPanePercent = Math.max(studioEditorPercentRange.min, Math.min(studioEditorPercentRange.max, editorPanePercent));
  const [discardPromptOpen, setDiscardPromptOpen] = useState(false);
  const selectTab = (tab) => { setActiveTab(tab); onActiveTabChange?.(tab); };
  const previewDragData = (event) => {
    try { return JSON.parse(event.dataTransfer.getData('application/x-arc-studio-preview') || event.dataTransfer.getData('application/x-arc-studio-palette') || 'null'); }
    catch { return null; }
  };
  useEffect(() => {
    const onDragStart = (event) => {
      try {
        previewDragRef.current = JSON.parse(event.dataTransfer.getData('application/x-arc-studio-preview') || event.dataTransfer.getData('application/x-arc-studio-palette') || 'null');
      } catch { previewDragRef.current = null; }
    };
    const onDragEnd = () => { previewDragRef.current = null; };
    window.addEventListener('dragstart', onDragStart);
    window.addEventListener('dragend', onDragEnd);
    return () => {
      window.removeEventListener('dragstart', onDragStart);
      window.removeEventListener('dragend', onDragEnd);
    };
  }, []);
  const previewDropPosition = (event) => {
    const target = event.target instanceof Element ? event.target.closest('[data-preview-block-id]') : null;
    const container = event.target instanceof Element ? event.target.closest('[data-preview-container-id]') : null;
    const collapsibleItem = event.target instanceof Element ? event.target.closest('[data-preview-collapsible-item-id]') : null;
    if (collapsibleItem) {
      const collapsibleBlockId = collapsibleItem.dataset.previewCollapsibleBlockId;
      const itemId = collapsibleItem.dataset.previewCollapsibleItemId;
      const insideItem = !target || target.dataset.previewBlockId === collapsibleBlockId;
      if (insideItem) return { id: collapsibleBlockId, scope: 'components-v2', containerId: collapsibleBlockId, collapsibleItemId: itemId, placement: 'inside' };
      const bounds = target.getBoundingClientRect();
      return {
        id: target.dataset.previewBlockId,
        scope: target.dataset.previewScope || '',
        containerId: collapsibleBlockId,
        collapsibleItemId: itemId,
        placement: event.clientY < bounds.top + bounds.height / 2 ? 'before' : 'after'
      };
    }
    if (!target) return { id: null, scope: previewDragRef.current?.scope || '', containerId: container?.dataset.previewContainerId || null, placement: 'end' };
    if (container && target.dataset.previewBlockId === container.dataset.previewContainerId) {
      return { id: container.dataset.previewContainerId, scope: target.dataset.previewScope || '', containerId: container.dataset.previewContainerId, placement: 'inside' };
    }
    const bounds = target.getBoundingClientRect();
    return { id: target.dataset.previewBlockId, scope: target.dataset.previewScope || '', containerId: container?.dataset.previewContainerId || null, placement: event.clientY < bounds.top + bounds.height / 2 ? 'before' : 'after' };
  };
  const getPreviewDropTarget = (event) => {
    const marker = previewDropPosition(event);
    const payload = previewDragRef.current || previewDragData(event);
    const sourceBlock = payload?.kind === 'move' && payload.scope === 'components-v2' ? findV2Block(componentsV2Layout, payload.id) : null;
    const movingContainerIntoContainer = (payload?.type === 'container' || sourceBlock?.type === 'container')
      && (marker.placement === 'inside' || marker.containerId);
    if (payload?.scope === 'components-v2' && movingContainerIntoContainer) return { ...marker, id: null, containerId: null, placement: 'end', disabled: true };
    const draggedType = payload?.type || sourceBlock?.type;
    if (payload?.scope === 'components-v2' && marker.collapsibleItemId && !V2_COLLAPSIBLE_CHILD_TYPES.has(draggedType)) {
      return { ...marker, disabled: true, hint: 'This block cannot be placed in a collapsible item' };
    }
    if (payload?.scope === 'components-v2' && (payload.type === 'file' || payload.type === 'media_gallery') && countV2Attachments(componentsV2Layout) >= 10) {
      return { ...marker, id: null, containerId: null, placement: 'end', disabled: true, hint: 'A message can have at most 10 file attachments' };
    }
    if (payload?.kind === 'palette' && payload.scope === 'components' && ['button', 'select'].includes(payload.type) && marker.scope === 'components') {
      const row = components.find((item) => item.id === marker.id);
      const hasSelect = row?.components?.some((item) => ['string_select', 'user_select', 'role_select', 'mentionable_select', 'channel_select'].includes(item.type));
      const canAdd = payload.type === 'button'
        ? row && !hasSelect && row.components.length < 5
        : row && row.components.length === 0;
      return { ...marker, placement: canAdd ? 'inside' : marker.placement, hint: canAdd ? `Add to Action row ${components.indexOf(row) + 1}` : 'Create a new Action row here' };
    }
    return marker;
  };
  const handlePreviewDragOver = (event) => {
    if (interactivePreview) return;
    const types = Array.from(event.dataTransfer?.types || []);
    const isPreviewDrag = types.includes('application/x-arc-studio-preview');
    const isPaletteDrag = types.includes('application/x-arc-studio-palette');
    if (!isPreviewDrag && !isPaletteDrag) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = isPreviewDrag ? 'move' : 'copy';
    let marker = getPreviewDropTarget(event);
    if (previewDragRef.current?.scope && marker.scope !== previewDragRef.current.scope) {
      marker = { id: null, scope: previewDragRef.current.scope, placement: 'end' };
    }
    if (marker.disabled) event.dataTransfer.dropEffect = 'none';
    setPreviewDropTarget((current) => current?.id === marker.id && current?.scope === marker.scope && current?.placement === marker.placement ? current : marker);
  };
  const startPreviewMove = (event, scope, id) => {
    if (readOnly || interactivePreview) return;
    event.stopPropagation();
    event.currentTarget.classList.add('is-dragging');
    if (!event.dataTransfer) return;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('application/x-arc-studio-preview', JSON.stringify({ kind: 'move', scope, id }));
    event.dataTransfer.setData('text/plain', String(id || ''));
  };
  const endPreviewMove = (event) => {
    event.stopPropagation();
    event.currentTarget.classList.remove('is-dragging');
    previewDragRef.current = null;
    setPreviewDropTarget(null);
  };
  const movePreviewItem = (list, id, marker) => {
    const from = list.findIndex((item) => item.id === id);
    if (from < 0) return list;
    let to = marker?.id ? list.findIndex((entry) => entry.id === marker.id) : list.length;
    if (to < 0) to = list.length;
    if (marker?.id && marker.placement === 'after') to += 1;
    if (from < to) to -= 1;
    const next = [...list];
    const [item] = next.splice(from, 1);
    next.splice(Math.max(0, Math.min(to, next.length)), 0, item);
    return next;
  };
  const insertPreviewItem = (list, item, marker) => {
    const markerIndex = marker?.id ? list.findIndex((entry) => entry.id === marker.id) : -1;
    const index = markerIndex < 0 ? list.length : markerIndex + (marker.placement === 'after' ? 1 : 0);
    return [...list.slice(0, index), item, ...list.slice(index)];
  };
  const handlePreviewDrop = (event) => {
    if (readOnly || interactivePreview) return;
    const payload = previewDragData(event);
    if (!payload) return;
    event.preventDefault();
    const marker = getPreviewDropTarget(event);
    if (marker.disabled) {
      event.dataTransfer.dropEffect = 'none';
      setPreviewDropTarget(null);
      return;
    }
    const listScope = payload.scope;
    const targetMarker = marker?.scope === listScope ? marker : { ...marker, id: null, placement: 'end' };
    if (payload.kind === 'move') {
      if (payload.scope === 'components-v2') onComponentsV2LayoutChange?.((current) => moveV2Block(current, payload.id, targetMarker));
      else if (payload.scope === 'components') onComponentsChange?.((current) => movePreviewItem(current, payload.id, targetMarker));
      else onBlocksChange?.((current) => movePreviewItem(current, payload.id, targetMarker));
    } else if (payload.kind === 'palette' && payload.scope === 'components-v2') {
      const block = createComponentsV2Block(payload.type);
      const containerId = targetMarker.placement === 'inside' ? targetMarker.id : targetMarker.containerId;
      if (block) onComponentsV2LayoutChange?.((current) => {
        if (countV2Components(current) + countV2Components([block]) > 40) return current;
        const neededAttachments = block.type === 'file' ? 1 : block.type === 'media_gallery' ? (block.items || []).length : 0;
        if (neededAttachments > 0 && countV2Attachments(current) + neededAttachments > 10) return current;
        if (containerId) {
          const containerBlock = findV2Block(current, containerId);
          if (targetMarker.collapsibleItemId) {
            const targetItem = asV2Array(containerBlock?.items).find((item, index) => (item.id || `${containerId}_item_${index}`) === targetMarker.collapsibleItemId);
            if (!V2_COLLAPSIBLE_CHILD_TYPES.has(block.type) || containerBlock?.type !== 'collapsible' || !targetItem) return current;
            return insertV2Block(current, containerId, block, targetMarker.placement === 'inside' ? null : targetMarker.id, targetMarker.placement, targetMarker.collapsibleItemId);
          }
          if (!V2_CONTAINER_CHILD_TYPES.has(block.type) || !containerBlock || containerBlock.type !== 'container' || asV2Array(containerBlock.children).length >= 10) return current;
          return insertV2Block(current, containerId, block, targetMarker.placement === 'inside' ? null : targetMarker.id, targetMarker.placement);
        }
        return insertPreviewItem(current, block, targetMarker);
      });
      if (block) focusV2Block(block.id);
    } else if (payload.kind === 'palette' && payload.scope === 'components') {
      if (payload.type === 'row') {
        const row = createComponentRow();
        onComponentsChange?.((current) => current.length < 5 ? insertPreviewItem(current, row, targetMarker) : current);
        if (components.length < 5) focusComponentRow(row.id);
      } else {
        const targetRow = targetMarker.id ? components.find((row) => row.id === targetMarker.id) : null;
        const targetIsSelect = targetRow?.components?.some((item) => ['string_select', 'user_select', 'role_select', 'mentionable_select', 'channel_select'].includes(item.type));
        const canAddToTarget = payload.type === 'button'
          ? targetRow && !targetIsSelect && targetRow.components.length < 5
          : targetRow && targetRow.components.length === 0;
        const component = payload.type === 'button'
          ? createMessageButton('primary', `Button ${(canAddToTarget ? targetRow.components.length : 0) + 1}`)
          : createStringSelect();

        if (canAddToTarget) {
          onComponentsChange?.((current) => current.map((row) => row.id === targetRow.id
            ? { ...row, components: [...row.components, component] }
            : row));
          focusComponentRow(targetRow.id, component.id);
        } else {
          const row = createComponentRow();
          row.components = [component];
          onComponentsChange?.((current) => current.length < 5 ? insertPreviewItem(current, row, targetMarker) : current);
          if (components.length < 5) focusComponentRow(row.id, component.id);
        }
      }
    } else if (payload.kind === 'palette' && payload.scope === 'embed') {
      const block = createEmbedBlock(payload.type);
      onBlocksChange?.((current) => {
        const isRepeated = payload.type !== 'field' && current.some((item) => item.type === payload.type);
        const isFull = payload.type === 'field' && current.filter((item) => item.type === 'field').length >= 25;
        if (isRepeated || isFull || (payload.type === 'timestamp' && !current.some((item) => item.type === 'footer'))) return current;
        return insertPreviewItem(current, block, targetMarker);
      });
    }
    setPreviewDropTarget(null);
  };
  desktopPointerDragHandlersRef.current = {
    getPreviewDropTarget,
    handlePreviewDrop,
    getEmbedBlockInsertIndex: (hit, clientY) => {
      const targetBlock = hit?.closest('.embed-subnode[data-embed-block-id]');
      if (!targetBlock) return blocks.length;
      const targetIndex = blocks.findIndex((block) => block.id === targetBlock.dataset.embedBlockId);
      if (targetIndex < 0) return blocks.length;
      const bounds = targetBlock.getBoundingClientRect();
      return targetIndex + Number(clientY >= bounds.top + bounds.height / 2);
    }
  };
  const beginDesktopPointerDrag = (event) => {
    if (!desktopPointerDragFallback || event.button !== 0 || event.isPrimary === false) return;
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const paletteSource = target.closest('[data-studio-palette-drag]');
    let payload = null;
    let sourceElement = paletteSource;
    if (paletteSource) {
      try { payload = JSON.parse(paletteSource.dataset.studioPaletteDrag || 'null'); } catch { payload = null; }
      if (!payload || paletteSource.matches(':disabled')) return;
    } else {
      if (target.closest('input, textarea, select, [contenteditable="true"], .studio-preview-block-controls')) return;
      const previewSource = target.closest('[data-preview-block-id][data-preview-scope]');
      if (!previewSource) return;
      const scope = previewSource.dataset.previewScope;
      if (scope === 'embed' && activeTab !== 'embed' || scope !== 'embed' && activeTab !== 'components') return;
      payload = { kind: 'move', scope, id: previewSource.dataset.previewBlockId };
      sourceElement = previewSource;
    }
    if (!payload?.scope || !payload?.kind || !sourceElement) return;
    desktopPointerDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      clientX: event.clientX,
      clientY: event.clientY,
      payload,
      sourceElement,
      active: false
    };
  };
  const handleDesktopStudioClickCapture = (event) => {
    if (!suppressStudioClickRef.current) return;
    suppressStudioClickRef.current = false;
    event.preventDefault();
    event.stopPropagation();
  };
  useEffect(() => {
    if (!desktopPointerDragFallback) return undefined;
    const clearDrag = () => {
      desktopPointerDragRef.current = null;
      previewDragRef.current = null;
      studioRootRef.current?.querySelectorAll('.embed-block-list.is-pointer-drop-target').forEach((list) => list.classList.remove('is-pointer-drop-target'));
      setDesktopPointerDrag(null);
      setPreviewDropTarget(null);
    };
    const onPointerMove = (event) => {
      const drag = desktopPointerDragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      if (!drag.active && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 6) return;
      if (event.cancelable) event.preventDefault();
      drag.active = true;
      drag.clientX = event.clientX;
      drag.clientY = event.clientY;
      previewDragRef.current = drag.payload;
      setDesktopPointerDrag({ payload: drag.payload, clientX: event.clientX, clientY: event.clientY });
      const hit = document.elementFromPoint(event.clientX, event.clientY);
      const studioRoot = studioRootRef.current;
      const embedList = hit?.closest('.embed-block-list');
      studioRoot?.querySelectorAll('.embed-block-list.is-pointer-drop-target').forEach((list) => {
        if (list !== embedList || drag.payload.kind !== 'palette' || drag.payload.scope !== 'embed') list.classList.remove('is-pointer-drop-target');
      });
      if (drag.payload.kind === 'palette' && drag.payload.scope === 'embed' && embedList && studioRoot?.contains(embedList)) {
        embedList.classList.add('is-pointer-drop-target');
      }
      const preview = studioRoot?.querySelector('.embed-studio-preview');
      if (!hit || !preview?.contains(hit)) {
        setPreviewDropTarget(null);
        return;
      }
      let marker = desktopPointerDragHandlersRef.current.getPreviewDropTarget({ target: hit, clientY: event.clientY });
      if (drag.payload.scope && marker.scope !== drag.payload.scope) marker = { id: null, scope: drag.payload.scope, placement: 'end' };
      setPreviewDropTarget((current) => current?.id === marker.id && current?.scope === marker.scope && current?.placement === marker.placement ? current : marker);
    };
    const onPointerUp = (event) => {
      const drag = desktopPointerDragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      if (drag.active) {
        if (event.cancelable) event.preventDefault();
        suppressStudioClickRef.current = true;
        window.setTimeout(() => { suppressStudioClickRef.current = false; }, 0);
        const hit = document.elementFromPoint(event.clientX, event.clientY);
        const studioRoot = studioRootRef.current;
        const embedList = hit?.closest('.embed-block-list');
        if (drag.payload.kind === 'palette' && drag.payload.scope === 'embed' && embedList && studioRoot?.contains(embedList)) {
          const index = desktopPointerDragHandlersRef.current.getEmbedBlockInsertIndex(hit, event.clientY);
          window.dispatchEvent(new CustomEvent('arc-embed-block-pointer-drop', { detail: { type: drag.payload.type, index } }));
        } else {
          const preview = studioRoot?.querySelector('.embed-studio-preview');
          if (hit && preview?.contains(hit)) {
            const transferType = drag.payload.kind === 'move' ? 'application/x-arc-studio-preview' : 'application/x-arc-studio-palette';
            const serialized = JSON.stringify(drag.payload);
            desktopPointerDragHandlersRef.current.handlePreviewDrop({
              preventDefault() {},
              target: hit,
              clientY: event.clientY,
              dataTransfer: { getData: (type) => type === transferType ? serialized : '', dropEffect: 'move' }
            });
          }
        }
      }
      clearDrag();
    };
    const onPointerCancel = (event) => {
      if (desktopPointerDragRef.current?.pointerId === event.pointerId) clearDrag();
    };
    window.addEventListener('pointermove', onPointerMove, { capture: true, passive: false });
    window.addEventListener('pointerup', onPointerUp, true);
    window.addEventListener('pointercancel', onPointerCancel, true);
    window.addEventListener('blur', clearDrag);
    return () => {
      window.removeEventListener('pointermove', onPointerMove, true);
      window.removeEventListener('pointerup', onPointerUp, true);
      window.removeEventListener('pointercancel', onPointerCancel, true);
      window.removeEventListener('blur', clearDrag);
    };
  }, [desktopPointerDragFallback]);
  const hasSelectedV2ActionRowControl = (block) => Boolean(selectedComponentId)
    && block?.type === 'action_row'
    && asV2Array(block.components).some((component) => component.id === selectedComponentId);
  const previewBlockClass = (id, scope = '') => {
    const selectedControlParentId = selectedComponentId ? findV2ControlParent(componentsV2Layout, selectedComponentId) : null;
    const selectedLegacyControlIsInRow = scope === 'components' && Boolean(selectedComponentId)
      && components.some((row) => row.id === id && row.components?.some((component) => component.id === selectedComponentId));
    const isSelected = !interactivePreview && (scope === 'embed'
      ? activeTab === 'embed' && focusedEmbedBlockId === id
      : scope === 'components-v2'
        ? activeTab === 'components' && componentsV2Enabled && selectedControlParentId !== id && focusedV2SectionItem?.blockId !== id && (focusedV2ItemId || focusedV2BlockId) === id
        : scope === 'components'
          ? activeTab === 'components' && !componentsV2Enabled && focusedComponentRowId === id && !selectedLegacyControlIsInRow
          : false);
    const isPointerDragging = desktopPointerDrag?.payload?.kind === 'move' && desktopPointerDrag.payload.scope === scope && desktopPointerDrag.payload.id === id;
    return `studio-preview-block${isSelected ? ' is-selected' : ''}${isPointerDragging ? ' is-dragging' : ''}${previewDropTarget?.id === id ? ` is-drop-${previewDropTarget.placement}` : ''}`;
  };
  const openButtonEditor = (target, button) => {
    if (readOnly || interactivePreview) return;
    if (target.scope === 'components-v2-accessory') {
      focusV2Block(target.blockId, { kind: 'accessory' });
      setSelectedComponentId(button?.id || null);
      return;
    }
    if (target.scope === 'components-v2') {
      focusV2Block(target.blockId);
      setSelectedComponentId(button.id);
      return;
    }
    focusComponentRow(target.rowId, button.id);
  };
  const openV2TextEditor = (blockId, textIndex = 0) => {
    if (readOnly || interactivePreview) return;
    focusV2Block(blockId, { kind: 'text', index: textIndex });
  };
  const initialDraftRef = React.useRef(JSON.stringify({ name, content, blocks, components, componentsV2Layout, componentsV2Enabled, attachments }));
  const requestNativeDiscard = useStudioDiscardConfirmation({ desktopMode, requestConfirmation, title: 'Discard studio changes?', subtitle: 'These edits have not been applied to the graph.', message: 'Your embed or component changes will be lost.', onClose });
  const closeStudio = async () => {
    const currentDraft = JSON.stringify({ name, content, blocks, components, componentsV2Layout, componentsV2Enabled, attachments: attachedFiles });
    if (currentDraft !== initialDraftRef.current) {
      if (await requestNativeDiscard()) return;
      setDiscardPromptOpen(true);
      return;
    }
    onClose?.();
  };
  useStudioEscape(closeStudio);
  useStudioSwitchClose('embed', closeStudio);

  useEffect(() => {
    setPreviewTheme(theme === 'light' ? 'light' : 'dark');
  }, [theme]);

  useEffect(() => {
    if (!expandedSelectMenuId) return undefined;
    const closeOnOutsidePointer = (event) => {
      const target = event.target instanceof Element ? event.target.closest('[data-preview-select-menu]') : null;
      if (target?.getAttribute('data-preview-select-menu') !== expandedSelectMenuId) setExpandedSelectMenuId(null);
    };
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setExpandedSelectMenuId(null);
      }
    };
    document.addEventListener('pointerdown', closeOnOutsidePointer, true);
    document.addEventListener('keydown', closeOnEscape, true);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePointer, true);
      document.removeEventListener('keydown', closeOnEscape, true);
    };
  }, [expandedSelectMenuId]);

  useEffect(() => {
    const restoredTab = initialViewState?.activeTab || initialTab;
    if (restoredTab === 'embed' || restoredTab === 'components') setActiveTab(restoredTab);
  }, [initialTab, initialViewState?.activeTab]);

  useEffect(() => {
    onViewStateChange?.({ activeTab, selectedComponentId, focusedEmbedBlockId, focusedV2BlockId, focusedV2ItemId, focusedV2SectionItem, focusedComponentRowId, focusIndex: focusedControlIndexRef.current });
  }, [activeTab, selectedComponentId, focusedEmbedBlockId, focusedV2BlockId, focusedV2ItemId, focusedV2SectionItem, focusedComponentRowId, onViewStateChange]);

  useEffect(() => {
    if (restoredFocusRef.current || !Number.isInteger(initialViewState?.focusIndex) || initialViewState.focusIndex < 0) return;
    restoredFocusRef.current = true;
    const frame = requestAnimationFrame(() => {
      const controls = studioRootRef.current?.querySelectorAll('input:not([type="file"]), textarea, button, [role="combobox"]');
      controls?.[initialViewState.focusIndex]?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    setAttachedFiles((current) => (attachments || []).map((file) => {
      const local = current.find((item) => String(item.filename || '').toLowerCase() === String(file.filename || '').toLowerCase());
      return { ...file, ...(file?.data ? {} : local?.data ? { data: local.data } : {}) };
    }));
  }, [attachments]);

  useEffect(() => {
    if (!thumbnailContextMenu) return undefined;
    const close = (event) => {
      if (event.type === 'keydown' && event.key !== 'Escape') return;
      if (event.type === 'pointerdown' && event.target instanceof Element && event.target.closest('.embed-thumbnail-context-menu')) return;
      setThumbnailContextMenu(null);
    };
    window.addEventListener('pointerdown', close, true);
    window.addEventListener('keydown', close, true);
    const removePageBlurListener = onPageBlur(() => setThumbnailContextMenu(null));
    return () => {
      window.removeEventListener('pointerdown', close, true);
      window.removeEventListener('keydown', close, true);
      removePageBlurListener();
    };
  }, [thumbnailContextMenu]);

  useEffect(() => {
    if (!v2ContainerContextMenu) return undefined;
    const close = (event) => {
      if (event.type === 'keydown' && event.key !== 'Escape') return;
      if (event.type === 'pointerdown' && event.target instanceof Node && v2ContainerContextMenuRef.current?.contains(event.target)) return;
      setV2ContainerContextMenu(null);
    };
    window.addEventListener('pointerdown', close, true);
    window.addEventListener('keydown', close, true);
    const removePageBlurListener = onPageBlur(() => setV2ContainerContextMenu(null));
    return () => {
      window.removeEventListener('pointerdown', close, true);
      window.removeEventListener('keydown', close, true);
      removePageBlurListener();
    };
  }, [v2ContainerContextMenu]);

  useEffect(() => {
    if (!galleryViewer) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeGalleryViewer();
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        const gallery = findV2Block(componentsV2Layout, galleryViewer.blockId);
        const itemCount = gallery?.items?.length || 0;
        if (!itemCount) return;
        event.preventDefault();
        const delta = event.key === 'ArrowRight' ? 1 : -1;
        setGalleryViewer((current) => current ? { ...current, index: (current.index + delta + itemCount) % itemCount } : current);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [closeGalleryViewer, galleryViewer, componentsV2Layout]);

  useEffect(() => { setGalleryZoom(null); }, [galleryViewer?.blockId, galleryViewer?.index]);

  useEffect(() => {
    const handleKeyDown = (event) => { if (event.key === 'Shift') setGalleryShiftHeld(true); };
    const handleKeyUp = (event) => { if (event.key === 'Shift') setGalleryShiftHeld(false); };
    const clearShift = () => setGalleryShiftHeld(false);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', clearShift);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', clearShift);
    };
  }, []);

  useEffect(() => () => {
    window.clearTimeout(attachmentStatusCollapseTimerRef.current);
    window.clearTimeout(attachmentStatusDismissTimerRef.current);
    window.clearTimeout(galleryCloseTimerRef.current);
  }, []);

  const toggleGalleryZoom = (event) => {
    if (galleryZoom?.blockId === galleryViewer?.blockId && galleryZoom?.index === galleryViewer?.index) {
      setGalleryZoom(null);
      return;
    }
    const image = event.currentTarget.querySelector('.discord-gallery-lightbox-image');
    const bounds = image?.getBoundingClientRect();
    const originX = bounds?.width ? Math.max(0, Math.min(100, ((event.clientX - bounds.left) / bounds.width) * 100)) : 50;
    const originY = bounds?.height ? Math.max(0, Math.min(100, ((event.clientY - bounds.top) / bounds.height) * 100)) : 50;
    setGalleryZoom({ blockId: galleryViewer.blockId, index: galleryViewer.index, originX, originY });
  };

  const handleGalleryZoomKeyDown = (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    if (galleryZoom?.blockId === galleryViewer?.blockId && galleryZoom?.index === galleryViewer?.index) setGalleryZoom(null);
    else setGalleryZoom({ blockId: galleryViewer.blockId, index: galleryViewer.index, originX: 50, originY: 50 });
  };

  const isBotConnected = botStatus === 'ONLINE' || Boolean(botProfile?.username);
  const botDisplayName = isBotConnected
    ? (botProfile?.application?.name || botProfile?.username || 'Bot')
    : 'ARC Studio';
  const appRoot = document.querySelector('.app-root');
  const fallbackAppIcon = getAppIconPath(appRoot?.dataset.colorTheme, appRoot?.dataset.appIconTheme, appRoot?.dataset.releaseChannel, 128);
  const botAvatarUrl = isBotConnected && botProfile?.id && botProfile?.avatar
    ? `https://cdn.discordapp.com/avatars/${botProfile.id}/${botProfile.avatar}.png?size=128`
    : fallbackAppIcon;

  const items = getEmbedBlocks({ blocks });
  useEffect(() => {
    if (focusedEmbedBlockId && !items.some((block) => block.id === focusedEmbedBlockId)) setFocusedEmbedBlockId(null);
  }, [items, focusedEmbedBlockId]);
  useEffect(() => {
    if (focusedComponentRowId && !components.some((row) => row.id === focusedComponentRowId)) setFocusedComponentRowId(null);
  }, [components, focusedComponentRowId]);
  useEffect(() => {
    if (focusedV2BlockId && !componentsV2Layout.some((block) => block.id === focusedV2BlockId)) setFocusedV2BlockId(null);
  }, [componentsV2Layout, focusedV2BlockId]);
  useEffect(() => {
    if (focusedV2ItemId && !findV2Block(componentsV2Layout, focusedV2ItemId)) setFocusedV2ItemId(null);
  }, [componentsV2Layout, focusedV2ItemId]);
  useEffect(() => {
    if (!focusedV2SectionItem) return;
    const block = findV2Block(componentsV2Layout, focusedV2SectionItem.blockId);
    if (!block || block.type !== 'section') {
      setFocusedV2SectionItem(null);
      return;
    }
    const textCount = Array.isArray(block.texts) ? block.texts.length : 0;
    if (focusedV2SectionItem.kind === 'text' && textCount && focusedV2SectionItem.index >= textCount) {
      setFocusedV2SectionItem({ ...focusedV2SectionItem, index: textCount - 1 });
    }
  }, [componentsV2Layout, focusedV2SectionItem]);
  const wireFor = (block, key) => wiredFields?.[`block_${block?.id}_${key}`] || null;
  const previewItems = items.map((block) => {
    const preview = { ...block };
    const keys = block.type === 'title' || block.type === 'description' || block.type === 'color' || block.type === 'timestamp' ? ['value']
      : block.type === 'field' ? ['name', 'value']
        : block.type === 'author' ? ['name', 'url', 'icon']
          : block.type === 'footer' ? ['text', 'icon']
            : ['image', 'thumbnail', 'url'].includes(block.type) ? ['url'] : [];
    for (const key of keys) {
      const wire = wireFor(block, key);
      if (wire) preview[key] = wire.token;
    }
    if (block.type === 'timestamp' && wireFor(block, 'value')) preview.now = false;
    return preview;
  });
  const title = previewItems.find((block) => block.type === 'title')?.value;
  const description = previewItems.find((block) => block.type === 'description')?.value;
  const author = previewItems.find((block) => block.type === 'author');
  const footer = previewItems.find((block) => block.type === 'footer');
  const timestampBlock = footer ? previewItems.find((block) => block.type === 'timestamp') : null;
  const timestampWire = timestampBlock && wireFor(timestampBlock, 'value');
  const timestamp = timestampWire ? '' : timestampBlock?.now ? new Date().toISOString() : timestampBlock?.value;
  const timestampLabel = timestampWire?.token || (timestamp && !Number.isNaN(new Date(timestamp).getTime())
    ? new Date(timestamp).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
    : '');
  const imageBlock = previewItems.find((block) => block.type === 'image');
  const thumbnailBlock = previewItems.find((block) => block.type === 'thumbnail');
  const imageWire = imageBlock && wireFor(imageBlock, 'url');
  const thumbnailWire = thumbnailBlock && wireFor(thumbnailBlock, 'url');
  const image = imageWire ? '' : imageBlock?.url;
  const thumbnail = thumbnailWire ? '' : thumbnailBlock?.url;
  const colorBlock = previewItems.find((block) => block.type === 'color');
  const colorWire = colorBlock && wireFor(colorBlock, 'value');
  const color = colorWire ? (items.find((block) => block.type === 'color')?.value || '') : colorBlock ? (colorBlock.value || '') : '';
  const fields = previewItems.filter((block) => block.type === 'field');

  const textCount = items.reduce((total, block) => {
    if (block.type === 'title' || block.type === 'description') return total + String(block.value || '').length;
    if (block.type === 'field') return total + String(block.name || '').length + String(block.value || '').length;
    if (block.type === 'author') return total + String(block.name || '').length;
    if (block.type === 'footer') return total + String(block.text || '').length;
    return total;
  }, 0);

  const validation = {};
  const setError = (block, key, message) => {
    validation[block.id] = { ...validation[block.id], [key]: message };
  };

  const validUrl = (value, allowAttachment = false) => {
    const normalized = String(value || '').trim();
    if (!normalized) return true;
    const withoutTemplates = normalized.replace(/\{\{[^{}]+\}\}/g, '');
    if (withoutTemplates !== normalized && !/[{}]/.test(withoutTemplates)) return true;
    if (allowAttachment && /^attachment:\/\/[^?#\r\n]{1,100}$/.test(normalized)) return true;
    try {
      return ['http:', 'https:'].includes(new URL(normalized).protocol);
    } catch {
      return false;
    }
  };

  for (const block of items) {
    if (block.type === 'field') {
      if (!String(block.name || '').trim()) setError(block, 'name', 'Field name is required.');
      if (!String(block.value || '').trim()) setError(block, 'value', 'Field value is required.');
    }
    for (const key of ['url', 'icon']) {
      if (block[key] && ['url', 'image', 'thumbnail', 'author', 'footer'].includes(block.type) && !validUrl(block[key], ['image', 'thumbnail'].includes(block.type))) {
        setError(block, key, 'Enter an HTTP or HTTPS URL. For attached images, use attachment://filename.');
      }
    }
  }

  const componentErrors = [];
  const addComponentError = (message, rowId = null, componentId = null, field = null) => {
    componentErrors.push({ message, rowId, componentId, field });
  };
  const selectTypes = new Set(['string_select', 'user_select', 'role_select', 'mentionable_select', 'channel_select']);
  const customIds = new Set();

  if (components.length > 5) addComponentError('Discord messages support up to 5 action rows.', components[5]?.id || components[0]?.id);

  components.slice(0, 5).forEach((row, rowIndex) => {
    const rowItems = Array.isArray(row.components) ? row.components : [];
    if (!rowItems.length) addComponentError(`Action row ${rowIndex + 1} needs a button or select menu.`, row.id);
    if (rowItems.length > 5) addComponentError(`Action row ${rowIndex + 1} supports up to 5 components.`, row.id);
    const select = rowItems.find((item) => selectTypes.has(item.type));
    if (select && (rowItems.length !== 1 || (rowItems.length && rowItems[0] !== select))) {
      addComponentError(`Action row ${rowIndex + 1}: a select menu must be the only component in its row.`, row.id, select?.id);
    }

    rowItems.forEach((component, componentIndex) => {
      const label = `Row ${rowIndex + 1}, component ${componentIndex + 1}`;
      if (selectTypes.has(component.type)) {
        if (!String(component.customId || '').trim()) addComponentError(`${label}: enter a custom ID for the select menu.`, row.id, component.id, 'customId');
        if (component.type === 'string_select') {
          if (!component.options?.length || component.options.length > 25) addComponentError(`${label}: add between 1 and 25 options.`, row.id, component.id, 'options');
          if (component.options?.some((option) => !String(option.label || '').trim() || !String(option.value || '').trim())) {
            addComponentError(`${label}: every option needs a label and value.`, row.id, component.id, 'options');
          }
          if (new Set((component.options || []).map((option) => option.value)).size !== (component.options || []).length) {
            addComponentError(`${label}: option values must be unique.`, row.id, component.id, 'options');
          }
          if ((component.options || []).length && Number(component.maxValues) > component.options.length) {
            addComponentError(`${label}: maximum selections cannot exceed the number of options.`, row.id, component.id, 'maxValues');
          }
        }
        if (Number(component.minValues) > Number(component.maxValues)) {
          addComponentError(`${label}: minimum selections cannot exceed maximum selections.`, row.id, component.id, 'minValues');
        }
        const customId = String(component.customId || '').trim();
        if (customId && customIds.has(customId)) addComponentError(`${label}: custom IDs must be unique in the message.`, row.id, component.id, 'customId');
        if (customId) customIds.add(customId);
      } else if (component.style === 'link') {
        if (!String(component.label || '').trim()) addComponentError(`${label}: enter a button label.`, row.id, component.id, 'label');
        if (!String(component.url || '').trim() || !validUrl(component.url)) addComponentError(`${label}: enter a valid HTTP or HTTPS URL.`, row.id, component.id, 'url');
      } else {
        if (!String(component.label || '').trim()) addComponentError(`${label}: enter a button label.`, row.id, component.id, 'label');
        const customId = String(component.customId || '').trim();
        if (!customId) addComponentError(`${label}: enter a custom ID for the button.`, row.id, component.id, 'customId');
        if (customId && customIds.has(customId)) addComponentError(`${label}: custom IDs must be unique in the message.`, row.id, component.id, 'customId');
        if (customId) customIds.add(customId);
      }
    });
  });

  const v2ComponentErrors = [];
  const v2ComponentIssues = [];
  const v2GlobalComponentErrors = [];
  const addV2Issue = (block, message, target = 'block', index = null) => {
    v2ComponentErrors.push(message);
    if (block?.id) v2ComponentIssues.push({ blockId: block.id, target, index, message });
    else v2GlobalComponentErrors.push(message);
  };
  const addV2GlobalError = (message) => {
    v2ComponentErrors.push(message);
    v2GlobalComponentErrors.push(message);
  };
  const addV2CustomId = (value, label, block) => {
    const customId = String(value || '').trim();
    if (!customId) {
      addV2Issue(block, `${label} needs a custom ID.`);
      return;
    }
    if (customId.length > 100) addV2Issue(block, `${label} custom ID exceeds 100 characters.`);
    if (customIds.has(customId)) addV2Issue(block, `${label} custom ID must be unique in the message.`);
    customIds.add(customId);
  };
  let v2ComponentCount = 0;
  let v2TextLength = 0;
  const validateOverflowMenu = (menu, label, block) => {
    const groups = Array.isArray(menu.groups) ? menu.groups : [];
    const actions = groups.flatMap((group) => Array.isArray(group.components) ? group.components : []);
    v2ComponentCount += actions.length;
    if (groups.length < 1 || groups.length > 8) addV2Issue(block, `${label} needs 1 to 8 groups.`);
    if (actions.length < 1 || actions.length > 8) addV2Issue(block, `${label} needs 1 to 8 menu actions.`);
    groups.forEach((group, groupIndex) => {
      if (group.label && (!String(group.label).trim() || String(group.label).length > 80)) addV2Issue(block, `${label}, group ${groupIndex + 1} label must be 1 to 80 characters when provided.`);
      if (!group.components?.length) addV2Issue(block, `${label}, group ${groupIndex + 1} needs an action.`);
      (group.components || []).forEach((item, itemIndex) => {
        const actionLabel = `${label}, action ${itemIndex + 1}`;
        if (!String(item.label || '').trim() || String(item.label || '').length > 80) addV2Issue(block, `${actionLabel} needs a label of at most 80 characters.`);
        if (String(item.description || '').length > 100) addV2Issue(block, `${actionLabel} description exceeds 100 characters.`);
        if (!['default', 'danger', 'link'].includes(item.style || 'default')) addV2Issue(block, `${actionLabel} uses an unsupported style.`);
        if (item.style === 'link') {
          if (!validUrl(item.url)) addV2Issue(block, `${actionLabel} needs a valid HTTP or HTTPS URL.`);
        } else {
          addV2CustomId(item.customId, actionLabel, block);
        }
      });
    });
  };
  const validateV2 = (layout, location = 'Message') => {
    for (const [index, block] of (Array.isArray(layout) ? layout : []).entries()) {
      v2ComponentCount += 1;
      const blockTypeLabel = ({
        text_display: 'Text Display',
        section: 'Section',
        separator: 'Separator',
        media_gallery: 'Media Gallery',
        file: 'File',
        action_row: 'Action Row',
        container: 'Container',
        collapsible: 'Collapsible'
      })[block.type] || 'Block';
      const label = location === 'Message'
        ? `${blockTypeLabel} ${index + 1}`
        : `${location} > ${blockTypeLabel} ${index + 1}`;
      if (block.type === 'text_display') {
        const text = String(block.content || '');
        v2TextLength += text.length;
        if (!text.trim()) addV2Issue(block, `${label} needs text.`);
        if (text.length > 4000) addV2Issue(block, `${label} exceeds 4,000 characters.`);
      }
      if (block.type === 'section') {
        v2ComponentCount += (block.texts || []).length + (block.accessory ? 1 : 0);
        for (const text of block.texts || []) v2TextLength += String(text || '').length;
        const sectionTexts = Array.isArray(block.texts) ? block.texts : [];
        const firstEmptyTextIndex = sectionTexts.findIndex((text) => !String(text || '').trim());
        if (sectionTexts.length < 1 || sectionTexts.length > 3 || firstEmptyTextIndex >= 0) {
          const invalidTextIndex = firstEmptyTextIndex >= 0 ? firstEmptyTextIndex : sectionTexts.length > 3 ? 3 : 0;
          addV2Issue(block, `${label} needs 1 to 3 nonempty text blocks.`, 'text', invalidTextIndex);
        }
        if (!['button', 'thumbnail', 'overflow_menu'].includes(block.accessory?.type)) addV2Issue(block, `${label} needs a button, thumbnail, or overflow menu accessory.`, 'accessory');
        if (block.accessory?.type === 'button' && block.accessory.style !== 'link') addV2CustomId(block.accessory.customId, `${label} button`, block);
        if (block.accessory?.type === 'button' && block.accessory.style === 'link' && !validUrl(block.accessory.url)) addV2Issue(block, `${label} link button needs a valid URL.`, 'accessory');
        if (block.accessory?.type === 'thumbnail' && !String(block.accessory.url || '').trim()) addV2Issue(block, `${label} thumbnail needs an image URL.`, 'accessory');
        if (block.accessory?.type === 'overflow_menu') validateOverflowMenu(block.accessory, `${label} overflow menu`, block);
      }
      if (block.type === 'media_gallery') {
        if (!block.items?.length || block.items.length > 10) addV2Issue(block, `${label} needs 1 to 10 media URLs.`);
        (block.items || []).forEach((item, itemIndex) => {
          if (!String(item.url || '').trim()) addV2Issue(block, `${label}, item ${itemIndex + 1}, needs a media URL.`, 'media', itemIndex);
        });
      }
      if (block.type === 'file' && !/^attachment:\/\/[^\s?#]{1,100}$/i.test(String(block.url || ''))) addV2Issue(block, `${label} needs an attachment:// file URL.`);
      if (block.type === 'action_row') {
        v2ComponentCount += (block.components || []).length;
        if (!block.components?.length || block.components.length > 5) addV2Issue(block, `${label} needs up to 5 controls.`);
        if (block.components.some((item) => ['string_select', 'user_select', 'role_select', 'mentionable_select', 'channel_select'].includes(item.type)) && block.components.length !== 1) addV2Issue(block, `${label} can contain only one select menu.`);
        if (block.components.some((item) => ['string_select', 'user_select', 'role_select', 'mentionable_select', 'channel_select'].includes(item.type) ? !String(item.customId || '').trim() : item.type !== 'overflow_menu' && (!String(item.label || '').trim() || (item.style === 'link' ? !validUrl(item.url) : !String(item.customId || '').trim())))) addV2Issue(block, `${label} controls need valid labels, custom IDs, or link URLs.`);
        (block.components || []).forEach((item, itemIndex) => {
          if (item.type === 'button' && item.style !== 'link') addV2CustomId(item.customId, `${label}, button ${itemIndex + 1}`, block);
          if (selectTypes.has(item.type)) addV2CustomId(item.customId, `${label}, select ${itemIndex + 1}`, block);
        });
        (block.components || []).filter((item) => item.type === 'overflow_menu').forEach((menu) => validateOverflowMenu(menu, `${label} overflow menu`, block));
      }
      if (block.type === 'container' && block.children?.length > 10) addV2Issue(block, `${label} supports up to 10 child blocks.`);
      if (block.type === 'container') validateV2(block.children, label);
      if (block.type === 'collapsible') {
        const items = Array.isArray(block.items) ? block.items : [];
        if (items.length < 1 || items.length > 10) addV2Issue(block, `${label} needs 1 to 10 items.`);
        items.forEach((item, itemIndex) => {
          const itemLabel = String(item.label || '');
          const itemDescription = String(item.description || '');
          const itemLocation = `${label}, item ${itemIndex + 1}`;
          if (!itemLabel.trim() || itemLabel.length > 100) addV2Issue(block, `${itemLocation} label must be 1 to 100 characters.`, 'collapsible-item', itemIndex);
          if (itemDescription.length > 100) addV2Issue(block, `${itemLocation} description exceeds 100 characters.`, 'collapsible-item', itemIndex);
          if (!item.components?.length) addV2Issue(block, `${itemLocation} needs at least one component.`, 'collapsible-item', itemIndex);
          if ((item.components || []).some((child) => !V2_COLLAPSIBLE_CHILD_TYPES.has(child.type))) addV2Issue(block, `${itemLocation} contains a component that is not supported in a collapsible.`, 'collapsible-item', itemIndex);
          validateV2(item.components, itemLocation);
        });
      }
    }
  };
  if (componentsV2Enabled) {
    if (String(content || '').trim() || blocks.length || isContentWired || isEmbedWired) addV2GlobalError('Components V2 cannot include message content or embeds. Clear those values and wires first.');
    if (!componentsV2Layout.length) addV2GlobalError('Add at least one Components V2 block.');
    validateV2(componentsV2Layout);
    if (v2ComponentCount > 40) addV2GlobalError('A Components V2 message supports up to 40 components.');
    if (v2TextLength > 4000) addV2GlobalError('Text Display content across the message exceeds 4,000 characters.');
    if (countV2Attachments(componentsV2Layout) > 10) addV2GlobalError('A message can contain at most 10 file attachments total.');
  }
  const selectedV2BlockId = focusedV2ItemId || focusedV2BlockId;
  const selectedV2Block = selectedV2BlockId ? findV2Block(componentsV2Layout, selectedV2BlockId) : null;
  const selectedV2BlockIds = new Set();
  const collectV2BlockIds = (block) => {
    if (!block?.id || selectedV2BlockIds.has(block.id)) return;
    selectedV2BlockIds.add(block.id);
    (block.children || []).forEach(collectV2BlockIds);
    (block.items || []).forEach((item) => (item.components || []).forEach(collectV2BlockIds));
  };
  if (selectedV2Block) collectV2BlockIds(selectedV2Block);
  const visibleV2ComponentIssues = selectedV2BlockId
    ? v2ComponentIssues.filter((issue) => selectedV2BlockIds.has(issue.blockId))
    : v2ComponentIssues;
  const visibleV2GlobalErrors = selectedV2BlockId ? [] : v2GlobalComponentErrors;
  const hasValidationErrors = (!componentsV2Enabled && (textCount > 6000 || Object.keys(validation).length > 0 || componentErrors.length > 0)) || v2ComponentErrors.length > 0;
  const saveDisabledTitle = hasValidationErrors ? 'Fix the highlighted issues before saving.' : undefined;
  const webhookBlockingMessage = webhookUnsupportedControls.length
    ? `${webhookUnsupportedControls.slice(0, 3).join(', ')}${webhookUnsupportedControls.length > 3 ? ` and ${webhookUnsupportedControls.length - 3} more` : ''} need bot interaction handling. Webhooks can send link buttons and link-only overflow menus, but not custom ID controls or select menus.`
    : componentsV2Enabled && v2ComponentErrors.length
      ? v2ComponentErrors.slice(0, 3).join(' ')
      : '';
  useEffect(() => { onIssuesChange?.(hasValidationErrors); }, [hasValidationErrors, onIssuesChange]);

  const safePreviewUrl = (value) => {
    const normalized = String(value || '').trim();
    if (!validUrl(normalized)) return '';
    try { return new URL(normalized).href; } catch { return ''; }
  };
  const attachmentName = (value) => /^attachment:\/\/(.+)$/.exec(String(value || ''))?.[1] || '';
  const thumbnailUrl = safePreviewUrl(thumbnail);
  const resolvePreviewImageSource = (value) => {
    const filename = attachmentName(value);
    if (filename) {
      const attachment = attachedFiles.find((file) => String(file.filename || '').toLowerCase() === filename.toLowerCase());
      const asset = mediaAssets.find((file) => String(file.filename || '').toLowerCase() === filename.toLowerCase());
      if (attachment && isSafeImageMedia(attachment)) return attachment.data || asset?.preview || '';
      if (asset && isSafeImageMedia(asset)) return asset.preview || '';
      return '';
    }
    return safePreviewUrl(value);
  };
  const mediaForUrl = (value) => {
    const filename = attachmentName(value).toLowerCase();
    const attachment = attachedFiles.find((file) => String(file.filename || '').toLowerCase() === filename);
    const asset = mediaAssets.find((file) => String(file.filename || '').toLowerCase() === filename);
    return { file: attachment || asset, asset };
  };
  const attachMediaAsset = (asset) => {
    if (!asset?.id) return;
    setAttachedFiles((current) => {
      const next = [...current.filter((file) => file.id !== asset.id && String(file.filename || '').toLowerCase() !== String(asset.filename || '').toLowerCase()), { ...asset, description: '' }];
      onAttachmentsChange?.(next);
      return next;
    });
  };

  useEffect(() => {
    if (!galleryViewer || !onLoadMediaContent) return;
    const gallery = findV2Block(componentsV2Layout, galleryViewer.blockId);
    const item = gallery?.items?.[galleryViewer.index];
    if (!item) return;
    const { file, asset } = mediaForUrl(item.url);
    const isVideo = String(file?.contentType || asset?.contentType || '').startsWith('video/');
    const assetId = file?.assetId || file?.id || asset?.id;
    if (!isVideo || !assetId || file?.data || loadedMediaById[assetId]) return;
    let cancelled = false;
    onLoadMediaContent({ id: assetId }).then((content) => { if (!cancelled) setLoadedMediaById((current) => ({ ...current, [assetId]: content })); }).catch(() => { });
    return () => { cancelled = true; };
  }, [galleryViewer, componentsV2Layout, attachedFiles, mediaAssets, onLoadMediaContent, loadedMediaById]);
  const attachedImage = attachmentName(image);
  const attachedThumbnail = attachmentName(thumbnail);
  const titleUrlBlock = previewItems.find((block) => block.type === 'url');
  const titleUrlWire = titleUrlBlock && wireFor(titleUrlBlock, 'url');
  const titleLink = safePreviewUrl(titleUrlBlock?.url);
  const authorLink = safePreviewUrl(author?.url);
  const authorUrlWire = author && wireFor(author, 'url');
  const authorIconWire = author && wireFor(author, 'icon');
  const footerIconWire = footer && wireFor(footer, 'icon');

  const hasEmbedContent = Boolean(
    title || description || fields.length || author?.name || footer?.text || timestampLabel || thumbnailBlock ||
    safePreviewUrl(image) || safePreviewUrl(thumbnail) || attachedImage || attachedThumbnail || Object.keys(wiredFields || {}).length > 0
  );

  const focusEditorBlock = (blockOrType) => {
    selectTab('embed');
    setFocusedComponentRowId(null);
    setFocusedV2BlockId(null);
    setFocusedV2ItemId(null);
    setFocusedV2SectionItem(null);
    const block = typeof blockOrType === 'string' ? previewItems.find((item) => item.type === blockOrType) : blockOrType;
    setFocusedEmbedBlockId(block?.id || null);
    setTimeout(() => {
      const el = typeof blockOrType === 'string'
        ? document.querySelector(`.embed-subnode[data-embed-block-type="${blockOrType}"]`)
        : document.getElementById(`embed_block_${blockOrType?.id}`);
      if (el?.classList.contains('is-collapsed')) el.querySelector('.embed-subnode-header')?.click();
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 50);
  };

  const openEmbedTextEditor = (block, key, label, maxLength) => {
    if (readOnly || interactivePreview) return;
    focusEditorBlock(block);
    if (wireFor(block, key)) return;
  };

  const focusEmbedIssue = (blockId, key) => {
    const block = items.find((item) => item.id === blockId);
    if (!block) return;
    focusEditorBlock(block);
    window.setTimeout(() => {
      const root = document.getElementById(`embed_block_${blockId}`);
      if (root?.classList.contains('is-collapsed')) root.querySelector('.embed-subnode-header')?.click();
      const field = root?.querySelector(`[data-embed-field="${key}"]`);
      field?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      field?.querySelector('input, textarea, button')?.focus({ preventScroll: true });
    }, 100);
  };

  const focusComponent = (componentId) => {
    selectTab('components');
    setFocusedEmbedBlockId(null);
    setFocusedV2BlockId(null);
    setFocusedV2ItemId(null);
    setFocusedV2SectionItem(null);
    setSelectedComponentId(componentId);
    const row = components.find((item) => item.components?.some((component) => component.id === componentId));
    setFocusedComponentRowId(row?.id || null);
  };

  const focusV2Block = (blockId, sectionItem = null) => {
    const findTopLevel = (nodes, targetId, parent = null) => {
      for (const block of asV2Array(nodes)) {
        if (block.id === targetId) return parent || block;
        const nested = findTopLevel(block.children, targetId, parent || block);
        if (nested) return nested;
        for (const item of asV2Array(block.items)) {
          const itemNested = findTopLevel(item.components, targetId, parent || block);
          if (itemNested) return itemNested;
        }
      }
      return null;
    };
    const topLevelBlock = findTopLevel(componentsV2Layout, blockId);
    if (!topLevelBlock) return;
    const parentLocation = getV2ParentLocation(componentsV2Layout, blockId);
    if (parentLocation?.itemId) setExpandedCollapsibleItems((current) => ({ ...current, [parentLocation.itemId]: true }));
    selectTab('components');
    setFocusedEmbedBlockId(null);
    setFocusedComponentRowId(null);
    setSelectedComponentId(null);
    setFocusedV2BlockId(topLevelBlock.id);
    setFocusedV2ItemId(blockId);
    setFocusedV2SectionItem(sectionItem ? { blockId, ...sectionItem } : null);
    setTimeout(() => window.dispatchEvent(new CustomEvent('arc-components-select-block', { detail: { id: blockId } })), 40);
  };

  const focusNewV2Block = (blockId) => {
    setFocusedEmbedBlockId(null);
    setFocusedComponentRowId(null);
    setSelectedComponentId(null);
    setFocusedV2BlockId(blockId);
    setFocusedV2ItemId(null);
    setFocusedV2SectionItem(null);
  };

  const openV2ContainerContextMenu = (event, blockId) => {
    if (interactivePreview) return;
    if (event.target instanceof Element && event.target.closest('.studio-preview-nested-block')) return;
    event.preventDefault();
    event.stopPropagation();
    setV2ContainerContextMenu({ x: event.clientX, y: event.clientY, blockId });
  };

  const isV2SectionItemSelected = (blockId, kind, index = null) => focusedV2SectionItem?.blockId === blockId
    && focusedV2SectionItem.kind === kind
    && (kind !== 'text' || focusedV2SectionItem.index === index);
  const getV2Issue = (blockId, target = 'block', index = null) => v2ComponentIssues.find((issue) => issue.blockId === blockId && issue.target === target && (index === null || issue.index === index))
    || (target === 'block' ? v2ComponentIssues.find((issue) => issue.blockId === blockId) : null)
    || null;
  const focusV2Issue = (issue) => {
    if (!issue) return;
    const sectionItem = issue.target === 'accessory' ? { kind: 'accessory' }
      : issue.target === 'text' ? { kind: 'text', index: issue.index ?? 0 }
        : issue.target === 'media' ? { kind: 'media', index: issue.index ?? 0 }
          : null;
    focusV2Block(issue.blockId, sectionItem);
    if (issue.target === 'collapsible-item') {
      const block = findV2Block(componentsV2Layout, issue.blockId);
      const item = asV2Array(block?.items)[issue.index];
      if (item) setExpandedCollapsibleItems((current) => ({ ...current, [item.id || `${block.id}_item_${issue.index}`]: true }));
    }
    const targetId = issue.target === 'block' ? issue.blockId : `${issue.blockId}:${issue.target}${issue.index === null ? '' : `:${issue.index}`}`;
    window.setTimeout(() => {
      window.dispatchEvent(new CustomEvent('arc-components-focus-issue', { detail: { targetId } }));
      const target = [...(studioBodyRef.current?.querySelectorAll('[data-preview-validation-target]') || [])]
        .find((element) => element.dataset.previewValidationTarget === targetId);
      target?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
    }, 100);
  };

  const focusComponentRow = (rowId, componentId = null) => {
    selectTab('components');
    setFocusedEmbedBlockId(null);
    setFocusedV2BlockId(null);
    setFocusedV2ItemId(null);
    setFocusedV2SectionItem(null);
    setFocusedComponentRowId(rowId);
    setSelectedComponentId(componentId);
  };
  const focusComponentIssue = (issue) => {
    if (!issue) return;
    if (issue.componentId) focusComponent(issue.componentId);
    else if (issue.rowId) focusComponentRow(issue.rowId);
    else selectTab('components');
    window.setTimeout(() => {
      const editor = [...(studioBodyRef.current?.querySelectorAll('[data-component-id], [data-component-row-id]') || [])]
        .find((element) => issue.componentId
          ? element.dataset.componentId === issue.componentId
          : element.dataset.componentRowId === issue.rowId);
      const target = issue.field
        ? editor?.querySelector(`[data-component-field="${issue.field}"]`)
        : editor;
      target?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
      if (issue.field) target?.querySelector('input, textarea, button')?.focus({ preventScroll: true });
    }, 100);
  };
  const addButtonToRow = (rowId) => {
    const row = components.find((item) => item.id === rowId);
    const button = createMessageButton('primary', `Button ${(row?.components?.length || 0) + 1}`);
    onComponentsChange?.((current) => current.map((row) => row.id === rowId && row.components.length < 5
      ? { ...row, components: [...row.components, button] }
      : row));
    focusComponentRow(rowId, button.id);
  };
  const addV2ButtonToRow = (blockId) => {
    const row = findV2Block(componentsV2Layout, blockId);
    const button = createMessageButton('primary', `Button ${(row?.components?.length || 0) + 1}`);
    const appendToRow = (current) => (current || []).map((block) => {
      if (block.id === blockId && block.type === 'action_row' && (block.components || []).length < 5) {
        return { ...block, components: [...(block.components || []), button] };
      }
      return Array.isArray(block.children) ? { ...block, children: appendToRow(block.children) } : block;
    });
    onComponentsV2LayoutChange?.(appendToRow);
    focusV2Block(blockId);
    setSelectedComponentId(button.id);
  };
  const clearPreviewSelection = () => {
    setFocusedEmbedBlockId(null);
    setFocusedV2BlockId(null);
    setFocusedV2ItemId(null);
    setFocusedV2SectionItem(null);
    setFocusedComponentRowId(null);
    setSelectedComponentId(null);
  };
  const embedBlockHasWires = (blockId) => Object.keys(wiredFields || {}).some((pinId) => pinId.startsWith(`block_${blockId}_`));
  const removePreviewBlock = (scope, blockId) => {
    if (!blockId) return;
    if (scope === 'embed') {
      if (embedBlockHasWires(blockId)) return;
      const removed = items.find((block) => block.id === blockId);
      const remainingFields = items.filter((block) => block.type === 'field' && block.id !== blockId);
      const removedFieldIndex = items.filter((block) => block.type === 'field').findIndex((block) => block.id === blockId);
      onBlocksChange?.((current) => {
        const currentBlocks = Array.isArray(current) ? current : [];
        const currentRemoved = currentBlocks.find((block) => block.id === blockId);
        return currentBlocks.filter((block) => block.id !== blockId && !(currentRemoved?.type === 'footer' && block.type === 'timestamp'));
      });
      if (removed?.type === 'field' && remainingFields.length) {
        const nextField = remainingFields[Math.max(0, Math.min(removedFieldIndex - 1, remainingFields.length - 1))];
        focusEditorBlock(nextField);
        return;
      }
    } else if (scope === 'components-v2') {
      const removeNested = (current) => (current || []).filter((block) => block.id !== blockId).map((block) => ({
        ...block,
        ...(Array.isArray(block.children) ? { children: removeNested(block.children) } : {}),
        ...(Array.isArray(block.items) ? { items: block.items.map((item) => ({ ...item, components: removeNested(item.components) })) } : {})
      }));
      onComponentsV2LayoutChange?.(removeNested);
    } else if (scope === 'components') {
      onComponentsChange?.((current) => current.filter((row) => row.id !== blockId));
    }
    clearPreviewSelection();
  };
  const removePreviewComponent = (scope, parentId, componentId, componentIndex = -1) => {
    if (!parentId || (scope !== 'components-v2-accessory' && !componentId && componentIndex < 0)) return;
    if (scope === 'components') {
      onComponentsChange?.((current) => current.map((row) => row.id === parentId
        ? { ...row, components: (row.components || []).filter((component, index) => componentId ? component.id !== componentId : index !== componentIndex) }
        : row));
      focusComponentRow(parentId);
    } else if (scope === 'components-v2') {
      const removeFromBlocks = (current) => (current || []).map((block) => {
        if (block.id === parentId && block.type === 'action_row') {
          return { ...block, components: (block.components || []).filter((component, index) => componentId ? component.id !== componentId : index !== componentIndex) };
        }
        return Array.isArray(block.children) ? { ...block, children: removeFromBlocks(block.children) } : block;
      });
      onComponentsV2LayoutChange?.(removeFromBlocks);
      focusV2Block(parentId);
    } else if (scope === 'components-v2-accessory') {
      const clearAccessory = (current) => (current || []).map((block) => {
        if (block.id === parentId && block.type === 'section') return { ...block, accessory: null };
        return {
          ...block,
          ...(Array.isArray(block.children) ? { children: clearAccessory(block.children) } : {}),
          ...(Array.isArray(block.items) ? { items: block.items.map((item) => ({ ...item, components: clearAccessory(item.components) })) } : {})
        };
      });
      onComponentsV2LayoutChange?.(clearAccessory);
      focusV2Block(parentId);
    }
  };
  const removeV2SectionText = (blockId, textIndex) => {
    const removeText = (current) => (current || []).map((block) => {
      if (block.id === blockId && block.type === 'section') return { ...block, texts: (block.texts || []).filter((_, index) => index !== textIndex) };
      return {
        ...block,
        ...(Array.isArray(block.children) ? { children: removeText(block.children) } : {}),
        ...(Array.isArray(block.items) ? { items: block.items.map((item) => ({ ...item, components: removeText(item.components) })) } : {})
      };
    });
    onComponentsV2LayoutChange?.(removeText);
  };
// peepeepoopoo
  const studioSplitRange = () => {
    const bounds = studioBodyRef.current?.getBoundingClientRect();
    if (!bounds?.width) return null;
    const availableWidth = Math.max(0, bounds.width - STUDIO_DIVIDER_WIDTH);
    const minimumScale = Math.min(1, availableWidth / (STUDIO_MIN_EDITOR_WIDTH + STUDIO_MIN_PREVIEW_WIDTH));
    const minimumEditorWidth = STUDIO_MIN_EDITOR_WIDTH * minimumScale;
    const minimumPreviewWidth = STUDIO_MIN_PREVIEW_WIDTH * minimumScale;
    return {
      bounds,
      min: minimumEditorWidth / bounds.width * 100,
      max: Math.max(minimumEditorWidth / bounds.width * 100, (bounds.width - STUDIO_DIVIDER_WIDTH - minimumPreviewWidth) / bounds.width * 100)
    };
  };
  const splitPercentAt = (clientX) => {
    const range = studioSplitRange();
    if (!range) return null;
    return Math.max(range.min, Math.min(range.max, ((clientX - range.bounds.left) / range.bounds.width) * 100));
  };
  const saveStudioSplit = (percent) => {
    setEditorPanePercent(percent);
    localStorage.setItem('arc_message_studio_split', String(percent));
  };
  const getStudioSplitSnap = (clientX) => {
    const range = studioSplitRange();
    const raw = splitPercentAt(clientX);
    if (raw === null || !range) return null;
    const snaps = [...STUDIO_SPLIT_SNAP_POINTS, range.min, range.max]
      .filter((point) => point >= range.min && point <= range.max);
    const activeSnap = activeStudioSnapRef.current;
    if (activeSnap !== null && snaps.includes(activeSnap)) {
      const distance = Math.abs(activeSnap - raw) * range.bounds.width / 100;
      if (distance <= STUDIO_SPLIT_SNAP_DISTANCE_PX * 1.5) return activeSnap;
    }
    const nearest = snaps.reduce((best, point) => (
      Math.abs(point - raw) < Math.abs(best - raw) ? point : best
    ), snaps[0] ?? raw);
    return Math.abs(nearest - raw) * range.bounds.width / 100 <= STUDIO_SPLIT_SNAP_DISTANCE_PX
      ? nearest
      : null;
  };
  const updateStudioSplit = (clientX) => {
    const next = splitPercentAt(clientX);
    if (next === null) return;
    const snap = getStudioSplitSnap(clientX);
    activeStudioSnapRef.current = snap;
    setEditorPanePercent(snap ?? next);
  };
  const snapStudioSplit = (clientX) => {
    const raw = splitPercentAt(clientX);
    const range = studioSplitRange();
    if (raw === null || !range) return;
    const snaps = [...STUDIO_SPLIT_SNAP_POINTS, range.min, range.max]
      .filter((point) => point >= range.min && point <= range.max);
    const snapped = snaps.reduce((nearest, point) => Math.abs(point - raw) < Math.abs(nearest - raw) ? point : nearest, snaps[0] ?? raw);
    saveStudioSplit(snapped);
  };
  const updateStudioSplitFromKeyboard = (direction) => {
    const range = studioSplitRange();
    if (!range) return;
    const snaps = [...STUDIO_SPLIT_SNAP_POINTS, range.min, range.max]
      .filter((point) => point >= range.min && point <= range.max)
      .sort((a, b) => a - b);
    const next = direction > 0
      ? snaps.find((point) => point > editorPanePercent + 0.5) ?? range.max
      : [...snaps].reverse().find((point) => point < editorPanePercent - 0.5) ?? range.min;
    saveStudioSplit(next);
  };
  const onStudioDividerPointerDown = (event) => {
    if (window.matchMedia('(max-width: 720px)').matches) return;
    event.preventDefault();
    resizingStudioRef.current = true;
    setIsStudioResizing(true);
    activeStudioSnapRef.current = null;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    updateStudioSplit(event.clientX);
  };
  const onStudioDividerPointerMove = (event) => {
    if (resizingStudioRef.current) updateStudioSplit(event.clientX);
  };
  const stopStudioResize = (event) => {
    if (!resizingStudioRef.current) return;
    resizingStudioRef.current = false;
    setIsStudioResizing(false);
    activeStudioSnapRef.current = null;
    snapStudioSplit(event.clientX);
  };

  const v2EmptyBlock = (message, hint = 'Select this block to edit it') => <div className="discord-v2-empty-block is-interactive"><span>{message}</span><small>{hint}</small></div>;
  const openOverflowEditor = (menu, blockId, isAccessory = false) => {
    if (readOnly || interactivePreview) return;
    if (isAccessory) focusV2Block(blockId, { kind: 'accessory' });
    else focusV2Block(blockId);
    setSelectedComponentId(menu.id || null);
  };
  const openPreviewImage = (event) => {
    if (!interactivePreview) return;
    event.stopPropagation();
    const image = event.currentTarget;
    const src = image instanceof HTMLImageElement ? image.currentSrc || image.src : '';
    if (src) setPreviewImage({ src, alt: image.alt || 'Preview image' });
  };
  const renderOverflowPreview = (menu, blockId, isAccessory = false, onRemove = null) => {
    const menuId = menu.id || `${blockId}_overflow`;
    const isOpen = openedOverflowMenuId === menuId;
    const groups = asV2Array(menu.groups);
    const actionCount = groups.reduce((total, group) => total + asV2Array(group.components).length, 0);
    const menuContent = isOpen && overflowMenuPosition ? createPortal(<div
      className={`discord-v2-overflow-menu${previewTheme === 'light' ? ' is-discord-light' : ''}${interactivePreview ? ' is-interactive-preview' : ''}`}
      role="menu"
      data-preview-overflow-menu={menuId}
      style={{ top: overflowMenuPosition.top, left: overflowMenuPosition.left, maxHeight: overflowMenuPosition.maxHeight }}
    >
      {actionCount ? groups.map((group, groupIndex) => <section className="discord-v2-overflow-group" key={group.id || groupIndex}>
        {group.label && <strong>{renderDiscordFormattedText(group.label)}</strong>}
        {asV2Array(group.components).map((item, itemIndex) => <button type="button" role="menuitem" className={`discord-v2-overflow-item is-${item.style || 'default'}${item.disabled ? ' is-disabled' : ''}`} key={item.id || itemIndex} disabled={Boolean(item.disabled)} onClick={() => {
          if (interactivePreview) {
            setOpenedOverflowMenuId(null);
            setOverflowMenuPosition(null);
          } else openOverflowEditor(menu, blockId, isAccessory);
        }} onContextMenu={!interactivePreview ? (event) => { event.preventDefault(); openOverflowEditor(menu, blockId, isAccessory); } : undefined}>
            {item.emoji && <span className="discord-v2-overflow-emoji">{renderComponentEmoji(item.emoji, appEmojis)}</span>}
            <span className="discord-v2-overflow-copy"><span>{renderDiscordFormattedText(item.label || 'Action')}</span>{item.description && <small>{renderDiscordFormattedText(item.description)}</small>}</span>
            {item.style === 'link' && <ExternalLink size={13} aria-hidden="true" />}
        </button>)}
      </section>) : <div className="discord-v2-overflow-empty">No menu actions configured</div>}
    </div>, document.body) : null;
    return <div className="discord-v2-overflow-wrap" key={menuId} onClick={(event) => event.stopPropagation()}>
      <button
        type="button"
        className={`discord-v2-overflow-trigger${isOpen ? ' is-open' : ''}`}
        aria-label="Open overflow menu preview"
        aria-expanded={isOpen}
        title="Preview overflow menu"
        data-preview-overflow-trigger={menuId}
        onClick={(event) => {
          const inspectorIsFocused = selectedComponentId === (menu.id || null)
            && (focusedV2ItemId === blockId || focusedComponentRowId === blockId)
            && (!isAccessory || focusedV2SectionItem?.kind === 'accessory');
          if (!interactivePreview && !inspectorIsFocused) {
            openOverflowEditor(menu, blockId, isAccessory);
            return;
          }
          openOverflowEditor(menu, blockId, isAccessory);
          if (isOpen) {
            setOpenedOverflowMenuId(null);
            setOverflowMenuPosition(null);
            return;
          }
          const bounds = event.currentTarget.getBoundingClientRect();
          const width = Math.min(200, window.innerWidth - 24);
          const estimatedHeight = Math.min(300, 16 + groups.length * 26 + actionCount * 38);
          const belowSpace = Math.max(0, window.innerHeight - bounds.bottom - 12);
          const aboveSpace = Math.max(0, bounds.top - 12);
          const placeBelow = belowSpace >= estimatedHeight || belowSpace >= aboveSpace;
          const top = placeBelow ? bounds.bottom + 4 : Math.max(12, bounds.top - Math.min(estimatedHeight, aboveSpace) - 4);
          const maxHeight = Math.max(100, Math.min(300, placeBelow ? belowSpace : aboveSpace));
          const left = Math.max(12, Math.min(bounds.left, window.innerWidth - width - 12));
          setOverflowMenuPosition({ top, left, maxHeight });
          setOpenedOverflowMenuId(menuId);
        }}
      ><MoreHorizontal size={19} /></button>
      {menuContent}
      {onRemove && <PreviewRemoveButton label="overflow menu" onClick={onRemove} />}
    </div>;
  };
  const renderSelectMenuPreview = (component, componentId, key, onActivate) => {
    const isExpanded = expandedSelectMenuId === componentId;
    const selectedVal = selectedMenuValues[componentId];
    const selectedOption = component.options?.find((option) => option.value === selectedVal);
    const hasConfiguredOptions = component.type === 'string_select';
    return <div
      key={key}
      className={`discord-message-select ${isExpanded ? 'is-expanded' : ''}`}
      data-preview-select-menu={componentId}
      onClick={(event) => {
        if (onActivate?.(event) === false) {
          setExpandedSelectMenuId(null);
          return;
        }
        setExpandedSelectMenuId((previous) => previous === componentId ? null : componentId);
      }}
      title={isExpanded ? 'Click to close menu' : 'Click to preview select menu options'}
    >
      <div className="discord-select-trigger">
        <span className="discord-select-placeholder">
          {selectedOption ? (
            <span className="discord-select-selected-val">
              {selectedOption.emoji && <span className="discord-select-item-emoji">{renderDiscordFormattedText(selectedOption.emoji)}</span>}
              {renderDiscordFormattedText(selectedOption.label || selectedOption.value)}
            </span>
          ) : (
            component.placeholder || 'Select an option…'
          )}
        </span>
        <ChevronDown className={`discord-select-chevron${isExpanded ? ' is-expanded' : ''}`} size={16} aria-hidden="true" />
      </div>
      {isExpanded && (
        <div className="discord-preview-select-popover" onClick={(event) => event.stopPropagation()}>
          {hasConfiguredOptions && component.options?.length ? component.options.map((option, index) => {
            const isOptionSelected = selectedVal === option.value;
            return <div
              key={option.id || index}
              className={`discord-preview-select-item ${isOptionSelected ? 'is-selected' : ''}`}
              onClick={() => {
                setSelectedMenuValues((previous) => ({ ...previous, [componentId]: option.value }));
                setExpandedSelectMenuId(null);
              }}
            >
              {option.emoji && <span className="discord-select-item-emoji">{renderDiscordFormattedText(option.emoji)}</span>}
              <div className="discord-select-item-text">
                <strong className="discord-select-item-label">{renderDiscordFormattedText(option.label || option.value)}</strong>
                {option.description && <span className="discord-select-item-desc">{renderDiscordFormattedText(option.description)}</span>}
              </div>
              {isOptionSelected && <span className="discord-select-item-check">✓</span>}
            </div>;
          }) : (
            <div className="discord-preview-select-empty">
              <span>{hasConfiguredOptions ? 'No options configured yet' : 'Options are provided by Discord'}</span>
              {hasConfiguredOptions && !interactivePreview && <button
                type="button"
                className="discord-preview-add-opt-link"
                onClick={() => {
                  setExpandedSelectMenuId(null);
                  if (component.id) focusComponent(component.id);
                }}
              >
                Configure in inspector
              </button>}
            </div>
          )}
        </div>
      )}
    </div>;
  };
  const renderV2Block = (block, key) => {
    if (block.type === 'text_display') return String(block.content || '').trim()
      ? <div className="discord-v2-text is-interactive" key={key} title={interactivePreview ? undefined : 'Click to edit text'} onClick={() => openV2TextEditor(block.id)}><SelectablePreviewText>{renderDiscordFormattedText(block.content)}</SelectablePreviewText></div>
      : v2EmptyBlock('Empty text block');
    if (block.type === 'separator') return <div className={`discord-v2-separator is-interactive spacing-${block.spacing === 2 ? 'large' : 'small'}`} key={key} title={interactivePreview ? undefined : 'Click to select separator'}><span /></div>;
    if (block.type === 'section') return <div className="discord-v2-section" key={key}>
      <div className="discord-v2-section-copy">
        {block.texts?.length ? block.texts.map((text, index) => {
          return <div className={`discord-v2-section-item ${isV2SectionItemSelected(block.id, 'text', index) ? 'is-selected' : ''}`} data-preview-validation-target={`${block.id}:text:${index}`} key={`${key}_text_${index}`} title={interactivePreview ? undefined : 'Click to edit this section text'} onClick={(event) => { event.stopPropagation(); openV2TextEditor(block.id, index); }}>{String(text || '').trim() ? <div className="discord-v2-text is-interactive"><SelectablePreviewText>{renderDiscordFormattedText(text)}</SelectablePreviewText></div> : v2EmptyBlock(`Empty text ${index + 1}`)}{block.texts.length > 1 && <PreviewRemoveButton label={`section text ${index + 1}`} onClick={() => removeV2SectionText(block.id, index)} />}</div>;
        }) : <div className={`discord-v2-section-item ${isV2SectionItemSelected(block.id, 'text', 0) ? 'is-selected' : ''}`} data-preview-validation-target={`${block.id}:text:0`} title="Click to add section text" onClick={(event) => { event.stopPropagation(); openV2TextEditor(block.id, 0); }}>{v2EmptyBlock('Add section text', 'Select to add text')}</div>}
      </div>
      <div className={`discord-v2-accessory discord-v2-section-item ${!interactivePreview && isV2SectionItemSelected(block.id, 'accessory') && block.accessory?.type !== 'button' ? 'is-selected' : ''}`} data-preview-validation-target={`${block.id}:accessory`} onClick={(event) => { event.stopPropagation(); if (!interactivePreview) focusV2Block(block.id, { kind: 'accessory' }); }}>
        {block.accessory?.type === 'thumbnail' ? <div className="discord-v2-accessory-frame is-thumbnail"><PreviewImage src={resolvePreviewImageSource(block.accessory.url)} className={`discord-v2-thumbnail is-interactive is-size-${[0, 1, 2, 3, 4].includes(Number(block.accessory.size)) ? Number(block.accessory.size) : 0}`} alt={block.accessory.description || 'Section thumbnail'} placeholderText="Thumbnail unavailable" title={interactivePreview ? 'Open image preview' : 'Click to edit section accessory'} onClick={openPreviewImage} /></div>
          : block.accessory?.type === 'button' ? <div className="discord-v2-accessory-frame"><div className={`discord-preview-component-wrap ${selectedComponentId === block.accessory.id || isV2SectionItemSelected(block.id, 'accessory') ? 'is-selected' : ''}`}><button type="button" className={`discord-message-btn is-style-${block.accessory?.style || 'primary'}`} onClick={(event) => { event.stopPropagation(); openButtonEditor({ scope: 'components-v2-accessory', blockId: block.id }, block.accessory); }} onContextMenu={!interactivePreview ? (event) => { event.preventDefault(); openButtonEditor({ scope: 'components-v2-accessory', blockId: block.id }, block.accessory); } : undefined}>{renderDiscordFormattedText(block.accessory?.label || 'Button')}{block.accessory.style === 'link' && <ExternalLink className="discord-btn-link-icon" size={14} aria-hidden="true" />}</button></div></div>
          : block.accessory?.type === 'overflow_menu' ? renderOverflowPreview(block.accessory, block.id, true, () => removePreviewComponent('components-v2-accessory', block.id))
            : <div className="discord-v2-accessory-empty"><div className="discord-v2-empty-block is-interactive" title="Select to add a button, thumbnail, or overflow menu"><span>Add an accessory</span><small>Select to add a button, thumbnail, or overflow menu</small></div></div>}
      </div>
    </div>;
    if (block.type === 'media_gallery') return (block.items || []).length
      ? <div className={`discord-v2-gallery is-count-${Math.min(block.items.length, 5)}${block.items.length > 5 ? ' has-overflow' : ''}`} key={key}>{block.items.slice(0, 5).map((item, index) => {
        const spoilerKey = `${block.id}:${index}:${item.url || ''}`;
        const spoilerRevealed = revealedGallerySpoilers.has(spoilerKey);
        const isOverflowTile = block.items.length > 5 && index === 4;
        const overflowCount = block.items.length - 5;
        const { file, asset } = mediaForUrl(item.url);
        const isVideo = String(file?.contentType || asset?.contentType || '').startsWith('video/');
        return <figure className="discord-v2-gallery-item" data-preview-validation-target={`${block.id}:media:${index}`} key={`${key}_media_${index}`}><button type="button" className={`discord-v2-gallery-open${item.spoiler ? ' is-spoiler' : ''}${spoilerRevealed ? ' is-revealed' : ''}${isOverflowTile ? ' has-overflow' : ''}${isVideo ? ' is-video' : ''}`} data-gallery-cropped="false" data-gallery-image-available={isVideo ? 'true' : 'false'} aria-label={isOverflowTile ? `Show ${overflowCount} more media items` : item.spoiler && !spoilerRevealed ? `Reveal media ${index + 1}` : interactivePreview ? `Open media ${index + 1}` : `Edit gallery media ${index + 1} of ${block.items.length}`} onMouseEnter={(event) => updateGalleryCropState(event.currentTarget)} onClick={(event) => {
          const cropped = updateGalleryCropState(event.currentTarget);
          if (!interactivePreview) focusV2Block(block.id, { kind: 'media', index });
          if (!interactivePreview && (event.shiftKey || galleryShiftHeld)) return;
          if (item.spoiler && !spoilerRevealed) {
            setRevealedGallerySpoilers((current) => new Set(current).add(spoilerKey));
            return;
          }
          if (isOverflowTile) {
            openGalleryViewer(block.id, index);
            return;
          }
          if (isVideo) { openGalleryViewer(block.id, index); return; }
          if (event.currentTarget.dataset.galleryImageAvailable !== 'true') return;
          if (interactivePreview || item.spoiler || cropped) openGalleryViewer(block.id, index);
        }}>{isVideo ? <div className="discord-v2-gallery-video-poster">{(file?.preview || asset?.preview) && <img src={file?.preview || asset?.preview} alt="" />}{!file?.preview && !asset?.preview && <FileVideo size={23} />}<span>VIDEO</span></div> : <PreviewImage src={resolvePreviewImageSource(item.url)} className={`discord-v2-gallery-image${item.spoiler && !spoilerRevealed ? ' is-spoiler-hidden' : ''}`} alt={item.description || `Gallery image ${index + 1}`} placeholderText="Image unavailable" title={item.spoiler && !spoilerRevealed ? 'Click to reveal spoiler' : interactivePreview ? 'Open image preview' : 'Edit gallery image'} onLoad={(event) => { const image = event.currentTarget; const button = image.closest('.discord-v2-gallery-open'); if (button) button.dataset.galleryImageAvailable = 'true'; requestAnimationFrame(() => updateGalleryCropState(button)); }} onError={(event) => { const button = event.currentTarget.closest('.discord-v2-gallery-open'); if (button) { button.dataset.galleryImageAvailable = 'false'; button.dataset.galleryCropped = 'false'; } }} />}<span className="discord-v2-gallery-zoom" aria-hidden="true">{isVideo ? <FileVideo size={18} /> : <ZoomIn size={18} />}</span>{item.spoiler && !spoilerRevealed && <span className="discord-v2-gallery-spoiler-cover" aria-hidden="true">SPOILER</span>}{isOverflowTile && <span className="discord-v2-gallery-overflow-count" aria-hidden="true">+{overflowCount}</span>}</button></figure>;
      })}</div>
      : v2EmptyBlock('Empty media gallery');
    if (block.type === 'file') return <div className="discord-v2-file is-interactive" key={key} onClick={() => { if (!interactivePreview) focusV2Block(block.id); }} title={interactivePreview ? undefined : 'Click to edit attachment'}><Upload size={15} /><span>{String(block.url || '').replace(/^attachment:\/\//i, '') || 'File attachment'}</span></div>;
    if (block.type === 'collapsible') return <div className="discord-v2-collapsible" key={key}>
      {asV2Array(block.items).map((item, index) => {
        const itemId = item.id || `${block.id}_item_${index}`;
        const expanded = Object.hasOwn(expandedCollapsibleItems, itemId) ? expandedCollapsibleItems[itemId] : Boolean(item.expanded);
        const children = asV2Array(item.components);
        const dropInside = previewDropTarget?.collapsibleItemId === itemId && previewDropTarget?.placement === 'inside';
        return <details
          className={`discord-v2-collapsible-item${dropInside ? ' is-drop-target' : ''}`}
          key={itemId}
          open={expanded}
          data-preview-collapsible-block-id={block.id}
          data-preview-collapsible-item-id={itemId}
          data-preview-validation-target={`${block.id}:collapsible-item:${index}`}
          onToggle={(event) => { const isExpanded = event.currentTarget.open; setExpandedCollapsibleItems((current) => ({ ...current, [itemId]: isExpanded })); }}
          onClick={(event) => event.stopPropagation()}
        >
          <summary onClick={() => { if (!interactivePreview) focusV2Block(block.id); }}>
            <span><strong>{renderDiscordFormattedText(item.label || `Item ${index + 1}`)}</strong>{item.description && <small>{renderDiscordFormattedText(item.description)}</small>}</span>
            <ChevronDown size={16} aria-hidden="true" />
          </summary>
          <div className="discord-v2-collapsible-content">
            {children.length ? children.map((child, childIndex) => {
              const issue = getV2Issue(child.id);
              return <div
                className={`studio-preview-nested-block discord-v2-collapsible-child ${previewBlockClass(child.id, 'components-v2')}${child.type === 'action_row' ? ' is-action-row-block is-interactive' : ''}${hasSelectedV2ActionRowControl(child) ? ' has-selected-control' : ''}${child.type === 'section' ? ' is-v2-section-block' : ''}${child.type === 'text_display' && String(child.content || '').trim() ? ' is-text-display-filled' : ''}`}
                key={child.id || `${itemId}_${childIndex}`}
                data-preview-block-id={child.id}
                data-preview-validation-target={child.id}
                data-preview-scope="components-v2"
                data-preview-parent-collapsible-id={block.id}
                data-preview-parent-collapsible-item-id={itemId}
                draggable={!interactivePreview && !desktopPointerDragFallback}
                onClick={(event) => { event.stopPropagation(); if (!interactivePreview && child.id) focusV2Block(child.id); }}
                onDragStart={(event) => startPreviewMove(event, 'components-v2', child.id)}
                onDragEnd={endPreviewMove}
              >
                {renderV2Block(child, `${key}_${itemId}_${childIndex}`)}
                <PreviewRemoveButton label={child.type.replaceAll('_', ' ')} warning={issue} onWarningClick={() => focusV2Issue(issue)} onClick={() => removePreviewBlock('components-v2', child.id)} />
              </div>;
            }) : v2EmptyBlock('Empty collapsible item', 'Drop a supported block here to add it')}
            {dropInside && previewDropTarget?.hint && <span className="discord-preview-drop-hint">{previewDropTarget.hint}</span>}
          </div>
        </details>;
      })}
    </div>;
    if (block.type === 'container') {
      const spoilerRevealed = revealedContainerSpoilers.has(block.id);
      return <div className={`discord-v2-container${block.spoiler && !spoilerRevealed ? ' is-spoiler-hidden' : ''}${block.spoiler && spoilerRevealed ? ' is-spoiler-revealed' : ''}`} data-preview-container-id={block.id} style={{ '--discord-v2-accent': block.accentColor || 'transparent' }} key={key} onClick={(event) => {
        if (!block.spoiler || event.shiftKey) return;
        event.stopPropagation();
        if (!spoilerRevealed) setRevealedContainerSpoilers((current) => new Set(current).add(block.id));
        else if (!interactivePreview) focusV2Block(block.id);
      }} onContextMenu={(event) => openV2ContainerContextMenu(event, block.id)}><PreviewRemoveButton label="container" onClick={() => removePreviewBlock('components-v2', block.id)} />{(block.children || []).length ? block.children.map((child, index) => {
        const issue = getV2Issue(child.id);
        return <div className={`studio-preview-nested-block ${previewBlockClass(child.id, 'components-v2')}${child.type === 'action_row' ? ' is-action-row-block is-interactive' : ''}${hasSelectedV2ActionRowControl(child) ? ' has-selected-control' : ''}${child.type === 'section' ? ' is-v2-section-block' : ''}${child.type === 'text_display' && String(child.content || '').trim() ? ' is-text-display-filled' : ''}`} key={child.id || `${key}_${index}`} data-preview-block-id={child.id} data-preview-validation-target={child.id} data-preview-scope="components-v2" data-preview-parent-container-id={block.id} draggable={!interactivePreview && !desktopPointerDragFallback} onClick={(event) => { event.stopPropagation(); if (!interactivePreview) focusV2Block(child.id); }} onDragStart={(event) => startPreviewMove(event, 'components-v2', child.id)} onDragEnd={endPreviewMove}>{renderV2Block(child, `${key}_${index}`)}<PreviewRemoveButton label={child.type.replaceAll('_', ' ')} warning={issue} onWarningClick={() => focusV2Issue(issue)} onClick={() => removePreviewBlock('components-v2', child.id)} /></div>;
      }) : v2EmptyBlock('Empty container', 'Drag an eligible block here to add it')}</div>;
    }
    if (block.type === 'action_row') return <div className={`discord-action-row ${previewDropTarget?.id === block.id && previewDropTarget?.placement === 'inside' ? 'is-drop-target' : ''}`} key={key}>
      {(block.components || []).map((button, index) => button.type === 'overflow_menu'
        ? <div className={`discord-preview-component-wrap ${selectedComponentId === button.id ? 'is-selected' : ''}`} key={button.id || `${key}_${index}`}>{renderOverflowPreview(button, block.id, false, () => removePreviewComponent('components-v2', block.id, button.id, index))}</div>
        : SELECT_COMPONENT_TYPES[button.type]
          ? <div className={`discord-preview-component-wrap is-select-menu ${selectedComponentId === button.id ? 'is-selected' : ''}`} key={button.id || `${key}_${index}`}>
            {renderSelectMenuPreview(button, button.id || `${key}_select_${index}`, `${key}_select_${index}`, (event) => {
              event.stopPropagation();
              const inspectorIsFocused = selectedComponentId === (button.id || null)
                && focusedV2ItemId === block.id;
              if (!interactivePreview && !inspectorIsFocused) {
                focusV2Block(block.id);
                setSelectedComponentId(button.id || null);
                return false;
              }
              return true;
            })}
          </div>
          : <div className={`discord-preview-component-wrap ${selectedComponentId === button.id ? 'is-selected' : ''}`} key={button.id || `${key}_${index}`}>
        <button type="button" className={`discord-message-btn is-style-${button.style || 'primary'}`} onClick={(event) => { event.stopPropagation(); openButtonEditor({ scope: 'components-v2', blockId: block.id, buttonId: button.id }, button); }} onContextMenu={!interactivePreview ? (event) => { event.preventDefault(); openButtonEditor({ scope: 'components-v2', blockId: block.id, buttonId: button.id }, button); } : undefined}>{button.emoji && <span className="discord-btn-emoji">{renderComponentEmoji(button.emoji, appEmojis)}</span>}{renderDiscordFormattedText(button.label || 'Button')}{button.style === 'link' && <ExternalLink className="discord-btn-link-icon" size={14} aria-hidden="true" />}</button>
        <PreviewRemoveButton label="button" onClick={() => removePreviewComponent('components-v2', block.id, button.id, index)} />
      </div>)}
      {(block.components || []).length < 5 && !(block.components || []).some((component) => SELECT_COMPONENT_TYPES[component.type]) && <button type="button" className="discord-preview-add-button" onClick={(event) => { event.stopPropagation(); addV2ButtonToRow(block.id); }}><Plus size={13} /> Button</button>}
      {!(block.components || []).length && <span className="discord-preview-row-hint">Empty action row</span>}
      {previewDropTarget?.id === block.id && previewDropTarget?.hint && <span className="discord-preview-drop-hint">{previewDropTarget.hint}</span>}
    </div>;
    return null;
  };

  const addImageAttachments = async (fileList) => {
    const selectedFiles = Array.from(fileList || []);
    if (!selectedFiles.length || uploadingImage || !onUploadMedia) return;
    window.clearTimeout(attachmentStatusCollapseTimerRef.current);
    window.clearTimeout(attachmentStatusDismissTimerRef.current);
    attachmentStatusCollapseTimerRef.current = null;
    attachmentStatusDismissTimerRef.current = null;
    const isFirstBatch = !completedFirstAttachmentBatchRef.current;
    const initialBatchCollapseAt = isFirstBatch ? Date.now() + 10000 : null;
    setUploadingImage(true);
    setAttachmentStatusesExpanded(true);
    const jobs = selectedFiles.map((file, index) => ({ id: `${Date.now()}_${index}_${Math.random()}`, file, index }));
    setAttachmentStatuses(jobs.map(({ id, file }) => ({ id, name: file.name, state: 'queued', progress: 0, message: 'Waiting' })));
    let currentAttachments = attachedFiles;
    let currentBlocks = blocks;
    let currentBytes = currentAttachments.reduce((total, item) => total + (Number(item.size) || (String(item.data || '').startsWith('data:') ? Math.floor(String(item.data).length * 0.75) : 0)), 0);
    let currentCount = currentAttachments.length;

    const updateStatus = (id, patch) => setAttachmentStatuses((statuses) => statuses.map((status) => status.id === id ? { ...status, ...patch } : status));
    let cursor = 0;
    try {
      const worker = async () => {
        while (cursor < jobs.length) {
          const job = jobs[cursor++];
          const { file, index, id } = job;
          const filename = file.name.replace(/[\\/\0-\x1f]/g, '_').slice(0, 100) || 'attachment.bin';
          const existingIndex = currentAttachments.findIndex((item) => String(item.filename || '').toLowerCase() === filename.toLowerCase());
          const maxFileBytes = componentsV2Enabled ? 20 * 1024 * 1024 : 8 * 1024 * 1024;
          if (!componentsV2Enabled && !file.type.startsWith('image/')) { updateStatus(id, { state: 'error', message: 'Choose an image file.' }); continue; }
          if (file.size > maxFileBytes) { updateStatus(id, { state: 'error', message: componentsV2Enabled ? 'File exceeds 20 MB.' : 'Image exceeds 8 MB.' }); continue; }
          if (existingIndex < 0 && currentCount >= 10) { updateStatus(id, { state: 'error', message: 'A message can have up to 10 files.' }); continue; }
          const replacedSize = existingIndex >= 0 ? (Number(currentAttachments[existingIndex].size) || (String(currentAttachments[existingIndex].data || '').startsWith('data:') ? Math.floor(String(currentAttachments[existingIndex].data).length * 0.75) : 0)) : 0;
          if (currentBytes - replacedSize + file.size > 24 * 1024 * 1024) { updateStatus(id, { state: 'error', message: 'Attachments must total 24 MB or less.' }); continue; }
          updateStatus(id, { state: 'uploading', progress: 0, message: 'Uploading to project media' });
          try {
            const asset = await onUploadMedia(file, (progress) => updateStatus(id, { progress, message: progress < 25 ? 'Reading file' : 'Uploading to project media' }));
            if (!asset) throw new Error('The workspace did not return the uploaded file.');
            const attachment = { ...asset, description: '' };
            currentAttachments = [...currentAttachments.filter((item) => item.id !== asset.id && String(item.filename || '').toLowerCase() !== asset.filename.toLowerCase()), attachment];
            currentBytes = currentBytes - replacedSize + file.size;
            if (existingIndex < 0) currentCount += 1;
            setAttachedFiles(currentAttachments);
            onAttachmentsChange?.(currentAttachments);
            if (!componentsV2Enabled) {
              if (!currentBlocks.some((block) => block.type === 'image' && String(block.url || '').toLowerCase() === `attachment://${asset.filename}`.toLowerCase())) {
                currentBlocks = [...currentBlocks, { id: `image_${Date.now()}_${index}`, type: 'image', url: `attachment://${asset.filename}` }];
                onBlocksChange?.(currentBlocks);
              }
            }
            updateStatus(id, { state: 'success', progress: 100, message: 'Added to message' });
          } catch (error) {
            updateStatus(id, { state: 'error', message: error.message || 'Could not upload this file.' });
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(3, jobs.length) }, worker));
    } finally {
      setUploadingImage(false);
      completedFirstAttachmentBatchRef.current = true;
      if (isFirstBatch) {
        attachmentStatusCollapseTimerRef.current = window.setTimeout(() => setAttachmentStatusesExpanded(false), Math.max(0, initialBatchCollapseAt - Date.now()));
      } else {
        setAttachmentStatusesExpanded(false);
      }
      attachmentStatusDismissTimerRef.current = window.setTimeout(() => {
        setAttachmentStatuses([]);
        setAttachmentStatusesExpanded(false);
      }, 2500);
    }
  };

  return (
    <>
      <section ref={studioRootRef} className={`embed-studio${desktopPointerDragFallback ? ' is-pointer-drag-fallback' : ''}`} aria-label={componentsV2Enabled || isComponentsBuilderNode ? 'Component Studio' : 'Embed Studio'} onFocusCapture={(event) => {
        const controls = [...(studioRootRef.current?.querySelectorAll('input:not([type="file"]), textarea, button, [role="combobox"]') || [])];
        const focusIndex = controls.indexOf(event.target);
        focusedControlIndexRef.current = focusIndex;
        onViewStateChange?.({ activeTab, selectedComponentId, focusedEmbedBlockId, focusedV2BlockId, focusedV2ItemId, focusedV2SectionItem, focusedComponentRowId, focusIndex });
      }} onPointerDownCapture={beginDesktopPointerDrag} onClickCapture={handleDesktopStudioClickCapture} onDragOverCapture={handleAssetDragOver} onDropCapture={handleAssetDrop}>
        <header className="embed-studio-header">
          {!standaloneTab && <button className="embed-studio-back" onClick={closeStudio} title="Return to node graph">
            <ArrowLeft size={15} />
            <span>Back to graph</span>
          </button>}

          <div className="embed-studio-title">
            <span>{componentsOnly ? (isComponentsBuilderNode ? 'Component Studio' : 'Message Components') : componentsV2Enabled ? 'Component Studio' : 'Embed Studio'}</span>
            {(isAssetMode || assetNameEditable || isComponentsBuilderNode || !componentsOnly) && (
              <>
                <i>/</i>
                <CharacterLimit className="is-inline" value={name} maxLength={64}>
                  <input
                    value={name}
                    disabled={readOnly}
                    onChange={(event) => onNameChange?.(event.target.value)}
                    maxLength={64}
                    aria-label={componentsV2Enabled || isComponentsBuilderNode ? 'Component name' : 'Embed name'}
                    placeholder={componentsV2Enabled || isComponentsBuilderNode ? 'Untitled component' : 'Untitled embed'}
                  />
                </CharacterLimit>
              </>
            )}
          </div>

          {collaborators.length > 0 && <div className="studio-collaborators" title={collaborators.map((peer) => peer.username).join(', ')} aria-label={`Editing with ${collaborators.map((peer) => peer.username).join(', ')}`}>
            {collaborators.slice(0, 5).map((peer) => <span key={peer.userId} style={{ '--collaborator-color': peer.color }}>{peer.username.slice(0, 1).toUpperCase()}</span>)}
          </div>}

          <div className="embed-studio-actions">
            <input ref={assetFileInputRef} type="file" accept=".asset.arc" hidden disabled={readOnly} onChange={(event) => { const file = event.target.files?.[0]; if (file) importAsset(file, true); event.target.value = ''; }} />
            <button type="button" className="embed-studio-secondary studio-icon-action" aria-label="Import message asset" onClick={() => assetFileInputRef.current?.click()} title="Import a portable message asset" disabled={readOnly}><Upload size={16} /></button>
            <button type="button" className="embed-studio-secondary studio-icon-action" aria-label="Export message asset" onClick={downloadAsset} title="Export this message as a portable asset"><Download size={16} /></button>
            <button type="button" className="embed-studio-secondary studio-icon-action" aria-label="Send to Discord webhook" onClick={() => setWebhookModalOpen(true)} title="Send this message to a Discord webhook"><Send size={16} /></button>
            {showSaveAs && (!componentsOnly || componentsV2Enabled) && (
              <button
                className={`embed-studio-secondary ${!showSave ? 'is-primary' : ''}`}
                onClick={componentsV2Enabled ? onSaveComponentsV2As : onSaveAs}
                disabled={hasValidationErrors || readOnly}
                title={saveDisabledTitle}
              >
                <Save size={14} />
                <span>{saveAsLabel}</span>
              </button>
            )}
            {showSave && (
              <button
                className="embed-studio-save"
                onClick={onSave}
                disabled={hasValidationErrors || saveDisabled || readOnly}
                title={saveDisabledTitle}
              >
                <Save size={15} />
                <span>{saveLabel}</span>
              </button>
            )}
          </div>
        </header>

        <div className="embed-studio-body" ref={studioBodyRef} style={{ '--studio-editor-percent': `${visibleEditorPanePercent}%`, '--studio-editor-min-width': `${studioEditorMinimumWidth}px`, '--studio-preview-min-width': `${studioPreviewMinimumWidth}px` }}>
          <div className="embed-studio-editor" inert={readOnly ? '' : undefined}>
            {(!componentsOnly || blocks.length > 0 || componentsV2Enabled) && (
              <div className="embed-studio-nav-header">
                <div className="embed-studio-tabs" role="tablist" aria-label="Message sections">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'components'}
                    className={`embed-tab-btn ${activeTab === 'components' ? 'is-active' : ''}`}
                    onClick={() => selectTab('components')}
                  >
                    <MessageSquare size={13} />
                    <span>{isComponentsBuilderNode ? 'Component Studio' : 'Components'}</span>
                    <span className="embed-tab-badge">{componentsV2Enabled ? `${componentsV2Layout.length} blocks` : `${components.length} rows`}</span>
                  </button>
                  {!isComponentsBuilderNode && !componentsV2Enabled && <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'embed'}
                    className={`embed-tab-btn ${activeTab === 'embed' ? 'is-active' : ''}`}
                    onClick={() => selectTab('embed')}
                  >
                    <Layers size={13} />
                    <span>Embed Content</span>
                    <span className={`embed-tab-count ${textCount > 6000 ? 'is-over-limit' : ''}`}>
                      {textCount.toLocaleString()} / 6,000
                    </span>
                  </button>}
                </div>
              </div>
            )}

            {attachmentStatuses.length > 0 && <section className={`embed-studio-attachment-status ${attachmentStatusesExpanded ? 'is-expanded' : ''}`} aria-label="Attachment upload status">
              <button type="button" className="embed-studio-attachment-status-toggle" aria-expanded={attachmentStatusesExpanded} disabled={uploadingImage} onClick={() => setAttachmentStatusesExpanded((expanded) => !expanded)}>
                <span>{attachmentStatuses.length} {attachmentStatuses.length === 1 ? 'attachment' : 'attachments'}</span>
                <small>{uploadingImage ? `${attachmentStatuses.filter((status) => status.state === 'success' || status.state === 'error').length} of ${attachmentStatuses.length} processed` : 'Upload details'}</small>
                <ChevronDown size={13} aria-hidden="true" />
              </button>
              <div className="embed-studio-attachment-status-list" aria-hidden={!attachmentStatusesExpanded}>
                {attachmentStatuses.map((status) => <div className={`embed-studio-attachment-status-item is-${status.state}`} key={status.id}>
                  <div><span title={status.name}>{status.name}</span><small>{status.message}</small></div>
                  {status.state === 'uploading' || status.state === 'queued'
                    ? <progress max="100" value={status.progress} aria-label={`${status.name} progress`} />
                    : <b>{status.state === 'success' ? 'Added' : 'Failed'}</b>}
                </div>)}
                <small>Project media is stored once and linked from this draft.</small>
              </div>
            </section>}


            {activeTab === 'components' && isComponentsWired && (
              <div className="embed-wired-notice">
                <Layers size={14} />
                <span>Supplied by {componentsSourceLabel || 'a connected node'}. Edit that source node on the canvas.</span>
              </div>
            )}
            {activeTab === 'components' && isContentWired && (
              <div className="embed-wired-notice">
                <Layers size={14} />
                <span>Message content comes from {contentSourceLabel || 'a connected node'}; edit that source node on the canvas.</span>
              </div>
            )}
            {activeTab === 'embed' && isEmbedWired && (
              <div className="embed-wired-notice">
                <Layers size={14} />
                <span>Supplied by {embedSourceLabel || 'a connected node'}. Edit that source node on the canvas.</span>
              </div>
            )}

            {activeTab === 'components' && !componentsV2Enabled && !isComponentsBuilderNode && <div className="components-v2-mode-row">
              <label className={`components-v2-toggle ${!componentsV2Enabled && !canEnableComponentsV2 ? 'is-disabled' : ''}`} title={!componentsV2Enabled && !canEnableComponentsV2 ? componentsV2DisabledReason : undefined}>
                <input type="checkbox" checked={componentsV2Enabled} disabled={!componentsV2Enabled && !canEnableComponentsV2} onChange={(event) => { if (event.target.checked) onEnableComponentsV2?.(); }} />
                <span>Use Components V2</span>
              </label>
              {componentsV2Enabled ? <small>Once sent, Discord does not allow this message to switch back to regular content or embeds.</small> : !canEnableComponentsV2 ? <small>{componentsV2DisabledReason}</small> : null}
            </div>}

            <div className="embed-studio-editor-content" style={((activeTab === 'components' && isComponentsWired) || (activeTab === 'embed' && isEmbedWired)) ? { opacity: 0.5, pointerEvents: 'none', userSelect: 'none' } : undefined}>
              {activeTab === 'embed' ? (
                <EmbedNodeBuilder
                  mode="studio"
                  focusedBlockId={focusedEmbedBlockId}
                  focusOnly
                  onFocusBlock={setFocusedEmbedBlockId}
                  data={{ blocks: items }}
                  wiredFields={wiredFields}
                  hasParentNode={hasParentNode}
                  appEmojis={appEmojis}
                  botProfile={botProfile}
                  attachments={attachedFiles}
                  mediaAssets={mediaAssets}
                  onSelectMediaAsset={attachMediaAsset}
                  onUploadMedia={onUploadMedia}
                  graphVariables={graphVariables}
                  connectedInputIds={new Set(Object.keys(wiredFields))}
                  templateValuePaths={templateValuePaths}
                  templatePreviewValues={templatePreviewValues}
                  templateSuggestions={templateSuggestions}
                  templateFunctions={templateFunctions}
                  onChange={onBlocksChange}
                  onOpenTextStudio={onOpenTextStudio}
                  validation={validation}
                  desktopPointerDragFallback={desktopPointerDragFallback}
                />
              ) : componentsV2Enabled ? (
                <ComponentsV2Builder value={componentsV2Layout} focusedBlockId={focusedV2BlockId} focusedItemId={focusedV2ItemId} focusedSectionItem={focusedV2SectionItem} focusedComponentId={selectedComponentId} onSelectComponent={setSelectedComponentId} focusOnly onSelectBlock={focusNewV2Block} onChange={onComponentsV2LayoutChange} graphVariables={graphVariables} templateValuePaths={templateValuePaths} templateSuggestions={templateSuggestions} templateFunctions={templateFunctions} appEmojis={appEmojis} botProfile={botProfile} attachments={attachedFiles} mediaAssets={mediaAssets} onSelectMediaAsset={attachMediaAsset} onUploadMedia={onUploadMedia} desktopPointerDragFallback={desktopPointerDragFallback} debugMode={debugMode} />
              ) : (
                <MessageComponentsBuilder
                  rows={components}
                  messageContent={content}
                  onMessageContentChange={onContentChange}
                  isContentWired={isContentWired}
                  appEmojis={appEmojis}
                  graphVariables={graphVariables}
                  templateValuePaths={templateValuePaths}
                  onChange={onComponentsChange}
                  selectedComponentId={selectedComponentId}
                  onSelectComponent={setSelectedComponentId}
                  focusedRowId={focusedComponentRowId}
                  focusOnly
                  onFocusRow={focusComponentRow}
                  desktopPointerDragFallback={desktopPointerDragFallback}
                />
              )}
            </div>

            {((activeTab === 'embed' && !focusedEmbedBlockId) || (activeTab === 'components' && !(componentsV2Enabled ? focusedV2BlockId : focusedComponentRowId))) && (
              <div className="studio-selection-hint">
                {activeTab === 'embed' ? 'Select an item in the preview to edit its text, or configure the accent color above.' : 'Select an item in the preview to edit it.'}
              </div>
            )}

            {!componentsV2Enabled && componentErrors.length > 0 && (
              <div className="embed-studio-validation-banner is-warning is-linked" role="alert">
                <span className="validation-banner-title">Warning:</span>
                <div className="embed-studio-validation-messages">
                  {componentErrors.map((issue, index) => <button type="button" className="embed-studio-validation-link" key={`${issue.componentId || issue.rowId || 'global'}_${index}`} onClick={() => focusComponentIssue(issue)}>{issue.message}</button>)}
                </div>
              </div>
            )}
            {(visibleV2ComponentIssues.length > 0 || visibleV2GlobalErrors.length > 0) && <div className="embed-studio-validation-banner is-linked" role="alert">
              <span className="validation-banner-title">Warning:</span>
              <div className="embed-studio-validation-messages">
                {visibleV2ComponentIssues.map((issue, index) => <button type="button" className="embed-studio-validation-link" key={`${issue.blockId}_${issue.target}_${issue.index ?? 'block'}_${index}`} onClick={() => focusV2Issue(issue)}>{issue.message}</button>)}
                {visibleV2GlobalErrors.map((message, index) => <span key={`global_v2_${index}`}>{message}</span>)}
              </div>
            </div>}

            {!componentsV2Enabled && Object.keys(validation).length > 0 && (
              <div className="embed-studio-validation-banner is-linked" role="alert">
                <span className="validation-banner-title">Required:</span>
                <div className="embed-studio-validation-messages">
                  {Object.entries(validation).flatMap(([blockId, errors]) => Object.entries(errors).map(([key, message]) => (
                    <button type="button" className="embed-studio-validation-link" key={`${blockId}_${key}`} onClick={() => focusEmbedIssue(blockId, key)}>{message}</button>
                  )))}
                </div>
              </div>
            )}
            {((activeTab === 'embed' && focusedEmbedBlockId) || (activeTab === 'components' && (componentsV2Enabled ? focusedV2BlockId : focusedComponentRowId))) && <div className="embed-studio-help-footer"><TemplateSyntaxHelp connectedArguments={connectedTemplateArguments} desktopMode={desktopMode} /></div>}
          </div>

          <div className={`embed-studio-resize-handle${isStudioResizing ? ' is-resizing' : ''}`} role="separator" aria-label="Resize editor and preview" aria-orientation="vertical" aria-valuemin={25} aria-valuemax={75} aria-valuenow={Math.round(editorPanePercent)} tabIndex={0} title="Drag to resize" onPointerDown={onStudioDividerPointerDown} onPointerMove={onStudioDividerPointerMove} onPointerUp={stopStudioResize} onPointerCancel={stopStudioResize} onKeyDown={(event) => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); updateStudioSplitFromKeyboard(event.key === 'ArrowRight' ? 1 : -1); } }} />
          <aside className={`embed-studio-preview ${previewTheme === 'light' ? 'is-discord-light' : ''} ${interactivePreview ? 'is-interactive-preview' : ''} ${previewDropTarget?.placement === 'end' ? 'is-drop-end' : ''}`} data-gallery-shift-held={galleryShiftHeld ? 'true' : undefined} aria-label="Live Discord Message Preview" onClick={(event) => { if (!interactivePreview && !event.target.closest('[data-preview-block-id], .is-interactive')) clearPreviewSelection(); }} onDragOver={handlePreviewDragOver} onDragLeave={(event) => { if (!interactivePreview && !event.currentTarget.contains(event.relatedTarget)) setPreviewDropTarget(null); }} onDrop={handlePreviewDrop}>
            <div className="embed-studio-preview-heading">
              <div className="preview-heading-title">
                <span>PREVIEW</span>
              </div>
              <div className="preview-heading-controls">
                <button
                  type="button"
                  className={`preview-interaction-toggle${interactivePreview ? ' is-active' : ''}`}
                  aria-label={interactivePreview ? 'Unlock interactive preview' : 'Lock interactive preview'}
                  aria-pressed={interactivePreview}
                  title={interactivePreview ? 'Unlock interactive preview' : 'Lock interactive preview'}
                  onClick={() => window.dispatchEvent(new Event('arc:toggle-message-preview-mode'))}
                >
                  {interactivePreview ? <Lock size={13} aria-hidden="true" /> : <Unlock size={13} aria-hidden="true" />}
                </button>
                <div className="preview-theme-toggle" role="group" aria-label="Preview theme">
                  <button
                    type="button"
                    className={`preview-theme-btn ${previewTheme === 'dark' ? 'is-active' : ''}`}
                    onClick={() => setPreviewTheme('dark')}
                    title="Dark mode preview"
                  >
                    <Moon size={11} />
                    <span>Dark</span>
                  </button>
                  <button
                    type="button"
                    className={`preview-theme-btn ${previewTheme === 'light' ? 'is-active' : ''}`}
                    onClick={() => setPreviewTheme('light')}
                    title="Light mode preview"
                  >
                    <Sun size={11} />
                    <span>Light</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="discord-chat-viewport">
              <div className="discord-message">
                {/* Bot Avatar */}
                <div className="discord-avatar" aria-hidden="true">
                  <img
                    src={botAvatarUrl}
                    alt={botDisplayName}
                    className="discord-avatar-img"
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = fallbackAppIcon;
                    }}
                  />
                </div>

                <div className="discord-message-body">
                  <div className="discord-message-header">
                    <span className="discord-username">{botDisplayName}</span>
                    <span className="discord-bot-tag">APP</span>
                    <span className="discord-timestamp">Today at {previewMessageTime}</span>
                  </div>

                  {componentsV2Enabled && componentsV2Layout.map((block, index) => {
                    const issue = getV2Issue(block.id);
                    return <div key={block.id || `v2_${index}`} className={`${previewBlockClass(block.id, 'components-v2')}${block.type === 'action_row' ? ' is-action-row-block is-interactive' : ''}${hasSelectedV2ActionRowControl(block) ? ' has-selected-control' : ''}${block.type === 'separator' ? ' is-separator-block' : ''}${block.type === 'section' ? ' is-v2-section-block' : ''}${block.type === 'text_display' && String(block.content || '').trim() ? ' is-text-display-filled' : ''}`} data-preview-block-id={block.id} data-preview-validation-target={block.id} data-preview-scope="components-v2" draggable={!interactivePreview && !desktopPointerDragFallback} onClick={(event) => { if (event.target.closest('button')) return; if (!interactivePreview) focusV2Block(block.id); }} onDragStart={(event) => startPreviewMove(event, 'components-v2', block.id)} onDragEnd={endPreviewMove}>{renderV2Block(block, block.id || `v2_${index}`)}{block.type !== 'container' && <PreviewRemoveButton label={block.type.replaceAll('_', ' ')} warning={issue} onWarningClick={() => focusV2Issue(issue)} onClick={() => removePreviewBlock('components-v2', block.id)} />}</div>;
                  })}

                  {!componentsV2Enabled && content ? (
                    <div className="discord-message-content">
                      <SelectablePreviewText>{renderDiscordFormattedText(content)}</SelectablePreviewText>
                    </div>
                  ) : null}

                  {!componentsV2Enabled && hasEmbedContent ? (
                    <div
                      className="embed-preview-card"
                      style={{ '--embed-preview-accent': color || 'transparent' }}
                    >
                      {colorWire && <div className="embed-preview-wire-note">Accent color: <code>{colorWire.token}</code></div>}
                      <div className="embed-preview-content">
                        <div className="embed-preview-main">
                          {/* Author */}
                          {(author?.name || authorUrlWire || authorIconWire) && (
                            <div
                              className={`${previewBlockClass(author.id, 'embed')} embed-preview-author is-interactive`}
                              data-preview-block-id={author.id}
                              data-preview-scope="embed"
                              draggable={!interactivePreview && !desktopPointerDragFallback}
                              onDragStart={(event) => startPreviewMove(event, 'embed', author.id)}
                              onDragEnd={endPreviewMove}
                              onClick={() => { if (!interactivePreview) focusEditorBlock(author); }}
                              title={interactivePreview ? undefined : 'Click to edit author'}
                            >
                              {!authorIconWire && author.icon && (
                                <PreviewImage src={resolvePreviewImageSource(author.icon)} alt="Author icon" placeholderText="" className="embed-preview-author-icon" onClick={openPreviewImage} />
                              )}
                              {authorLink ? (
                                <a href={authorLink || undefined} onClick={(e) => { e.preventDefault(); e.stopPropagation(); openEmbedTextEditor(author, 'name', 'Author Name', 256); }}>
                                  <SelectablePreviewText>{renderDiscordFormattedText(author.name)}</SelectablePreviewText>
                                </a>
                              ) : (
                                <span onClick={(event) => { event.stopPropagation(); openEmbedTextEditor(author, 'name', 'Author Name', 256); }}><SelectablePreviewText>{renderDiscordFormattedText(author.name)}</SelectablePreviewText></span>
                              )}
                              {authorIconWire && <code className="embed-preview-wire-label">{authorIconWire.token}</code>}
                              {authorUrlWire && <code className="embed-preview-wire-label">{authorUrlWire.token}</code>}
                              <PreviewRemoveButton label="author block" disabled={embedBlockHasWires(author.id)} onClick={() => removePreviewBlock('embed', author.id)} />
                            </div>
                          )}

                          {title && (
                            <div
                              className={`${previewBlockClass(previewItems.find((block) => block.type === 'title')?.id, 'embed')} embed-preview-title-wrapper is-interactive`}
                              data-preview-block-id={previewItems.find((block) => block.type === 'title')?.id}
                              data-preview-scope="embed"
                              draggable={!interactivePreview && !desktopPointerDragFallback}
                              onDragStart={(event) => startPreviewMove(event, 'embed', previewItems.find((block) => block.type === 'title')?.id)}
                              onDragEnd={endPreviewMove}
                              onClick={() => openEmbedTextEditor(previewItems.find((block) => block.type === 'title'), 'value', 'Title Text', 256)}
                              title={interactivePreview ? undefined : 'Click to edit title'}
                            >
                              {titleLink ? (
                                <a className="embed-preview-title" href={titleLink || undefined} onClick={(e) => { e.preventDefault(); e.stopPropagation(); openEmbedTextEditor(previewItems.find((block) => block.type === 'title'), 'value', 'Title Text', 256); }}>
                                  <SelectablePreviewText>{renderDiscordFormattedText(title)}</SelectablePreviewText>
                                </a>
                              ) : (
                                <strong className="embed-preview-title"><SelectablePreviewText>{renderDiscordFormattedText(title)}</SelectablePreviewText></strong>
                              )}
                              <PreviewRemoveButton label="title block" disabled={embedBlockHasWires(previewItems.find((block) => block.type === 'title')?.id)} onClick={() => removePreviewBlock('embed', previewItems.find((block) => block.type === 'title')?.id)} />
                            </div>
                          )}
                          {titleUrlWire && <code className="embed-preview-wire-label is-block">Title URL: {titleUrlWire.token}</code>}

                          {description && (
                            <div
                              className={`${previewBlockClass(previewItems.find((block) => block.type === 'description')?.id, 'embed')} embed-preview-description is-interactive`}
                              data-preview-block-id={previewItems.find((block) => block.type === 'description')?.id}
                              data-preview-scope="embed"
                              draggable={!interactivePreview && !desktopPointerDragFallback}
                              onDragStart={(event) => startPreviewMove(event, 'embed', previewItems.find((block) => block.type === 'description')?.id)}
                              onDragEnd={endPreviewMove}
                              onClick={() => openEmbedTextEditor(previewItems.find((block) => block.type === 'description'), 'value', 'Message Description', 4096)}
                              title={interactivePreview ? undefined : 'Click to edit description'}
                            >
                              <p><SelectablePreviewText>{renderDiscordFormattedText(description)}</SelectablePreviewText></p>
                              <PreviewRemoveButton label="description block" disabled={embedBlockHasWires(previewItems.find((block) => block.type === 'description')?.id)} onClick={() => removePreviewBlock('embed', previewItems.find((block) => block.type === 'description')?.id)} />
                            </div>
                          )}

                          {!!fields.length && (
                            <div className="embed-preview-fields">
                              {fields.map((field) => (
                                <div
                                  key={field.id}
                                  className={`${previewBlockClass(field.id, 'embed')} embed-preview-field ${field.inline ? 'is-inline' : 'is-full'} is-interactive`}
                                  data-preview-block-id={field.id}
                                  data-preview-scope="embed"
                                  draggable={!interactivePreview && !desktopPointerDragFallback}
                                  onDragStart={(event) => startPreviewMove(event, 'embed', field.id)}
                                  onDragEnd={endPreviewMove}
                                  title={interactivePreview ? undefined : 'Click to edit field'}
                                >
                                  <b onClick={(event) => { event.stopPropagation(); openEmbedTextEditor(field, 'name', 'Field Name', 256); }}><SelectablePreviewText>{renderDiscordFormattedText(field.name || 'Field name')}</SelectablePreviewText></b>
                                  <span onClick={(event) => { event.stopPropagation(); openEmbedTextEditor(field, 'value', 'Field Value', 1024); }}><SelectablePreviewText>{renderDiscordFormattedText(field.value || 'Field value')}</SelectablePreviewText></span>
                                  <PreviewRemoveButton label="field block" disabled={embedBlockHasWires(field.id)} onClick={() => removePreviewBlock('embed', field.id)} />
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        {thumbnailWire ? <div className="embed-preview-wire-media is-thumbnail">{thumbnailWire.token}</div> : thumbnailBlock ? (
                          <div className={`${previewBlockClass(thumbnailBlock.id, 'embed')} studio-preview-media-block is-thumbnail`} data-preview-block-id={thumbnailBlock.id} data-preview-scope="embed" draggable={!interactivePreview && !desktopPointerDragFallback} onDragStart={(event) => startPreviewMove(event, 'embed', thumbnailBlock.id)} onDragEnd={endPreviewMove}>
                            <PreviewImage
                              className="embed-preview-thumbnail is-interactive"
                              src={resolvePreviewImageSource(thumbnail)}
                              alt="Thumbnail preview"
                              placeholderText={thumbnailUrl ? 'Thumbnail unavailable' : 'No thumbnail'}
                              onClick={(event) => { if (interactivePreview) openPreviewImage(event); else focusEditorBlock(thumbnailBlock); }}
                              onContextMenu={thumbnailUrl && !interactivePreview ? (event) => { event.preventDefault(); event.stopPropagation(); setThumbnailContextMenu({ x: event.clientX, y: event.clientY, url: thumbnailUrl }); } : undefined}
                              title={interactivePreview ? 'Open image preview' : thumbnailUrl ? 'Click to edit thumbnail · Right-click to open image' : 'Click to edit thumbnail'}
                            />
                            <PreviewRemoveButton label="thumbnail block" disabled={embedBlockHasWires(thumbnailBlock.id)} onClick={() => removePreviewBlock('embed', thumbnailBlock.id)} />
                          </div>
                        ) : null}
                      </div>

                      {imageWire ? <div className="embed-preview-wire-media">{imageWire.token}</div> : imageBlock ? <div className={`${previewBlockClass(imageBlock.id, 'embed')} studio-preview-media-block is-image`} data-preview-block-id={imageBlock.id} data-preview-scope="embed" draggable={!interactivePreview && !desktopPointerDragFallback} onDragStart={(event) => startPreviewMove(event, 'embed', imageBlock.id)} onDragEnd={endPreviewMove}>
                        <PreviewImage
                          className="embed-preview-image is-interactive"
                          src={resolvePreviewImageSource(image)}
                          alt="Image preview"
                          placeholderText={safePreviewUrl(image) ? 'Image unavailable' : 'No image'}
                          onClick={(event) => { if (interactivePreview) openPreviewImage(event); else focusEditorBlock(imageBlock); }}
                          title={interactivePreview ? 'Open image preview' : 'Click to edit image'}
                        />
                        <PreviewRemoveButton label="image block" disabled={embedBlockHasWires(imageBlock.id)} onClick={() => removePreviewBlock('embed', imageBlock.id)} />
                      </div> : null}

                      {(footer?.text || footerIconWire || timestampLabel) && (
                        <div
                          className={`${previewBlockClass(footer?.id, 'embed')} embed-preview-footer is-interactive`}
                          data-preview-block-id={footer?.id}
                          data-preview-scope="embed"
                          draggable={Boolean(footer?.id) && !interactivePreview && !desktopPointerDragFallback}
                          onDragStart={(event) => footer?.id && startPreviewMove(event, 'embed', footer.id)}
                          onDragEnd={endPreviewMove}
                          onClick={() => footer?.id && openEmbedTextEditor(footer, 'text', 'Footer Text', 2048)}
                          title={interactivePreview ? undefined : 'Click to edit footer'}
                        >
                          {!footerIconWire && footer?.icon && (
                            <PreviewImage src={resolvePreviewImageSource(footer.icon)} alt="Footer icon" placeholderText="" className="embed-preview-footer-icon" onClick={openPreviewImage} />
                          )}
                          {footerIconWire && <code className="embed-preview-wire-label">{footerIconWire.token}</code>}
                          {footer?.text && <span onClick={(event) => { event.stopPropagation(); openEmbedTextEditor(footer, 'text', 'Footer Text', 2048); }}><SelectablePreviewText>{renderDiscordFormattedText(footer.text)}</SelectablePreviewText></span>}
                          {footer?.text && timestampLabel && (
                            <span className="embed-preview-footer-dot">•</span>
                          )}
                          {timestampLabel && (
                            <time dateTime={timestamp && !Number.isNaN(new Date(timestamp).getTime()) ? new Date(timestamp).toISOString() : undefined}>{timestampLabel}</time>
                          )}
                          <PreviewRemoveButton label="footer block" disabled={embedBlockHasWires(footer?.id)} onClick={() => removePreviewBlock('embed', footer?.id)} />
                        </div>
                      )}
                    </div>
                  ) : !componentsV2Enabled && !components.length && !content ? (
                    <div className="embed-preview-empty-card">
                      <p>Your message has no content yet.</p>
                      <span>Add embed blocks or interactive buttons from the editor on the left.</span>
                    </div>
                  ) : null}

                  {!componentsV2Enabled && components.slice(0, 5).map((sourceRow, rowIndex) => {
                    const row = toDiscordComponents([sourceRow], appEmojis)[0] || { components: [] };
                    const hasSelectedControl = Boolean(selectedComponentId)
                      && sourceRow?.components?.some((component) => component.id === selectedComponentId);

                    return (
                      <div className={`discord-action-row is-interactive ${previewBlockClass(sourceRow?.id, 'components')} ${hasSelectedControl ? 'has-selected-control' : ''} ${previewDropTarget?.id === sourceRow?.id && previewDropTarget?.placement === 'inside' ? 'is-drop-target' : ''}`} key={sourceRow?.id || rowIndex} data-preview-block-id={sourceRow?.id} data-preview-scope="components" draggable={Boolean(sourceRow?.id) && !interactivePreview && !desktopPointerDragFallback} onClick={() => !interactivePreview && sourceRow?.id && focusComponentRow(sourceRow.id)} onDragStart={(event) => sourceRow?.id && startPreviewMove(event, 'components', sourceRow.id)} onDragEnd={endPreviewMove}>
                        {!row.components.length && <div className="discord-preview-empty-action-row">
                          <span>Action row {rowIndex + 1}</span>
                          <button type="button" className="discord-preview-add-button" onClick={(event) => { event.stopPropagation(); addButtonToRow(sourceRow.id); }}>
                            <Plus size={13} /> Button
                          </button>
                        </div>}
                        {row.components.map((component, componentIndex) => {
                          const originalComponent = sourceRow?.components?.[componentIndex];
                          const componentId = originalComponent?.id || `comp_${rowIndex}_${componentIndex}`;

                          if (component.type === 2) {
                            const styleClass = `is-style-${component.style === 5 ? 'link' : component.style === 1 ? 'primary' : component.style === 3 ? 'success' : component.style === 4 ? 'danger' : 'secondary'}`;
                            const isLink = component.style === 5;
                            const buttonEmoji = originalComponent?.emoji || component.emoji;

                            return (
                              <div key={componentId} className={`discord-preview-component-wrap ${selectedComponentId === originalComponent?.id ? 'is-selected' : ''}`}>
                                <button
                                  type="button"
                                  className={`discord-message-btn ${styleClass} ${component.disabled ? 'is-disabled' : ''}`}
                                  onClick={(event) => { event.stopPropagation(); if (originalComponent?.id) openButtonEditor({ scope: 'standard', rowId: sourceRow.id, buttonId: originalComponent.id }, originalComponent); }}
                                  onContextMenu={!interactivePreview ? (event) => { event.preventDefault(); if (originalComponent?.id) openButtonEditor({ scope: 'standard', rowId: sourceRow.id, buttonId: originalComponent.id }, originalComponent); } : undefined}
                                  title={originalComponent?.id ? `Configure button "${component.label || 'Button'}"` : undefined}
                                >
                                  {buttonEmoji && (
                                    <span className="discord-btn-emoji">
                                      {renderComponentEmoji(buttonEmoji, appEmojis)}
                                    </span>
                                  )}
                                  {component.label && <span>{renderDiscordFormattedText(component.label)}</span>}
                                  {isLink && <ExternalLink className="discord-btn-link-icon" size={14} aria-hidden="true" />}
                                </button>
                                <PreviewRemoveButton label="button" onClick={() => removePreviewComponent('components', sourceRow.id, originalComponent?.id, componentIndex)} />
                              </div>
                            );
                          }

                          return renderSelectMenuPreview(originalComponent || component, componentId, componentId, (event) => {
                            event.stopPropagation();
                            const inspectorIsFocused = selectedComponentId === (originalComponent?.id || null)
                              && focusedComponentRowId === sourceRow?.id;
                            if (!interactivePreview && !inspectorIsFocused) {
                              focusComponentRow(sourceRow.id, originalComponent?.id || componentId);
                              return false;
                            }
                            return true;
                          });
                        })}
                        {row.components.length > 0 && row.components.length < 5 && !row.components.some((item) => item.type !== 2) && <button type="button" className="discord-preview-add-button" onClick={(event) => { event.stopPropagation(); addButtonToRow(sourceRow.id); }}><Plus size={13} /> Button</button>}
                        {previewDropTarget?.id === sourceRow?.id && previewDropTarget?.hint && <span className="discord-preview-drop-hint">{previewDropTarget.hint}</span>}
                        <PreviewRemoveButton label="component row" onClick={() => removePreviewBlock('components', sourceRow?.id)} />
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </aside>
        </div>
      </section>
      {desktopPointerDrag && createPortal(<div className="studio-pointer-drag-ghost" style={{ left: `${desktopPointerDrag.clientX}px`, top: `${desktopPointerDrag.clientY}px` }}>{desktopPointerDrag.payload.kind === 'move' ? 'Move' : 'Add'} {String(desktopPointerDrag.payload.type || desktopPointerDrag.payload.scope).replaceAll('_', ' ')}</div>, document.body)}
      <Modal isOpen={discardPromptOpen} onClose={() => { setDiscardPromptOpen(false); notifyStudioSwitchCancelled(); }} title="Discard studio changes?" subtitle="These edits have not been applied to the graph." footer={<><Button variant="secondary" onClick={() => { setDiscardPromptOpen(false); notifyStudioSwitchCancelled(); }}>Keep editing</Button><Button variant="danger" onClick={onClose}>Discard changes</Button></>}><p className="close-graph-copy">Your graph stays unchanged until you choose Apply.</p></Modal>
      <Modal isOpen={webhookModalOpen} onClose={() => webhookSending ? cancelWebhookSend() : setWebhookModalOpen(false)} title="Send to Discord webhook" subtitle="Send this message using a Discord webhook URL." initialFocusRef={webhookInputRef} footer={<><Button variant="secondary" onClick={() => webhookSending ? cancelWebhookSend() : setWebhookModalOpen(false)}>Cancel</Button><Button loading={webhookSending} disabled={!webhookUrl.trim() || Boolean(webhookBlockingMessage)} onClick={sendToWebhook}>Send</Button></>}>
        {webhookBlockingMessage && <div className="webhook-send-error" role="alert"><AlertTriangle size={17} /><div><strong>{webhookUnsupportedControls.length ? 'Webhook cannot handle these controls' : 'Fix errors before sending'}</strong><span>{webhookBlockingMessage}</span></div></div>}
        <label className="field-label"><span>Webhook URL</span><input ref={webhookInputRef} maxLength={150} disabled={webhookSending} className={`studio-field${webhookFocused ? '' : ' is-webhook-masked'}`} type="url" autoComplete="off" spellCheck="false" onFocus={() => setWebhookFocused(true)} onBlur={() => setWebhookFocused(false)} placeholder="https://discord.com/api/webhooks/..." value={webhookUrl} onChange={(event) => setWebhookUrl(event.target.value.slice(0, 150))} /></label>
        {webhookSending && <div className="webhook-upload-progress" role="status"><span>{webhookProgress === null ? 'Sending message…' : `Uploading attachments · ${webhookProgress}%`}</span><progress max="100" value={webhookProgress ?? 0} /></div>}
      </Modal>
      {thumbnailContextMenu && createPortal(
        <div className="canvas-context-menu embed-thumbnail-context-menu" role="menu" style={{ position: 'fixed', left: thumbnailContextMenu.x, top: thumbnailContextMenu.y, zIndex: 10000 }} onPointerDown={(event) => event.stopPropagation()}>
          <button role="menuitem" onClick={() => { window.open(thumbnailContextMenu.url, '_blank', 'noopener,noreferrer'); setThumbnailContextMenu(null); }}><ExternalLink size={14} /> Open image in browser</button>
        </div>,
        document.body
      )}
      {v2ContainerContextMenu && createPortal(
        <div ref={v2ContainerContextMenuRef} className="canvas-context-menu" role="menu" style={{ position: 'fixed', left: v2ContainerContextMenu.x, top: v2ContainerContextMenu.y, zIndex: 10000 }} onPointerDown={(event) => event.stopPropagation()}>
          <button role="menuitem" onClick={() => { focusV2Block(v2ContainerContextMenu.blockId); setV2ContainerContextMenu(null); }}><Layers size={14} /> Edit container settings</button>
        </div>,
        document.body
      )}
      {galleryViewer && (() => {
        const gallery = findV2Block(componentsV2Layout, galleryViewer.blockId);
        const item = gallery?.items?.[galleryViewer.index];
        if (!item) return null;
        const { file, asset } = mediaForUrl(item.url);
        const assetId = file?.assetId || file?.id || asset?.id;
        const videoSource = file?.data || loadedMediaById[assetId]?.data || '';
        const isVideo = String(file?.contentType || asset?.contentType || '').startsWith('video/');
        const isZoomed = galleryZoom?.blockId === galleryViewer.blockId && galleryZoom?.index === galleryViewer.index;
        return createPortal(<div className={`discord-gallery-lightbox${galleryClosing ? ' is-closing' : ''}${isZoomed ? ' is-image-zoomed' : ''}`} role="dialog" aria-modal="true" aria-label={`Image ${galleryViewer.index + 1} of ${gallery.items.length}`} onClick={(event) => { if (event.target === event.currentTarget) closeGalleryViewer(); }}>
          <button type="button" className="discord-gallery-lightbox-close" aria-label="Close image viewer" title="Close image viewer" onClick={closeGalleryViewer}><X size={20} /></button>
          {gallery.items.length > 1 && <button type="button" className="discord-gallery-lightbox-nav is-previous" aria-label="Previous image" onClick={() => setGalleryViewer((current) => ({ ...current, index: (current.index - 1 + gallery.items.length) % gallery.items.length }))}><ChevronLeft size={26} /></button>}
          <figure className="discord-gallery-lightbox-content" onClick={(event) => { if (event.target === event.currentTarget) closeGalleryViewer(); }}>
            {isVideo ? videoSource ? <video className="project-media-viewer-video" src={videoSource} controls playsInline preload="metadata" aria-label={file?.filename || `Video ${galleryViewer.index + 1}`} /> : <div className="discord-gallery-lightbox-image-frame"><span>Loading video…</span></div>
              : <div className={`discord-gallery-lightbox-image-frame ${galleryZoom?.blockId === galleryViewer.blockId && galleryZoom?.index === galleryViewer.index ? 'is-zoomed' : ''}`} role="button" tabIndex={0} aria-label={galleryZoom?.blockId === galleryViewer.blockId && galleryZoom?.index === galleryViewer.index ? 'Zoom out' : 'Zoom in at pointer'} aria-pressed={galleryZoom?.blockId === galleryViewer.blockId && galleryZoom?.index === galleryViewer.index} title="Click to zoom in or out" onClick={(event) => {
                if (event.target?.classList?.contains('discord-gallery-lightbox-image')) toggleGalleryZoom(event);
                else if (isZoomed) setGalleryZoom(null);
                else closeGalleryViewer();
              }} onKeyDown={handleGalleryZoomKeyDown}>
                <PreviewImage src={resolvePreviewImageSource(item.url)} className={`discord-gallery-lightbox-image ${galleryZoom?.blockId === galleryViewer.blockId && galleryZoom?.index === galleryViewer.index ? 'is-zoomed' : ''}`} style={{ transformOrigin: `${galleryZoom?.originX ?? 50}% ${galleryZoom?.originY ?? 50}%` }} alt={item.description || `Gallery image ${galleryViewer.index + 1}`} placeholderText="Image unavailable" />
              </div>}
            {item.description && <figcaption>{item.description}</figcaption>}
            {gallery.items.length > 1 && <small>{galleryViewer.index + 1} / {gallery.items.length}</small>}
          </figure>
          {gallery.items.length > 1 && <button type="button" className="discord-gallery-lightbox-nav is-next" aria-label="Next image" onClick={() => setGalleryViewer((current) => ({ ...current, index: (current.index + 1) % gallery.items.length }))}><ChevronRight size={26} /></button>}
        </div>, document.body);
      })()}
      {previewImage && createPortal(<div className="discord-gallery-lightbox" role="dialog" aria-modal="true" aria-label={previewImage.alt} onClick={(event) => { if (event.target === event.currentTarget) setPreviewImage(null); }}>
        <button type="button" className="discord-gallery-lightbox-close" aria-label="Close image preview" title="Close image preview" onClick={() => setPreviewImage(null)}><X size={20} /></button>
        <figure className="discord-gallery-lightbox-content">
          <img className="discord-gallery-lightbox-image" src={previewImage.src} alt={previewImage.alt} />
          {previewImage.alt && <figcaption>{previewImage.alt}</figcaption>}
        </figure>
      </div>, document.body)}
      <AssetImportConfirmation
        summary={pendingAssetImport?.summary}
        onCancel={() => { setPendingAssetImport(null); onImportResolved?.(); }}
        onConfirm={confirmAssetImport}
      />
    </>
  );
}
