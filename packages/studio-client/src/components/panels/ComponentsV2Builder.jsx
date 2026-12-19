import React from 'react';
import { Check, CircleOff, Plus, Trash2, X } from 'lucide-react';
import { DiscordTextField } from '../ui/DiscordTextField.jsx';
import { AnimatedDropdown } from '../ui/CustomControls.jsx';
import { AttachmentUrlInput } from '../ui/AttachmentUrlInput.jsx';
import { ColorSwatchPicker } from '../ui/ColorSwatchPicker.jsx';
import { DISCORD_COLOR_PRESETS } from '../nodes/EmbedNodeBuilder.jsx';
import { createOverflowMenu, createStringSelect, MessageComponentsBuilder } from './MessageComponentsBuilder.jsx';
import { setNativePaletteDragPreview } from '../../core/nativeDragPreview.js';

const makeId = () => `v2_${globalThis.crypto?.randomUUID?.() || `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`}`;
const collapsibleChildTypes = new Set(['action_row', 'section', 'text_display', 'media_gallery', 'file', 'separator']);
const asArray = (value) => Array.isArray(value) ? value : [];
const resolveArrayUpdate = (current, update) => asArray(typeof update === 'function' ? update(asArray(current)) : update);
const buttonStyleOptions = [
  { value: 'primary', label: 'Primary' },
  { value: 'secondary', label: 'Secondary' },
  { value: 'success', label: 'Success' },
  { value: 'danger', label: 'Danger' },
  { value: 'link', label: 'Link' }
];
function findBlock(blocks, id) {
  for (const block of asArray(blocks)) {
    if (block.id === id) return block;
    const nested = findBlock(block.children, id);
    if (nested) return nested;
    for (const item of asArray(block.items)) {
      const itemNested = findBlock(item.components, id);
      if (itemNested) return itemNested;
    }
  }
  return null;
}

const defaults = {
  text_display: () => ({ id: makeId(), type: 'text_display', content: '' }),
  section: () => ({ id: makeId(), type: 'section', texts: [], accessory: null }),
  separator: () => ({ id: makeId(), type: 'separator', divider: true, spacing: 1 }),
  media_gallery: () => ({ id: makeId(), type: 'media_gallery', items: [{ url: '', description: '', spoiler: false }] }),
  file: () => ({ id: makeId(), type: 'file', url: 'attachment://file.png', spoiler: false }),
  action_row: () => ({ id: makeId(), type: 'action_row', components: [] }),
  container: () => ({ id: makeId(), type: 'container', children: [{ id: makeId(), type: 'text_display', content: '' }], accentColor: '', spoiler: false }),
  collapsible: () => ({ id: makeId(), type: 'collapsible', items: [{ id: makeId(), label: 'Details', description: '', expanded: false, components: [{ id: makeId(), type: 'text_display', content: '' }] }] })
};

function countMenuItems(menu) {
  return asArray(menu?.groups).reduce((total, group) => total + asArray(group?.components).length, 0);
}

export function countV2Components(components = []) {
  return asArray(components).reduce((total, component) => {
    if (!component || typeof component !== 'object') return total;
    const nested = component.type === 'container'
      ? countV2Components(component.children)
      : component.type === 'section'
        ? (component.texts || []).length + (component.accessory ? 1 + (component.accessory.type === 'overflow_menu' ? countMenuItems(component.accessory) : 0) : 0)
        : component.type === 'action_row'
          ? asArray(component.components).reduce((sum, item) => sum + 1 + (item?.type === 'overflow_menu' ? countMenuItems(item) : 0), 0)
          : component.type === 'collapsible'
            ? asArray(component.items).reduce((sum, item) => sum + countV2Components(item.components), 0)
          : 0;
    return total + 1 + nested;
  }, 0);
}

export function countTextCharacters(components = []) {
  return asArray(components).reduce((total, component) => {
    if (!component || typeof component !== 'object') return total;
    if (component.type === 'text_display') return total + String(component.content || '').length;
    if (component.type === 'section') return total + asArray(component.texts).reduce((sum, text) => sum + String(text || '').length, 0);
    if (component.type === 'container') return total + countTextCharacters(component.children);
    if (component.type === 'collapsible') return total + asArray(component.items).reduce((sum, item) => sum + countTextCharacters(item.components), 0);
    return total;
  }, 0);
}

export function countV2Attachments(components = []) {
  return asArray(components).reduce((total, component) => {
    if (!component || typeof component !== 'object') return total;
    if (component.type === 'file') return total + 1;
    if (component.type === 'media_gallery') return total + asArray(component.items).length;
    if (component.type === 'container') return total + countV2Attachments(component.children);
    if (component.type === 'collapsible') return total + asArray(component.items).reduce((sum, item) => sum + countV2Attachments(item.components), 0);
    return total;
  }, 0);
}

function findContainingList(blocks, targetId, limit) {
  const list = asArray(blocks);
  if (list.some((block) => block?.id === targetId)) return { length: list.length, limit };
  for (const block of list) {
    const childList = findContainingList(block?.children, targetId, 10);
    if (childList) return childList;
    for (const item of asArray(block?.items)) {
      const itemList = findContainingList(item?.components, targetId, 40);
      if (itemList) return itemList;
    }
  }
  return null;
}

function insertAfterNestedBlock(blocks, targetId, newBlock) {
  if (!Array.isArray(blocks)) return blocks;
  const list = blocks;
  const targetIndex = list.findIndex((block) => block?.id === targetId);
  if (targetIndex >= 0) return [...list.slice(0, targetIndex + 1), newBlock, ...list.slice(targetIndex + 1)];
  for (let index = 0; index < list.length; index += 1) {
    const block = list[index];
    if (Array.isArray(block?.children)) {
      const children = insertAfterNestedBlock(block.children, targetId, newBlock);
      if (children !== block.children) return list.map((entry, entryIndex) => entryIndex === index ? { ...block, children } : entry);
    }
    if (Array.isArray(block?.items)) {
      for (let itemIndex = 0; itemIndex < block.items.length; itemIndex += 1) {
        const item = block.items[itemIndex];
        const components = insertAfterNestedBlock(item?.components, targetId, newBlock);
        if (components !== item?.components) {
          const items = block.items.map((entry, entryIndex) => entryIndex === itemIndex ? { ...entry, components } : entry);
          return list.map((entry, entryIndex) => entryIndex === index ? { ...block, items } : entry);
        }
      }
    }
  }
  return blocks;
}

export function createComponentsV2Block(type) {
  return defaults[type]?.() || null;
}

function TextField({ value, onChange, graphVariables, templateValuePaths, templateSuggestions, templateFunctions, ...props }) {
  return <DiscordTextField
    value={value ?? ''}
    onChange={(event) => onChange(event.target.value)}
    graphVariables={graphVariables}
    templateValuePaths={templateValuePaths}
    templateSuggestions={templateSuggestions}
    templateFunctions={templateFunctions}
    templateAutocomplete
    discordAutocomplete
    {...props}
  />;
}

function HexColorField({ label, value = '', onChange, fallback = '#5865F2' }) {
  const trimmed = String(value || '').trim();
  const validHex = /^#[0-9a-f]{6}$/i.test(trimmed) ? trimmed : '';
  const [recentColors, setRecentColors] = React.useState(() => {
    try {
      const stored = JSON.parse(localStorage.getItem('arc_embed_color_palette_v2') || '[]');
      const palette = Array.isArray(stored) ? stored.filter((color) => /^#[\da-f]{6}$/i.test(color)).map((color) => color.toUpperCase()) : [];
      return [...new Set([...palette, ...DISCORD_COLOR_PRESETS.map((preset) => preset.value)])].slice(0, 8);
    } catch {
      return DISCORD_COLOR_PRESETS.map((preset) => preset.value);
    }
  });
  const recordRecentColor = (color) => {
    if (!/^#[\da-f]{6}$/i.test(color)) return;
    const normalized = color.toUpperCase();
    setRecentColors((previous) => {
      if (previous.includes(normalized)) return previous;
      const next = [normalized, ...previous].slice(0, 8);
      try {
        localStorage.setItem('arc_embed_color_palette_v2', JSON.stringify(next));
        localStorage.setItem('arc_embed_recent_colors', JSON.stringify(next));
      } catch {
        // Keep the recent palette available for this editor session.
      }
      return next;
    });
  };
  return <div className="v2-field">
    <span>{label}</span>
    <div className="v2-color-control v2-accent-color-control">
      <button
        type="button"
        className={`v2-color-none${validHex ? '' : ' is-active'}`}
        title="No accent color"
        aria-label="Remove accent color"
        aria-pressed={!validHex}
        onClick={() => onChange('')}
      ><CircleOff size={19} /></button>
      <div className="v2-accent-color-presets" role="group" aria-label="Accent color presets">
        {recentColors.map((color, index) => {
          const isSelected = validHex.toUpperCase() === color;
          return <button
            key={color}
            type="button"
            className={`v2-accent-color-preset${isSelected ? ' is-active' : ''}`}
            style={{ backgroundColor: color }}
            title={index === 0 ? 'Most recent color' : 'Palette color'}
            aria-label={`Accent color ${color}`}
            aria-pressed={isSelected}
            onClick={() => onChange(color)}
          >{isSelected && <Check size={12} color={color === '#FFFFFF' || color === '#FEE75C' ? '#111' : '#fff'} />}</button>;
        })}
      </div>
      <ColorSwatchPicker
        className="theme-editor-color-picker"
        color={validHex || 'transparent'}
        value={validHex || fallback}
        showValue={Boolean(validHex)}
        onChange={(color) => onChange(color.toUpperCase())}
        onBlur={(color) => { if (validHex) recordRecentColor(color); }}
        title={`${label} picker`}
        ariaLabel={label}
      />
    </div>
  </div>;
}

export function ComponentsV2Builder({ value = [], focusedBlockId = null, focusedItemId = null, focusedSectionItem = null, focusedComponentId = null, onSelectComponent, focusOnly = false, onChange, onSelectBlock, graphVariables = [], templateValuePaths = [], templateSuggestions = [], templateFunctions = [], appEmojis = [], botProfile = null, attachments = [], mediaAssets = [], onSelectMediaAsset, onUploadMedia, componentBudget = 40, textBudget = 4000, maxRootBlocks = 40, attachmentBudget = 10, insideContainer = false, insideCollapsible = false, desktopPointerDragFallback = false, debugMode = false }) {
  const [expandedBlockId, setExpandedBlockId] = React.useState(null);
  const layout = Array.isArray(value) ? value : [];
  const componentCount = countV2Components(layout);
  const textCount = countTextCharacters(layout);
  const attachmentCount = countV2Attachments(layout);
  const hasGlobalCapacity = componentCount < componentBudget;
  const hasRootCapacity = layout.length < maxRootBlocks;
  const hasAttachmentCapacity = (needed = 1) => attachmentCount + needed <= attachmentBudget;
  const canAddSelectMenuRow = (targetId) => {
    const parentList = findContainingList(layout, targetId, maxRootBlocks);
    return Boolean(parentList && parentList.length < parentList.limit && componentCount + 2 <= componentBudget);
  };
  const canAddType = (type) => {
    if (insideCollapsible && !collapsibleChildTypes.has(type)) return false;
    if (!hasRootCapacity) return false;
    if (componentCount + countV2Components([defaults[type]?.()]) > componentBudget) return false;
    if ((type === 'file' || type === 'media_gallery') && !hasAttachmentCapacity(1)) return false;
    return true;
  };
  const applyPatch = (block, patch) => Object.fromEntries(Object.entries(patch).map(([key, value]) => (
    [key, typeof value === 'function' ? value(block[key]) : value]
  )));
  const updateNested = (block, id, patch) => {
    if (block.id === id) return { ...block, ...applyPatch(block, patch) };
    return {
      ...block,
      ...(Array.isArray(block.children) ? { children: block.children.map((child) => updateNested(child, id, patch)) } : {}),
      ...(Array.isArray(block.items) ? { items: block.items.map((item) => ({ ...item, components: asArray(item.components).map((child) => updateNested(child, id, patch)) })) } : {})
    };
  };
  const setBlock = (id, patch) => onChange?.((current) => current.map((block) => updateNested(block, id, patch)));
  const removeNested = (blocks, id) => (blocks || []).filter((block) => block.id !== id).map((block) => ({
    ...block,
    ...(Array.isArray(block.children) ? { children: removeNested(block.children, id) } : {}),
    ...(Array.isArray(block.items) ? { items: block.items.map((item) => ({ ...item, components: removeNested(item.components, id) })) } : {})
  }));
  const removeBlock = (id) => onChange?.((current) => removeNested(current, id));
  const addBlock = (type) => {
    if (!canAddType(type)) return;
    const block = defaults[type]();
    setExpandedBlockId(block.id);
    onSelectBlock?.(block.id);
    onChange?.((current) => [...current, block]);
  };
  const addSelectMenuRow = (targetId) => {
    if (!canAddSelectMenuRow(targetId)) return;
    const row = defaults.action_row();
    const select = createStringSelect();
    row.components = [select];
    setExpandedBlockId(row.id);
    onSelectBlock?.(row.id);
    onSelectComponent?.(select.id);
    onChange?.((current) => insertAfterNestedBlock(current, targetId, row));
  };
  React.useEffect(() => {
    const listener = (event) => { if (event.detail?.id) { setExpandedBlockId(event.detail.id); requestAnimationFrame(() => document.getElementById(`v2_block_${event.detail.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })); } };
    window.addEventListener('arc-components-select-block', listener);
    return () => window.removeEventListener('arc-components-select-block', listener);
  }, []);
  React.useEffect(() => {
    const listener = (event) => {
      const targetId = event.detail?.targetId;
      if (!targetId) return;
      const target = [...document.querySelectorAll('[data-editor-validation-target]')]
        .find((element) => element.dataset.editorValidationTarget === targetId);
      if (!target) return;
      const pulseTarget = target.matches('.v2-field') ? target.querySelector('input, textarea, select') || target : null;
      pulseTarget?.classList.remove('is-validation-focused');
      if (pulseTarget) {
        void pulseTarget.offsetWidth;
        pulseTarget.classList.add('is-validation-focused');
      }
      target.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
      if (pulseTarget) window.setTimeout(() => pulseTarget.classList.remove('is-validation-focused'), 800);
    };
    window.addEventListener('arc-components-focus-issue', listener);
    return () => window.removeEventListener('arc-components-focus-issue', listener);
  }, []);
  React.useEffect(() => { if (focusedItemId || focusedBlockId) setExpandedBlockId(focusedItemId || focusedBlockId); }, [focusedBlockId, focusedItemId]);
  const field = (label, val, update, props = {}) => {
    const { attachmentKind, validationTarget, maxLength, ...inputProps } = props;
    const count = String(val || '').length;
    return <label className="v2-field" data-editor-validation-target={validationTarget || undefined}>
      <div className="v2-field-label-row">
        <span>{label}</span>
        {maxLength ? <span className={`v2-field-char-count ${count > maxLength ? 'is-over-limit' : ''}`}>{count} / {maxLength}</span> : null}
      </div>
      {attachmentKind
        ? <AttachmentUrlInput value={val} onChange={update} attachments={attachments} mediaAssets={mediaAssets} botProfile={botProfile} onSelectMediaAsset={onSelectMediaAsset} onUploadMedia={onUploadMedia} imageOnly={attachmentKind === 'image'} graphVariables={graphVariables} templateValuePaths={templateValuePaths} templateSuggestions={templateSuggestions} templateFunctions={templateFunctions} appEmojis={appEmojis} maxLength={maxLength} {...inputProps} />
        : <TextField value={val} onChange={update} graphVariables={graphVariables} templateValuePaths={templateValuePaths} templateSuggestions={templateSuggestions} templateFunctions={templateFunctions} appEmojis={appEmojis} maxLength={maxLength} {...inputProps} />}
    </label>;
  };
  const sectionFields = (block, patchBlock) => {
    const selection = focusedSectionItem?.blockId === block.id ? focusedSectionItem : null;
    const texts = Array.isArray(block.texts) ? block.texts : [];
    const accessory = block.accessory;
    const canAddOverflowAccessory = componentCount + (accessory ? accessory.type === 'overflow_menu' ? 0 : 1 : 2) <= componentBudget;
    const patchAccessory = (patch) => patchBlock({ accessory: { ...accessory, ...patch } });
    return <>
      {(!selection || selection.kind === 'text') && (texts.length ? texts.map((text, textIndex) => (selection?.kind !== 'text' || selection.index === textIndex) && <div className="v2-inline-field" key={`${block.id}_text_${textIndex}`}>
        {field(`Text ${textIndex + 1}`, text, (next) => patchBlock({ texts: texts.map((item, itemIndex) => itemIndex === textIndex ? next : item) }), { as: 'textarea', rows: 2, maxLength: Math.max(0, Math.min(4000, textBudget - textCount + String(text || '').length)), placeholder: 'Write text or use {{variable}}' })}
        <button type="button" disabled={texts.length >= 3 || !hasGlobalCapacity} onClick={() => { if (texts.length < 3 && hasGlobalCapacity) patchBlock({ texts: [...texts, ''] }); }}>Add text</button>
        {texts.length > 1 && <button className="v2-remove-item" type="button" title={`Remove text ${textIndex + 1}`} aria-label={`Remove text ${textIndex + 1}`} onClick={() => patchBlock({ texts: texts.filter((_, itemIndex) => itemIndex !== textIndex) })}><X size={15} /></button>}
      </div>) : <div className="v2-section-empty-text"><span>No section text yet.</span><button type="button" disabled={!hasGlobalCapacity} onClick={() => patchBlock({ texts: [''] })}>Add text</button></div>)}
      {selection?.kind === 'accessory' && <>
        <label className="v2-field"><span>Accessory</span><AnimatedDropdown value={accessory?.type || ''} options={[{ value: '', label: 'Choose an accessory…' }, { value: 'button', label: 'Button' }, { value: 'thumbnail', label: 'Thumbnail' }, ...(canAddOverflowAccessory ? [{ value: 'overflow_menu', label: 'Overflow menu' }] : [])]} onChange={(type) => patchBlock({ accessory: type === 'thumbnail' ? { type: 'thumbnail', url: '', description: '', size: 0 } : type === 'button' ? { type: 'button', label: 'Open', style: 'primary', customId: 'section_action' } : type === 'overflow_menu' ? createOverflowMenu() : null })} ariaLabel="Section accessory type" /></label>
        {accessory?.type === 'thumbnail' ? <>
          {field('Image URL', accessory.url, (url) => patchAccessory({ url }), { maxLength: 2048, placeholder: 'https://… or attachment://image.png', attachmentKind: 'image' })}
          {field('Alt text', accessory.description, (description) => patchAccessory({ description }), { maxLength: 1024 })}
          <label className="v2-field"><span>Thumbnail size</span><AnimatedDropdown value={Number(accessory.size) || 0} options={[
            { value: 0, label: 'Large responsive' },
            { value: 1, label: 'Large' },
            { value: 2, label: 'Medium responsive' },
            { value: 3, label: 'Medium' },
            { value: 4, label: 'Small' }
          ]} onChange={(size) => patchAccessory({ size: Number(size) })} ariaLabel="Thumbnail size" /></label>
          <label className="v2-check"><input type="checkbox" checked={Boolean(accessory.spoiler)} onChange={(event) => patchAccessory({ spoiler: event.target.checked })} />Spoiler image</label>
        </> : accessory?.type === 'button' ? <>
          {field('Button label', accessory.label, (label) => patchAccessory({ label }), { maxLength: 80 })}
          <label className="v2-field"><span>Button style</span><AnimatedDropdown value={accessory.style || 'primary'} options={buttonStyleOptions} onChange={(style) => patchAccessory({ style })} ariaLabel="Button style" /></label>
          {field('Button emoji', accessory.emoji, (emoji) => patchAccessory({ emoji }), { placeholder: 'Choose or paste an emoji' })}
          {accessory.style === 'link' ? field('URL', accessory.url, (url) => patchAccessory({ url })) : field('Custom ID', accessory.customId, (customId) => patchAccessory({ customId }), { maxLength: 100 })}
        </> : accessory?.type === 'overflow_menu' ? <MessageComponentsBuilder rows={[{ id: `${block.id}_accessory`, components: [accessory] }]} selectedComponentId={accessory.id} onSelectComponent={onSelectComponent} appEmojis={appEmojis} graphVariables={graphVariables} templateValuePaths={templateValuePaths} allowMultipleRows={false} allowOverflowMenus maxControlsPerRow={1} canAddComponent={hasGlobalCapacity} canAddOverflowMenu={componentCount + 2 <= componentBudget} onChange={(rows) => patchBlock({ accessory: rows[0]?.components?.[0] || null })} desktopPointerDragFallback={desktopPointerDragFallback} /> : <div className="v2-section-empty-text"><span>No accessory selected.</span></div>}
      </>}
    </>;
  };

  const focusedBlock = focusOnly ? findBlock(layout, focusedItemId || focusedBlockId) : null;
  const visibleLayout = focusOnly ? (focusedBlock ? [focusedBlock] : []) : layout;
  return <div className="components-v2-builder">
    {!focusOnly && <div className="v2-builder-heading"><div><strong>{insideCollapsible ? 'Collapsible item blocks' : insideContainer ? 'Container blocks' : 'Discord Components V2'}</strong><span>{insideCollapsible ? 'Add one or more supported blocks to this item.' : insideContainer ? 'Containers support up to 10 child components.' : 'Arrange message blocks and preview them live. V2 replaces message text and embeds.'}</span></div>{!insideContainer && !insideCollapsible && <span>{componentCount}/40 components</span>}</div>}
    <div className="v2-add-blocks" aria-label="Add component block">
      {Object.entries({ text_display: 'Text', section: 'Section', separator: 'Separator', media_gallery: 'Media gallery', file: 'File', action_row: 'Action row', ...(!insideContainer && !insideCollapsible ? { container: 'Container' } : {}), ...(!insideCollapsible ? { collapsible: 'Collapsible' } : {}) }).filter(([type]) => !insideCollapsible || collapsibleChildTypes.has(type)).map(([type, label]) => {
        const disabled = !canAddType(type);
        const limitTitle = (type === 'file' || type === 'media_gallery') && !hasAttachmentCapacity(1)
          ? 'Discord supports at most 10 file attachments per message'
          : (insideContainer || insideCollapsible) && !hasRootCapacity
            ? 'Discord containers support at most 10 child components'
            : 'Discord supports at most 40 total Components V2 components';
        return <button key={type} type="button" disabled={disabled} draggable={!desktopPointerDragFallback && !disabled} data-studio-palette-drag={desktopPointerDragFallback && !disabled ? JSON.stringify({ kind: 'palette', scope: 'components-v2', type }) : undefined} onDragStart={(event) => { if (disabled) { event.preventDefault(); return; } event.dataTransfer.effectAllowed = 'copy'; event.dataTransfer.setData('application/x-arc-studio-palette', JSON.stringify({ kind: 'palette', scope: 'components-v2', type })); setNativePaletteDragPreview(event); }} onClick={() => addBlock(type)} title={disabled ? limitTitle : `Add ${label.toLowerCase()}`}><Plus size={13} />{label}</button>;
      })}
    </div>
    {!focusOnly && !layout.length && <div className="v2-empty-state">Add a block to start building this message.</div>}
    <div className="v2-block-list">{visibleLayout.map((block) => <section className={`v2-block-card ${expandedBlockId === block.id ? 'is-expanded' : ''}`} id={`v2_block_${block.id}`} data-editor-validation-target={block.id} key={block.id}>
      <header onClick={() => setExpandedBlockId((current) => current === block.id ? null : block.id)}>
        <strong>
          {(layout.indexOf(block) >= 0 ? `${layout.indexOf(block) + 1}. ` : '')}{({ text_display: 'Text Display', media_gallery: 'Media Gallery', action_row: 'Action Row', collapsible: 'Collapsible' })[block.type] || block.type.replaceAll('_', ' ')}
          {block.type === 'action_row' && <span className="v2-action-row-count">{(block.components || []).length}/5 controls</span>}
        </strong>
        <button type="button" title={`Remove ${block.type.replaceAll('_', ' ')}`} aria-label={`Remove ${block.type.replaceAll('_', ' ')}`} onClick={(event) => { event.stopPropagation(); removeBlock(block.id); }}><Trash2 size={14} /></button>
      </header>
      {expandedBlockId === block.id && <div className="v2-block-fields">{debugMode && <small className="v2-help">Block ID: <code>{block.id}</code></small>}
      {block.type === 'text_display' && field('Text', block.content, (content) => setBlock(block.id, { content }), { as: 'textarea', rows: 3, maxLength: Math.max(0, Math.min(4000, textBudget - textCount + String(block.content || '').length)), placeholder: 'Write text or use {{variable}}' })}
      {block.type === 'section' && sectionFields(block, (patch) => setBlock(block.id, patch))}
      {block.type === 'separator' && <label className="v2-field"><span>Spacing</span><AnimatedDropdown value={Number(block.spacing) === 2 ? 2 : 1} options={[{ value: 1, label: 'Small' }, { value: 2, label: 'Large' }]} onChange={(spacing) => setBlock(block.id, { spacing: Number(spacing) })} ariaLabel="Separator spacing" /></label>}
      {block.type === 'media_gallery' && (block.items || []).map((item, itemIndex) => focusedSectionItem?.kind === 'media' && focusedSectionItem.blockId === block.id && focusedSectionItem.index !== itemIndex ? null : <div className="v2-gallery-item" key={`${block.id}_${itemIndex}`}><div className="v2-gallery-item-heading"><strong>Media {itemIndex + 1}</strong><button className="v2-remove-item" type="button" title={`Remove media ${itemIndex + 1}`} aria-label={`Remove media ${itemIndex + 1}`} onClick={() => setBlock(block.id, { items: block.items.filter((_, i) => i !== itemIndex) })}><X size={15} /></button></div>{field('Media URL', item.url, (url) => setBlock(block.id, { items: block.items.map((entry, i) => i === itemIndex ? { ...entry, url } : entry) }), { maxLength: 2048, placeholder: 'https://… or attachment://image.png', attachmentKind: 'image', allowVideo: true, allowMultiple: true, onSelectMediaAssets: (files) => { const currentItems = block.items || []; const available = Math.min(Math.max(0, 10 - currentItems.length), Math.max(0, attachmentBudget - attachmentCount + currentItems.length)); const additions = files.filter((file) => !currentItems.some((entry) => String(entry.url || '').toLowerCase() === `attachment://${file.filename}`.toLowerCase())).slice(0, available).map((file) => ({ url: `attachment://${file.filename}`, description: '', spoiler: false })); if (additions.length) setBlock(block.id, { items: [...currentItems, ...additions] }); }, validationTarget: `${block.id}:media:${itemIndex}` })}{field('Description', item.description, (description) => setBlock(block.id, { items: block.items.map((entry, i) => i === itemIndex ? { ...entry, description } : entry) }), { maxLength: 1024 })}<label className="v2-check"><input type="checkbox" checked={Boolean(item.spoiler)} onChange={(event) => setBlock(block.id, { items: block.items.map((entry, i) => i === itemIndex ? { ...entry, spoiler: event.target.checked } : entry) })} />Spoiler media</label></div>)}
      {block.type === 'media_gallery' && <button type="button" disabled={(block.items || []).length >= 10 || !hasAttachmentCapacity(1)} title={!hasAttachmentCapacity(1) ? 'Discord supports at most 10 file attachments per message' : undefined} onClick={() => setBlock(block.id, { items: [...(block.items || []), { url: '', description: '', spoiler: false }] })}>Add media item</button>}        {block.type === 'file' && <>{attachments.length > 0 && <label className="v2-field"><span>Use uploaded file</span><AnimatedDropdown value="" options={[{ value: '', label: 'Choose attachment…' }, ...attachments.map((file) => ({ value: file.filename, label: file.filename }))]} onChange={(filename) => { if (filename) setBlock(block.id, { url: `attachment://${filename}` }); }} ariaLabel="Use uploaded file" /></label>}{field('Attachment URL', block.url, (url) => setBlock(block.id, { url }), { maxLength: 2048, placeholder: 'attachment://filename.zip', attachmentKind: 'file' })}<label className="v2-check"><input type="checkbox" checked={Boolean(block.spoiler)} onChange={(event) => setBlock(block.id, { spoiler: event.target.checked })} />Spoiler file</label><span className="v2-help">Upload a file with the control above, then select it here.</span></>}
      {block.type === 'container' && <><div className="v2-container-controls"><span>{asArray(block.children).length} of 10 blocks</span></div><HexColorField label="Accent color" value={block.accentColor} onChange={(accentColor) => setBlock(block.id, { accentColor })} /><label className="v2-check"><input type="checkbox" checked={Boolean(block.spoiler)} onChange={(event) => setBlock(block.id, { spoiler: event.target.checked })} />Spoiler container</label><ComponentsV2Builder value={asArray(block.children)} insideContainer maxRootBlocks={10} componentBudget={Math.max(0, componentBudget - (componentCount - countV2Components(block.children)))} textBudget={Math.max(0, textBudget - (textCount - countTextCharacters(block.children)))} attachmentBudget={Math.max(0, attachmentBudget - (attachmentCount - countV2Attachments(block.children)))} onChange={(childrenOrUpdater) => setBlock(block.id, { children: (children) => resolveArrayUpdate(children, childrenOrUpdater) })} graphVariables={graphVariables} templateValuePaths={templateValuePaths} templateSuggestions={templateSuggestions} appEmojis={appEmojis} attachments={attachments} mediaAssets={mediaAssets} onSelectMediaAsset={onSelectMediaAsset} onUploadMedia={onUploadMedia} desktopPointerDragFallback={desktopPointerDragFallback} debugMode={debugMode} /></>}
      {block.type === 'collapsible' && <div className="v2-collapsible-editor">
        {asArray(block.items).map((item, itemIndex) => {
          const itemComponents = asArray(item.components);
          const itemComponentCount = countV2Components(itemComponents);
          return <section className="v2-collapsible-item" data-editor-validation-target={`${block.id}:collapsible-item:${itemIndex}`} key={item.id || itemIndex}>
            <header><strong>Item {itemIndex + 1}</strong><button type="button" className="v2-remove-item" disabled={(block.items || []).length <= 1} aria-label={`Remove collapsible item ${itemIndex + 1}`} onClick={() => setBlock(block.id, { items: block.items.filter((_entry, index) => index !== itemIndex) })}><X size={14} /></button></header>
            {field('Label', item.label, (label) => setBlock(block.id, { items: block.items.map((entry, index) => index === itemIndex ? { ...entry, label } : entry) }), { maxLength: 100 })}
            {field('Description (optional)', item.description, (description) => setBlock(block.id, { items: block.items.map((entry, index) => index === itemIndex ? { ...entry, description } : entry) }), { maxLength: 100 })}
            <label className="v2-check"><input type="checkbox" checked={Boolean(item.expanded)} onChange={(event) => setBlock(block.id, { items: block.items.map((entry, index) => index === itemIndex ? { ...entry, expanded: event.target.checked } : entry) })} />Expanded by default</label>
            <ComponentsV2Builder value={itemComponents} insideCollapsible maxRootBlocks={40} componentBudget={Math.max(0, componentBudget - (componentCount - itemComponentCount))} textBudget={Math.max(0, textBudget - (textCount - countTextCharacters(itemComponents)))} attachmentBudget={Math.max(0, attachmentBudget - (attachmentCount - countV2Attachments(itemComponents)))} onChange={(componentsOrUpdater) => setBlock(block.id, { items: (items) => asArray(items).map((entry, index) => index === itemIndex ? { ...entry, components: resolveArrayUpdate(entry.components, componentsOrUpdater) } : entry) })} graphVariables={graphVariables} templateValuePaths={templateValuePaths} templateSuggestions={templateSuggestions} templateFunctions={templateFunctions} appEmojis={appEmojis} botProfile={botProfile} attachments={attachments} mediaAssets={mediaAssets} onSelectMediaAsset={onSelectMediaAsset} onUploadMedia={onUploadMedia} desktopPointerDragFallback={desktopPointerDragFallback} debugMode={debugMode} />
          </section>;
        })}
        <button
          type="button"
          className="v2-add-collapsible-item"
          disabled={asArray(block.items).length >= 10 || !hasGlobalCapacity}
          title={asArray(block.items).length >= 10 ? 'Collapsibles support up to 10 items' : !hasGlobalCapacity ? 'Discord supports up to 40 total components' : undefined}
          onClick={() => setBlock(block.id, { items: [...asArray(block.items), { id: makeId(), label: `Item ${asArray(block.items).length + 1}`, description: '', expanded: false, components: [{ id: makeId(), type: 'text_display', content: '' }] }] })}
        ><Plus size={14} /> Add collapsible item</button>
      </div>}
      {block.type === 'action_row' && <MessageComponentsBuilder rows={[{ id: block.id, components: block.components || [] }]} selectedComponentId={focusedComponentId} onSelectComponent={onSelectComponent} appEmojis={appEmojis} graphVariables={graphVariables} templateValuePaths={templateValuePaths} allowMultipleRows={false} hideHeading hideFixedRowHeader allowOverflowMenus canAddComponent={hasGlobalCapacity} canAddOverflowMenu={componentCount + 2 <= componentBudget} canAddSelectMenuRow={canAddSelectMenuRow(block.id)} onAddSelectMenuRow={() => addSelectMenuRow(block.id)} onChange={(rows) => setBlock(block.id, { components: rows[0]?.components || [] })} desktopPointerDragFallback={desktopPointerDragFallback} />}
      </div>}
    </section>)}</div>
  </div>;
}
