import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, BookmarkPlus, Check, ChevronDown, Download, Moon, Save, Sun, Upload, X } from 'lucide-react';
import { ModalNodeBuilder } from '../nodes/ModalNodeBuilder.jsx';
import { Modal } from '../ui/Modal.jsx';
import { Button } from '../ui/Button.jsx';
import { notifyStudioSwitchCancelled, useStudioDiscardConfirmation, useStudioEscape, useStudioSwitchClose } from './useStudioEscape.js';
import { createPortableAttachments, MAX_PORTABLE_ASSET_FILE_BYTES, referencedAttachmentNames, restorePortableAttachments, rewriteAttachmentReferences } from '../../core/portableAssetMedia.js';
import { getAssetImportSummary } from '../../core/assetImportSummary.js';
import { AssetImportConfirmation } from '../ui/AssetImportConfirmation.jsx';
//
function validateModal(modal) {
  const title = String(modal?.title || '').trim();
  const customId = String(modal?.customId || '').trim();
  const fields = Array.isArray(modal?.components) ? modal.components : [];
  if (!title || title.length > 45) return 'Enter a modal title (45 characters maximum).';
  if (!customId || customId.length > 100) return 'Enter a modal custom ID (100 characters maximum).';
  if (fields.length < 1 || fields.length > 5) return 'Modal must contain 1–5 top level components. Each input uses one labeled component.';
  const ids = new Set();
  for (const [index, field] of fields.entries()) {
    const type = field.type || 'text';
    const fieldId = String(field.customId || '').trim();
    const label = String(field.label || '').trim();
    if (!fieldId || fieldId.length > 100) return `Enter a custom ID for field ${index + 1} (100 characters maximum).`;
    if (ids.has(fieldId)) return `Field custom ID “${fieldId}” is used more than once.`;
    ids.add(fieldId);
    if (!label || label.length > 45) return `Enter a label for field ${index + 1} (45 characters maximum).`;
    if (String(field.description || '').length > 100) return `Field ${index + 1} description must be 100 characters or fewer.`;
    if (type === 'color_picker' && field.defaultColor && !/^#?[0-9a-f]{6}$/i.test(String(field.defaultColor).trim())) return `Field ${index + 1} default color must be a six-digit RGB color.`;
    const placeholderLimit = type === 'text' ? 100 : ['string_select', 'user_select', 'role_select', 'mentionable_select', 'channel_select'].includes(type) ? 150 : 0;
    if (String(field.placeholder || '').length > placeholderLimit && placeholderLimit) return `Field ${index + 1} placeholder must be ${placeholderLimit} characters or fewer.`;
    if (type === 'text') {
      const maximum = Number(field.maxLength ?? 4000);
      const minimum = Number(field.minLength ?? 0);
      if (!Number.isInteger(maximum) || maximum < 1 || maximum > 4000 || !Number.isInteger(minimum) || minimum < 0 || minimum > maximum) return `Field ${index + 1} text length must be between 1 and 4,000 characters.`;
    }
    if (['string_select', 'checkbox_group', 'radio_group'].includes(type)) {
      const options = Array.isArray(field.options) ? field.options : [];
      const maximum = type === 'string_select' ? 25 : 10;
      const minimum = type === 'radio_group' ? 2 : 1;
      if (options.length < minimum || options.length > maximum) return `Field ${index + 1} needs ${minimum}–${maximum} choices.`;
      const values = new Set();
      for (const option of options) {
        const choiceLabel = String(option.label || '').trim();
        const choiceValue = String(option.value || '').trim();
        if (!choiceLabel || choiceLabel.length > 100 || !choiceValue || choiceValue.length > 100) return `Field ${index + 1} choice labels and values must be 1–100 characters.`;
        if (values.has(choiceValue)) return `Field ${index + 1} choice values must be unique.`;
        values.add(choiceValue);
      }
    }
    if (type === 'file_upload') {
      const fileTypes = Array.isArray(field.fileTypes) ? field.fileTypes.map((item) => String(item).trim().toLowerCase()).filter(Boolean) : [];
      if (fileTypes.length > 10 || fileTypes.some((item) => !/^(image|video|audio|\.[a-z0-9]{1,16})$/.test(item))) return `Field ${index + 1} file filters must be image, video, audio, or an extension such as .pdf (up to 10).`;
    }
  }
  return '';
}

function PreviewControl({ field }) {
  if (field.type === 'text') return field.style === 2
    ? <div className="popup-modal-preview-textarea">{field.placeholder || 'Write your answer…'}</div>
    : <div className="popup-modal-preview-input">{field.placeholder || 'Enter a response'}</div>;
  if (field.type === 'checkbox') return <div className="popup-modal-preview-check"><span className={field.defaultChecked ? 'is-checked' : ''}>{field.defaultChecked ? '✓' : ''}</span>{field.label}</div>;
  if (field.type === 'file_upload') return <div className="popup-modal-preview-upload">Choose files</div>;
  if (field.type === 'color_picker') {
    const defaultColor = String(field.defaultColor || '').trim();
    const color = /^#?[0-9a-f]{6}$/i.test(defaultColor) ? `#${defaultColor.replace(/^#/, '')}` : null;
    return <div className="popup-modal-preview-color"><span className="popup-modal-preview-color-swatch" style={color ? { backgroundColor: color } : undefined} />{color ? <code>{color.toUpperCase()}</code> : <span className="popup-modal-preview-color-placeholder">Choose a color</span>}<ChevronDown size={16} /></div>;
  }
  if (field.type === 'checkbox_group' || field.type === 'radio_group') return <div className="popup-modal-preview-options">
    {(field.options || []).slice(0, 4).map((option, index) => <span key={`${option.value}-${index}`}><i className={field.type === 'radio_group' ? 'is-radio' : ''} />{option.label || `Option ${index + 1}`}</span>)}
    {field.options?.length > 4 && <small>+{field.options.length - 4} more</small>}
  </div>;
  const selectLabel = ({ string_select: 'Select an option', user_select: 'Search users', role_select: 'Select roles', mentionable_select: 'Select users or roles', channel_select: 'Select channels' })[field.type] || 'Select';
  return <div className="popup-modal-preview-select">{field.placeholder || selectLabel}<span>⌄</span></div>;
}

export function PopupModalStudioView({
  graphName,
  nodeName,
  theme = 'dark',
  modal,
  mediaAssets = [],
  onLoadMediaContent,
  onUploadMedia,
  mode = 'node',
  standaloneTab = false,
  initialViewState = null,
  pendingImportFile = null,
  onPendingImportFileHandled,
  onImportResolved,
  onOpenImportedAsset,
  onViewStateChange,
  assetName = '',
  onNameChange,
  onSaveAsset,
  graphVariables = [],
  templateValuePaths = [],
  desktopMode = false,
  readOnly = false,
  requestConfirmation,
  onDraftChange,
  onApply,
  onClose
}) {
  const isAssetMode = mode === 'asset' || mode === 'new';
  const [name, setName] = useState(assetName || modal?.title || 'Untitled modal');
  const initialDraft = useRef(JSON.stringify({ name: assetName || modal?.title || 'Untitled modal', modal }));
  const [discardOpen, setDiscardOpen] = useState(false);
  const [pendingAssetImport, setPendingAssetImport] = useState(null);
  const processedPendingImportRef = useRef(null);
  const editorScrollRef = React.useRef(null);
  const viewStateRef = React.useRef({ focusIndex: Number.isInteger(initialViewState?.focusIndex) ? initialViewState.focusIndex : null, scrollTop: Number(initialViewState?.scrollTop) || 0 });
  const restoreViewState = React.useRef(Boolean(initialViewState));
  useEffect(() => {
    const pane = editorScrollRef.current;
    if (!pane) return undefined;
    if (restoreViewState.current) {
      pane.scrollTop = Math.max(0, Number(initialViewState?.scrollTop) || 0);
      const focusIndex = initialViewState?.focusIndex;
      if (Number.isInteger(focusIndex) && focusIndex >= 0) {
        const controls = pane.querySelectorAll('input:not([type="file"]), textarea, button, [role="combobox"]');
        const control = controls[focusIndex];
        control?.focus();
        if (control && Number.isInteger(initialViewState?.selectionStart)) {
          control.setSelectionRange(initialViewState.selectionStart, initialViewState.selectionEnd ?? initialViewState.selectionStart);
        }
      }
      restoreViewState.current = false;
    }
    const onWheel = (event) => {
      const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaMode === 2 ? event.deltaY * pane.clientHeight : event.deltaY;
      const next = Math.max(0, Math.min(pane.scrollHeight - pane.clientHeight, pane.scrollTop + delta));
      if (next !== pane.scrollTop) { pane.scrollTop = next; event.preventDefault(); }
      event.stopPropagation();
    };
    pane.addEventListener('wheel', onWheel, { passive: false });
    return () => pane.removeEventListener('wheel', onWheel);
  }, []);
  const [saveToLibraryOpen, setSaveToLibraryOpen] = useState(false);
  const [librarySaveName, setLibrarySaveName] = useState(modal?.title || 'Untitled modal');
  const [previewTheme, setPreviewTheme] = useState(theme === 'light' ? 'light' : 'dark');
  const assetFileInputRef = useRef(null);
  const fields = Array.isArray(modal?.components) ? modal.components : [];
  const issue = validateModal(modal);
  const hasChanges = JSON.stringify({ name, modal }) !== initialDraft.current;
  const requestNativeDiscard = useStudioDiscardConfirmation({ desktopMode, requestConfirmation, title: 'Discard modal edits?', subtitle: isAssetMode ? 'Your changes have not been saved.' : 'Your changes have not been applied to the graph.', message: isAssetMode ? 'Save the modal to keep these edits in your library.' : 'Apply the modal to keep these edits in this graph.', onClose });
  const saveAsset = async (targetName = name, targetModal = modal) => {
    if (readOnly) return;
    if (onSaveAsset) {
      await onSaveAsset(targetName, structuredClone(targetModal));
      if (isAssetMode) initialDraft.current = JSON.stringify({ name: targetName, modal: targetModal });
    } else {
      onApply?.(structuredClone(targetModal));
    }
  };
  const requestClose = async () => {
    if (!hasChanges) return onClose?.();
    if (await requestNativeDiscard()) return;
    setDiscardOpen(true);
  };
  useStudioEscape(requestClose);
  useStudioSwitchClose('popup-modal', requestClose);
  useEffect(() => setPreviewTheme(theme === 'light' ? 'light' : 'dark'), [theme]);

  const exportModal = async () => {
    try {
      const references = referencedAttachmentNames([modal]);
      const attachments = await createPortableAttachments(references, [], mediaAssets, onLoadMediaContent);
      const payload = { format: 'arc-popup-modal', version: 1, exportedAt: new Date().toISOString(), name, modal, attachments };
      const serialized = JSON.stringify(payload, null, 2);
      if (serialized.length > MAX_PORTABLE_ASSET_FILE_BYTES) throw new Error('This asset exceeds the 140 MiB export limit.');
      const url = URL.createObjectURL(new Blob([serialized], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `${String(name || 'modal').trim().replace(/[^a-z0-9_-]+/gi, '-').replace(/^-|-$/g, '') || 'modal'}.asset.arc`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      window.__arc?.events?.emit?.('toast:notify', { title: 'Asset export failed', message: error.message || 'Could not package this modal.', type: 'error' });
    }
  };
  const importModal = async (file, routeToNewTab = false) => {
    if (readOnly) return;
    try {
      if (!String(file.name || '').toLowerCase().endsWith('.asset.arc')) throw new Error('Choose an ARC asset file ending in .asset.arc.');
      if (file.size > MAX_PORTABLE_ASSET_FILE_BYTES) throw new Error('This asset exceeds the 140 MiB import limit.');
      const payload = JSON.parse(await file.text());
      if (payload?.format !== 'arc-popup-modal' || payload.version !== 1 || !payload.modal || typeof payload.modal !== 'object') throw new Error('This is not a supported ARC popup modal asset.');
      if (payload.attachments !== undefined && !Array.isArray(payload.attachments)) throw new Error('This asset has an invalid attachment list.');
      if ((payload.attachments || []).length > 10) throw new Error('This asset contains more than 10 uploaded files.');
      if (routeToNewTab && onOpenImportedAsset?.(file, 'popup-modal')) return;
      setPendingAssetImport({ payload, summary: getAssetImportSummary(file, payload, 'modal') });
    } catch (error) {
      window.__arc?.events?.emit?.('toast:notify', { title: 'Import failed', message: error.message || 'Could not read this modal asset.', type: 'error' });
      onImportResolved?.();
    }
  };
  useEffect(() => {
    if (readOnly || !pendingImportFile || processedPendingImportRef.current === pendingImportFile) return;
    processedPendingImportRef.current = pendingImportFile;
    void importModal(pendingImportFile);
    onPendingImportFileHandled?.();
  }, [pendingImportFile, readOnly]);
  const confirmModalImport = async () => {
    if (readOnly) return;
    const pending = pendingAssetImport;
    if (!pending) return;
    setPendingAssetImport(null);
    try {
      const { payload } = pending;
      const restored = await restorePortableAttachments(payload.attachments || [], onUploadMedia);
      onDraftChange?.(rewriteAttachmentReferences(payload.modal, restored.filenameMap));
      if (typeof payload.name === 'string') { setName(payload.name); onNameChange?.(payload.name); }
      if (restored.mediaUploadFailed) window.__arc?.events?.emit?.('toast:notify', { title: 'Modal imported', message: 'Modal loaded. Some files remain embedded in this draft because they could not be added to project media.', type: 'warning' });
    } catch (error) {
      window.__arc?.events?.emit?.('toast:notify', { title: 'Import failed', message: error.message || 'Could not import this modal asset.', type: 'error' });
    } finally { onImportResolved?.(); }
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
    if (file) importModal(file, true);
    else window.__arc?.events?.emit?.('toast:notify', { title: 'Unsupported asset', message: 'Drop a supported .asset.arc file into the studio.', type: 'error' });
  };
  const rememberFieldFocus = (event) => {
    const pane = editorScrollRef.current;
    if (!pane || !pane.contains(event.target)) return;
    const controls = [...pane.querySelectorAll('input:not([type="file"]), textarea, button, [role="combobox"]')];
    viewStateRef.current.focusIndex = controls.indexOf(event.target);
    viewStateRef.current.selectionStart = Number.isInteger(event.target.selectionStart) ? event.target.selectionStart : null;
    viewStateRef.current.selectionEnd = Number.isInteger(event.target.selectionEnd) ? event.target.selectionEnd : null;
    onViewStateChange?.({ ...viewStateRef.current, scrollTop: pane.scrollTop });
  };

  useEffect(() => {
    if (assetName) setName(assetName);
  }, [assetName]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (window.__ARC_STUDIO_PROMPT_BLOCKED__) return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        event.stopPropagation();
        if (readOnly) return;
        if (issue) return;
        if (isAssetMode) {
          void saveAsset();
        } else {
          onApply?.(structuredClone(modal));
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [issue, isAssetMode, modal, name, onApply, onSaveAsset, readOnly]);

  return <section className="popup-modal-studio" aria-label="Popup Modal Builder" onFocusCapture={rememberFieldFocus} onSelectCapture={rememberFieldFocus} onDragOverCapture={handleAssetDragOver} onDropCapture={handleAssetDrop}>
    <header className="popup-modal-studio-header">
      {!standaloneTab && <button type="button" className="embed-studio-back" onClick={requestClose} title="Return to node graph"><ArrowLeft size={15} /><span>Back to graph</span></button>}
      <div className="popup-modal-studio-title">
        <strong>Popup Modal Builder</strong>
        {isAssetMode ? (
          <>
            <i>/</i>
            <input
              value={name}
              disabled={readOnly}
              onChange={(event) => {
                const nextName = event.target.value;
                setName(nextName);
                onNameChange?.(nextName);
              }}
              maxLength={64}
              aria-label="Modal asset name"
              placeholder="Untitled modal"
              style={{ background: 'transparent', border: '1px solid var(--border-subtle, #333)', borderRadius: '4px', padding: '2px 8px', color: 'inherit', fontSize: '13px', outline: 'none' }}
            />
          </>
        ) : (
          <>
            <span>{graphName || 'Untitled graph'}</span><i>/</i><span>{nodeName || 'Show Popup Modal'}</span>
          </>
        )}
      </div>
      <input ref={assetFileInputRef} type="file" accept=".asset.arc" hidden disabled={readOnly} onChange={(event) => { const file = event.target.files?.[0]; if (file) importModal(file, true); event.target.value = ''; }} />
      <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
      <button type="button" className="embed-studio-secondary studio-icon-action" aria-label="Import popup modal asset" onClick={() => assetFileInputRef.current?.click()} title="Import a popup modal asset" disabled={readOnly}><Upload size={16} /></button>
      <button type="button" className="embed-studio-secondary studio-icon-action" aria-label="Export popup modal asset" onClick={exportModal} title="Export this popup modal"><Download size={16} /></button>
      {isAssetMode ? (
        <button type="button" className="embed-studio-save" disabled={Boolean(issue) || readOnly} onClick={() => { void saveAsset(); }}><Save size={15} /><span>Save to library</span></button>
      ) : (
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          {onSaveAsset && (
            <button
              type="button"
              className="embed-studio-secondary"
              disabled={Boolean(issue) || readOnly}
              onClick={() => {
                setLibrarySaveName(modal?.title || 'Untitled modal');
                setSaveToLibraryOpen(true);
              }}
              title="Save this modal configuration to library assets"
            >
              <BookmarkPlus size={14} />
              <span>Save to library</span>
            </button>
          )}
          <button type="button" className="embed-studio-save" disabled={Boolean(issue) || readOnly} onClick={() => onApply?.(structuredClone(modal))}><Check size={15} /><span>Apply to node</span></button>
        </div>
      )}
      </div>
    </header>
    <div className="popup-modal-studio-body">
      <div className="popup-modal-studio-editor">
        <div className="popup-modal-studio-section-heading"><div><strong>Modal configuration</strong><span>Set the form and its submitted field IDs.</span></div><span>{fields.length}/5 fields</span></div>
        <div ref={editorScrollRef} className="popup-modal-studio-editor-scroll" tabIndex={0} aria-label="Popup modal configuration fields" inert={readOnly ? '' : undefined} onScroll={(event) => { viewStateRef.current.scrollTop = event.currentTarget.scrollTop; onViewStateChange?.({ ...viewStateRef.current }); }}><ModalNodeBuilder value={modal} graphVariables={graphVariables} templateValuePaths={templateValuePaths} onChange={onDraftChange} />{issue && <p className="popup-modal-studio-error" role="alert">{issue}</p>}</div>
      </div>
      <aside className={`popup-modal-studio-preview ${previewTheme === 'light' ? 'is-discord-light' : ''}`} aria-label="Live modal preview">
        <div className="popup-modal-studio-preview-heading">
          <span className="popup-modal-preview-heading-title">PREVIEW</span>
          <div className="popup-modal-preview-heading-controls">
            <div className="preview-theme-toggle" role="group" aria-label="Preview theme">
              <button type="button" className={`preview-theme-btn ${previewTheme === 'dark' ? 'is-active' : ''}`} onClick={() => setPreviewTheme('dark')} title="Dark mode preview"><Moon size={11} /><span>Dark</span></button>
              <button type="button" className={`preview-theme-btn ${previewTheme === 'light' ? 'is-active' : ''}`} onClick={() => setPreviewTheme('light')} title="Light mode preview"><Sun size={11} /><span>Light</span></button>
            </div>
          </div>
        </div>
        <div className="popup-modal-preview-stage">
          <div className="popup-modal-preview-card">
            <header><strong>{modal?.title || 'Modal title'}</strong><button type="button" aria-label="Preview close button" tabIndex={-1}><X size={17} /></button></header>
            <div className="popup-modal-preview-fields">
              {fields.map((field, index) => <div className="popup-modal-preview-field" key={`${field.customId}-${index}`}>
                {field.type !== 'checkbox' && <label>{field.label || `Field ${index + 1}`}{field.required !== false && <b>*</b>}</label>}
                {field.description && <small>{field.description}</small>}
                <PreviewControl field={field} />
              </div>)}
              {!fields.length && <span className="popup-modal-preview-empty">Add a field to preview the modal.</span>}
            </div>
            <footer><button type="button" tabIndex={-1}>Cancel</button><button type="button" tabIndex={-1}>Submit</button></footer>
          </div>
        </div>
      </aside>
    </div>
    <Modal isOpen={discardOpen} onClose={() => { setDiscardOpen(false); notifyStudioSwitchCancelled(); }} title="Discard modal edits?" subtitle={isAssetMode ? "Your changes have not been saved." : "Your changes have not been applied to the graph."} footer={<><Button variant="secondary" onClick={() => { setDiscardOpen(false); notifyStudioSwitchCancelled(); }}>Keep editing</Button><Button variant="danger" onClick={onClose}>Discard</Button></>}><p className="close-graph-copy">{isAssetMode ? "Save the modal to keep these edits in your library." : "Apply the modal to keep these edits in this graph."}</p></Modal>
    <Modal
      isOpen={saveToLibraryOpen}
      onClose={() => setSaveToLibraryOpen(false)}
      title="Save modal to library"
      subtitle="Save this modal configuration as a reusable library asset."
      footer={<>
        <Button variant="secondary" onClick={() => setSaveToLibraryOpen(false)}>Cancel</Button>
        <Button variant="primary" disabled={readOnly} onClick={() => {
          void saveAsset(librarySaveName.trim() || 'Untitled modal', modal);
          setSaveToLibraryOpen(false);
        }}>Save to library</Button>
      </>}
    >
      <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '13px' }}>
        <span>Modal asset name</span>
        <input
          value={librarySaveName}
          disabled={readOnly}
          onChange={(event) => setLibrarySaveName(event.target.value)}
          maxLength={64}
          autoFocus
          placeholder="Untitled modal"
          style={{ padding: '8px 10px', borderRadius: '6px', border: '1px solid var(--border-subtle, #444)', background: 'var(--bg-input, #1e1e1e)', color: 'inherit' }}
        />
      </label>
    </Modal>
    <AssetImportConfirmation
      summary={pendingAssetImport?.summary}
      onCancel={() => { setPendingAssetImport(null); onImportResolved?.(); }}
      onConfirm={confirmModalImport}
    />
  </section>;
}
