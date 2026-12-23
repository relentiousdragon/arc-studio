import React from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, AudioLines, ChevronDown, File, FileCode2, FileImage, FileVideo, List, Plus, Search, Trash2, Upload, X } from 'lucide-react';
import { functionArgumentPinId, functionInputPinType, functionReturnInputPinId, getFunctionGraphArguments, getFunctionGraphReturnValues, getFunctionInputArguments, getFunctionReturnValues, getNodeTemplateInputPins, getTextTemplateSlots, PinColors } from './nodeDefinitions.js';
import { bitfieldToPermissions, DISCORD_PERMISSIONS } from './permissionCatalog.js';
import { AnimatedCheckbox, AnimatedDropdown } from '../ui/CustomControls.jsx';
import { CharacterCount, CharacterLimit, getExpandedTextLimit } from '../ui/Inputs.jsx';
import { EmbedNodeBuilder } from './EmbedNodeBuilder.jsx';
import { JsonSchemaEditor } from './JsonSchemaEditor.jsx';
import { DiscordTextField } from '../ui/DiscordTextField.jsx';
import { TemplateVariableHints } from '../ui/TemplateVariableHints.jsx';
import { DiscordLongTextField, LONG_TEXT_THRESHOLD } from '../ui/DiscordLongTextField.jsx';
import { apiUrl } from '../../core/api.js';
import { onPageBlur } from '../../core/pageFocus.js';
import { MediaPreviewModal } from '../ui/MediaPreviewModal.jsx';
import { mediaKind, useMediaView } from '../ui/mediaTypes.js';
import { resolveVariableReference } from '../../core/projectVariables.js';
import { createDebouncedFieldWriter } from '../../core/debouncedFieldWriter.js';
import { getInputDefault } from '../../../../studio-server/src/engine/NodeSchemaDefinitions.js';
import { isReservedTemplateRoot, TEMPLATE_FUNCTION_NAMES, TEMPLATE_SYSTEM_PATHS, validateTemplateSyntax } from '../../../../studio-server/src/engine/TemplateExpressions.js';
import { attachTemplateAutocomplete, BUILTIN_TEMPLATE_FUNCTIONS } from '../../core/templateFieldAutocomplete.js';
import { MODIFY_COMPONENT_STYLE_OPTIONS, DISCORD_OBJECT_PROPERTIES } from 'chezcord';
import { getVisibleNodeSockets } from '../../core/nodeSocketVisibility.js';
import { NodeTypeIcon } from './NodeTypeIcon.jsx';
import { regexRiskWarning, validateRegexConfiguration } from '../../../../studio-server/src/engine/nodes/runtime/RegexConfiguration.js';
import { getConnectedTemplateInputPaths, resolveInferredObjectProperties } from '../../core/objectPropertySuggestions.js';
import { normalizeGenericJsonValue, shouldShowNodeSchemaMismatchHint } from '../../core/nodeSchemaEditor.js';
//
const slashCommandNamePattern = /^[-_'\p{L}\p{N}\p{sc=Deva}\p{sc=Thai}]{1,32}$/u;
const LEGACY_WEB_SERVER_PIN_IDS = ['path', 'method', 'status', 'content_type', 'template', 'routes_json', 'files_json'];
const componentsV2PropertyOptions = [
  { value: 'spoiler', label: 'Spoiler' },
  { value: 'accentColor', label: 'Accent color' },
  { value: 'divider', label: 'Divider' },
  { value: 'spacing', label: 'Spacing' },
  { value: 'content', label: 'Content' },
  { value: 'url', label: 'URL' },
  { value: 'description', label: 'Media description' },
  { value: 'accessory.label', label: 'Accessory label' },
  { value: 'accessory.disabled', label: 'Accessory disabled' },
  { value: 'accessory.url', label: 'Accessory URL' },
  { value: 'accessory.customId', label: 'Accessory custom ID' }
];
const MATH_EXPRESSION_SUGGESTIONS = [
  { key: 'abs(-5)', label: 'Absolute value', desc: 'Returns the distance from zero.' },
  { key: 'sqrt(9)', label: 'Square root', desc: 'Returns the square root.' },
  { key: 'round(3.14159, 2)', label: 'Round', desc: 'Rounds to the requested decimal places.' },
  { key: 'min(3, 7)', label: 'Minimum', desc: 'Returns the smallest value.' },
  { key: 'max(3, 7)', label: 'Maximum', desc: 'Returns the largest value.' },
  { key: 'clamp(5, 0, 10)', label: 'Clamp', desc: 'Keeps a value within a range.' },
  { key: 'lerp(0, 10, 0.5)', label: 'Interpolate', desc: 'Finds a value between two numbers.' },
  { key: 'sin(pi / 2)', label: 'Sine', desc: 'Uses radians.' },
  { key: 'pi', label: 'Pi', desc: 'A built in numeric constant.' },
  { key: 'e', label: 'Euler’s number', desc: 'A built in numeric constant.' }
];

export { MODIFY_COMPONENT_STYLE_OPTIONS, DISCORD_OBJECT_PROPERTIES };
export { resolveInferredObjectProperties };
const defaultValueForType = (type) => type === 'number' ? 0 : type === 'boolean' ? false : type === 'array' ? [] : type === 'object' ? {} : '';
const eventSocketHints = {
  application_id: 'Discord application (bot) ID associated with this interaction',
  channel_id: 'Discord channel ID where this event or interaction occurred',
  command_name: 'Name of the slash command that was invoked, without the leading slash',
  content: 'Text content of the Discord message or event payload',
  custom_id: 'Developer-defined ID used to identify the submitted component or modal',
  guild_id: 'Discord server ID where this event occurred; empty for direct messages',
  interaction_token: 'Short-lived token used to respond to this interaction; treat it as a secret',
  interaction_id: 'Unique ID for this Discord interaction',
  message_id: 'ID of the Discord message involved in this event',
  options: 'Object containing the command options submitted with this interaction',
  selected_values: 'Array of values chosen in the submitted select menu',
  submitted_values: 'Object of modal field values, keyed by each field’s custom ID',
  user_id: 'Discord user ID of the person who triggered this event or interaction',
  username: 'Discord username of the person who invoked this command'
};
function NodePinColumn({ pins, direction, connectedPinIds, pinRevealEnabled, forceExpanded = false, expanded = false, onExpand, onHover, renderPin }) {
  const [dragging, setDragging] = React.useState(false);
  const isExpanded = pinRevealEnabled && (expanded || dragging || forceExpanded);
  const { entries, hiddenCount } = getVisibleNodeSockets(pins, connectedPinIds, isExpanded, pinRevealEnabled);
  const showControl = pinRevealEnabled && hiddenCount > 0;

  React.useEffect(() => {
    if (!dragging) return undefined;
    const finishDrag = () => setDragging(false);
    window.addEventListener('pointerup', finishDrag, true);
    window.addEventListener('pointercancel', finishDrag, true);
    return () => {
      window.removeEventListener('pointerup', finishDrag, true);
      window.removeEventListener('pointercancel', finishDrag, true);
    };
  }, [dragging]);

  return <div
    className={`node-pin-column node-pin-${direction}s ${isExpanded ? 'is-expanded' : ''}`}
    data-pin-column={direction === 'input' ? 'inputs' : 'outputs'}
    onPointerDownCapture={(event) => {
      if (event.target.closest('.node-pin-row')) setDragging(true);
    }}
  >
    {entries.map(({ pin, index }) => renderPin(pin, direction, index))}
    {showControl && <div
      className="node-pin-more"
      aria-hidden="true"
      onPointerEnter={() => { onHover?.(); onExpand?.(); }}
    >
      <span>Show {hiddenCount} more</span><ChevronDown size={11} />
    </div>}
  </div>;
}

const CompactFallbackContext = React.createContext(null);
function CompactFallbackFields({ children, compact, expanded, onExpand }) {
  const countRef = React.useRef(0);
  const controlShownRef = React.useRef(false);
  const changedFieldsRef = React.useRef(new Set());
  countRef.current = 0;
  controlShownRef.current = false;
  return <CompactFallbackContext.Provider value={compact ? { expanded, onExpand, countRef, controlShownRef, changedFieldsRef } : null}>{children}</CompactFallbackContext.Provider>;
}
// who is json?
function VariableJSONFallback({ type, value, onChange }) {
  const [draft, setDraft] = React.useState(null);
  const text = draft ?? JSON.stringify(value ?? defaultValueForType(type), null, 2);
  let valid = false;
  try {
    const parsed = JSON.parse(text);
    valid = type === 'array' ? Array.isArray(parsed) : Boolean(parsed && typeof parsed === 'object' && !Array.isArray(parsed));
  } catch { }
  return <div className="node-config-stack">
    <textarea rows={3} value={text} onChange={(event) => {
      const nextText = event.target.value;
      setDraft(nextText);
      try {
        const parsed = JSON.parse(nextText);
        const rightShape = type === 'array' ? Array.isArray(parsed) : parsed && typeof parsed === 'object' && !Array.isArray(parsed);
        if (rightShape) onChange(parsed);
      } catch { }
    }} onBlur={() => { if (valid) setDraft(null); }} onPointerDown={(event) => event.stopPropagation()} placeholder={type === 'array' ? '[]' : '{}'} aria-label="Variable fallback JSON value" />
    {!valid && <small className="node-config-hint">Enter a valid JSON {type === 'array' ? 'array' : 'object'}.</small>}
  </div>;
}
function variableValuePaths(value, root, depth = 0, output = []) {
  if (depth >= 6 || output.length >= 400 || value == null || typeof value !== 'object') return output;
  const entries = Array.isArray(value) ? value.slice(0, 10).map((_item, index) => [index, value[index]]) : Object.entries(value).slice(0, 40).filter(([key]) => /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key));
  for (const [key, child] of entries) {
    if (output.length >= 400) break;
    const path = Array.isArray(value) ? `${root}[${key}]` : `${root}.${key}`;
    output.push({ path, label: path });
    variableValuePaths(child, path, depth + 1, output);
  }
  return output;
}

function getSlashCommandNameIssue(value) {
  const name = String(value ?? '');
  if (!name) return 'Enter a command name.';
  if (!slashCommandNamePattern.test(name)) return 'Use 1–32 lowercase letters, numbers, hyphens, underscores, or apostrophes. Do not include the leading /.';
  if (name !== name.toLowerCase()) return 'Command names must be lowercase.';
  return '';
}

function getSlashCommandDescriptionIssue(value) {
  const description = String(value ?? '').trim();
  if (!description) return 'Add a description for this slash command.';
  if (Array.from(description).length > 100) return 'Descriptions must be 100 characters or fewer.';
  return '';
}

function NodeNumberInput({ value, onChange, allowEmpty = false, className = '', textStudioLabel = '', ...props }) {
  const openFallbackTextStudio = React.useContext(NodeFallbackTextStudioContext);
  const onBlur = props.onBlur;
  const inputProps = { ...props };
  delete inputProps.onBlur;
  const [draft, setDraft] = React.useState(value == null ? '' : String(value));
  React.useEffect(() => setDraft(value == null ? '' : String(value)), [value]);
  const emptyIsInvalid = draft === '' && !allowEmpty;
  const handleChange = (event) => {
    let next = event.target.value;
    const maximum = Number(props.max);
    const isTemplate = getTextTemplateSlots(next).length > 0;
    if (!isTemplate && next !== '' && Number.isFinite(maximum) && Number(next) > maximum) {
      next = String(maximum);
      event.target.value = next;
    }
    setDraft(next);
    if (next === '' || allowEmpty || Number.isFinite(Number(next)) || isTemplate) onChange?.(event);
  };
  const handleBlur = (event) => {
    if (getTextTemplateSlots(draft).length) {
      onBlur?.(event);
      return;
    }
    if (draft !== '' && Number.isFinite(Number(draft))) {
      const minimum = Number(props.min);
      const maximum = Number(props.max);
      const number = Number(draft);
      const bounded = Math.max(Number.isFinite(minimum) ? minimum : -Infinity, Math.min(Number.isFinite(maximum) ? maximum : Infinity, number));
      if (Number.isFinite(bounded) && String(bounded) !== draft) {
        const normalized = String(bounded);
        setDraft(normalized);
        if (event.currentTarget) event.currentTarget.value = normalized;
        onChange?.({ target: { value: normalized } });
      }
    } else if (draft !== '' && !Number.isFinite(Number(draft))) {
      const normalized = value == null ? '' : String(value);
      setDraft(normalized);
      if (event.currentTarget) event.currentTarget.value = normalized;
    }
    onBlur?.(event);
  };
  if (textStudioLabel) {
    const textareaProps = { ...inputProps };
    delete textareaProps.min;
    delete textareaProps.max;
    delete textareaProps.step;
    delete textareaProps.type;
    const openTextEditor = (draftValue = draft) => openFallbackTextStudio?.(textStudioLabel, String(draftValue ?? ''), undefined, (nextValue) => {
      onChange?.({ target: { value: nextValue }, currentTarget: { value: nextValue } });
      return true;
    });
    return <DraftedTextField showCharacterCount longTextEditor={{ label: textStudioLabel, rows: 14 }} onOpenTextEditor={openTextEditor} field={<textarea {...textareaProps} rows={1} wrap="soft" data-fallback-multiline="true" inputMode="decimal" value={draft} className={`${className} ${emptyIsInvalid ? 'is-empty-number' : ''}`.trim()} aria-invalid={emptyIsInvalid || props['aria-invalid'] || undefined} onChange={handleChange} onBlur={handleBlur} />} />;
  }
  return <input {...inputProps} type="text" inputMode="decimal" value={draft} className={`${className} ${emptyIsInvalid ? 'is-empty-number' : ''}`.trim()} aria-invalid={emptyIsInvalid || props['aria-invalid'] || undefined} onChange={handleChange} onBlur={handleBlur} />;
}

function numericNodeInputValue(value, { min = -Infinity, max = Infinity, fallback = 0, integer = false, allowEmpty = false } = {}) {
  const text = String(value ?? '');
  if (getTextTemplateSlots(text).length) return text;
  if (text === '' && allowEmpty) return '';
  const number = Number(text);
  if (!Number.isFinite(number)) return fallback;
  const bounded = Math.max(min, Math.min(max, integer ? Math.trunc(number) : number));
  return Number.isFinite(bounded) ? bounded : fallback;
}

const LEGACY_CHANNEL_TYPES = { text: 0, voice: 2, category: 4, announcement: 5, stage: 13, forum: 15, media: 16 };

export function resolveChannelTypeValue(value, fallback = 0) {
  if (typeof value === 'number') return value;
  const text = String(value ?? '').trim();
  if (/^\d+$/.test(text)) return Number(text);
  return LEGACY_CHANNEL_TYPES[text.toLowerCase()] ?? fallback;
}

function resolveThreadTypeValue(value, fallback = 11) {
  if (typeof value === 'number') return value;
  const text = String(value ?? '').trim().toLowerCase();
  if (text === 'public') return 11;
  if (text === 'private') return 12;
  return /^\d+$/.test(text) ? Number(text) : fallback;
}

const CRON_SUGGESTIONS = Object.freeze([
  { key: '* * * * *', label: 'Every minute', desc: 'Fires every 60 seconds' },
  { key: '*/2 * * * *', label: 'Every 2 minutes', desc: 'Fires every 2 minutes' },
  { key: '*/5 * * * *', label: 'Every 5 minutes', desc: 'Fires every 5 minutes' },
  { key: '*/10 * * * *', label: 'Every 10 minutes', desc: 'Fires every 10 minutes' },
  { key: '*/15 * * * *', label: 'Every 15 minutes', desc: 'Fires every 15 minutes (quarter-hour)' },
  { key: '*/30 * * * *', label: 'Every 30 minutes', desc: 'Fires every half-hour' },
  { key: '0 * * * *', label: 'Every hour', desc: 'Fires at minute 0 of every hour' },
  { key: '0 */2 * * *', label: 'Every 2 hours', desc: 'Fires every 2 hours on the hour' },
  { key: '0 */6 * * *', label: 'Every 6 hours', desc: 'Fires every 6 hours (4 times a day)' },
  { key: '0 */12 * * *', label: 'Every 12 hours', desc: 'Fires every 12 hours (twice a day)' },
  { key: '0 0 * * *', label: 'Every day at midnight', desc: 'Fires once a day at 00:00' },
  { key: '0 12 * * *', label: 'Every day at noon', desc: 'Fires once a day at 12:00 PM' },
  { key: '0 9 * * 1-5', label: 'Weekdays at 9:00 AM', desc: 'Fires Mon-Fri at 09:00' },
  { key: '0 0 * * 0', label: 'Every Sunday at midnight', desc: 'Fires weekly on Sunday' },
  { key: '0 0 1 * *', label: 'First day of every month', desc: 'Fires monthly at 00:00 on day 1' },
  { key: '0 0 1 1 *', label: 'First day of every year', desc: 'Fires yearly on Jan 1 at 00:00' }
]);

function resolveDynamicCron(rawQuery) {
  const query = String(rawQuery || '').toLowerCase().trim();
  if (!query) return [];
  const results = [];
  const minMatch = query.match(/^(?:every\s+)?(\d+)?\s*(?:mins?|minutes?)$/);
  if (minMatch) {
    const num = minMatch[1] ? Number(minMatch[1]) : 1;
    if (num === 1) results.push({ key: '* * * * *', label: 'Every minute', desc: 'Resolved cron: * * * * *' });
    else if (num > 1 && num < 60) results.push({ key: `*/${num} * * * *`, label: `Every ${num} minutes`, desc: `Resolved cron: */${num} * * * *` });
  }
  const hourMatch = query.match(/^(?:every\s+)?(\d+)?\s*(?:hours?|hrs?)$/) || (query === 'hourly' ? [null, '1'] : null);
  if (hourMatch) {
    const num = hourMatch[1] ? Number(hourMatch[1]) : 1;
    if (num === 1) results.push({ key: '0 * * * *', label: 'Every hour', desc: 'Resolved cron: 0 * * * *' });
    else if (num > 1 && num < 24) results.push({ key: `0 */${num} * * *`, label: `Every ${num} hours`, desc: `Resolved cron: 0 */${num} * * *` });
  }
  if (query === 'daily' || query === 'every day') {
    results.push({ key: '0 0 * * *', label: 'Every day at midnight', desc: 'Resolved cron: 0 0 * * *' });
    results.push({ key: '0 12 * * *', label: 'Every day at noon', desc: 'Resolved cron: 0 12 * * *' });
  }
  if (query === 'every weekday' || query === 'weekdays' || query === 'weekday') {
    results.push({ key: '0 9 * * 1-5', label: 'Weekdays at 9:00 AM', desc: 'Resolved cron: 0 9 * * 1-5' });
    results.push({ key: '0 0 * * 1-5', label: 'Weekdays at midnight', desc: 'Resolved cron: 0 0 * * 1-5' });
  }
  if (query === 'weekly' || query === 'every week') {
    results.push({ key: '0 0 * * 0', label: 'Every Sunday at midnight', desc: 'Resolved cron: 0 0 * * 0' });
    results.push({ key: '0 0 * * 1', label: 'Every Monday at midnight', desc: 'Resolved cron: 0 0 * * 1' });
  }
  if (query === 'monthly' || query === 'every month') {
    results.push({ key: '0 0 1 * *', label: 'First day of month', desc: 'Resolved cron: 0 0 1 * *' });
  }
  return results;
}

const DATE_FORMAT_SUGGESTIONS = Object.freeze([
  { key: 'YYYY-MM-DD HH:mm:ss', label: 'ISO Standard Date & Time', desc: '2026-11-15 14:30:00' },
  { key: 'DD/MM/YYYY - HH:mm:ss', label: 'Day/Month/Year with Time', desc: '15/11/2026 - 14:30:00' },
  { key: 'MM/DD/YYYY, h:mm:ss A', label: 'US 12-Hour with Seconds', desc: '11/15/2026, 2:30:00 PM' },
  { key: 'MMMM D, YYYY', label: 'Full Date (Month Day, Year)', desc: 'November 15, 2026' },
  { key: 'MMMM Do, YYYY', label: 'Ordinal Date (AdvancedFormat)', desc: 'November 15th, 2026' },
  { key: 'dddd, MMMM Do YYYY, h:mm:ss a', label: 'Day of Week & Full Date Time', desc: 'Sunday, November 15th 2026, 2:30:00 pm' },
  { key: 'YYYY-MM-DD', label: 'Date Only (ISO)', desc: '2026-11-15' },
  { key: 'h:mm A', label: 'Short Time (12-Hour)', desc: '2:30 PM' },
  { key: 'HH:mm:ss', label: '24-Hour Time with Seconds', desc: '14:30:00' },
  { key: 'HH:mm', label: '24-Hour Time (Hours & Minutes)', desc: '14:30' },
  { key: 'hh:mm:ss.SSS', label: 'Time with Milliseconds', desc: '02:30:00.123' },
  { key: 'X', label: 'Unix Timestamp in Seconds (AdvancedFormat)', desc: '1794669000' },
  { key: 'x', label: 'Unix Timestamp in Milliseconds (AdvancedFormat)', desc: '1794669000000' },
  { key: 'Q', label: 'Quarter of the Year (AdvancedFormat)', desc: '1..4' },
  { key: '[Q]Q YYYY', label: 'Quarter with Year (AdvancedFormat)', desc: 'Q4 2026' },
  { key: 'Do [of] MMMM', label: 'Ordinal Day of Month (AdvancedFormat)', desc: '15th of November' },
  { key: 'dddd', label: 'Full Day of the Week', desc: 'Sunday' },
  { key: 'ddd', label: 'Short Day of the Week', desc: 'Sun' },
  { key: 'MMMM', label: 'Full Month Name', desc: 'November' }
]);

const DURATION_FORMAT_SUGGESTIONS = Object.freeze([
  { key: 'HH:mm:ss', label: 'Hours, Minutes, Seconds', desc: '01:23:45' },
  { key: 'm [minutes], s [seconds]', label: 'Minutes and Seconds', desc: '5 minutes, 30 seconds' },
  { key: 'D [days], H [hours]', label: 'Days and Hours', desc: '3 days, 4 hours' },
  { key: 'm:ss', label: 'Timer / Audio Length', desc: '3:45' },
  { key: 's [seconds]', label: 'Seconds Only', desc: '45 seconds' }
]);

function resolveDynamicDateFormat(rawQuery) {
  const query = String(rawQuery || '').toLowerCase().trim();
  if (!query) return [];
  const results = [];
  if (query.includes('ordinal') || query.includes('th') || query.includes('1st')) {
    results.push({ key: 'MMMM Do, YYYY', label: 'Ordinal Date (AdvancedFormat)', desc: 'November 15th, 2026' });
    results.push({ key: 'Do [of] MMMM YYYY', label: 'Ordinal Day of Month (AdvancedFormat)', desc: '15th of November 2026' });
  }
  if (query.includes('date') && !query.includes('time')) {
    results.push({ key: 'YYYY-MM-DD', label: 'Date Only (ISO)', desc: '2026-11-15' });
    results.push({ key: 'MMMM D, YYYY', label: 'Full Date Name', desc: 'November 15, 2026' });
    results.push({ key: 'DD/MM/YYYY', label: 'Day / Month / Year', desc: '15/11/2026' });
  }
  if (query.includes('time') && !query.includes('date')) {
    results.push({ key: 'HH:mm:ss', label: '24-Hour Time with Seconds', desc: '14:30:00' });
    results.push({ key: 'h:mm:ss A', label: '12-Hour Time with Seconds & AM/PM', desc: '2:30:00 PM' });
    results.push({ key: 'h:mm A', label: 'Short 12-Hour Time', desc: '2:30 PM' });
  }
  if (query.includes('unix') || query.includes('epoch') || query.includes('timestamp')) {
    results.push({ key: 'X', label: 'Unix Timestamp in Seconds (AdvancedFormat)', desc: '1794669000' });
    results.push({ key: 'x', label: 'Unix Timestamp in Milliseconds (AdvancedFormat)', desc: '1794669000000' });
  }
  if (query.includes('quarter')) {
    results.push({ key: '[Q]Q YYYY', label: 'Quarter with Year (AdvancedFormat)', desc: 'Q4 2026' });
    results.push({ key: 'Q', label: 'Quarter Only (AdvancedFormat)', desc: '1..4' });
  }
  if (query.includes('week') || query.includes('day')) {
    results.push({ key: 'dddd, MMMM Do YYYY', label: 'Day of Week & Date', desc: 'Sunday, November 15th 2026' });
    results.push({ key: 'dddd', label: 'Day of Week Only', desc: 'Sunday' });
  }
  return results;
}

function PropertySuggestInput({ value, onChange, placeholder, ariaLabel, suggestions = [], onResolveDynamic }) {
  const [open, setOpen] = React.useState(false);
  const [selectedIndex, setSelectedIndex] = React.useState(0);
  const containerRef = React.useRef(null);
  const inputRef = React.useRef(null);
  const draftValueSetterRef = React.useRef(null);
  const suppressFocusOpenRef = React.useRef(false);
  const suggestId = React.useId();
  const openFallbackTextStudio = React.useContext(NodeFallbackTextStudioContext);

  const query = String(value ?? '').toLowerCase().trim();
  const filtered = React.useMemo(() => {
    let list = [...suggestions];
    if (onResolveDynamic && query) {
      const dynamicItems = onResolveDynamic(query);
      if (Array.isArray(dynamicItems) && dynamicItems.length) {
        list = [...dynamicItems, ...list.filter((item) => !dynamicItems.some((dyn) => dyn.key === item.key))];
      }
    }
    if (!query) return list.slice(0, 16);
    return list
      .filter((item) => item.key.toLowerCase().includes(query) || (item.label && item.label.toLowerCase().includes(query)) || (item.desc && item.desc.toLowerCase().includes(query)))
      .slice(0, 16);
  }, [suggestions, query, onResolveDynamic]);

  const selectItem = (item) => {
    const nextValue = String(item.key);
    onChange(nextValue);
    draftValueSetterRef.current?.(nextValue);
    setOpen(false);
    if (inputRef.current && document.activeElement !== inputRef.current) {
      suppressFocusOpenRef.current = true;
      inputRef.current.focus({ preventScroll: true });
    }
  };

  const openSuggestions = () => {
    window.dispatchEvent(new CustomEvent('arc:close-suggestions', { detail: suggestId }));
    setOpen(true);
    setSelectedIndex(0);
  };

  React.useEffect(() => {
    const handleCloseOthers = (event) => {
      if (event.detail !== suggestId) {
        setOpen(false);
      }
    };
    window.addEventListener('arc:close-suggestions', handleCloseOthers);
    return () => window.removeEventListener('arc:close-suggestions', handleCloseOthers);
  }, [suggestId]);

  const handleKeyDown = (event) => {
    if (!open) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        openSuggestions();
      }
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      event.stopPropagation();
      setSelectedIndex((prev) => (prev + 1) % Math.max(1, filtered.length));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      event.stopPropagation();
      setSelectedIndex((prev) => (prev - 1 + filtered.length) % Math.max(1, filtered.length));
    } else if (event.key === 'Enter' || event.key === 'Tab') {
      if (filtered[selectedIndex]) {
        event.preventDefault();
        event.stopPropagation();
        selectItem(filtered[selectedIndex]);
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    }
  };

  React.useEffect(() => {
    const onDocClick = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    window.addEventListener('pointerdown', onDocClick, true);
    return () => window.removeEventListener('pointerdown', onDocClick, true);
  }, []);

  const openTextStudio = (draftValue = value) => openFallbackTextStudio?.(ariaLabel, String(draftValue ?? ''), undefined, (nextValue) => {
    onChange(nextValue);
    return true;
  });
  const field = <textarea
        ref={inputRef}
        rows={1}
        wrap="soft"
        data-fallback-multiline="true"
        value={value ?? ''}
        onChange={(e) => {
          onChange(e.target.value);
          openSuggestions();
        }}
        onFocus={() => {
          if (suppressFocusOpenRef.current) {
            suppressFocusOpenRef.current = false;
            return;
          }
          openSuggestions();
        }}
        onBlur={(e) => {
          if (!containerRef.current?.contains(e.relatedTarget)) {
            setOpen(false);
          }
        }}
        onKeyDown={handleKeyDown}
        onPointerDown={(e) => {
          e.stopPropagation();
          openSuggestions();
        }}
        placeholder={placeholder}
        aria-label={ariaLabel}
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck="false"
      />;
  const draftedField = <DraftedTextField
    field={field}
    showCharacterCount
    longTextEditor={openFallbackTextStudio ? { label: ariaLabel, rows: 14 } : null}
    onOpenTextEditor={openTextStudio}
    onDraftValueChangeRef={draftValueSetterRef}
  />;

  return (
    <div className="property-suggest-wrap" ref={containerRef}>
        {draftedField}
      {open && filtered.length > 0 && (
        <div className="property-suggest-menu" role="listbox" aria-label={`${ariaLabel} suggestions`} onPointerDown={(e) => e.stopPropagation()}>
          {filtered.map((item, idx) => (
            <button
              type="button"
              key={`${item.key}-${idx}`}
              className={`property-suggest-item${idx === selectedIndex ? ' is-selected' : ''}`}
              role="option"
              aria-selected={idx === selectedIndex}
              onPointerDown={(event) => event.stopPropagation()}
              onMouseEnter={() => setSelectedIndex(idx)}
              onClick={(event) => { event.preventDefault(); event.stopPropagation(); selectItem(item); }}
            >
              <div className="property-suggest-row">
                <span className="property-suggest-name">{item.key}</span>
                {item.label && <span className="property-suggest-label">{item.label}</span>}
              </div>
              {item.desc && <span className="property-suggest-desc">{item.desc}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function CommandMultiSelect({ options = [], value = [], onChange, ariaLabel }) {
  const [query, setQuery] = React.useState('');
  const [open, setOpen] = React.useState(false);
  const rootRef = React.useRef(null);
  const selected = Array.isArray(value) ? value : [];
  const selectedSet = new Set(selected);
  const normalizedQuery = query.trim().toLowerCase();
  const filtered = options.filter((option) => !selectedSet.has(option.value)
    && (!normalizedQuery || `${option.label} ${option.description}`.toLowerCase().includes(normalizedQuery))).slice(0, 32);

  React.useEffect(() => {
    const close = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', close, true);
    return () => document.removeEventListener('pointerdown', close, true);
  }, []);

  const toggle = (option) => {
    const next = new Set(selected);
    if (next.has(option.value)) next.delete(option.value);
    else next.add(option.value);
    onChange([...next]);
    setQuery('');
    setOpen(true);
  };

  return <div className="command-multiselect" ref={rootRef} onPointerDown={(event) => event.stopPropagation()}>
    <div className="command-multiselect-selected">
      {selected.length ? selected.map((key) => {
        const option = options.find((item) => item.value === key);
        return <span className="command-multiselect-chip" key={key}>{option?.label || key}<button type="button" aria-label={`Remove ${option?.label || key}`} onClick={() => onChange(selected.filter((item) => item !== key))}><X size={10} /></button></span>;
      }) : <span className="command-multiselect-all">All configured commands</span>}
    </div>
    <div className="command-multiselect-search"><input value={query} onFocus={() => setOpen(true)} onChange={(event) => { setQuery(event.target.value); setOpen(true); }} onKeyDown={(event) => {
      if (event.key === 'Enter' && filtered[0]) { event.preventDefault(); toggle(filtered[0]); }
      if (event.key === 'Escape') setOpen(false);
    }} placeholder={options.length ? 'Search commands to include' : 'No command graphs found'} aria-label={ariaLabel} disabled={!options.length} />
    {open && options.length > 0 && <div className="command-multiselect-options" role="listbox" aria-label="Workspace commands">
      {filtered.map((option) => <button type="button" role="option" aria-selected="false" key={option.value} onClick={() => toggle(option)}><span>{option.label}</span><small>{option.description}</small></button>)}
      {!filtered.length && <span className="command-multiselect-empty">No matching commands.</span>}
      {options.length > 32 && !normalizedQuery && <span className="command-multiselect-empty">Type to search the remaining {options.length - 32} commands.</span>}
    </div>}</div>
    <small className="node-config-hint">An empty selection deploys every configured slash, user, and message command.</small>
  </div>;
}

function CanvasNodeView({
  node, definition, loadFailed = false, loadFailureReason = 'This node type is unavailable.', authToken = '', connectedInputIds = new Set(), connectedOutputIds = new Set(), pinRevealEnabled = true, compactNodes = false, manageOcclusion = false, deferConfig = false, semanticCompact = false, isCanvasNavigating = false, reservedHeight = 0, isNodeDragging = false, isConnectingWire = false, autoRevealInputs = false, autoRevealOutputs = false, incomingConnections, nodeById, nodeDefinitionsById, graphVariables = [], eventTemplatePaths = [], templatePreviewValues = {}, callableGraphs = [], selected = false, illuminated = false, simulationMetric = null, simulationActive = false, isLocked = false, findOptions = null, isFindCurrent = false,
  snappedPin = null, connectingPin = null, appEmojis = [], mediaAssets = [], onUploadMedia, onLoadMediaContent, modalFieldOptions = [], componentsV2SourceConnected = false, onSelect, onDelete, onNodeDataChange, onPinStartConnect, onSocketRevealHover, onSocketRevealLeave, onCanvasNodeHover, onOpenVariables, onOpenEmbedStudio, onOpenTextStudio, onOpenPermissionStudio, onOpenSlashCommandStudio, onOpenModalStudio, onOpenFunctionGraph
}) {
  const nodeDef = definition || { label: node.label || node.type, color: '#778196', category: 'Node', inputs: [], outputs: [] };
  const isDeprecated = Boolean(nodeDef.deprecationMessage);
  const showLegacyWebServerInputs = node.type === 'action_web_server_start' && LEGACY_WEB_SERVER_PIN_IDS.some((pinId) => Object.hasOwn(node.data || {}, pinId) || incomingConnections?.has?.(pinId));
  const targetGraph = ['function_call', 'execute_graph'].includes(node.type)
    ? callableGraphs.find((graph) => graph.id === node.data?.graphId)
    : null;
  const targetGraphDisabled = targetGraph?.enabled === false;
  const [expandedSocketColumns, setExpandedSocketColumns] = React.useState({ inputs: false, outputs: false });
  const [expandedFallbackFields, setExpandedFallbackFields] = React.useState(false);
  const [dragHoveredPin, setDragHoveredPin] = React.useState(null);
  const [deferredNodeActive, setDeferredNodeActive] = React.useState(false);
  const showNodeEditor = selected || (!semanticCompact && (!deferConfig || deferredNodeActive));
  React.useEffect(() => { if (!isNodeDragging && !isConnectingWire) setDragHoveredPin(null); }, [isNodeDragging, isConnectingWire]);
  const wireDragWasActive = React.useRef(false);
  const wireDragPointerPosition = React.useRef(null);
  const collapseSocketsIfPointerOutside = React.useCallback((x, y) => {
    const bounds = cardRef.current?.getBoundingClientRect();
    if (!bounds || (x >= bounds.left && x <= bounds.right && y >= bounds.top && y <= bounds.bottom)) return;
    setExpandedSocketColumns({ inputs: false, outputs: false });
  }, []);
  React.useEffect(() => {
    if (!isConnectingWire) {
      if (wireDragWasActive.current) {
        wireDragWasActive.current = false;
        const pointer = wireDragPointerPosition.current;
        if (pointer) collapseSocketsIfPointerOutside(pointer.x, pointer.y);
      }
      return undefined;
    }

    wireDragWasActive.current = true;
    wireDragPointerPosition.current = null;
    const recordPointerPosition = (event) => {
      wireDragPointerPosition.current = { x: event.clientX, y: event.clientY };
      if (event.type === 'pointerup' || event.type === 'pointercancel') {
        collapseSocketsIfPointerOutside(event.clientX, event.clientY);
      }
    };
    window.addEventListener('pointermove', recordPointerPosition, true);
    window.addEventListener('pointerup', recordPointerPosition, true);
    window.addEventListener('pointercancel', recordPointerPosition, true);
    return () => {
      window.removeEventListener('pointermove', recordPointerPosition, true);
      window.removeEventListener('pointerup', recordPointerPosition, true);
      window.removeEventListener('pointercancel', recordPointerPosition, true);
    };
  }, [collapseSocketsIfPointerOutside, isConnectingWire]);
  React.useEffect(() => {
    if (!pinRevealEnabled) setExpandedSocketColumns({ inputs: false, outputs: false });
  }, [pinRevealEnabled]);
  const execFirst = (pins = []) => [...pins].sort((left, right) => Number(right.type === 'exec') - Number(left.type === 'exec'));
  const inputs = loadFailed ? [] : execFirst(nodeDef.inputs.filter((pin) => !LEGACY_WEB_SERVER_PIN_IDS.includes(pin.id) || showLegacyWebServerInputs));
  const legacyModerateFailureConnected = node.type === 'action_moderate_member' && connectedOutputIds?.has?.('failure_exec');
  const outputs = loadFailed ? [] : execFirst([
    ...nodeDef.outputs,
    ...(legacyModerateFailureConnected ? [{ id: 'failure_exec', label: 'Failed (legacy)', type: 'exec' }] : [])
  ]);
  const inputSocketView = getVisibleNodeSockets(inputs, connectedInputIds, false, pinRevealEnabled);
  const outputSocketView = getVisibleNodeSockets(outputs, connectedOutputIds, false, pinRevealEnabled);
  const rows = Math.max(
    inputSocketView.entries.length + Number(inputSocketView.hiddenCount > 0),
    outputSocketView.entries.length + Number(outputSocketView.hiddenCount > 0)
  );
  const update = (key, value, label) => onNodeDataChange?.(node.id, typeof key === 'object' ? key : { [key]: value }, label);
  const selectedVariable = resolveVariableReference(graphVariables, node.data?.variableId, node.data?.scope || 'graph');
  const templatePaths = React.useMemo(() => {
    const systemPaths = TEMPLATE_SYSTEM_PATHS.map((item) => ({ path: item.path, label: item.label || item.path }));
    const variablePaths = graphVariables.flatMap((variable) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(variable.name || '') ? variableValuePaths(variable.initialValue, variable.name) : []);
    const mediaPaths = mediaAssets.filter((asset) => asset?.filename && !/[{}]/.test(asset.filename)).map((asset) => ({ path: `path://${asset.filename}`, label: `path://${asset.filename} · Project media` }));
    const eventPaths = (Array.isArray(eventTemplatePaths) ? eventTemplatePaths : []).filter((item) => {
      const root = String(item?.path || '').split(/[.[]/)[0].toLowerCase();
      return item?.path && root && !graphVariables.some((variable) => String(variable?.name || '').toLowerCase() === root);
    }).map((item) => ({ path: item.path, label: item.label || item.path }));
    const connectedPaths = getConnectedTemplateInputPaths(nodeDef.inputs, incomingConnections, nodeById, nodeDefinitionsById, graphVariables);
    return [...new Map([...systemPaths, ...variablePaths, ...eventPaths, ...connectedPaths, ...mediaPaths].map((item) => [item.path, item])).values()];
  }, [graphVariables, eventTemplatePaths, incomingConnections, mediaAssets, nodeById, nodeDef.inputs, nodeDefinitionsById]);
  const templateFunctions = React.useMemo(() => {
    return (callableGraphs || [])
      .filter((graph) => graph?.graphType === 'function' && /^[A-Za-z_][A-Za-z0-9_]*$/.test(graph.name || '') && !isReservedTemplateRoot(graph.name))
      .map((graph) => ({ name: graph.name, label: `${graph.name}()` }));
  }, [callableGraphs]);
  const templateContextRef = React.useRef({ variables: [], paths: [], sockets: [], functions: [] });
  templateContextRef.current = {
    variables: graphVariables.filter((variable) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(variable.name || '')).map((variable) => ({ label: variable.name, insert: variable.name })),
    paths: templatePaths,
    sockets: nodeDef.inputs.filter((pin) => /^arg_\d+$/.test(pin.id)).map((pin) => ({ label: pin.label || pin.id, insert: pin.id.replace(/^arg_/, 'arg') })),
    functions: [
      ...BUILTIN_TEMPLATE_FUNCTIONS.map((fn) => ({ label: fn.label, insert: fn.insert })),
      ...(callableGraphs || [])
        .filter((graph) => graph?.graphType === 'function' && /^[A-Za-z_][A-Za-z0-9_]*$/.test(graph.name || '') && !isReservedTemplateRoot(graph.name))
        .map((graph) => ({ label: `${graph.name}()`, insert: `${graph.name}()` }))
    ]
  };
  const cardRef = React.useRef(null);
  const promoteNodeOnHover = () => {
    const position = cardRef.current?.parentElement;
    if (!position || position.classList.contains('is-selected') || position.dataset.canvasHoverRaised) return;
    const currentDepth = Number.parseInt(position.style.zIndex, 10);
    if (Number.isFinite(currentDepth) && currentDepth >= 15) return;
    position.dataset.canvasPreviousDepth = position.style.zIndex;
    position.dataset.canvasHoverRaised = 'true';
    position.style.zIndex = '15';
  };
  const promoteNodeForDropdown = () => {
    const position = cardRef.current?.parentElement;
    if (!position) return;
    if (!position.dataset.canvasHoverRaised) {
      position.dataset.canvasPreviousDepth = position.style.zIndex;
      position.dataset.canvasHoverRaised = 'true';
    }
    position.style.zIndex = '30';
  };
  const restoreNodeDepth = () => {
    const position = cardRef.current?.parentElement;
    if (!position?.dataset.canvasHoverRaised) return;
    if (position.style.zIndex === '15' || position.style.zIndex === '30') {
      if (position.dataset.canvasPreviousDepth) position.style.zIndex = position.dataset.canvasPreviousDepth;
      else position.style.removeProperty('z-index');
    }
    delete position.dataset.canvasHoverRaised;
    delete position.dataset.canvasPreviousDepth;
  };
  const activateCanvasHover = React.useCallback(() => {
    promoteNodeOnHover();
    onCanvasNodeHover?.(node.id, true, 15);
    if (deferConfig) setDeferredNodeActive(true);
  }, [deferConfig, node.id, onCanvasNodeHover]);
  React.useEffect(() => {
    if (!manageOcclusion && !deferConfig) return;
    if (isCanvasNavigating || !cardRef.current?.matches(':hover')) return;
    activateCanvasHover();
  }, [activateCanvasHover, deferConfig, isCanvasNavigating, manageOcclusion]);
  React.useEffect(() => attachTemplateAutocomplete(cardRef.current, () => templateContextRef.current), [node.id]);
  const configureTextFields = (element) => {
    if (!element) return;
    element.querySelectorAll('input:not([type="number"]):not([type="checkbox"]):not([type="radio"]):not([type="color"]), textarea').forEach((field) => {
      field.setAttribute('autocapitalize', 'off');
      field.setAttribute('autocorrect', 'off');
      field.setAttribute('spellcheck', 'false');
    });
  };

  const renderPin = (pin, direction, index) => {
    const displayType = pin.colorType || pin.type;
    const pinColor = displayType === 'exec'
      ? PinColors[displayType] || '#c7cedb'
      : `var(--pin-${displayType}, ${PinColors[displayType] || '#c7cedb'})`;
    const isSnapped = snappedPin?.nodeId === node.id && snappedPin?.pinId === pin.id && snappedPin?.direction === direction;
    const isWireSource = connectingPin?.pinId === pin.id && connectingPin?.direction === direction;
    const socketHint = direction === 'output' && nodeDef.type?.startsWith('event_') ? eventSocketHints[pin.id] : '';
    const description = pin.description || (pin.type === 'exec'
      ? direction === 'input'
        ? 'Execution input · accepts multiple incoming paths · runs once for each active path'
        : 'Execution output · each connected path runs in order'
      : socketHint
        ? socketHint
        : direction === 'input'
          ? `Input socket for ${pin.label} · accepts a compatible ${displayType} wire · without one, the configured fallback is used`
          : `Output socket for ${pin.label} · carries a ${displayType} value to connected inputs`);
    return (
      <div
        key={`${direction}-${pin.id}`}
        className={`node-pin-row ${direction === 'output' ? 'is-output' : 'is-input'} ${pin.type === 'exec' ? 'is-exec' : ''} ${isSnapped ? 'is-wire-target' : ''} ${isWireSource ? 'is-wire-source' : ''} ${dragHoveredPin === `${direction}:${pin.id}` ? 'is-drag-hover' : ''}`}
        data-node-id={node.id}
        data-pin-id={pin.id}
        data-pin-index={index}
        data-direction={direction}
        data-pin-type={pin.type}
        onPointerEnter={() => setDragHoveredPin(`${direction}:${pin.id}`)}
        onPointerLeave={() => { if (!isNodeDragging && !isConnectingWire) setDragHoveredPin(null); }}
        data-tooltip={`${pin.label} · ${displayType}`}
        data-pin-description={`${pin.label} · ${description} · ${displayType}`}
        onPointerDown={(event) => {
          if (direction !== 'output') { event.stopPropagation(); return; }
          onPinStartConnect?.(event, node.id, pin.id, direction, pin.type, index);
        }}
      >
        {direction === 'input' && <span className="pin-socket" style={{ '--pin-color': pinColor }} />}
        <span className="pin-label">{renderCanvasFindText(pin.label, findOptions, isFindCurrent)}</span>
        {direction === 'output' && <span className="pin-socket" style={{ '--pin-color': pinColor }} />}
      </div>
    );
  };

  return (
    <article
      className={`canvas-node ${compactNodes ? 'is-compact' : ''} ${selected ? 'is-selected' : ''} ${illuminated ? 'is-illuminated' : ''} ${isLocked ? 'is-locked' : ''} ${loadFailed ? 'is-load-failed' : ''} ${isDeprecated ? 'is-deprecated' : ''} ${targetGraphDisabled ? 'is-disabled-target' : ''}`}
      data-node-card-id={node.id}
      tabIndex={-1}
      style={{ '--node-accent': nodeDef.color, '--node-rows': rows, minHeight: deferConfig && reservedHeight > 0 ? `${reservedHeight}px` : undefined }}
      ref={(element) => { cardRef.current = element; configureTextFields(element); }}
      onPointerEnter={manageOcclusion ? () => {
        const canvas = cardRef.current?.closest('.node-canvas');
        if (!isCanvasNavigating && !canvas?.classList.contains('is-navigating-camera')) activateCanvasHover();
      } : undefined}
      onFocusCapture={manageOcclusion ? (event) => {
        if (deferConfig) setDeferredNodeActive(true);
        if (event.target.closest?.('.arc-dropdown')) {
          promoteNodeForDropdown();
          onCanvasNodeHover?.(node.id, true, 30);
        }
      } : undefined}
      onClick={(event) => { event.stopPropagation(); onSelect?.(node.id, event); }}
      onBlurCapture={(event) => {
        if (event.currentTarget.contains(event.relatedTarget)) return;
        if (!event.currentTarget.matches(':hover')) {
          if (manageOcclusion) {
            restoreNodeDepth();
            onCanvasNodeHover?.(node.id, false);
            setDeferredNodeActive(false);
          }
          setExpandedFallbackFields(false);
        }
      }}
      onDoubleClick={(event) => {
        event.stopPropagation();
        if (loadFailed || node.type !== 'function_call' || event.target.closest('button, input, textarea, select, [role="combobox"], .node-pin-row')) return;
        const target = callableGraphs.find((graph) => graph.id === node.data?.graphId && graph.graphType === 'function');
        if (target) onOpenFunctionGraph?.(target);
      }}
      data-tooltip={loadFailed ? loadFailureReason : targetGraphDisabled ? 'This node targets a disabled graph' : node.type === 'function_call' && targetGraph?.graphType === 'function' ? 'Double-click to open this function graph' : undefined}
      aria-disabled={loadFailed || isDeprecated || undefined}
      aria-label={`${node.label || nodeDef.label} node`}
      onPointerLeave={(event) => {
        if (manageOcclusion) {
          if (event.currentTarget.contains(document.activeElement)) return;
          restoreNodeDepth();
          onCanvasNodeHover?.(node.id, false);
        } else {
          const bounds = event.currentTarget.getBoundingClientRect();
          const pointerInside = event.clientX >= bounds.left && event.clientX <= bounds.right
            && event.clientY >= bounds.top && event.clientY <= bounds.bottom;
          if (pointerInside) return;
        }
        onSocketRevealLeave?.(node.id);
        if (!event.currentTarget.contains(document.activeElement)) {
          setExpandedFallbackFields(false);
          if (manageOcclusion) setDeferredNodeActive(false);
        }
        if (!isConnectingWire) setExpandedSocketColumns({ inputs: false, outputs: false });
      }}
    >
      <header className="node-header">
        <span className="node-type-mark"><NodeTypeIcon type={node.type} color={nodeDef.color} size={14} pluginAdapter={nodeDef.pluginAdapter} /></span>
        <span className={`node-category ${compactNodes ? 'is-compact-node-name' : ''}`}>{renderCanvasFindText(compactNodes ? (node.label || nodeDef.label) : nodeDef.category, findOptions, isFindCurrent)}</span>
        {loadFailed && <AlertTriangle size={13} aria-label={loadFailureReason} title={loadFailureReason} />}
        {simulationMetric && <span className={`node-simulation-metric ${simulationActive ? 'is-active' : ''} ${simulationMetric.status === 'error' ? 'is-error' : ''}`} title={`${simulationMetric.count} execution${simulationMetric.count === 1 ? '' : 's'} · last ${simulationMetric.lastMs.toFixed(2)} ms · total ${simulationMetric.totalMs.toFixed(2)} ms${simulationMetric.lastGapMs == null ? '' : ` · ${simulationMetric.lastGapMs.toFixed(2)} ms since previous node`}${simulationMetric.incomingWire ? ` · from ${simulationMetric.incomingWire.sourceNodeId}` : ''}`}>{simulationMetric.lastMs < 0.1 && simulationMetric.lastMs > 0 ? '<0.1' : `${simulationMetric.lastMs.toFixed(simulationMetric.lastMs >= 10 ? 1 : 2)} ms`}{simulationMetric.count > 1 ? ` ×${simulationMetric.count}` : ''}</span>}
        {!isLocked && <button className="node-delete" onClick={(event) => { event.stopPropagation(); onDelete?.(node.id); }} title="Delete node" aria-label="Delete node" tabIndex={selected ? 0 : -1}><X size={13} /></button>}
      </header>
      {!compactNodes && <div className="node-title" data-tooltip={node.label && node.label !== nodeDef.label ? `Node type: ${nodeDef.label}` : undefined}>{renderCanvasFindText(node.label || nodeDef.label, findOptions, isFindCurrent)}</div>}
      <div className={`node-pins${inputs.length === 0 && outputs.length ? ' has-only-outputs' : outputs.length === 0 && inputs.length ? ' has-only-inputs' : ''}`}>
        <NodePinColumn pins={inputs} direction="input" connectedPinIds={connectedInputIds} pinRevealEnabled={pinRevealEnabled} forceExpanded={autoRevealInputs} expanded={expandedSocketColumns.inputs} onExpand={() => setExpandedSocketColumns((current) => ({ ...current, inputs: true }))} onHover={() => onSocketRevealHover?.(node.id, 'inputs')} renderPin={renderPin} />
        <NodePinColumn pins={outputs} direction="output" connectedPinIds={connectedOutputIds} pinRevealEnabled={pinRevealEnabled} forceExpanded={autoRevealOutputs} expanded={expandedSocketColumns.outputs} onExpand={() => setExpandedSocketColumns((current) => ({ ...current, outputs: true }))} onHover={() => onSocketRevealHover?.(node.id, 'outputs')} renderPin={renderPin} />
      </div>
      {showNodeEditor && <>
      {loadFailed && <div className="node-config node-disabled-target-message" role="status"><AlertTriangle size={13} /><span>{loadFailureReason}</span></div>}
      {!loadFailed && isDeprecated && <div className="node-config node-deprecated-message" role="note"><AlertTriangle size={13} /><span>{nodeDef.deprecationMessage}</span></div>}
      {!loadFailed && !isDeprecated && targetGraphDisabled && <div className="node-config node-disabled-target-message" role="status"><AlertTriangle size={13} /><span>Target graph is disabled. Enable it before this node can run.</span></div>}
      <NodeFallbackTextStudioContext.Provider value={(label, value, maxLength, applyValue) => onOpenTextStudio?.(node, null, label, value, maxLength, applyValue)}>
      {!loadFailed && !isDeprecated && !nodeDef.requiresGenericEditor && <CompactFallbackFields compact={compactNodes} expanded={expandedFallbackFields} onExpand={() => setExpandedFallbackFields(true)}>{renderNodeConfig(node, nodeDef, update, graphVariables, callableGraphs, selectedVariable, onOpenVariables, onOpenEmbedStudio, onOpenTextStudio, onOpenPermissionStudio, onOpenSlashCommandStudio, onOpenModalStudio, connectedInputIds, appEmojis, authToken, modalFieldOptions, templatePreviewValues, componentsV2SourceConnected, templatePaths, incomingConnections, nodeById, nodeDefinitionsById, mediaAssets, onUploadMedia, onLoadMediaContent)}</CompactFallbackFields>}
      {!loadFailed && !isDeprecated && (nodeDef.requiresGenericEditor || nodeDef.editorOnlyInputs?.length > 0) && <div className="node-config node-config-stack node-schema-fallback">
        {shouldShowNodeSchemaMismatchHint(nodeDef) && <span className="node-config-hint">This workspace schema differs from this client’s editor. These values are used by the workspace server.</span>}
        {nodeDef.editorOnlyInputs.filter((pin) => pin.type !== 'exec' && !connectedInputIds.has(pin.id)).map((pin) => {
          const value = node.data?.[pin.id] ?? pin.defaultValue;
          if (pin.type === 'boolean') return <FallbackCheckbox key={pin.id} label={pin.label} checked={Boolean(value)} onChange={(next) => update(pin.id, next)} />;
          if (pin.type === 'number') return <FallbackField key={pin.id} label={pin.label}><NodeNumberInput value={value ?? 0} onChange={(event) => update(pin.id, numericNodeInputValue(event.target.value))} onPointerDown={(event) => event.stopPropagation()} aria-label={pin.label} /></FallbackField>;
          if (['object', 'array', 'embed', 'any', 'variable'].includes(pin.type)) return <FallbackField key={pin.id} label={pin.label}><GenericJsonInput type={pin.type} value={value} onChange={(next) => update(pin.id, next)} /></FallbackField>;
          return <FallbackField key={pin.id} label={pin.label}><input value={typeof value === 'string' || typeof value === 'number' ? value : JSON.stringify(value ?? '')} onChange={(event) => update(pin.id, event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="Used when unconnected" aria-label={pin.label} /></FallbackField>;
        })}
      </div>}
      {!loadFailed && !isDeprecated && !['build_embed', 'format_text'].includes(node.type) && nodeDef.inputs
        .filter((pin) => ['string', 'number', 'arg'].includes(pin.type) && !pin.id.startsWith('arg_') && !pin.id.startsWith('slot_') && !connectedInputIds.has(pin.id) && typeof node.data?.[pin.id] === 'string' && getTextTemplateSlots(node.data[pin.id]).length)
        .map((pin) => <TemplateVariableHints key={`template-hints-${pin.id}`} value={node.data[pin.id]} graphVariables={graphVariables} inputSlots={getNodeTemplateInputPins(node, nodeDef.inputs, graphVariables).filter((slot) => getTextTemplateSlots(node.data[pin.id]).some((name) => slot.id === `slot_${name}`))} connectedInputIds={connectedInputIds} templatePreviewValues={templatePreviewValues} />)}
      </NodeFallbackTextStudioContext.Provider>
      </>}
    </article>
  );
}

function areCanvasNodePropsEqual(previous, next) {
  const previousNode = previous.node;
  const nextNode = next.node;
  if (!equalCanvasNodeData(previousNode, nextNode)) return false;
  const previousKeys = Object.keys(previous);
  const nextKeys = Object.keys(next);
  if (previousKeys.length !== nextKeys.length) return false;
  return previousKeys.every((key) => {
    if (key === 'node') return true;
    if (key === 'graphVariables') return equalDefinitionValue(previous[key], next[key]);
    if (key === 'callableGraphs') return equalCallableGraphOptions(previous[key], next[key], nextNode || previousNode);
    if (key === 'incomingConnections') return previous[key] === next[key];
    if (key === 'nodeById') return previous[key] === next[key];
    return Object.is(previous[key], next[key]);
  });
}

export const CanvasNode = React.memo(CanvasNodeView, areCanvasNodePropsEqual);

function GenericJsonInput({ type, value, onChange }) {
  const expectedType = ['array', 'any', 'variable'].includes(type) ? type : 'object';
  const fallback = expectedType === 'array' ? [] : expectedType === 'object' ? {} : null;
  const normalized = normalizeGenericJsonValue(expectedType, value, fallback);
  const serialized = JSON.stringify(normalized.value, null, 2);
  const [draft, setDraft] = React.useState(serialized);
  const [error, setError] = React.useState('');
  React.useEffect(() => {
    const nextValue = normalizeGenericJsonValue(expectedType, value, fallback);
    setDraft(JSON.stringify(nextValue.value, null, 2));
    setError('');
    if (nextValue.migrated) onChange(nextValue.value);
  }, [expectedType, value]);
  return <>
    <textarea rows={3} value={draft} onChange={(event) => setDraft(event.target.value)} onBlur={() => {
      try {
        const parsed = JSON.parse(draft);
        if (expectedType === 'array' && !Array.isArray(parsed)) throw new TypeError('Enter a JSON array.');
        if (expectedType === 'object' && (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))) throw new TypeError('Enter a JSON object.');
        onChange(parsed);
        setError('');
      } catch (parseError) {
        setError(parseError.message || 'Enter valid JSON.');
      }
    }} onPointerDown={(event) => event.stopPropagation()} aria-label={`${type} value`} aria-invalid={Boolean(error) || undefined} />
    <small className="node-config-hint">Valid JSON is applied when you leave the field.</small>
    {error && <small className="node-config-warning" role="alert">{error}</small>}
  </>;
}

function equalCanvasNodeData(left, right) {
  if (left === right) return true;
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object') return false;
  const leftKeys = Object.keys(left).filter((key) => key !== 'x' && key !== 'y');
  const rightKeys = Object.keys(right).filter((key) => key !== 'x' && key !== 'y');
  return leftKeys.length === rightKeys.length
    && leftKeys.every((key) => Object.hasOwn(right, key) && equalDefinitionValue(left[key], right[key]));
}

function equalCallableGraphOptions(left = [], right = [], node) {
  if (left === right) return true;
  if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
  if (node?.type !== 'function_call' && node?.type !== 'execute_graph') return true;
  const targetId = node.data?.graphId;
  for (let index = 0; index < left.length; index += 1) {
    const before = left[index];
    const after = right[index];
    if (before?.id !== after?.id || before?.name !== after?.name) return false;
    if (before.id === targetId && before.enabled !== after.enabled) return false;
    if (node.type === 'function_call' && before.id === targetId) {
      if (before.graphType !== after.graphType || functionSignature(before) !== functionSignature(after)) return false;
    }
    if (node.type === 'execute_graph') {
      const beforeIsEventGraph = before.graphType !== 'function' && (before.nodes || []).some((item) => String(item.type || '').startsWith('event_'));
      const afterIsEventGraph = after.graphType !== 'function' && (after.nodes || []).some((item) => String(item.type || '').startsWith('event_'));
      if (before.graphType !== after.graphType || beforeIsEventGraph !== afterIsEventGraph) return false;
    }
  }
  return true;
}

function functionSignature(graph) {
  const nodes = graph?.nodes || [];
  return JSON.stringify({
    inputs: getFunctionGraphArguments(graph).map((item) => [item.paramId, item.name, item.optional, item.valueType, item.defaultValue]),
    returns: getFunctionGraphReturnValues(graph).map((item) => [item.returnId, item.name, item.valueType, item.defaultValue])
  });
}

function equalDefinitionValue(left, right) {
  if (Object.is(left, right)) return true;
  if (Array.isArray(left) || Array.isArray(right)) {
    return Array.isArray(left) && Array.isArray(right) && left.length === right.length
      && left.every((value, index) => equalDefinitionValue(value, right[index]));
  }
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object') return false;
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  return leftKeys.length === rightKeys.length
    && leftKeys.every((key) => Object.hasOwn(right, key) && equalDefinitionValue(left[key], right[key]));
}

function renderCanvasFindText(value, findOptions, currentNode = false) {
  const text = String(value ?? '');
  const query = findOptions?.query?.trim();
  if (!query) return text;
  let expression;
  try {
    const source = findOptions.regex ? query : query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    expression = new RegExp(source, `gu${findOptions.matchCase ? '' : 'i'}`);
  } catch {
    return text;
  }
  const parts = [];
  let cursor = 0;
  let match;
  let index = 0;
  while ((match = expression.exec(text))) {
    const start = match.index;
    const end = start + match[0].length;
    const isWord = (character) => Boolean(character && /[\p{L}\p{N}_]/u.test(character));
    if (!match[0].length) {
      expression.lastIndex += 1;
      continue;
    }
    if (findOptions.wholeWord && (isWord(text[start - 1]) || isWord(text[end]))) continue;
    if (start > cursor) parts.push(text.slice(cursor, start));
    parts.push(<mark key={`${start}-${index}`} className={`canvas-find-text-hit ${currentNode ? 'is-current' : ''}`}>{match[0]}</mark>);
    cursor = end;
    index += 1;
  }
  if (!index) return text;
  if (cursor < text.length) parts.push(text.slice(cursor));
  return parts;
}

function renderSchemaControls(node, controls, update, connectedInputIds, graphVariables = [], callableGraphs = [], wrapInConfig = true) {
  if (!Array.isArray(controls) || controls.length === 0) return null;
  const visibleControls = controls.filter((control) => {
    if (connectedInputIds.has(control.inputId || control.key)) return false;
    if (!control.visibleWhen) return true;
    const { key, equals, orUnset } = control.visibleWhen;
    const value = node.data?.[key];
    return value === equals || (orUnset && (value === undefined || value === ''));
  });
  if (!visibleControls.length) return null;

  const content = <>
    {visibleControls.map((control, index) => {
      if (control.type === 'hint') return <span key={`hint-${index}`} className="node-config-hint">{control.text}</span>;
      const value = node.data?.[control.key] ?? control.defaultValue;
      const label = control.label || control.key;
      if (control.type === 'checkbox') {
        return <FallbackCheckbox key={control.key} label={label} checked={Boolean(value)} onChange={(next) => update(control.key, next)} />;
      }
      if (control.type === 'number') {
        return <FallbackField key={control.key} label={label}><NodeNumberInput
          min={control.min}
          max={control.max}
          step={control.step}
          value={value ?? 0}
          onChange={(event) => update(control.key, numericNodeInputValue(event.target.value, {
            min: control.min ?? -Infinity,
            max: control.max ?? Infinity,
            integer: control.integer
          }))}
          onPointerDown={(event) => event.stopPropagation()}
          aria-label={label}
        /></FallbackField>;
      }
      if (control.type === 'select') {
        const options = (control.options || []).map((option) => ({ ...option, value: String(option.value) }));
        const selectedValue = value === '' ? control.defaultValue : value;
        return <FallbackField key={control.key} label={label}><AnimatedDropdown
          value={control.multiple ? (Array.isArray(selectedValue) ? selectedValue.map(String) : selectedValue == null || selectedValue === '' ? [] : [String(selectedValue)]) : String(selectedValue ?? '')}
          options={options}
          onChange={(next) => update(control.key, control.multiple ? next : control.valueType === 'boolean' ? next === 'true' : control.valueType === 'number' ? Number(next) : next)}
          onPointerDown={(event) => event.stopPropagation()}
          ariaLabel={label}
          multiple={Boolean(control.multiple)}
          searchable={control.searchable ?? options.length >= 8}
          searchThreshold={control.searchThreshold ?? 8}
          className="node-select"
        /></FallbackField>;
      }
      if (control.type === 'text') {
        const templateFunctions = callableGraphs
          .filter((graph) => graph?.graphType === 'function' && /^[A-Za-z_][A-Za-z0-9_]*$/.test(graph.name || '') && !isReservedTemplateRoot(graph.name))
          .map((graph) => ({ name: graph.name, label: `${graph.name}()` }));
        const field = control.template
          ? <DiscordTextField
            type={control.secret ? 'password' : 'text'}
            value={String(value ?? '')}
            maxLength={control.maxLength}
            graphVariables={graphVariables}
            templateFunctions={templateFunctions}
            templateAutocomplete
            autoComplete={control.secret ? 'new-password' : undefined}
            onChange={(event) => update(control.key, event.target.value)}
            onPointerDown={(event) => event.stopPropagation()}
            placeholder={control.placeholder}
            aria-label={label}
          />
          : <input
            value={String(value ?? '')}
            maxLength={control.maxLength}
            onChange={(event) => update(control.key, event.target.value)}
            onPointerDown={(event) => event.stopPropagation()}
            placeholder={control.placeholder}
            aria-label={label}
          />;
        return <FallbackField key={control.key} label={label}>
          {field}
          {control.secret && <small className="node-config-hint">Use a Secret variable to keep the token encrypted. Literal text is saved in graph data.</small>}
        </FallbackField>;
      }
      return null;
    })}
  </>;
  return wrapInConfig ? <div className="node-config node-config-stack">{content}</div> : content;
}

function renderNodeConfig(node, nodeDef, update, graphVariables, callableGraphs, selectedVariable, onOpenVariables, onOpenEmbedStudio, onOpenTextStudio, onOpenPermissionStudio, onOpenSlashCommandStudio, onOpenModalStudio, connectedInputIds, appEmojis, authToken, modalFieldOptions, templatePreviewValues, componentsV2SourceConnected = false, templatePaths = [], incomingConnections = null, nodeById = null, nodeDefinitionsById = null, mediaAssets = [], onUploadMedia, onLoadMediaContent) {
  const isConnected = (pinId) => connectedInputIds.has(pinId);
  const templateFunctions = (callableGraphs || [])
    .filter((graph) => graph?.graphType === 'function' && /^[A-Za-z_][A-Za-z0-9_]*$/.test(graph.name || '') && !isReservedTemplateRoot(graph.name))
    .map((graph) => ({ name: graph.name, label: `${graph.name}()` }));
  if (node.type === 'data_project_media') {
    const selectedAsset = mediaAssets.find((asset) => asset.id === node.data?.asset_id);
    return <div className="node-config node-config-stack">
      {!isConnected('asset_id') && <>
        <SingleMediaPicker
          value={node.data?.asset_id || ''}
          mediaAssets={mediaAssets}
          onUploadMedia={onUploadMedia}
          onLoadMediaContent={onLoadMediaContent}
          onChange={(assetId) => update('asset_id', assetId)}
          label="Project Media"
        />
        {selectedAsset && <button type="button" className="node-config-action" onPointerDown={(event) => event.stopPropagation()} onClick={() => update('asset_id', '')}>Clear selection</button>}
      </>}
      {isConnected('asset_id') && <span className="node-config-hint">The connected media ID is resolved against this project.</span>}
      <span className="node-config-hint">Only the media ID is saved in the graph. File bytes are read only when a downstream node needs them.</span>
    </div>;
  }
  if (node.type === 'action_media_to_base64') {
    return <div className="node-config node-config-stack">
      {renderSchemaControls(node, nodeDef.editorControls, update, connectedInputIds, graphVariables, callableGraphs, false)}
      <span className="node-config-hint">Connect a Media ID from a Project Media node. The file is read at runtime and omitted from debug traces.</span>
    </div>;
  }
  if (node.type === 'branch_switch') {
    const cases = nodeDef.inputs.filter((pin) => /^case_\d+$/.test(pin.id));
    return <div className="node-config node-config-stack">
      {!isConnected('value') && <FallbackField label="Value"><input value={node.data?.value ?? ''} onChange={(event) => update('value', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="Value to match" aria-label="Switch value" /></FallbackField>}
      {cases.filter((pin) => !isConnected(pin.id)).map((pin) => <FallbackField key={pin.id} label={pin.label}><input value={node.data?.[pin.id] ?? ''} onChange={(event) => update(pin.id, event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="Leave blank to skip" aria-label={`Switch ${pin.label.toLowerCase()}`} /></FallbackField>)}
      <span className="node-config-hint">First matching non-empty case runs. Values are compared as text.</span>
      <span className="node-config-hint">{cases.length} / 50 cases</span>
      {cases.length < 50 && <button type="button" className="node-config-action" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.preventDefault(); event.stopPropagation(); update('caseCount', cases.length + 1); }}><Plus size={12} /> Add case</button>}
    </div>;
  }
  const textEditor = (id, label, maxLength = 2000, placeholder = '', autocomplete = true) => {
    const value = String(node.data?.[id] ?? '');
    const openTextEditor = (draftValue = value) => onOpenTextStudio?.(node, id, label, String(draftValue ?? ''), maxLength);
    const valuePaths = templatePaths;
    const templateSuggestions = nodeDef.inputs.filter((pin) => /^arg_\d+$/.test(pin.id)).map((pin) => ({ name: pin.id.replace(/^arg_/, 'arg'), label: pin.label }));
    const syntaxError = validateTemplateSyntax(value);
    const field = <DraftedTextField
      showCharacterLimit
      longTextEditor={{ label, maxLength }}
      field={<DiscordTextField onOpenTextEditor={openTextEditor} discordAutocomplete={autocomplete} templateAutocomplete templateValuePaths={valuePaths} templateSuggestions={templateSuggestions} templateFunctions={templateFunctions} graphVariables={graphVariables} as="textarea" rows={1} wrap="soft" data-fallback-multiline="true" maxLength={maxLength} value={value} appEmojis={appEmojis} onChange={(event) => update(id, event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder={placeholder} aria-label={label} />}
    />;
    return <>
      {field}
      {syntaxError && <div className="node-config-warning template-syntax-warning" role="alert"><AlertTriangle size={12} /><span>{syntaxError}</span></div>}
    </>;
  };
  const templateInput = (id, label, { multiline = false, maxLength = 8192, inputMode, placeholder = 'Used when unconnected', defaultValue } = {}) => {
    if (isConnected(id)) return null;
    const value = String(node.data?.[id] ?? defaultValue ?? '');
    const valuePaths = templatePaths;
    const templateSuggestions = nodeDef.inputs.filter((pin) => /^arg_\d+$/.test(pin.id)).map((pin) => ({ name: pin.id.replace(/^arg_/, 'arg'), label: pin.label }));
    const syntaxError = validateTemplateSyntax(value);
    const field = <DiscordTextField
        as={multiline ? 'textarea' : 'input'}
        maskWhenInactive={!multiline && id === 'auth_token'}
        rows={multiline ? 2 : undefined}
        maxLength={maxLength}
        inputMode={inputMode}
        value={value}
        graphVariables={graphVariables}
        templateValuePaths={valuePaths}
        templateSuggestions={templateSuggestions}
        templateFunctions={templateFunctions}
        templateAutocomplete
        autoComplete={id === 'auth_token' ? 'new-password' : undefined}
        onOpenTextEditor={(draftValue = value) => onOpenTextStudio?.(node, id, label, String(draftValue ?? ''), maxLength)}
        onChange={(event) => update(id, event.target.value)}
        onPointerDown={(event) => event.stopPropagation()}
        placeholder={placeholder}
        aria-label={label}
      />;
    return <>
      <FallbackField label={label}>{field}</FallbackField>
      {syntaxError && <div className="node-config-warning template-syntax-warning" role="alert"><AlertTriangle size={12} /><span>{syntaxError}</span></div>}
    </>;
  };
  const serverOptions = [...(nodeById?.values?.() || [])]
    .filter((item) => item.type === 'action_web_server_start')
    .map((item) => ({ value: item.id, label: `${item.label || 'Web Server'} · ${item.id.slice(0, 8)}` }));
  if (node.type === 'action_modify_server_profile' || node.type === 'action_modify_guild_appearance') {
    const isServerProfile = node.type === 'action_modify_server_profile';
    const imageInputs = isServerProfile
      ? [
          { id: 'avatar', label: 'Server Avatar', clearId: 'clear_avatar' },
          { id: 'banner', label: 'Server Banner', clearId: 'clear_banner' }
        ]
      : [
          { id: 'icon', label: 'Server Icon', clearId: 'clear_icon' },
          { id: 'banner', label: 'Server Banner', clearId: 'clear_banner' }
        ];
    const imageField = ({ id, label, clearId }) => <>
      {!isConnected(id) && <SingleMediaPicker
        value={node.data?.[id] || ''}
        label={label}
        imageOnly
        allowUrl
        mediaAssets={mediaAssets}
        onUploadMedia={onUploadMedia}
        onLoadMediaContent={onLoadMediaContent}
        onChange={(value) => {
          update(id, value);
          if (!isConnected(clearId) && node.data?.[clearId]) update(clearId, false);
        }}
      />}
      {!isConnected(clearId) && <FallbackCheckbox
        label={`Clear ${label}`}
        checked={Boolean(node.data?.[clearId])}
        onChange={(checked) => {
          update(clearId, checked);
          if (checked && !isConnected(id)) update(id, '');
        }}
      />}
    </>;
    return <div className="node-config node-config-stack">
      {templateInput('guild_id', 'Server ID', { maxLength: 22, placeholder: 'Discord server ID' })}
      {isServerProfile && templateInput('nickname', 'Nickname (optional)', { maxLength: 32, placeholder: 'Leave blank to keep the current nickname' })}
      {imageInputs.map((field) => <React.Fragment key={field.id}>{imageField(field)}</React.Fragment>)}
      {isServerProfile && <>
        {templateInput('bio', 'Bio (optional)', { maxLength: 190, placeholder: 'Leave blank to keep the current bio' })}
        {!isConnected('clear_bio') && <FallbackCheckbox
          label="Clear Bio"
          checked={Boolean(node.data?.clear_bio)}
          onChange={(checked) => {
            update('clear_bio', checked);
            if (checked && !isConnected('bio')) update('bio', '');
          }}
        />}
      </>}
      {templateInput('reason', isServerProfile ? 'Audit Log Reason (optional)' : 'Audit Log Reason', { maxLength: 512, placeholder: 'Optional reason recorded in the audit log' })}
      <span className="node-config-hint">{isServerProfile
        ? 'Changes the bot’s profile in this server. Select project images, paste an image URL, or connect image values.'
        : 'Changes the server’s own icon or banner. Select project images, paste an image URL, or connect image values.'}</span>
    </div>;
  }
  if (node.type === 'action_deploy_slash_commands') {
    const commandOptions = (callableGraphs || []).filter((graph) => graph?.enabled !== false).flatMap((graph) => (graph.nodes || [])
      .filter((item) => ['event_slash_command', 'event_user_command', 'event_message_command'].includes(item.type))
      .map((item) => {
        const type = item.type === 'event_user_command' ? 2 : item.type === 'event_message_command' ? 3 : 1;
        const name = String(item.data?.commandName || '').trim();
        return name ? {
          value: `${type}:${name.toLowerCase()}`,
          label: type === 1 ? `/${name}` : `${type === 2 ? 'User' : 'Message'} · ${name}`,
          description: graph.name || 'Untitled graph'
        } : null;
      }).filter(Boolean)).filter((option, index, list) => list.findIndex((item) => item.value === option.value) === index);
    return <div className="node-config node-config-stack">
      {!isConnected('guild_id') && <FallbackField label="Guild ID · blank deploys globally"><input value={node.data?.guild_id || ''} onChange={(event) => update('guild_id', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="Discord server ID" aria-label="Guild ID for command deployment" inputMode="numeric" /></FallbackField>}
      {!isConnected('command_keys') && <FallbackField label="Commands"><CommandMultiSelect options={commandOptions} value={node.data?.command_keys || []} onChange={(value) => update('command_keys', value)} ariaLabel="Commands to deploy" /></FallbackField>}
      <span className="node-config-hint">The user who triggers this node must have Manage Server or Administrator. Discord must authorize the app in the selected guild.</span>
    </div>;
  }
  const serverSelector = (placeholder = 'Select a started web server') => isConnected('web_server_id') ? null : <FallbackField label="Web Server">
    <AnimatedDropdown value={node.data?.web_server_id || ''} options={serverOptions} onChange={(value) => update('web_server_id', value)} onPointerDown={(event) => event.stopPropagation()} ariaLabel="Web server" placeholder={placeholder} className="node-select" disabled={!serverOptions.length} />
  </FallbackField>;
  if (node.type === 'action_web_server_route') {
    return <div className="node-config node-config-stack web-server-node-config">
      {serverSelector()}
      {!isConnected('method') && <FallbackField label="HTTP Method"><AnimatedDropdown value={node.data?.method || 'GET'} options={['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'].map((value) => ({ value, label: value }))} onChange={(value) => update('method', value)} onPointerDown={(event) => event.stopPropagation()} ariaLabel="Web route HTTP method" className="node-select" /></FallbackField>}
      {templateInput('path', 'Path', { maxLength: 512, placeholder: '/api/users/:id' })}
      {!isConnected('status') && <FallbackField label="Response Status"><NodeNumberInput min="200" max="599" step="1" value={node.data?.status ?? 200} onChange={(event) => update('status', numericNodeInputValue(event.target.value, { min: 200, max: 599, integer: true, fallback: 200 }))} onPointerDown={(event) => event.stopPropagation()} aria-label="Web route response status" /></FallbackField>}
      {templateInput('content_type', 'Content Type', { maxLength: 128, placeholder: 'application/json; charset=utf-8' })}
      {templateInput('auth_token', 'Bearer Token', { maxLength: 4096, placeholder: '{{api_key}}' })}
      <span className="node-config-hint">Use a Secret variable to keep the token encrypted. Literal text is saved in graph data.</span>
      {templateInput('headers_json', 'Response Headers JSON', { multiline: true, maxLength: 8192, placeholder: '{"cache-control":"no-store"}' })}
      {templateInput('response', 'Response Template', { multiline: true, maxLength: 256 * 1024, placeholder: '{"ok":true,"id":<%= params.id %>}' })}
      <span className="node-config-hint">Templates can read query, params, body, and request. HTML values are escaped. JSON responses encode each <code>{'<%= value %>'}</code> as JSON. Unescaped output and executable EJS are disabled.</span>
      <span className="node-config-hint">A blank bearer token makes the route public. Add a token for private APIs. Bind to 127.0.0.1 for local only access.</span>
    </div>;
  }
  if (node.type === 'action_web_server_static_file') {
    return <div className="node-config node-config-stack web-server-node-config">
      {serverSelector()}
      {templateInput('path', 'URL Path', { maxLength: 512, placeholder: '/styles.css' })}
      {!isConnected('asset') && <SingleMediaPicker value={node.data?.asset || ''} mediaAssets={mediaAssets} onUploadMedia={onUploadMedia} onLoadMediaContent={onLoadMediaContent} onChange={(value) => update('asset', value)} />}
      {templateInput('auth_token', 'Bearer Token', { maxLength: 4096, placeholder: '{{api_key}}' })}
      <span className="node-config-hint">Use a Secret variable to keep the token encrypted. Literal text is saved in graph data.</span>
      {templateInput('content_type', 'Content Type Override', { maxLength: 128, placeholder: 'Leave blank to detect from file' })}
      {!isConnected('status') && <FallbackField label="Response Status"><NodeNumberInput min="200" max="599" step="1" value={node.data?.status ?? 200} onChange={(event) => update('status', numericNodeInputValue(event.target.value, { min: 200, max: 599, integer: true, fallback: 200 }))} onPointerDown={(event) => event.stopPropagation()} aria-label="Static file response status" /></FallbackField>}
      {templateInput('headers_json', 'Response Headers JSON', { multiline: true, maxLength: 8192, placeholder: '{"cache-control":"public, max-age=3600"}' })}
      <span className="node-config-hint">Files are read only from this project’s media library and verified before serving. An uploaded .ejs file uses the safe data lookup template syntax.</span>
    </div>;
  }
  if (node.type === 'action_web_server_stop_one') return <div className="node-config node-config-stack web-server-node-config">{serverSelector('Select the web server to stop')}<span className="node-config-hint">This stops only the selected server. Its routes and static files are removed with it.</span></div>;
  if (node.type === 'action_web_server_start') {
    const showLegacySettings = LEGACY_WEB_SERVER_PIN_IDS.some((pinId) => Object.hasOwn(node.data || {}, pinId) || incomingConnections?.has?.(pinId));
    return <div className="node-config node-config-stack web-server-node-config">
      {!isConnected('port') && <FallbackField label="Port"><NodeNumberInput min="0" max="65535" step="1" value={node.data?.port ?? 3001} onChange={(event) => update('port', numericNodeInputValue(event.target.value, { min: 0, max: 65535, integer: true, fallback: 0 }))} onPointerDown={(event) => event.stopPropagation()} aria-label="Web server port" /></FallbackField>}
      {templateInput('host', 'Bind host', { maxLength: 255, placeholder: '127.0.0.1' })}
      {showLegacySettings && <details className="web-server-legacy-settings"><summary>Legacy inline routes</summary>
        {templateInput('path', 'Fallback Route Path', { maxLength: 512, placeholder: '/' })}
        {!isConnected('method') && <FallbackField label="Fallback Method"><AnimatedDropdown value={node.data?.method || 'GET'} options={['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'].map((value) => ({ value, label: value }))} onChange={(value) => update('method', value)} onPointerDown={(event) => event.stopPropagation()} ariaLabel="Legacy fallback HTTP method" className="node-select" /></FallbackField>}
        {!isConnected('status') && <FallbackField label="Fallback Status"><NodeNumberInput min="200" max="599" step="1" value={node.data?.status ?? 200} onChange={(event) => update('status', numericNodeInputValue(event.target.value, { min: 200, max: 599, integer: true, fallback: 200 }))} onPointerDown={(event) => event.stopPropagation()} aria-label="Legacy fallback status" /></FallbackField>}
        {templateInput('content_type', 'Fallback Content Type', { maxLength: 128, placeholder: 'text/html; charset=utf-8' })}
        {templateInput('template', 'Fallback Response Template', { multiline: true, maxLength: 256 * 1024, placeholder: '<h1>Hello <%= query.name %></h1>' })}
        {templateInput('routes_json', 'Routes JSON', { multiline: true, maxLength: 5 * 1024 * 1024, placeholder: '[]' })}
        {templateInput('files_json', 'Static Files JSON', { multiline: true, maxLength: 5 * 1024 * 1024, placeholder: '{}' })}
      </details>}
      <span className="node-config-hint">Connect this node’s Exec and Server ID outputs to Add Web Route or Serve Web File. Use Server ID with Stop Web Server to stop only this listener. The default host only accepts local connections. Use a public bind host only when network access is intended.</span>
    </div>;
  }
  if (node.type === 'action_web_server_stop') return <div className="node-config node-config-stack"><span className="node-config-hint">Stops all servers started by this project. They also stop when the bot disconnects.</span></div>;
  const comparisonInput = (id, label) => {
    const value = String(node.data?.[id] ?? '');
    const valuePaths = templatePaths;
    const templateSuggestions = nodeDef.inputs.filter((pin) => /^arg_\d+$/.test(pin.id)).map((pin) => ({ name: pin.id.replace(/^arg_/, 'arg'), label: pin.label }));
    const openTextEditor = (draftValue = value) => onOpenTextStudio?.(node, id, label, String(draftValue ?? ''));
    return <DraftedTextField showCharacterCount longTextEditor={{ label }} field={<DiscordTextField
      onOpenTextEditor={openTextEditor}
      as="textarea"
      rows={1}
      wrap="soft"
      data-fallback-multiline="true"
      value={value}
      appEmojis={appEmojis}
      graphVariables={graphVariables}
      templateValuePaths={valuePaths}
      templateSuggestions={templateSuggestions}
      templateFunctions={templateFunctions}
      discordAutocomplete
      templateAutocomplete
      onChange={(event) => update(id, event.target.value)}
      onPointerDown={(event) => event.stopPropagation()}
      placeholder="Used when unconnected"
      aria-label={label}
    />} />;
  };
  const valueTypes = [{ value: 'number', label: 'Number' }, { value: 'string', label: 'Text' }, { value: 'boolean', label: 'Boolean' }, { value: 'object', label: 'Object / Array' }];
  const functionArgumentTypes = [...valueTypes,
  { value: 'channel_id', label: 'Channel ID' }, { value: 'thread_id', label: 'Thread ID' }, { value: 'message_id', label: 'Message ID' },
  { value: 'interaction_id', label: 'Interaction ID' }, { value: 'application_id', label: 'Application ID' },
  { value: 'guild_id', label: 'Server ID' }, { value: 'user_id', label: 'User ID' }, { value: 'role_id', label: 'Role ID' },
  { value: 'interaction_token', label: 'Interaction Token' }
  ];
  if (node.type === 'data_get_modal_value') {
    const fieldId = String(node.data?.custom_id ?? '');
    const fieldOptions = [...new Map(modalFieldOptions.map((item) => [item.value, item])).values()];
    return <div className="node-config node-config-stack">
      {!isConnected('submitted_values') && <span className="node-config-warning" role="status"><AlertTriangle size={12} /><span>Connect submitted values.</span></span>}
      {!isConnected('custom_id') && <>
        {fieldOptions.length > 0 && <FallbackField label="Modal field"><AnimatedDropdown value={fieldId} options={fieldOptions} onChange={(value) => update('custom_id', value)} onPointerDown={(event) => event.stopPropagation()} ariaLabel="Popup modal field" placeholder="Choose a field" className="node-select" /></FallbackField>}
        <FallbackField label="Field Custom ID"><input value={fieldId} onChange={(event) => update('custom_id', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="Enter the field's custom ID" aria-label="Field Custom ID" /></FallbackField>
      </>}
      <span className="node-config-hint">Returns the matching field value. Multi-select fields return an array; use <code>Get Modal Value → Value</code> for one field at a time.</span>
    </div>;
  }
  if (node.type === 'event_message_create') {
    return <div className="node-config node-config-stack">
      <span className="node-config-hint">Use Split Text on Message Content to get parts as separate outputs.</span>
    </div>;
  }
  if (node.type === 'event_slash_command') {
    const commandNameIssue = getSlashCommandNameIssue(node.data?.commandName);
    const commandDescriptionIssue = getSlashCommandDescriptionIssue(node.data?.description);
    const warning = (message) => message && <button type="button" className="slash-command-warning" data-tooltip={message} aria-label={message} onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.preventDefault(); event.stopPropagation(); }}><AlertTriangle size={11} /></button>;
    const options = Array.isArray(node.data?.options) ? node.data.options : [];
    const hasCommands = options.some((opt) => [1, 2].includes(Number(opt.type)));
    const countTotalArgs = (items) => items.reduce((sum, item) => sum + ([1, 2].includes(Number(item.type)) ? countTotalArgs(item.options || []) : 1), 0);
    const totalArguments = countTotalArgs(options);
    return <div className="node-config node-config-stack slash-command-config">
      <label><span className="slash-command-field-label"><span>Command</span>{warning(commandNameIssue, 'Command name issue')}</span><CommandNameField prefix="/" value={node.data?.commandName} onChange={(event) => update('commandName', event.target.value)} label="Slash command name" /></label>
      <label><span className="slash-command-field-label"><span>Description</span>{warning(commandDescriptionIssue, 'Command description issue')}</span><DraftedTextField showCharacterLimit longTextEditor={{ label: 'Slash command description', maxLength: 100 }} onOpenTextEditor={(draftValue = node.data?.description ?? '') => onOpenTextStudio?.(node, 'description', 'Slash command description', String(draftValue ?? ''), 100)} field={<textarea rows={1} wrap="soft" data-fallback-multiline="true" value={node.data?.description ?? ''} maxLength={100} autoCapitalize="none" autoCorrect="off" spellCheck={false} onChange={(event) => update('description', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="What this command does" aria-label="Slash command description" />} /></label>
      <section className="slash-command-options-compact">
        <div><strong>{hasCommands ? 'Subcommands & groups' : 'Arguments'}</strong><span>{hasCommands ? `${options.length}/25 (${totalArguments} args)` : `${options.length}/25`}</span></div>
        <button type="button" className="node-config-action node-config-studio-action is-static-hover" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.preventDefault(); event.stopPropagation(); onOpenSlashCommandStudio?.(node); }}><Plus size={12} /> Edit arguments</button>
      </section>
      <CommandPermissionControls node={node} onOpenPermissionStudio={onOpenPermissionStudio} />
      <CommandAvailabilityControls node={node} update={update} />
    </div>;
  }
  if (['event_user_command', 'event_message_command'].includes(node.type)) {
    const userCommand = node.type === 'event_user_command';
    const name = String(node.data?.commandName ?? '').trim();
    const nameIssue = !name || Array.from(name).length > 32 ? 'Use a command name from 1 to 32 characters.' : '';
    const warning = (message) => message && <button type="button" className="slash-command-warning" data-tooltip={message} aria-label={message} onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.preventDefault(); event.stopPropagation(); }}><AlertTriangle size={11} /></button>;
    return <div className="node-config node-config-stack slash-command-config context-command-config">
      <label><span className="slash-command-field-label"><span>Command name</span>{warning(nameIssue)}</span><CommandNameField value={node.data?.commandName} onChange={(event) => update('commandName', event.target.value)} label={`${userCommand ? 'User' : 'Message'} command name`} /></label>
      <CommandPermissionControls node={node} onOpenPermissionStudio={onOpenPermissionStudio} />
      <CommandAvailabilityControls node={node} update={update} />
      <span className="node-config-hint">Context commands do not have slash command arguments. Discord supplies the selected {userCommand ? 'user' : 'message'} through this node’s target outputs.</span>
    </div>;
  }
  if (['event_button_click', 'event_select_menu', 'event_modal_submit'].includes(node.type)) {
    const isButton = node.type === 'event_button_click';
    const isMenu = node.type === 'event_select_menu';
    const label = isButton ? 'button' : isMenu ? 'select menu' : 'modal';
    return <div className="node-config node-config-stack">
      <FallbackField label="Custom ID filter (Optional)">
        <input
          value={node.data?.custom_id ?? ''}
          onChange={(event) => update('custom_id', event.target.value)}
          onPointerDown={(event) => event.stopPropagation()}
          placeholder={`Leave blank for any ${label}`}
          aria-label="Custom ID filter"
        />
      </FallbackField>
      <span className="node-config-hint">Executes when the interaction Custom ID matches this value. Leave blank to trigger on all {label}s.</span>
    </div>;
  }
  if (node.type === 'action_set_presence') {
    const activityTypes = [{ value: '0', label: 'Playing' }, { value: '1', label: 'Streaming' }, { value: '2', label: 'Listening' }, { value: '3', label: 'Watching' }, { value: '5', label: 'Competing' }];
    const statuses = [{ value: 'online', label: 'Online' }, { value: 'idle', label: 'Idle' }, { value: 'dnd', label: 'Do not disturb' }, { value: 'invisible', label: 'Invisible' }];
    return <div className="node-config node-config-stack">
      {templateInput('activity_text', 'Activity text', { maxLength: 128, defaultValue: 'ARC Studio', placeholder: 'Leave blank to clear activity' })}
      {!isConnected('activity_type') && <FallbackField label="Activity type"><AnimatedDropdown value={String(node.data?.activity_type ?? 0)} options={activityTypes} onChange={(value) => update('activity_type', Number(value))} onPointerDown={(event) => event.stopPropagation()} ariaLabel="Presence activity type" className="node-select" /></FallbackField>}
      {Number(node.data?.activity_type) === 1 && String(node.data?.activity_text ?? 'ARC Studio').trim() && templateInput('stream_url', 'Stream URL', { maxLength: 2048, inputMode: 'url', placeholder: 'https://twitch.tv/your-channel' })}
      {!isConnected('status') && <FallbackField label="Status"><AnimatedDropdown value={node.data?.status ?? 'online'} options={statuses} onChange={(value) => update('status', value)} onPointerDown={(event) => event.stopPropagation()} ariaLabel="Bot presence status" className="node-select" /></FallbackField>}
      {!isConnected('custom_status_text') && <FallbackField label="Custom status"><DiscordTextField value={node.data?.custom_status_text ?? ''} maxLength={128} appEmojis={appEmojis} graphVariables={graphVariables} templateValuePaths={templatePaths} templateFunctions={templateFunctions} templateAutocomplete discordAutocomplete onOpenTextEditor={(draftValue = node.data?.custom_status_text ?? '') => onOpenTextStudio?.(node, 'custom_status_text', 'Custom status', String(draftValue ?? ''), 128)} onChange={(event) => update('custom_status_text', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="Leave blank to clear" aria-label="Custom status text" /></FallbackField>}
      <span className="node-config-hint">Activity and custom status accept {'{{variables}}'}, event values, and custom emoji.</span>
    </div>;
  }
  if (node.type === 'action_set_custom_status') {
    return <div className="node-config node-config-stack">
      {templateInput('status_text', 'Status text', { maxLength: 128, defaultValue: 'ARC Studio', placeholder: 'Working on a bot' })}
      <span className="node-config-hint">Unicode emoji and pasted Discord custom emoji are supported in the text.</span>
    </div>;
  }
  if (node.type === 'function_input') {
    const argumentsList = getFunctionInputArguments(node);
    const legacy = !Array.isArray(node.data?.arguments);
    const writeArguments = (next) => update('arguments', next.map(({ paramId, name, valueType, optional, defaultValue }) => ({ paramId, name, valueType, optional, defaultValue })));
    const updateArgument = (index, patch) => {
      const next = argumentsList.map((argument, itemIndex) => itemIndex === index ? { ...argument, ...patch } : argument);
      if (legacy) {
        const argument = next[0];
        update({ name: argument.name, valueType: argument.valueType, optional: argument.optional, defaultValue: argument.defaultValue });
      } else writeArguments(next);
    };
    return <div className="node-config node-config-stack function-node-config">
      <span className="node-config-hint">Entry point for this function graph. Add every argument here.</span>
      {argumentsList.map((argument, index) => <section className="function-input-argument" key={argument.paramId}>
        <div className="function-input-name-row">
          <CharacterLimit value={argument.name || ''} maxLength={32}>
            <input
              value={argument.name ?? ''}
              maxLength={32}
              onChange={(event) => updateArgument(index, { name: event.target.value })}
              onPointerDown={(event) => event.stopPropagation()}
              placeholder={`Input ${index + 1}`}
              aria-label="Function input name"
              className={!argument.name.trim() || isReservedTemplateRoot(argument.name) ? 'is-invalid' : ''}
            />
          </CharacterLimit>
          {(!legacy || argumentsList.length > 1) && <button
            type="button"
            className="function-input-delete"
            title={`Remove ${argument.name.trim() || `Input ${index + 1}`}`}
            aria-label={`Remove ${argument.name.trim() || `Input ${index + 1}`}`}
            onClick={() => writeArguments(argumentsList.filter((_item, itemIndex) => itemIndex !== index))}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <Trash2 size={13} />
          </button>}
        </div>
        {isReservedTemplateRoot(argument.name) ? <span className="node-config-warning" role="status"><AlertTriangle size={11} /><span>chezcord is reserved for the system template namespace</span></span> : !argument.name.trim() && <span className="node-config-warning" role="status"><AlertTriangle size={11} /><span>Name required</span></span>}
        <AnimatedDropdown value={argument.valueType} options={functionArgumentTypes} onChange={(value) => updateArgument(index, { valueType: value, defaultValue: defaultValueForType(functionInputPinType({ valueType: value })) })} onPointerDown={(event) => event.stopPropagation()} ariaLabel={`Type for ${argument.name || `Input ${index + 1}`}`} className="node-select" />
        <div className="function-input-option"><span>Optional input</span><AnimatedCheckbox checked={argument.optional} label="Optional input" onChange={(value) => updateArgument(index, { optional: value })} onPointerDown={(event) => event.stopPropagation()} /></div>
        {argument.optional && (argument.valueType === 'object'
          ? <span className="node-config-hint">Default is an empty object. Connect an array or object node to supply data.</span>
          : argument.valueType === 'boolean'
            ? <div className="function-input-default"><span>Default value</span><AnimatedCheckbox checked={Boolean(argument.defaultValue)} label="Default value" onChange={(value) => updateArgument(index, { defaultValue: value })} onPointerDown={(event) => event.stopPropagation()} /></div>
            : argument.valueType === 'number'
              ? <label className="function-input-default"><span>Default value</span><input type="number" step="any" value={Number.isFinite(Number(argument.defaultValue)) ? Number(argument.defaultValue) : 0} onChange={(event) => updateArgument(index, { defaultValue: Number.isFinite(Number(event.target.value)) ? Number(event.target.value) : 0 })} onPointerDown={(event) => event.stopPropagation()} aria-label={`Optional ${argument.name || 'function input'} default value`} /></label>
              : <><FallbackField label="Default value"><input value={argument.defaultValue ?? ''} onChange={(event) => updateArgument(index, { defaultValue: event.target.value })} onPointerDown={(event) => event.stopPropagation()} aria-label={`Optional ${argument.name || 'function input'} default value`} /></FallbackField>{argument.valueType === 'channel_id' && <small className="node-config-hint">Must be a valid Discord ID when the function runs.</small>}</>)}
      </section>)}
      <button type="button" className="node-config-action" onPointerDown={(event) => event.stopPropagation()} onClick={() => writeArguments([...argumentsList, { paramId: `param_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, name: `Input ${argumentsList.length + 1}`, valueType: 'string', optional: false, defaultValue: '' }])}><Plus size={12} /> Add argument</button>
    </div>;
  }
  if (node.type === 'function_return') {
    const returnValues = getFunctionReturnValues(node);
    const writeReturnValues = (values) => update({
      returns: values.map(({ returnId, name, valueType, defaultValue }) => ({ returnId, name, valueType, defaultValue })),
      valueType: values[0]?.valueType || 'number'
    });
    const updateReturnValue = (index, patch) => {
      if (typeof patch.name === 'string') {
        const name = patch.name.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32);
        if (returnValues.some((value, valueIndex) => valueIndex !== index && value.name.toLowerCase() === name.toLowerCase())) return;
        patch = { ...patch, name };
      }
      writeReturnValues(returnValues.map((value, valueIndex) => valueIndex === index ? { ...value, ...patch } : value));
    };
    return <div className="node-config node-config-stack function-node-config">
      {returnValues.map((value, index) => <section className="function-input-argument" key={value.returnId}>
        <div className="function-input-name-row">
          <CharacterLimit value={value.name || ''} maxLength={32}><input value={value.name || ''} maxLength={32} onChange={(event) => updateReturnValue(index, { name: event.target.value })} onPointerDown={(event) => event.stopPropagation()} placeholder={`Output ${index + 1}`} aria-label={`Return output ${index + 1} name`} className={!/^(?=.{1,32}$)[A-Za-z0-9]+(?:_+[A-Za-z0-9]+|-[A-Za-z0-9]+)*$/.test(value.name || '') || ['func.success', 'func.error'].includes(String(value.name || '').toLowerCase()) ? 'is-invalid' : ''} /></CharacterLimit>
          <button type="button" className="icon-button compact is-danger" onPointerDown={(event) => event.stopPropagation()} onClick={() => writeReturnValues(returnValues.filter((_item, valueIndex) => valueIndex !== index))} disabled={returnValues.length <= 1 || connectedInputIds.has(functionReturnInputPinId(value))} aria-label={`Remove return output ${index + 1}`} title={connectedInputIds.has(functionReturnInputPinId(value)) ? 'Disconnect this output first' : 'Remove return output'}><Trash2 size={12} /></button>
        </div>
        {!value.name.trim() && <span className="node-config-warning" role="status"><AlertTriangle size={11} /><span>Name required</span></span>}
        {value.name.trim() && ['func.success', 'func.error'].includes(value.name.toLowerCase()) && <span className="node-config-warning" role="status"><AlertTriangle size={11} /><span>This name is reserved for RETURN.</span></span>}
        {value.name.trim() && !['func.success', 'func.error'].includes(value.name.toLowerCase()) && !/^(?=.{1,32}$)[A-Za-z0-9]+(?:_+[A-Za-z0-9]+|-[A-Za-z0-9]+)*$/.test(value.name) && <span className="node-config-warning" role="status"><AlertTriangle size={11} /><span>Use up to 32 letters, numbers, underscores, or hyphens without spaces.</span></span>}
        {returnValues.some((other, otherIndex) => otherIndex !== index && other.name.trim().toLowerCase() === value.name.trim().toLowerCase()) && <span className="node-config-warning" role="status"><AlertTriangle size={11} /><span>Output names must be unique.</span></span>}
        <AnimatedDropdown value={value.valueType} options={functionArgumentTypes} onChange={(nextType) => updateReturnValue(index, { valueType: nextType, defaultValue: defaultValueForType(functionInputPinType({ valueType: nextType })) })} onPointerDown={(event) => event.stopPropagation()} ariaLabel={`Type for ${value.name || `Output ${index + 1}`}`} className="node-select" />
        {!connectedInputIds.has(functionReturnInputPinId(value)) && (value.valueType === 'boolean'
          ? <FallbackCheckbox label={`Fallback · ${value.name || `Output ${index + 1}`}`} checked={Boolean(value.defaultValue)} onChange={(defaultValue) => updateReturnValue(index, { defaultValue })} />
          : value.valueType === 'object'
            ? <FallbackField label={`Fallback · ${value.name || `Output ${index + 1}`}`}><VariableJSONFallback type="object" value={value.defaultValue} onChange={(defaultValue) => updateReturnValue(index, { defaultValue })} /></FallbackField>
            : <FallbackField label={`Fallback · ${value.name || `Output ${index + 1}`}`}>{value.valueType === 'number'
              ? <NodeNumberInput step="any" value={value.defaultValue ?? 0} onChange={(event) => updateReturnValue(index, { defaultValue: numericNodeInputValue(event.target.value, { fallback: 0 }) })} onPointerDown={(event) => event.stopPropagation()} aria-label={`Fallback for ${value.name || 'output'}`} />
              : <input value={value.defaultValue ?? ''} onChange={(event) => updateReturnValue(index, { defaultValue: event.target.value })} onPointerDown={(event) => event.stopPropagation()} placeholder="Used when unconnected" aria-label={`Fallback for ${value.name || 'output'}`} />}</FallbackField>)}
      </section>)}
      <button type="button" className="node-config-action" onPointerDown={(event) => event.stopPropagation()} onClick={() => {
        let suffix = returnValues.length + 1;
        while (returnValues.some((value) => value.name.toLowerCase() === `output_${suffix}`)) suffix += 1;
        writeReturnValues([...returnValues, { returnId: `output_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, name: `Output_${suffix}`, valueType: 'string', defaultValue: '' }]);
      }} disabled={returnValues.length >= 50}><Plus size={12} /> Add output</button>
    </div>;
  }
  if (node.type === 'function_return_exec') {
    return <div className="node-config node-config-stack function-node-config">
      {!isConnected('func.success') && <FallbackCheckbox label="func.success" checked={node.data?.['func.success'] ?? true} onChange={(value) => update('func.success', value)} />}
      {!isConnected('func.error') && <FallbackField label="func.error"><input value={node.data?.['func.error'] ?? ''} onChange={(event) => update('func.error', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="Optional error message" aria-label="func.error fallback" /></FallbackField>}
    </div>;
  }
  if (node.type === 'function_call') {
    const target = callableGraphs.find((graph) => graph.id === node.data?.graphId);
    const parameters = getFunctionGraphArguments(target);
    const requiredCount = parameters.filter((item) => !item.optional).length;
    const optionalCount = parameters.length - requiredCount;
    const returnValues = getFunctionGraphReturnValues(target);
    const returnCount = (target?.nodes || []).filter((item) => item.type === 'function_return').length;
    const hasControlReturn = (target?.nodes || []).some((item) => item.type === 'function_return_exec');
    return <div className="node-config node-config-stack function-node-config">
      <AnimatedDropdown value={node.data?.graphId || ''} options={callableGraphs.map((graph) => ({ value: graph.id, label: graph.name || 'Untitled graph' }))} onChange={(value) => {
        const selectedGraph = callableGraphs.find((graph) => graph.id === value);
        update({ graphId: value }, undefined, `Call ${selectedGraph?.name || 'Graph'}`);
      }} onPointerDown={(event) => event.stopPropagation()} ariaLabel="Graph to call" placeholder={callableGraphs.length ? 'Select graph' : 'Save a graph first'} className="node-select" disabled={!callableGraphs.length} />
      {target && <span className="node-config-hint">{parameters.length ? `${requiredCount} required · ${optionalCount} optional input${parameters.length === 1 ? '' : 's'}` : 'No inputs'}</span>}
      {target && returnValues.length
        ? <span className="node-config-hint">Returns {returnValues.map((value) => value.name || 'Output').join(', ')}</span>
        : target && hasControlReturn
          ? <span className="node-config-hint">Returns func.success and func.error</span>
        : target && returnCount > 1
          ? <span className="node-config-warning" role="status"><AlertTriangle size={12} /> Keep one Return Value node</span>
          : target && <span className="node-config-warning" role="status"><AlertTriangle size={12} /> This graph has no Return Value</span>}
    </div>;
  }
  if (node.type === 'execute_graph') {
    const eventGraphs = callableGraphs.filter((graph) => graph.graphType !== 'function' && (graph.nodes || []).some((item) => item.type.startsWith('event_')));
    return <div className="node-config node-config-stack function-node-config">
      <AnimatedDropdown value={node.data?.graphId || ''} options={eventGraphs.map((graph) => ({ value: graph.id, label: graph.name || 'Untitled graph' }))} onChange={(value) => {
        const selectedGraph = eventGraphs.find((graph) => graph.id === value);
        update({ graphId: value }, undefined, `Run ${selectedGraph?.name || 'Graph'}`);
      }} onPointerDown={(event) => event.stopPropagation()} ariaLabel="Event graph to run" placeholder={eventGraphs.length ? 'Select event graph' : 'Create an event graph first'} className="node-select" disabled={!eventGraphs.length} />
      <span className="node-config-hint">Runs with the current Discord event. The target needs a matching trigger.</span>
    </div>;
  }
  if (node.type === 'data_string_split') {
    return <div className="node-config node-config-stack">
      {!isConnected('separator') && <FallbackField label="Separator"><input value={node.data?.separator ?? ','} onChange={(event) => update('separator', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="," aria-label="Split text separator" />
      </FallbackField>}
    </div>;
  }
  if (node.type === 'data_string_join') {
    return <div className="node-config node-config-stack">
      {!isConnected('separator') && <FallbackField label="Separator"><input value={node.data?.separator ?? ', '} onChange={(event) => update('separator', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder=", " aria-label="Join separator" /></FallbackField>}
    </div>;
  }
  if (node.type === 'data_object_get') {
    const objectProps = resolveInferredObjectProperties('object', incomingConnections, nodeById, nodeDefinitionsById, graphVariables);
    return <div className="node-config node-config-stack">
      {!isConnected('key') && <FallbackField label="Property"><PropertySuggestInput value={node.data?.key ?? ''} onChange={(value) => update('key', value)} suggestions={objectProps} placeholder="property_name or author.id" ariaLabel="Property key" /></FallbackField>}
    </div>;
  }
  if (node.type === 'data_object_set') {
    const objectProps = resolveInferredObjectProperties('object', incomingConnections, nodeById, nodeDefinitionsById, graphVariables);
    return <div className="node-config node-config-stack">
      {!isConnected('key') && <FallbackField label="Property"><PropertySuggestInput value={node.data?.key ?? ''} onChange={(value) => update('key', value)} suggestions={objectProps} placeholder="property_name" ariaLabel="Property key" /></FallbackField>}
      {!isConnected('value') && templateInput('value', 'Value', { placeholder: 'Value to assign' })}
    </div>;
  }
  if (node.type === 'data_text_replace') {
    return <div className="node-config node-config-stack">
      {templateInput('text', 'Source text', { multiline: true, placeholder: 'Original text' })}
      {!isConnected('search') && <FallbackField label="Find"><input value={node.data?.search ?? ''} onChange={(event) => update('search', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="Text to find" aria-label="Text to find" /></FallbackField>}
      {!isConnected('replacement') && templateInput('replacement', 'Replace with', { placeholder: 'Replacement text' })}
      {!isConnected('all') && <FallbackCheckbox label="Find all occurrences" checked={node.data?.all !== false} onChange={(checked) => update('all', checked)} />}
    </div>;
  }
  if (node.type === 'data_parse_json') {
    return <div className="node-config node-config-stack">
      {templateInput('json', 'JSON text', { multiline: true, placeholder: '{"key": "value"}' })}
    </div>;
  }
  if (['data_text_lowercase', 'data_text_uppercase', 'data_text_titlecase', 'data_text_trim'].includes(node.type)) {
    return <div className="node-config node-config-stack">
      {templateInput('text', 'Text', { placeholder: 'Enter text' })}
    </div>;
  }
  if (['data_array_get', 'data_array_set'].includes(node.type) && !isConnected('index')) {
    return <div className="node-config node-config-stack"><FallbackField label="Index"><NodeNumberInput min="0" step="1" value={node.data?.index ?? 0} onChange={(event) => update('index', numericNodeInputValue(event.target.value, { min: 0, integer: true }))} onPointerDown={(event) => event.stopPropagation()} placeholder="0" aria-label="Array item index" /></FallbackField><span className="node-config-hint">Zero-based index</span></div>;
  }
  if (node.type === 'data_regex') {
    const mode = ['test', 'match', 'replace'].includes(node.data?.mode) ? node.data.mode : 'test';
    const patternIssue = !isConnected('pattern') ? validateRegexConfiguration(node.data?.pattern, '') : '';
    const flagsIssue = !isConnected('flags') ? validateRegexConfiguration('', node.data?.flags) : '';
    const patternRisk = !patternIssue && !isConnected('pattern') ? regexRiskWarning(node.data?.pattern) : '';
    return <div className="node-config node-config-stack">
      <FallbackField label="Operation"><AnimatedDropdown value={mode} options={[{ value: 'test', label: 'Test for a match' }, { value: 'match', label: 'Extract a match' }, { value: 'replace', label: 'Replace matches' }]} onChange={(value) => update('mode', value)} onPointerDown={(event) => event.stopPropagation()} ariaLabel="Regex operation" className="node-select" /></FallbackField>
      {!isConnected('text') && <FallbackField label="Text"><textarea rows={2} maxLength={8192} value={node.data?.text ?? ''} onChange={(event) => update('text', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="Used when unconnected" aria-label="Regex input text" /></FallbackField>}
      {!isConnected('pattern') && <FallbackField label="Pattern"><input maxLength={4096} value={node.data?.pattern ?? ''} onChange={(event) => update('pattern', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="e.g. (?<=\\$)\\d+(?:\\.\\d{2})?" aria-label="Regular expression pattern" /></FallbackField>}
      {!isConnected('flags') && <FallbackField label="Flags"><input maxLength={48} value={node.data?.flags ?? ''} onChange={(event) => update('flags', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="d, g, i, m, s, u, v, y" aria-label="Regular expression flags" /></FallbackField>}
      {patternIssue && <span className="node-config-warning" role="status"><AlertTriangle size={12} /> {patternIssue}</span>}
      {!patternIssue && flagsIssue && <span className="node-config-warning" role="status"><AlertTriangle size={12} /> {flagsIssue}</span>}
      {!patternIssue && !flagsIssue && patternRisk && <span className="node-config-warning" role="status"><AlertTriangle size={12} /> {patternRisk}</span>}
      {mode === 'replace' && templateInput('replacement', 'Replacement', { multiline: true, maxLength: 2000, placeholder: 'Replacement text' })}
      <span className="node-config-hint">Native JavaScript regex syntax and flags. Patterns have a 4,096-character limit and run with a 1,000 ms time limit. Use Valid and Error to handle invalid or timed out patterns.</span>
    </div>;
  }
  if (node.type === 'data_check_value') {
    return <div className="node-config node-config-stack">
      {!isConnected('value') && <span className="node-config-hint">Leave Value unconnected to detect a missing value.</span>}
      {!isConnected('fallback') && <FallbackField label="Fallback"><input value={node.data?.fallback ?? ''} onChange={(event) => update('fallback', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="Used for missing, null, or empty text" aria-label="Value check fallback" /></FallbackField>}
      <span className="node-config-hint">State is missing, null, empty, or value. Zero and false count as values.</span>
    </div>;
  }
  if (node.type === 'data_get_value_by_path') {
    const pathProps = resolveInferredObjectProperties(['value', 'data'], incomingConnections, nodeById, nodeDefinitionsById, graphVariables);
    return <div className="node-config node-config-stack">
      {!isConnected('path') && <FallbackField label="Path"><PropertySuggestInput value={node.data?.path ?? ''} onChange={(value) => update('path', value)} suggestions={pathProps} placeholder="user.profile.name or items[0].id" ariaLabel="Value path" /></FallbackField>}
      {!isConnected('fallback') && <FallbackField label="Fallback"><input value={node.data?.fallback ?? ''} onChange={(event) => update('fallback', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="Used when the path is missing" aria-label="Path lookup fallback" /></FallbackField>}
    </div>;
  }
  if (node.type === 'data_find_array_item' || node.type === 'data_filter_array') {
    const comparisonOptions = [{ value: 'equals', label: 'Equals' }, { value: 'not_equals', label: 'Does not equal' }, { value: 'contains', label: 'Contains' }, { value: 'starts_with', label: 'Starts with' }, { value: 'ends_with', label: 'Ends with' }, { value: 'greater_than', label: 'Greater than' }, { value: 'greater_or_equal', label: 'At least' }, { value: 'less_than', label: 'Less than' }, { value: 'less_or_equal', label: 'At most' }, { value: 'exists', label: 'Path exists' }, { value: 'is_empty', label: 'Is empty' }];
    const arrayProps = resolveInferredObjectProperties(['array'], incomingConnections, nodeById, nodeDefinitionsById, graphVariables);
    return <div className="node-config node-config-stack">
      {!isConnected('path') && <FallbackField label="Property path (optional)"><PropertySuggestInput value={node.data?.path ?? ''} onChange={(value) => update('path', value)} suggestions={arrayProps} placeholder="id or user.name; blank checks each item" ariaLabel="Array item property path" /></FallbackField>}
      {node.type === 'data_filter_array' && !isConnected('operator') && <FallbackField label="Comparison"><AnimatedDropdown value={node.data?.operator || 'equals'} options={comparisonOptions} onChange={(value) => update('operator', value)} onPointerDown={(event) => event.stopPropagation()} ariaLabel="Array filter comparison" className="node-select" /></FallbackField>}
      {!isConnected('value') && !['exists', 'is_empty'].includes(node.data?.operator) && <FallbackField label="Match value">{comparisonInput('value', 'Array match value')}</FallbackField>}
    </div>;
  }
  if (node.type === 'data_format_number') {
    const style = ['decimal', 'percent', 'currency'].includes(node.data?.style) ? node.data.style : 'decimal';
    return <div className="node-config node-config-stack">
      {!isConnected('value') && <FallbackField label="Value"><NodeNumberInput allowEmpty step="any" value={node.data?.value ?? 0} onChange={(event) => update('value', numericNodeInputValue(event.target.value, { allowEmpty: true }))} onPointerDown={(event) => event.stopPropagation()} aria-label="Number to format" /></FallbackField>}
      {!isConnected('locale') && <FallbackField label="Locale"><input value={node.data?.locale ?? 'en-US'} onChange={(event) => update('locale', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="en-US" aria-label="Number format locale" /></FallbackField>}
      {!isConnected('style') && <FallbackField label="Style"><AnimatedDropdown value={style} options={[{ value: 'decimal', label: 'Number' }, { value: 'percent', label: 'Percent' }, { value: 'currency', label: 'Currency' }]} onChange={(value) => update('style', value)} onPointerDown={(event) => event.stopPropagation()} ariaLabel="Number format style" className="node-select" /></FallbackField>}
      {style === 'currency' && !isConnected('currency') && <FallbackField label="Currency code"><input maxLength={3} value={node.data?.currency ?? 'USD'} onChange={(event) => update('currency', event.target.value.toUpperCase())} onPointerDown={(event) => event.stopPropagation()} placeholder="USD" aria-label="Currency code" /></FallbackField>}
      <div className="node-config"><FallbackField label="Minimum decimals">{isConnected('minimum_fraction_digits') ? <span>Connected</span> : <NodeNumberInput min="0" max="20" step="1" value={node.data?.minimum_fraction_digits ?? 0} onChange={(event) => update('minimum_fraction_digits', numericNodeInputValue(event.target.value, { min: 0, max: 20, integer: true }))} onPointerDown={(event) => event.stopPropagation()} aria-label="Minimum fraction digits" />}</FallbackField><FallbackField label="Maximum decimals">{isConnected('maximum_fraction_digits') ? <span>Connected</span> : <NodeNumberInput min="0" max="20" step="1" value={node.data?.maximum_fraction_digits ?? 2} onChange={(event) => update('maximum_fraction_digits', numericNodeInputValue(event.target.value, { min: 0, max: 20, integer: true }))} onPointerDown={(event) => event.stopPropagation()} aria-label="Maximum fraction digits" />}</FallbackField></div>
    </div>;
  }
  if (node.type === 'math_random') return <div className="node-config node-config-stack">
    {!isConnected('min') && <FallbackField label="Minimum"><NodeNumberInput allowEmpty step="any" value={node.data?.min ?? 0} onChange={(event) => update('min', numericNodeInputValue(event.target.value, { allowEmpty: true }))} onPointerDown={(event) => event.stopPropagation()} aria-label="Random number minimum" />
    </FallbackField>}
    {!isConnected('max') && <FallbackField label="Maximum"><NodeNumberInput allowEmpty step="any" value={node.data?.max ?? 1} onChange={(event) => update('max', numericNodeInputValue(event.target.value, { allowEmpty: true }))} onPointerDown={(event) => event.stopPropagation()} aria-label="Random number maximum" /></FallbackField>}
  </div>;
  if (node.type === 'value_text') {
    return <div className="node-config node-config-stack">{textEditor('value', 'Text value', 2000, 'Hello World')}</div>;
  }
  if (node.type === 'event_cron') {
    return (
      <div className="node-config node-config-stack">
        <label className="node-config-fallback">
          <span>Cron Schedule</span>
          <PropertySuggestInput
            value={node.data?.cronExpression ?? '*/5 * * * *'}
            onChange={(val) => update('cronExpression', val)}
            placeholder="*/5 * * * * or type 'every 5 minutes'"
            ariaLabel="Cron schedule"
            suggestions={CRON_SUGGESTIONS}
            onResolveDynamic={resolveDynamicCron}
          />
          <span className="node-config-hint">Select a preset or type natural schedules like "every 5 minutes", "every hour", "daily".</span>
        </label>
        <FallbackField label="Time Zone">
          <input
            value={node.data?.timeZone ?? 'UTC'}
            onChange={(event) => update('timeZone', event.target.value)}
            onPointerDown={(event) => event.stopPropagation()}
            placeholder="UTC or Asia/Tokyo"
            aria-label="Cron time zone"
          />
        </FallbackField>
      </div>
    );
  }
  if (node.type === "data_format_time") {
    const tz = node.data?.timezone ?? getInputDefault(node.type, "timezone");
    const style = node.data?.style ?? getInputDefault(node.type, "style");
    const isDuration = Boolean(node.data?.duration ?? getInputDefault(node.type, "duration"));
    let isTzValid = !!tz;
    if (isTzValid) try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); } catch { isTzValid = false; }
    return (
      <div className="node-config node-config-stack">
        {(!isConnected('timezone') && !isDuration) && (
          <FallbackField label="Time Zone"><input value={tz} onChange={(event) => update('timezone', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="Used when unconnected" aria-label="Time Zone" className={`variable-name ${!isTzValid ? 'is-invalid' : ''}`} /></FallbackField>
        )}
        {!isConnected('style') && (
          <label className="node-config-fallback">
            <span>Date Format</span>
            <PropertySuggestInput
              value={style}
              onChange={(val) => update('style', val)}
              placeholder="e.g. MMMM Do, YYYY or type 'ordinal'"
              ariaLabel="Date Format"
              suggestions={isDuration ? DURATION_FORMAT_SUGGESTIONS : DATE_FORMAT_SUGGESTIONS}
              onResolveDynamic={resolveDynamicDateFormat}
            />
            <span className="node-config-hint">Choose a format or type keywords like "ordinal", "full date", "12 hour", "unix". Supports Day.js and AdvancedFormat tokens.</span>
          </label>
        )}
        {!isConnected('duration') && (
          <FallbackCheckbox label="Format as duration" checked={isDuration} onChange={(value) => update('duration', value)} />
        )}
      </div>
    );
  }
  if (node.type === "math_eval") {
    return <div className="node-config node-config-stack">
      {!isConnected("expression") && (
        <>
          <FallbackField label="Expression"><PropertySuggestInput value={node.data?.expression ?? getInputDefault(node.type, "expression")} onChange={(value) => update('expression', value)} suggestions={MATH_EXPRESSION_SUGGESTIONS} placeholder="Try sqrt(9) or 2 * pi" ariaLabel="Math expression" /></FallbackField>
          <span className="node-config-hint">Supports arithmetic, parentheses, constants, and functions such as sqrt, min, and max.</span>
        </>
      )}
    </div>
  }
  if (node.type === 'value_number') {
    return <div className="node-config node-config-stack"><FallbackField label="Value"><NodeNumberInput value={node.data?.value ?? 0} onChange={(event) => update('value', numericNodeInputValue(event.target.value))} onPointerDown={(event) => event.stopPropagation()} aria-label="Number value" /></FallbackField></div>;
  }
  if (node.type === 'value_boolean') {
    return <div className="node-config node-config-inline"><div className="node-checkbox-label"><AnimatedCheckbox checked={node.data?.value ?? true} onChange={(checked) => update('value', checked)} onPointerDown={(event) => event.stopPropagation()} label="Boolean value" /> <span>True</span></div></div>;
  }
  if (node.type === 'variable_create') {
    const type = ['string', 'number', 'boolean', 'array', 'object'].includes(node.data?.valueType) ? node.data.valueType : 'string';
    const variableTypes = [{ value: 'string', label: 'Text' }, { value: 'number', label: 'Number' }, { value: 'boolean', label: 'Boolean' }, { value: 'array', label: 'Array' }, { value: 'object', label: 'Object' }];
    const inferredType = nodeDef?.inputs?.find((pin) => pin.id === 'value')?.colorType || type;
    const setFallbackType = (nextType) => update({ valueType: nextType, value: defaultValueForType(nextType) });
    return <div className="node-config node-config-stack">
      <FallbackField label="Variable name">{textEditor('name', 'Variable name', 64, 'e.g. user_{{userId}}')}</FallbackField>
      <span className="node-config-hint">Supports {'{{variable}}'} slots. A connected Name socket overrides this text.</span>
      <FallbackField label="Scope"><AnimatedDropdown value={node.data?.scope === 'project' ? 'project' : 'graph'} options={[{ value: 'graph', label: 'Graph variable' }, { value: 'project', label: 'Project variable' }]} onChange={(value) => update('scope', value)} onPointerDown={(event) => event.stopPropagation()} ariaLabel="Variable scope" className="node-select" /></FallbackField>
      {isConnected('value')
        ? <span className="node-config-hint">Value type comes from the connected socket: {inferredType}.</span>
        : <>
          <FallbackField label="Variable type"><AnimatedDropdown value={type} options={variableTypes} onChange={setFallbackType} onPointerDown={(event) => event.stopPropagation()} ariaLabel="Created variable type" className="node-select" /></FallbackField>
          {type === 'boolean'
            ? <FallbackCheckbox label="Fallback value" checked={node.data?.value ?? false} onChange={(value) => update('value', value)} />
            : ['array', 'object'].includes(type)
              ? <FallbackField label={`Fallback ${type === 'array' ? 'array' : 'JSON object'}`}><VariableJSONFallback key={type} type={type} value={node.data?.value} onChange={(value) => update('value', value)} /></FallbackField>
              : <FallbackField label="Fallback value" keepVisible={type === 'number' && Object.hasOwn(node.data || {}, 'value')}>{type === 'number'
                ? <NodeNumberInput value={node.data?.value ?? 0} onChange={(event) => update('value', numericNodeInputValue(event.target.value))} onPointerDown={(event) => event.stopPropagation()} aria-label="Variable fallback number" />
                : <input value={node.data?.value ?? ''} onChange={(event) => update('value', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="Used when unconnected" aria-label="Variable fallback text" />}</FallbackField>}
        </>}
      {node.data?.scope !== 'project' && <FallbackCheckbox label="Persist between runs" checked={node.data?.persist !== false} onChange={(persist) => update('persist', persist)} />}
      <span className="node-config-hint">{node.data?.scope === 'project' ? 'Project variables always persist and are shared by every graph.' : 'Runs when the graph executes. A variable that already uses this name is left untouched.'}</span>
    </div>;
  }
  if (node.type === 'variable_get' || node.type === 'variable_set') {
    const currentScope = node.data?.scope || 'graph';
    const variableWired = isConnected('variable');
    const selectableVariables = node.type === 'variable_set' ? graphVariables.filter((variable) => variable.readOnly !== true) : graphVariables;
    const variableOptions = selectableVariables.map((variable) => ({ value: `${variable.scope || 'graph'}:${variable.id}`, label: `${variable.scope === 'project' ? 'Project' : 'Graph'} · ${variable.name} · ${variable.type}` }));
    const selectedScope = selectedVariable?.scope || currentScope;
    const valuePin = nodeDef.inputs.find((pin) => pin.id === 'value');
    const valueType = ['string', 'number', 'boolean', 'array', 'object'].includes(valuePin?.colorType)
      ? valuePin.colorType
      : ['string', 'number', 'boolean', 'array', 'object'].includes(valuePin?.type) ? valuePin.type : 'string';
    const resolvedValueName = valuePin?.label && valuePin.label !== 'Value' ? valuePin.label : nodeDef.outputs.find((pin) => pin.id === 'value')?.label;
    const valueConfigured = Object.hasOwn(node.data || {}, 'value');
    const valueFallback = valueConfigured ? node.data.value : selectedVariable?.initialValue ?? defaultValueForType(valueType);
    return <div className="node-config node-config-stack">
      {variableWired
        ? <span className="node-config-hint">Variable comes from the connected socket{resolvedValueName && resolvedValueName !== 'Value' ? ` · ${resolvedValueName}` : ''} · {valueType}</span>
        : selectableVariables.length ? <AnimatedDropdown value={`${selectedScope}:${node.data?.variableId || ''}`} onChange={(value) => { const separator = value.indexOf(':'); update({ scope: value.slice(0, separator), variableId: value.slice(separator + 1) }); }} onPointerDown={(event) => event.stopPropagation()} ariaLabel="Project or graph variable" placeholder="Select variable" options={variableOptions} className="node-select" /> : node.type === 'variable_set' && graphVariables.length ? <span className="node-config-hint">No writable variables are available.</span> : <button className="node-config-action" onClick={(event) => { event.stopPropagation(); onOpenVariables?.(); }}><Plus size={12} /> Create variable</button>}
      {!variableWired && selectedVariable && <span className="node-config-hint">{selectedVariable.name} · {selectedVariable.type}</span>}
      {node.type === 'variable_set' && !isConnected('value') && (valueType === 'boolean'
        ? <FallbackCheckbox label={`Value · ${valueType}`} checked={Boolean(valueFallback)} onChange={(value) => update('value', value)} />
        : <FallbackField label={`Value · ${valueType}`}>
          {['array', 'object'].includes(valueType)
            ? <VariableJSONFallback key={valueType} type={valueType} value={valueFallback} onChange={(value) => update('value', value)} />
            : valueType === 'number'
              ? <NodeNumberInput value={valueFallback} onChange={(event) => update('value', numericNodeInputValue(event.target.value))} onPointerDown={(event) => event.stopPropagation()} aria-label="Variable value" />
              : <input value={String(valueFallback ?? '')} onChange={(event) => update('value', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="Used when unconnected" aria-label="Variable value" />}
        </FallbackField>)}
    </div>;
  }
  if (node.type === 'format_text') {
    const value = String(node.data?.template ?? '');
    const openTextEditor = (draftValue = value) => onOpenTextStudio?.(node, 'template', 'Text template', String(draftValue ?? ''));
    const valuePaths = templatePaths;
    const templateSuggestions = nodeDef.inputs.filter((pin) => /^arg_\d+$/.test(pin.id)).map((pin) => ({ name: pin.id.replace(/^arg_/, 'arg'), label: pin.label }));
    return <div className="node-config node-config-stack">{value.length > LONG_TEXT_THRESHOLD ? <DiscordLongTextField value={value} onOpenEditor={openTextEditor} label="Text template" /> : <DraftedTextField showCharacterCount longTextEditor={{ label: 'Text template' }} field={<DiscordTextField onOpenTextEditor={openTextEditor} as="textarea" rows={1} wrap="soft" data-fallback-multiline="true" value={value} appEmojis={appEmojis} graphVariables={graphVariables} discordAutocomplete templateAutocomplete templateValuePaths={valuePaths} templateSuggestions={templateSuggestions} templateFunctions={templateFunctions} onChange={(event) => update('template', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="Type text with {{name}}" aria-label="Text template" />} />}<TemplateVariableHints value={node.data?.template} graphVariables={graphVariables} inputSlots={nodeDef.inputs.filter((pin) => pin.id.startsWith('slot_'))} connectedInputIds={connectedInputIds} templatePreviewValues={templatePreviewValues} /></div>;
  }
  if (node.type === 'data_permission_overwrites') {
    return <div className="node-config node-config-stack">
      <button type="button" className="node-config-action node-config-studio-action" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.preventDefault(); event.stopPropagation(); onOpenPermissionStudio?.(node); }}><Plus size={12} /> Edit channel permissions</button>
    </div>;
  }
  if (node.type === 'build_embed') {
    const templateValuePaths = templatePaths;
    const templateSuggestions = nodeDef.inputs.filter((pin) => /^arg_\d+$/.test(pin.id)).map((pin) => ({ name: pin.id.replace(/^arg_/, 'arg'), label: pin.label }));
    return <EmbedNodeBuilder data={node.data || {}} connectedInputIds={connectedInputIds} appEmojis={appEmojis} mediaAssets={mediaAssets} onSelectMediaAsset={(asset) => { const attachments = [...(node.data?.attachments || []).filter((file) => file.id !== asset.id && String(file.filename || '').toLowerCase() !== asset.filename.toLowerCase()), { ...asset, description: '' }]; update('attachments', attachments); }} graphVariables={graphVariables} templateValuePaths={templateValuePaths} templateSuggestions={templateSuggestions} templateFunctions={templateFunctions} templatePreviewValues={templatePreviewValues} onChange={(blocks) => update('blocks', blocks)} onOpenStudio={() => onOpenEmbedStudio?.(node)} onOpenTextStudio={(label, value, maxLength, applyValue, parentBlockContext) => onOpenTextStudio?.(node, null, label, value, maxLength, applyValue, '', parentBlockContext)} />;
  }
  if (node.type === 'build_components') {
    return <div className="node-config node-config-stack"><span className="node-config-hint">Build a Discord Components V2 message with text, sections, galleries, files, separators, containers, and interactive controls.</span><button type="button" className="node-config-action node-config-studio-action" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.preventDefault(); event.stopPropagation(); onOpenEmbedStudio?.(node); }}><Plus size={12} /> Open Component Studio{node.data?.componentsV2?.length ? ` · ${node.data.componentsV2.length} blocks` : ''}</button></div>;
  }
  if (node.type === 'build_modal') return <div className="node-config node-config-stack"><button type="button" className="node-config-action node-config-studio-action" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.preventDefault(); event.stopPropagation(); onOpenModalStudio?.(node); }}><Plus size={12} /> Edit popup modal{node.data?.modal?.components?.length ? ` · ${node.data.modal.components.length} fields` : ''}</button></div>;
  if (node.type === 'action_send_message') {
    const componentsConnected = isConnected('components');
    return <div className="node-config node-config-stack">
      {!isConnected('channel_id') && <FallbackField label="Channel ID"><input value={node.data?.channel_id ?? ''} onChange={(event) => update('channel_id', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="Used when unconnected" aria-label="Channel ID" /></FallbackField>}
      {!isConnected('thread_id') && <FallbackField label="Thread ID (Optional)"><input value={node.data?.thread_id ?? ''} onChange={(event) => update('thread_id', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="Overrides Channel ID when set" aria-label="Thread ID" /></FallbackField>}
      {(node.data?.componentsV2Enabled || componentsV2SourceConnected) && <span className="node-config-hint">Components V2 is enabled. Message content and embeds are disabled.</span>}
      {!(node.data?.componentsV2Enabled || componentsV2SourceConnected) && !isConnected('content') && <label className="node-config-fallback"><span>Message content</span>{textEditor('content', 'Message content', 2000, 'Used when unconnected')}</label>}
      {!isConnected('mention_replied_user') && <FallbackCheckbox label="Mention Replied User" checked={node.data?.mention_replied_user ?? (isConnected('reply_to_message_id') || Boolean(node.data?.reply_to_message_id))} onChange={(value) => update('mention_replied_user', value)} />}
      {!isConnected('files') && <AttachmentPicker files={node.data?.files || []} authToken={authToken} mediaAssets={mediaAssets} onUploadMedia={onUploadMedia} onLoadMediaContent={onLoadMediaContent} onChange={(files) => update('files', files)} />}
      <button type="button" className={`node-config-action ${componentsConnected ? 'is-disabled' : ''}`} disabled={componentsConnected} title={componentsConnected ? 'Components input is connected. Edit the source node on the canvas instead.' : undefined} onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { if (componentsConnected) return; event.stopPropagation(); onOpenEmbedStudio?.(node); }}><Plus size={12} /> {componentsConnected ? 'Components wired (edit source node)' : `Edit message components${node.data?.components?.length ? ` · ${node.data.components.length} rows` : ''}`}</button>
    </div>;
  }
  if (node.type === 'action_edit_message') {
    const componentsConnected = isConnected('components');
    return <div className="node-config node-config-stack">
      {!isConnected('channel_id') && <FallbackField label="Channel ID"><input value={node.data?.channel_id ?? ''} onChange={(event) => update('channel_id', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="Used when unconnected" aria-label="Channel ID" /></FallbackField>}
      {!isConnected('message_id') && <FallbackField label="Message ID"><input value={node.data?.message_id ?? ''} onChange={(event) => update('message_id', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="Used when unconnected" aria-label="Message ID" /></FallbackField>}
      {(node.data?.componentsV2Enabled || componentsV2SourceConnected) && <span className="node-config-hint">Components V2 is enabled. Message content and embeds are disabled.</span>}
      {!(node.data?.componentsV2Enabled || componentsV2SourceConnected) && !isConnected('content') && <label className="node-config-fallback"><span>New content (Optional)</span>{textEditor('content', 'New content', 2000, 'Leave empty to keep existing')}</label>}
      {!isConnected('files') && <AttachmentPicker files={node.data?.files || []} authToken={authToken} mediaAssets={mediaAssets} onUploadMedia={onUploadMedia} onLoadMediaContent={onLoadMediaContent} onChange={(files) => update('files', files)} />}
      <button type="button" className={`node-config-action ${componentsConnected ? 'is-disabled' : ''}`} disabled={componentsConnected} title={componentsConnected ? 'Components input is connected. Edit the source node on the canvas instead.' : undefined} onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { if (componentsConnected) return; event.stopPropagation(); onOpenEmbedStudio?.(node); }}><Plus size={12} /> {componentsConnected ? 'Components wired (edit source node)' : `Edit message components${node.data?.components?.length ? ` · ${node.data.components.length} rows` : ''}`}</button>
    </div>;
  }
  if (node.type === 'modify_embed') {
    return <div className="node-config node-config-stack">
      {!isConnected('title') && <FallbackField label="Title"><input value={node.data?.title ?? ''} maxLength={256} onChange={(event) => update('title', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="New title (Optional)" aria-label="Title" /></FallbackField>}
      {!isConnected('description') && <label className="node-config-fallback"><span>Description</span>{textEditor('description', 'Description', 4096, 'New description (Optional)')}</label>}
      {!isConnected('color') && <label className="node-config-fallback"><span>Color (#hex)</span><input value={node.data?.color ?? ''} onChange={(event) => update('color', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="#5865F2" aria-label="Color" /></label>}
    </div>;
  }
  if (node.type === 'modify_components') {
    return <div className="node-config node-config-stack">
      {!isConnected('custom_id') && <FallbackField label="Target Custom ID"><input value={node.data?.custom_id ?? 'all'} maxLength={100} onChange={(event) => update('custom_id', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="all or custom_id" aria-label="Target Custom ID" /></FallbackField>}
      {!isConnected('disabled') && <div className="function-input-option"><span>Disabled</span><AnimatedCheckbox checked={node.data?.disabled ?? true} label="Disabled" onChange={(val) => update('disabled', val)} onPointerDown={(event) => event.stopPropagation()} /></div>}
      {!isConnected('label') && <FallbackField label="New Button Label"><input value={node.data?.label ?? ''} maxLength={80} onChange={(event) => update('label', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="Leave empty to keep existing" aria-label="New Button Label" /></FallbackField>}
      {!isConnected('style') && <FallbackField label="New Button Style"><AnimatedDropdown value={node.data?.style ?? ''} options={MODIFY_COMPONENT_STYLE_OPTIONS} onChange={(val) => update('style', val)} onPointerDown={(event) => event.stopPropagation()} ariaLabel="New Button Style" className="node-select" /></FallbackField>}
      {!isConnected('placeholder') && <FallbackField label="New Select Placeholder"><input value={node.data?.placeholder ?? ''} maxLength={150} onChange={(event) => update('placeholder', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="Leave empty to keep existing" aria-label="New Select Placeholder" /></FallbackField>}
    </div>;
  }
  if (node.type === 'modify_components_v2') {
    const property = node.data?.property || 'spoiler';
    const booleanProperty = ['spoiler', 'divider', 'accessory.disabled'].includes(property);
    return <div className="node-config node-config-stack">
      {!isConnected('target_id') && <FallbackField label="Block ID"><input value={node.data?.target_id ?? 'all'} maxLength={100} onChange={(event) => update('target_id', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="all or a Component Studio block ID" aria-label="Components V2 block ID" /></FallbackField>}
      {!isConnected('property') && <FallbackField label="Property"><AnimatedDropdown value={property} options={componentsV2PropertyOptions} onChange={(value) => update('property', value)} onPointerDown={(event) => event.stopPropagation()} ariaLabel="Components V2 property" className="node-select" /></FallbackField>}
      {!isConnected('item_index') && property === 'spoiler' && <label className="node-config-fallback"><span>Media item index</span><input type="number" min={-1} max={9} value={node.data?.item_index ?? -1} onChange={(event) => update('item_index', Number(event.target.value))} onPointerDown={(event) => event.stopPropagation()} aria-label="Media item index" /></label>}
      {!isConnected('value') && (booleanProperty
        ? <div className="function-input-option"><span>Value</span><AnimatedCheckbox checked={Boolean(node.data?.value)} label="Enabled" onChange={(value) => update('value', value)} onPointerDown={(event) => event.stopPropagation()} /></div>
        : <FallbackField label="Value"><input value={node.data?.value ?? ''} maxLength={4096} onChange={(event) => update('value', event.target.value)} onPointerDown={(event) => event.stopPropagation()} aria-label="Modified component value" /></FallbackField>)}
      <span className="node-config-hint">Connect Component Builder → Modify Components V2 → Edit Message or Edit Interaction Reply. Find block IDs in Component Studio.</span>
    </div>;
  }
  if (node.type === 'action_reply_interaction') {
    const componentsConnected = isConnected('components');
    return <div className="node-config node-config-stack">
      {!isConnected('interaction_token') && !node.data?.interaction_token && (
        <span className="node-config-warning" role="status"><AlertTriangle size={12} /> Connect an interaction token to reply</span>
      )}
      {!isConnected('ephemeral') && (
        <FallbackCheckbox
          label="Ephemeral (Hidden)"
          checked={Boolean(node.data?.ephemeral)}
          onChange={(value) => update('ephemeral', value)}
        />
      )}
      <span className="node-config-hint">Once acknowledged, response visibility is locked and cannot be changed later.</span>
      {(node.data?.componentsV2Enabled || componentsV2SourceConnected) && <span className="node-config-hint">Components V2 is enabled. Message content and embeds are disabled.</span>}
      {!(node.data?.componentsV2Enabled || componentsV2SourceConnected) && !isConnected('content') && <label className="node-config-fallback"><span>Reply content</span>{textEditor('content', 'Reply content', 2000, 'Used when unconnected')}</label>}
      {!isConnected('files') && <AttachmentPicker files={node.data?.files || []} authToken={authToken} mediaAssets={mediaAssets} onUploadMedia={onUploadMedia} onLoadMediaContent={onLoadMediaContent} onChange={(files) => update('files', files)} />}
      <button type="button" className={`node-config-action ${componentsConnected ? 'is-disabled' : ''}`} disabled={componentsConnected} title={componentsConnected ? 'Components input is connected. Edit the source node on the canvas instead.' : undefined} onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { if (componentsConnected) return; event.stopPropagation(); onOpenEmbedStudio?.(node); }}><Plus size={12} /> {componentsConnected ? 'Components wired (edit source node)' : `Edit message components${node.data?.components?.length ? ` · ${node.data.components.length} rows` : ''}`}</button>
    </div>;
  }
  if (node.type === 'action_edit_interaction_reply') {
    const componentsConnected = isConnected('components');
    return <div className="node-config node-config-stack">
      {!isConnected('interaction_token') && !node.data?.interaction_token && (
        <span className="node-config-warning" role="status"><AlertTriangle size={12} /> Connect an interaction token to edit</span>
      )}
      {(node.data?.componentsV2Enabled || componentsV2SourceConnected) && <span className="node-config-hint">Components V2 is enabled. Message content and embeds are disabled.</span>}
      {!(node.data?.componentsV2Enabled || componentsV2SourceConnected) && !isConnected('content') && <label className="node-config-fallback"><span>New content (Optional)</span>{textEditor('content', 'New content', 2000, 'Leave empty to keep existing')}</label>}
      {!isConnected('files') && <AttachmentPicker files={node.data?.files || []} authToken={authToken} mediaAssets={mediaAssets} onUploadMedia={onUploadMedia} onLoadMediaContent={onLoadMediaContent} onChange={(files) => update('files', files)} />}
      <button type="button" className={`node-config-action ${componentsConnected ? 'is-disabled' : ''}`} disabled={componentsConnected} title={componentsConnected ? 'Components input is connected. Edit the source node on the canvas instead.' : undefined} onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { if (componentsConnected) return; event.stopPropagation(); onOpenEmbedStudio?.(node); }}><Plus size={12} /> {componentsConnected ? 'Components wired (edit source node)' : `Edit message components${node.data?.components?.length ? ` · ${node.data.components.length} rows` : ''}`}</button>
    </div>;
  }
  if (['action_defer_reply', 'action_defer_update'].includes(node.type)) {
    const missingToken = !isConnected('interaction_token') && !node.data?.interaction_token;
    const missingInteractionId = !isConnected('interaction_id') && !node.data?.interaction_id;
    return <div className="node-config node-config-stack">
      {missingToken && <span className="node-config-warning" role="status"><AlertTriangle size={12} /> Connect an interaction token to acknowledge</span>}
      {missingInteractionId && <span className="node-config-warning" role="status"><AlertTriangle size={12} /> Connect an Interaction ID</span>}
      {node.type === 'action_defer_reply' && !isConnected('ephemeral') && (
        <FallbackCheckbox
          label="Ephemeral (Hidden)"
          checked={Boolean(node.data?.ephemeral)}
          onChange={(value) => update('ephemeral', value)}
        />
      )}
      {node.type === 'action_defer_reply' && (
        <span className="node-config-hint">Once deferred, response visibility is locked and cannot be changed later.</span>
      )}
    </div>;
  }
  if (node.type === 'action_await_interaction') {
    return <div className="node-config node-config-stack">
      {!isConnected('custom_id') && <FallbackField label="Custom ID filter (Optional)"><input value={node.data?.custom_id ?? ''} onChange={(event) => update('custom_id', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="Leave blank for any interaction" aria-label="Custom ID filter" /></FallbackField>}
      {!isConnected('timeout_seconds') && <FallbackField label="Timeout (seconds)"><NodeNumberInput min={1} max={900} value={node.data?.timeout_seconds ?? 60} onChange={(event) => update('timeout_seconds', numericNodeInputValue(event.target.value, { min: 1, max: 900, integer: true, fallback: 60 }))} onPointerDown={(event) => event.stopPropagation()} aria-label="Timeout in seconds" /></FallbackField>}
      {!isConnected('user_id') && <FallbackField label="User ID filter (Optional)"><input value={node.data?.user_id ?? ''} onChange={(event) => update('user_id', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="Filter by user ID" aria-label="User ID filter" /></FallbackField>}
      {!isConnected('channel_id') && <FallbackField label="Channel ID filter (Optional)"><input value={node.data?.channel_id ?? ''} onChange={(event) => update('channel_id', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="Filter by channel ID" aria-label="Channel ID filter" /></FallbackField>}
      {!isConnected('message_id') && <FallbackField label="Message ID filter (Optional)"><input value={node.data?.message_id ?? ''} onChange={(event) => update('message_id', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="Filter by message ID" aria-label="Message ID filter" /></FallbackField>}
      <span className="node-config-hint">Waits for a matching button click or select menu. Continues on Success, Filter Failed, or Timeout.</span>
    </div>;
  }
  if (['action_console_log', 'action_console_warn', 'action_console_error'].includes(node.type)) {
    return <div className="node-config node-config-stack">
      {templateInput('message', 'Message', { multiline: true, placeholder: 'Message to log' })}
    </div>;
  }
  if (['action_fetch_user', 'action_fetch_guild', 'action_fetch_member', 'action_fetch_message', 'action_fetch_channel_messages'].includes(node.type)) {
    const isUser = node.type === 'action_fetch_user';
    const isGuild = node.type === 'action_fetch_guild';
    const isMember = node.type === 'action_fetch_member';
    const isMessage = node.type === 'action_fetch_message';
    const isMessages = node.type === 'action_fetch_channel_messages';
    return <div className="node-config node-config-stack">
      {isUser && !isConnected('user_id') && <FallbackField label="User ID"><input value={node.data?.user_id ?? ''} onChange={(event) => update('user_id', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="User ID" aria-label="User ID" /></FallbackField>}
      {isGuild && !isConnected('guild_id') && <FallbackField label="Server ID"><input value={node.data?.guild_id ?? ''} onChange={(event) => update('guild_id', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="Server ID" aria-label="Server ID" /></FallbackField>}
      {isMember && <>
        {!isConnected('guild_id') && <FallbackField label="Server ID"><input value={node.data?.guild_id ?? ''} onChange={(event) => update('guild_id', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="Server ID" aria-label="Server ID" /></FallbackField>}
        {!isConnected('user_id') && <FallbackField label="User ID"><input value={node.data?.user_id ?? ''} onChange={(event) => update('user_id', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="User ID" aria-label="User ID" /></FallbackField>}
      </>}
      {isMessage && <>
        {!isConnected('channel_id') && <FallbackField label="Channel ID"><input value={node.data?.channel_id ?? ''} onChange={(event) => update('channel_id', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="Channel ID" aria-label="Channel ID" /></FallbackField>}
        {!isConnected('message_id') && <FallbackField label="Message ID"><input value={node.data?.message_id ?? ''} onChange={(event) => update('message_id', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="Message ID" aria-label="Message ID" /></FallbackField>}
      </>}
      {isMessages && <>
        {!isConnected('channel_id') && <FallbackField label="Channel ID"><input value={node.data?.channel_id ?? ''} onChange={(event) => update('channel_id', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="Channel ID" aria-label="Channel ID" /></FallbackField>}
        {!isConnected('limit') && <FallbackField label="Message limit (1–100)"><NodeNumberInput min={1} max={100} value={node.data?.limit ?? 50} onChange={(event) => update('limit', numericNodeInputValue(event.target.value, { min: 1, max: 100, integer: true, fallback: 50 }))} onPointerDown={(event) => event.stopPropagation()} aria-label="Message limit" /></FallbackField>}
      </>}
    </div>;
  }
  if (['action_fetch_channel', 'action_fetch_role'].includes(node.type)) {
    const roleInfo = node.type === 'action_fetch_role';
    const idPin = roleInfo ? 'role_id' : 'channel_id';
    return <div className="node-config node-config-stack">
      {roleInfo && !isConnected('guild_id') && <FallbackField label="Server ID"><input value={node.data?.guild_id ?? ''} onChange={(event) => update('guild_id', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="Used when unconnected" aria-label="Server ID" /></FallbackField>}
      {!isConnected(idPin) && <FallbackField label={roleInfo ? 'Role ID' : 'Channel ID'}><input value={node.data?.[idPin] ?? ''} onChange={(event) => update(idPin, event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="Used when unconnected" aria-label={roleInfo ? 'Role ID' : 'Channel ID'} /></FallbackField>}
      <span className="node-config-hint">{roleInfo ? 'Returns the role object, color, position, and permissions.' : 'Returns the channel object, position, and permission overwrites.'}</span>
    </div>;
  }
  if (['action_get_guild_member_permissions', 'action_get_guild_role_permissions', 'action_get_channel_member_permissions', 'action_get_channel_role_permissions'].includes(node.type)) {
    const channelScope = node.type.startsWith('action_get_channel_');
    const memberTarget = node.type.endsWith('_member_permissions');
    const scopeId = channelScope ? 'channel_id' : 'guild_id';
    const scopeLabel = channelScope ? 'Channel ID' : 'Server ID';
    const targetId = memberTarget ? 'user_id' : 'role_id';
    const targetLabel = memberTarget ? 'User ID' : 'Role ID';
    return <div className="node-config node-config-stack">
      {!isConnected(scopeId) && <FallbackField label={scopeLabel}><input value={node.data?.[scopeId] ?? ''} onChange={(event) => update(scopeId, event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="Used when unconnected" aria-label={scopeLabel} /></FallbackField>}
      {!isConnected(targetId) && <FallbackField label={targetLabel}><input value={node.data?.[targetId] ?? ''} onChange={(event) => update(targetId, event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="Used when unconnected" aria-label={targetLabel} /></FallbackField>}
      {channelScope && !isConnected('implicit') && <FallbackCheckbox label="Apply Implicit Masking" checked={node.data?.implicit ?? nodeDef.defaultData?.implicit ?? true} onChange={(value) => update('implicit', value)} />}
      <span className="node-config-hint">Connect Permissions Bitfield to Check Permission to test a named permission.</span>
    </div>;
  }
  if (node.type.startsWith('action_') && ['action_create_channel', 'action_create_thread', 'action_start_thread_from_message', 'action_edit_channel', 'action_delete_channel', 'action_delete_message', 'action_bulk_delete_messages', 'action_upload_guild_emoji', 'action_upload_application_emoji', 'action_upload_guild_sticker', 'action_create_role', 'action_member_role', 'action_moderate_member', 'action_voice_channel_status', 'action_voice_state'].includes(node.type)) {
    const textField = (id, label, placeholder = 'Used when unconnected') => isConnected(id) ? null : <FallbackField key={id} label={label}><input value={node.data?.[id] ?? ''} onChange={(event) => update(id, event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder={placeholder} aria-label={label} /></FallbackField>;
    const reason = textField('reason', 'Audit Log Reason');
    return <div className="node-config node-config-stack">
      {node.type === 'action_create_channel' && (() => {
        const channelType = resolveChannelTypeValue(node.data?.channel_type ?? 0, 0);
        const channelTypeOptions = [
          { value: '0', label: 'Text' },
          { value: '2', label: 'Voice' },
          { value: '4', label: 'Category' },
          { value: '5', label: 'Announcement' },
          { value: '13', label: 'Stage' },
          { value: '15', label: 'Forum' },
          { value: '16', label: 'Media' }
        ];
        return <>
          {textField('guild_id', 'Server ID')}{textField('name', 'Channel name')}
          {!isConnected('channel_type') && <FallbackField label="Channel type"><AnimatedDropdown value={String(channelType)} options={channelTypeOptions} onChange={(value) => update('channel_type', Number(value))} onPointerDown={(event) => event.stopPropagation()} ariaLabel="Channel type" className="node-select" /></FallbackField>}
          {textField('category_id', 'Category ID')}
          {!isConnected('position') && <FallbackField label="Position in category"><NodeNumberInput min="0" max="5000" step="1" value={node.data?.position ?? 0} onChange={(event) => update('position', numericNodeInputValue(event.target.value, { min: 0, max: 5000, integer: true }))} onPointerDown={(event) => event.stopPropagation()} /><small className="node-config-hint">Lower numbers appear first within the selected category.</small></FallbackField>}
          {!isConnected('permission_overwrites') && <button type="button" className="node-config-action node-config-studio-action" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); onOpenPermissionStudio?.({ ...node, type: 'data_permission_overwrites', label: 'Channel Permission Overwrites' }); }}><Plus size={12} /> Edit channel permissions{Number(node.data?.overwriteCount) > 0 ? ` · ${node.data.overwriteCount}` : ''}</button>}
          {[0, 5, 15, 16].includes(channelType) && textField('topic', channelType === 15 || channelType === 16 ? 'Topic (up to 4096)' : 'Topic')}
          {!isConnected('rate_limit_per_user') && [0, 2, 13, 15, 16].includes(channelType) && <FallbackField label="Slowmode (seconds)"><NodeNumberInput allowEmpty min="0" max="21600" value={node.data?.rate_limit_per_user ?? ''} onChange={(event) => update('rate_limit_per_user', numericNodeInputValue(event.target.value, { min: 0, max: 21600, allowEmpty: true }))} onPointerDown={(event) => event.stopPropagation()} placeholder="Leave unchanged" /><small className="node-config-hint">0–21,600 seconds · blank uses the default</small></FallbackField>}
          {!isConnected('bitrate') && [2, 13].includes(channelType) && <FallbackField label="Voice bitrate (bits/sec)"><NodeNumberInput min="8000" max="384000" step="1" value={node.data?.bitrate ?? 64000} onChange={(event) => update('bitrate', numericNodeInputValue(event.target.value, { min: 8000, max: 384000, integer: true, fallback: 64000 }))} onPointerDown={(event) => event.stopPropagation()} /><small className="node-config-hint">The server tier sets the actual cap; Stage channels cap at 64,000.</small></FallbackField>}
          {!isConnected('user_limit') && [2, 13].includes(channelType) && <FallbackField label="User limit (0 = unlimited)"><NodeNumberInput min="0" max="10000" step="1" value={node.data?.user_limit ?? 0} onChange={(event) => update('user_limit', numericNodeInputValue(event.target.value, { min: 0, max: 10000, integer: true }))} onPointerDown={(event) => event.stopPropagation()} /><small className="node-config-hint">Voice channels: 0–99 · Stage channels: up to 10,000</small></FallbackField>}
          {!isConnected('default_auto_archive_duration') && [0, 5, 15, 16].includes(channelType) && <FallbackField label="Default thread archive"><AnimatedDropdown value={String(node.data?.default_auto_archive_duration ?? 1440)} options={[60, 1440, 4320, 10080].map((value) => ({ value: String(value), label: `${value >= 1440 ? `${value / 1440} day${value > 1440 ? 's' : ''}` : `${value} minutes`}` }))} onChange={(value) => update('default_auto_archive_duration', Number(value))} onPointerDown={(event) => event.stopPropagation()} ariaLabel="Default thread archive duration" className="node-select" /></FallbackField>}
          {!isConnected('default_thread_rate_limit_per_user') && [0, 5, 15, 16].includes(channelType) && <FallbackField label="Default thread slowmode (seconds)"><NodeNumberInput allowEmpty min="0" max="21600" value={node.data?.default_thread_rate_limit_per_user ?? ''} onChange={(event) => update('default_thread_rate_limit_per_user', numericNodeInputValue(event.target.value, { min: 0, max: 21600, allowEmpty: true }))} onPointerDown={(event) => event.stopPropagation()} placeholder="Leave unchanged" /><small className="node-config-hint">0–21,600 seconds · blank uses default</small></FallbackField>}
          {[2, 13].includes(channelType) && textField('rtc_region', 'Voice region (blank = automatic)')}
          {!isConnected('video_quality_mode') && [2, 13].includes(channelType) && <FallbackField label="Voice video quality"><AnimatedDropdown value={String(node.data?.video_quality_mode ?? '1')} onChange={(value) => update('video_quality_mode', Number(value))} onPointerDown={(event) => event.stopPropagation()} ariaLabel="Voice video quality" options={[{ value: '1', label: 'Automatic' }, { value: '2', label: '720p' }]} className="node-select" /></FallbackField>}
          {!isConnected('flags') && [0, 2, 5, 15, 16].includes(channelType) && <FallbackField label="Channel flags"><NodeNumberInput min="0" max="2147483647" step="1" value={node.data?.flags ?? 0} onChange={(event) => update('flags', numericNodeInputValue(event.target.value, { min: 0, max: 2147483647, integer: true }))} onPointerDown={(event) => event.stopPropagation()} /><small className="node-config-hint">Discord flags bitfield. Forum or media: REQUIRE_TAG 16 requires tags, media 32768 hides download options, spoiler channels use 2097152.</small></FallbackField>}
          {!isConnected('nsfw') && channelType !== 4 && <FallbackCheckbox label="Age restricted" checked={Boolean(node.data?.nsfw)} onChange={(value) => update('nsfw', value)} />}
          {reason}
        </>;
      })()}
      {node.type === 'action_create_thread' && <>
        {textField('channel_id', 'Parent Channel ID')}{textField('name', 'Thread name')}
        {textField('message_id', 'Message ID (optional)')}
        {!(isConnected('message_id') || String(node.data?.message_id || '').trim()) && !isConnected('thread_type') && <FallbackField label="Thread type"><AnimatedDropdown value={String(resolveThreadTypeValue(node.data?.thread_type ?? 11))} options={[{ value: '11', label: 'Public thread' }, { value: '12', label: 'Private thread' }]} onChange={(value) => update('thread_type', Number(value))} onPointerDown={(event) => event.stopPropagation()} ariaLabel="Thread type" className="node-select" /></FallbackField>}
        {!isConnected('auto_archive_duration') && <FallbackField label="Auto archive"><AnimatedDropdown value={String(node.data?.auto_archive_duration ?? 1440)} options={[60, 1440, 4320, 10080].map((value) => ({ value: String(value), label: `${value >= 1440 ? `${value / 1440} day${value > 1440 ? 's' : ''}` : `${value} minutes`}` }))} onChange={(value) => update('auto_archive_duration', Number(value))} onPointerDown={(event) => event.stopPropagation()} ariaLabel="Thread auto archive duration" className="node-select" /></FallbackField>}
        {!isConnected('rate_limit_per_user') && <FallbackField label="Slowmode (seconds)"><NodeNumberInput min="0" max="21600" value={node.data?.rate_limit_per_user ?? 0} onChange={(event) => update('rate_limit_per_user', numericNodeInputValue(event.target.value, { min: 0, max: 21600 }))} onPointerDown={(event) => event.stopPropagation()} /><small className="node-config-hint">0 disables slowmode.</small></FallbackField>}
        {!(isConnected('message_id') || String(node.data?.message_id || '').trim()) && resolveThreadTypeValue(node.data?.thread_type ?? 11) === 12 && !isConnected('invitable') && <FallbackCheckbox label="Members can invite" checked={node.data?.invitable ?? true} onChange={(value) => update('invitable', value)} />}
        {reason}
      </>}
      {node.type === 'action_start_thread_from_message' && <>
        {textField('channel_id', 'Parent Channel ID')}{textField('message_id', 'Message ID')}{textField('name', 'Thread name')}
        {!isConnected('auto_archive_duration') && <FallbackField label="Auto archive"><AnimatedDropdown value={String(node.data?.auto_archive_duration ?? 1440)} options={[60, 1440, 4320, 10080].map((value) => ({ value: String(value), label: `${value >= 1440 ? `${value / 1440} day${value > 1440 ? 's' : ''}` : `${value} minutes`}` }))} onChange={(value) => update('auto_archive_duration', Number(value))} onPointerDown={(event) => event.stopPropagation()} ariaLabel="Thread auto archive duration" className="node-select" /></FallbackField>}
        {!isConnected('rate_limit_per_user') && <FallbackField label="Slowmode (seconds)"><NodeNumberInput min="0" max="21600" value={node.data?.rate_limit_per_user ?? 0} onChange={(event) => update('rate_limit_per_user', numericNodeInputValue(event.target.value, { min: 0, max: 21600 }))} onPointerDown={(event) => event.stopPropagation()} /><small className="node-config-hint">0 disables slowmode.</small></FallbackField>}
        {reason}
      </>}
      {node.type === 'action_edit_channel' && <>
        {textField('thread_id', 'Thread ID (optional)')}
        {isConnected('thread_id') || String(node.data?.thread_id || '').trim() ? <>
          {textField('name', 'New name')}
          {!isConnected('rate_limit_per_user') && <FallbackField label="Slowmode (seconds)"><NodeNumberInput allowEmpty min="0" max="21600" value={node.data?.rate_limit_per_user ?? ''} onChange={(event) => update('rate_limit_per_user', numericNodeInputValue(event.target.value, { min: 0, max: 21600, allowEmpty: true }))} onPointerDown={(event) => event.stopPropagation()} placeholder="Leave unchanged" /><small className="node-config-hint">0–21,600 seconds · blank keeps the current value</small></FallbackField>}
          {!isConnected('archived') && <FallbackField label="Archive state"><AnimatedDropdown value={node.data?.archived === true ? 'true' : node.data?.archived === false ? 'false' : ''} onChange={(value) => update('archived', value === '' ? '' : value === 'true')} onPointerDown={(event) => event.stopPropagation()} ariaLabel="Thread archive state" options={[{ value: '', label: 'Leave unchanged' }, { value: 'true', label: 'Archive thread' }, { value: 'false', label: 'Unarchive thread' }]} className="node-select" /></FallbackField>}
          {!isConnected('locked') && <FallbackField label="Lock state"><AnimatedDropdown value={node.data?.locked === true ? 'true' : node.data?.locked === false ? 'false' : ''} onChange={(value) => update('locked', value === '' ? '' : value === 'true')} onPointerDown={(event) => event.stopPropagation()} ariaLabel="Thread lock state" options={[{ value: '', label: 'Leave unchanged' }, { value: 'true', label: 'Lock thread' }, { value: 'false', label: 'Unlock thread' }]} className="node-select" /></FallbackField>}
          {!isConnected('invitable') && <FallbackField label="Invites (private threads only)"><AnimatedDropdown value={node.data?.invitable === true ? 'true' : node.data?.invitable === false ? 'false' : ''} onChange={(value) => update('invitable', value === '' ? '' : value === 'true')} onPointerDown={(event) => event.stopPropagation()} ariaLabel="Thread invitations" options={[{ value: '', label: 'Leave unchanged' }, { value: 'true', label: 'Allow invites' }, { value: 'false', label: 'Disallow invites' }]} className="node-select" /></FallbackField>}
          {!isConnected('auto_archive_duration') && <FallbackField label="Auto archive"><AnimatedDropdown value={String(node.data?.auto_archive_duration ?? '')} onChange={(value) => update('auto_archive_duration', value === '' ? '' : Number(value))} onPointerDown={(event) => event.stopPropagation()} ariaLabel="Thread auto archive duration" options={[{ value: '', label: 'Leave unchanged' }, ...[60, 1440, 4320, 10080].map((value) => ({ value: String(value), label: `${value >= 1440 ? `${value / 1440} day${value > 1440 ? 's' : ''}` : `${value} minutes`}` }))]} className="node-select" /></FallbackField>}
        </> : <>
          {textField('channel_id', 'Channel ID')}{textField('name', 'New name')}{textField('topic', 'Description / topic')}{textField('parent_id', 'New category ID')}
          {!isConnected('rate_limit_per_user') && <FallbackField label="Slowmode (seconds)"><NodeNumberInput allowEmpty min="0" max="21600" value={node.data?.rate_limit_per_user ?? ''} onChange={(event) => update('rate_limit_per_user', numericNodeInputValue(event.target.value, { min: 0, max: 21600, allowEmpty: true }))} onPointerDown={(event) => event.stopPropagation()} placeholder="Leave unchanged" /><small className="node-config-hint">0–21,600 seconds · blank keeps the current value</small></FallbackField>}
          {!isConnected('nsfw') && <FallbackCheckbox label="Age restricted" checked={Boolean(node.data?.nsfw)} onChange={(value) => update('nsfw', value)} />}
          {!isConnected('permission_overwrites') && <button type="button" className="node-config-action node-config-studio-action" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); onOpenPermissionStudio?.({ ...node, type: 'data_permission_overwrites', label: 'Channel Permission Overwrites' }); }}><Plus size={12} /> Edit channel permissions</button>}
          {!isConnected('bitrate') && <FallbackField label="Voice bitrate (bits/sec)"><NodeNumberInput allowEmpty min="8000" max="384000" step="1" value={node.data?.bitrate ?? ''} onChange={(event) => update('bitrate', numericNodeInputValue(event.target.value, { min: 8000, max: 384000, allowEmpty: true }))} onPointerDown={(event) => event.stopPropagation()} placeholder="Leave unchanged" /><small className="node-config-hint">Custom values: 8,000–384,000. The server tier sets the actual cap; Stage channels cap at 64,000.</small></FallbackField>}
          {!isConnected('user_limit') && <FallbackField label="User limit (0 = unlimited)"><NodeNumberInput allowEmpty min="0" max="10000" step="1" value={node.data?.user_limit ?? ''} onChange={(event) => update('user_limit', numericNodeInputValue(event.target.value, { min: 0, max: 10000, integer: true, allowEmpty: true }))} onPointerDown={(event) => event.stopPropagation()} placeholder="Leave unchanged" /><small className="node-config-hint">Voice channels: 0–99 · Stage channels: up to 10,000</small></FallbackField>}
          {textField('rtc_region', 'Voice region (blank = automatic)')}
          {!isConnected('video_quality_mode') && <FallbackField label="Voice video quality"><AnimatedDropdown value={String(node.data?.video_quality_mode ?? '')} onChange={(value) => update('video_quality_mode', value === '' ? '' : Number(value))} onPointerDown={(event) => event.stopPropagation()} ariaLabel="Voice video quality" options={[{ value: '', label: 'Leave unchanged' }, { value: '1', label: 'Automatic' }, { value: '2', label: '720p' }]} className="node-select" /></FallbackField>}
          {!isConnected('position') && <FallbackField label="Position in category"><NodeNumberInput allowEmpty min="0" max="5000" step="1" value={node.data?.position ?? ''} onChange={(event) => update('position', numericNodeInputValue(event.target.value, { min: 0, max: 5000, integer: true, allowEmpty: true }))} onPointerDown={(event) => event.stopPropagation()} placeholder="Leave unchanged" /><small className="node-config-hint">Lower numbers appear first within the selected category.</small></FallbackField>}
          {!isConnected('flags') && <FallbackField label="Channel flags"><NodeNumberInput allowEmpty min="0" max="2147483647" step="1" value={node.data?.flags ?? ''} onChange={(event) => update('flags', numericNodeInputValue(event.target.value, { min: 0, max: 2147483647, integer: true, allowEmpty: true }))} onPointerDown={(event) => event.stopPropagation()} placeholder="Leave unchanged" /><small className="node-config-hint">Discord flags bitfield.</small></FallbackField>}
          {!isConnected('default_thread_rate_limit_per_user') && <FallbackField label="Default thread slowmode (seconds)"><NodeNumberInput allowEmpty min="0" max="21600" value={node.data?.default_thread_rate_limit_per_user ?? ''} onChange={(event) => update('default_thread_rate_limit_per_user', numericNodeInputValue(event.target.value, { min: 0, max: 21600, allowEmpty: true }))} onPointerDown={(event) => event.stopPropagation()} placeholder="Leave unchanged" /><small className="node-config-hint">0–21,600 seconds · blank keeps the current value</small></FallbackField>}
          {!isConnected('default_auto_archive_duration') && <FallbackField label="Default thread archive"><AnimatedDropdown value={String(node.data?.default_auto_archive_duration ?? '')} onChange={(value) => update('default_auto_archive_duration', value === '' ? '' : Number(value))} onPointerDown={(event) => event.stopPropagation()} ariaLabel="Default thread archive duration" options={[{ value: '', label: 'Leave unchanged' }, ...[60, 1440, 4320, 10080].map((value) => ({ value: String(value), label: `${value >= 1440 ? value / 1440 + ' day' + (value > 1440 ? 's' : '') : value + ' minutes'}` }))]} className="node-select" /></FallbackField>}
        </>}
        {reason}
      </>}
      {node.type === 'action_delete_channel' && <>{textField('channel_id', 'Channel ID')}{reason}<span className="node-config-warning"><AlertTriangle size={12} /> Deleting a channel cannot be undone.</span></>}
      {node.type === 'action_delete_message' && <>{textField('channel_id', 'Channel ID')}{textField('message_id', 'Message ID')}{reason}<span className="node-config-hint">Permanently deletes a message. Deleting another user's message requires Manage Messages.</span></>}
      {node.type === 'action_bulk_delete_messages' && <>{textField('channel_id', 'Channel ID')}{textField('message_ids', 'Message IDs (JSON array)')}{reason}<span className="node-config-warning"><AlertTriangle size={12} /> Deletes 2 to 100 messages. Discord rejects messages older than 14 days.</span></>}
      {node.type === 'action_upload_guild_emoji' && <>{textField('guild_id', 'Server ID')}{textField('name', 'Emoji Name')}{textField('reason', 'Audit Log Reason')}{!isConnected('files') && <AttachmentPicker files={node.data?.files || []} authToken={authToken} mediaAssets={mediaAssets} onUploadMedia={onUploadMedia} onLoadMediaContent={onLoadMediaContent} onChange={(files) => update('files', files)} />}<span className="node-config-hint">Connect an HTTP Download File node or choose project media. PNG, JPEG, GIF, or WebP up to 256 KiB.</span></>}
      {node.type === 'action_upload_application_emoji' && <>{textField('name', 'Emoji Name')}{!isConnected('files') && <AttachmentPicker files={node.data?.files || []} authToken={authToken} mediaAssets={mediaAssets} onUploadMedia={onUploadMedia} onLoadMediaContent={onLoadMediaContent} onChange={(files) => update('files', files)} />}<span className="node-config-hint">Connect an HTTP Download File node or choose project media. PNG, JPEG, GIF, or WebP up to 256 KiB.</span></>}
      {node.type === 'action_upload_guild_sticker' && <>{textField('guild_id', 'Server ID')}{textField('name', 'Sticker Name')}{textField('description', 'Description')}{textField('tags', 'Tags (emoji)')}{textField('reason', 'Audit Log Reason')}{!isConnected('files') && <AttachmentPicker files={node.data?.files || []} authToken={authToken} mediaAssets={mediaAssets} onUploadMedia={onUploadMedia} onLoadMediaContent={onLoadMediaContent} onChange={(files) => update('files', files)} />}<span className="node-config-hint">Connect an HTTP Download File node or choose project media. PNG, APNG, or GIF up to 512 KiB.</span></>}
      {node.type === 'action_create_role' && <>
        {textField('guild_id', 'Server ID')}{textField('name', 'Role name')}
        {!isConnected('color') && <FallbackField label="Color (RGB number)"><NodeNumberInput min="0" max="16777215" value={node.data?.color ?? 0} onChange={(event) => update('color', numericNodeInputValue(event.target.value, { min: 0, max: 16777215, integer: true }))} onPointerDown={(event) => event.stopPropagation()} aria-label="Role RGB color number" /></FallbackField>}
        {!isConnected('permissions') && <button type="button" className="node-config-action" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); onOpenPermissionStudio?.(node); }}><Plus size={12} /> Edit role permissions</button>}
        {isConnected('permissions') && <span className="node-config-hint">Role permissions come from the connected input.</span>}
        {!isConnected('hoist') && <FallbackCheckbox label="Show separately" checked={node.data?.hoist ?? false} onChange={(value) => update('hoist', value)} />}
        {!isConnected('mentionable') && <FallbackCheckbox label="Mentionable" checked={node.data?.mentionable ?? false} onChange={(value) => update('mentionable', value)} />}{reason}
      </>}
      {node.type === 'action_member_role' && <>
        {textField('guild_id', 'Server ID')}{textField('user_id', 'User ID')}{textField('role_id', 'Role ID')}
        {!isConnected('operation') && <FallbackField label="Operation"><AnimatedDropdown value={node.data?.operation || 'add'} options={[{ value: 'add', label: 'Add role' }, { value: 'remove', label: 'Remove role' }]} onChange={(value) => update('operation', value)} onPointerDown={(event) => event.stopPropagation()} ariaLabel="Role operation" className="node-select" /></FallbackField>}{reason}
      </>}
      {node.type === 'action_moderate_member' && <>
        {textField('guild_id', 'Server ID')}{textField('user_id', 'Member ID')}
        {!isConnected('operation') && <FallbackField label="Action"><AnimatedDropdown value={node.data?.operation || 'timeout'} options={[{ value: 'timeout', label: 'Timeout' }, { value: 'kick', label: 'Kick' }, { value: 'ban', label: 'Ban' }, { value: 'unban', label: 'Unban' }]} onChange={(value) => update('operation', value)} onPointerDown={(event) => event.stopPropagation()} ariaLabel="Moderation action" className="node-select" /></FallbackField>}
        {node.data?.operation === 'timeout' && !isConnected('duration_minutes') && <FallbackField label="Timeout (minutes)"><NodeNumberInput min="1" max="40320" value={node.data?.duration_minutes ?? 10} onChange={(event) => update('duration_minutes', numericNodeInputValue(event.target.value, { min: 1, max: 40320, integer: true, fallback: 1 }))} onPointerDown={(event) => event.stopPropagation()} aria-label="Timeout duration in minutes" /></FallbackField>}
        {node.data?.operation === 'ban' && !isConnected('delete_message_seconds') && <FallbackField label="Delete recent messages (seconds)"><NodeNumberInput min="0" max="604800" value={node.data?.delete_message_seconds ?? 0} onChange={(event) => update('delete_message_seconds', numericNodeInputValue(event.target.value, { min: 0, max: 604800, integer: true }))} onPointerDown={(event) => event.stopPropagation()} aria-label="Ban message deletion period" /></FallbackField>}
        {textField('reason', 'Audit Log Reason')}
        <span className="node-config-hint">Use Success with a Branch node to route based on the result.</span>
        <span className="node-config-warning"><AlertTriangle size={12} /> Discord checks the bot’s role position and server permissions.</span>
      </>}
      {node.type === 'action_voice_channel_status' && <>{textField('channel_id', 'Voice channel ID')}{templateInput('status', 'Status (blank clears)')}{reason}</>}
      {node.type === 'action_voice_state' && <>
        {textField('guild_id', 'Server ID')}{textField('channel_id', 'Voice channel ID (blank leaves)')}
        {!isConnected('self_mute') && <FallbackCheckbox label="Self Mute" checked={node.data?.self_mute ?? false} onChange={(value) => update('self_mute', value)} />}
        {!isConnected('self_deaf') && <FallbackCheckbox label="Self Deafen" checked={node.data?.self_deaf ?? false} onChange={(value) => update('self_deaf', value)} />}
        <span className="node-config-hint">Requests a Gateway join or leave. It does not stream audio.</span>
      </>}
    </div>;
  }
  if (node.type === 'action_web_fetch' || node.type === 'action_web_retry') {
    const canRetry = node.type === 'action_web_retry';
    return <div className="node-config node-config-stack">
      {!['url', 'method', 'headers', 'body', 'timeout_ms', 'max_bytes'].every(isConnected) && <span className="node-config-hint">Set a value here or connect a wire.</span>}
      {templateInput('url', 'URL', { inputMode: 'url', maxLength: 4096 })}
      {!isConnected('method') && <FallbackField label="Method"><AnimatedDropdown value={node.data?.method || 'GET'} options={['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'].map((value) => ({ value, label: value }))} onChange={(value) => update('method', value)} onPointerDown={(event) => event.stopPropagation()} ariaLabel="Request method" className="node-select" /></FallbackField>}
      {templateInput('headers', 'Headers (JSON)', { multiline: true, maxLength: 16384, placeholder: '{}' })}
      {templateInput('user_agent', 'User-Agent', { maxLength: 512, placeholder: 'Optional' })}
      {templateInput('body', 'Body', { multiline: true, maxLength: 8192 })}
      {!isConnected('timeout_ms') && <FallbackField label="Timeout (ms)"><NodeNumberInput min="1000" max="30000" value={node.data?.timeout_ms ?? 10000} onChange={(event) => update('timeout_ms', numericNodeInputValue(event.target.value, { min: 1000, max: 30000, fallback: 1000 }))} onPointerDown={(event) => event.stopPropagation()} aria-label="Request timeout in milliseconds" /></FallbackField>}
      {!isConnected('max_bytes') && <FallbackField label="Max response bytes"><NodeNumberInput min="1024" max="1048576" value={node.data?.max_bytes ?? 1048576} onChange={(event) => update('max_bytes', numericNodeInputValue(event.target.value, { min: 1024, max: 1048576, integer: true, fallback: 1024 }))} onPointerDown={(event) => event.stopPropagation()} aria-label="Maximum response bytes" /></FallbackField>}
      {canRetry && !isConnected('max_attempts') && <FallbackField label="Max attempts"><NodeNumberInput min="1" max="5" value={node.data?.max_attempts ?? 3} onChange={(event) => update('max_attempts', numericNodeInputValue(event.target.value, { min: 1, max: 5, integer: true, fallback: 1 }))} onPointerDown={(event) => event.stopPropagation()} aria-label="Maximum request attempts" /></FallbackField>}
      {canRetry && !isConnected('retry_delay_ms') && <FallbackField label="Base retry delay (ms)"><NodeNumberInput min="100" max="10000" value={node.data?.retry_delay_ms ?? 500} onChange={(event) => update('retry_delay_ms', numericNodeInputValue(event.target.value, { min: 100, max: 10000, integer: true, fallback: 100 }))} onPointerDown={(event) => event.stopPropagation()} aria-label="Base retry delay in milliseconds" /></FallbackField>}
      {canRetry && !isConnected('retry_non_idempotent') && <FallbackCheckbox label="Retry POST and other non-idempotent methods" checked={node.data?.retry_non_idempotent ?? false} onChange={(value) => update('retry_non_idempotent', value)} />}
    </div>;
  }
  if (node.type === 'action_http_download') {
    return <div className="node-config node-config-stack">
      {templateInput('url', 'URL', { inputMode: 'url', maxLength: 4096, placeholder: 'Direct public file URL' })}
      {templateInput('user_agent', 'User-Agent', { maxLength: 512, placeholder: 'Optional' })}
      {!isConnected('timeout_ms') && <FallbackField label="Timeout (ms)"><NodeNumberInput min="1000" max="30000" value={node.data?.timeout_ms ?? 20000} onChange={(event) => update('timeout_ms', numericNodeInputValue(event.target.value, { min: 1000, max: 30000, fallback: 1000 }))} onPointerDown={(event) => event.stopPropagation()} aria-label="File download timeout in milliseconds" /></FallbackField>}
      {!isConnected('max_bytes') && <FallbackField label="Max file bytes"><NodeNumberInput min="1024" max="20971520" value={node.data?.max_bytes ?? 20971520} onChange={(event) => update('max_bytes', numericNodeInputValue(event.target.value, { min: 1024, max: 20971520, integer: true, fallback: 1024 }))} onPointerDown={(event) => event.stopPropagation()} aria-label="Maximum file size in bytes" /></FallbackField>}
      <span className="node-config-hint">Connect File to a message or interaction reply Files input. Maximum file size is 20 MiB.</span>
    </div>;
  }
  if (nodeDef.pluginAdapter) {
    return <div className="node-config node-config-stack plugin-adapter-config">
      {nodeDef.description && <span className="node-config-hint">{nodeDef.description}</span>}
      {nodeDef.inputs.filter((pin) => pin.type !== 'exec' && !isConnected(pin.id)).map((pin) => {
        if (pin.type === 'boolean') return <FallbackCheckbox key={pin.id} label={pin.label} checked={node.data?.[pin.id] ?? pin.defaultValue ?? false} onChange={(value) => update(pin.id, value)} />;
        if (pin.type === 'number') return <FallbackField key={pin.id} label={pin.label}><NodeNumberInput value={node.data?.[pin.id] ?? pin.defaultValue ?? 0} onChange={(event) => update(pin.id, numericNodeInputValue(event.target.value))} onPointerDown={(event) => event.stopPropagation()} aria-label={pin.label} /></FallbackField>;
        const input = pin.editor === 'json-schema'
          ? <JsonSchemaEditor value={node.data?.[pin.id] ?? pin.defaultValue ?? '{}'} onChange={(value) => update(pin.id, value)} onOpenTextEditor={() => onOpenTextStudio?.(node, pin.id, pin.label, String(node.data?.[pin.id] ?? pin.defaultValue ?? '{}'), 12000)} label={pin.label} />
          : pin.editor === 'json'
            ? <div className="plugin-json-editor"><button type="button" className="node-config-editor-button" aria-label={`Edit ${pin.label} JSON`} onClick={(event) => { event.stopPropagation(); onOpenTextStudio?.(node, pin.id, pin.label, String(node.data?.[pin.id] ?? pin.defaultValue ?? '{}'), 12000); }}><FileCode2 size={13} />Edit JSON</button></div>
            : pin.id === 'svg'
              ? <textarea rows={4} value={node.data?.[pin.id] ?? pin.defaultValue ?? ''} onChange={(event) => update(pin.id, event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="Paste SVG markup" aria-label={pin.label} />
              : <input value={node.data?.[pin.id] ?? pin.defaultValue ?? ''} onChange={(event) => update(pin.id, event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="Used when unconnected" aria-label={pin.label} />;
        return <FallbackField key={pin.id} label={pin.label}>{input}</FallbackField>;
      })}
    </div>;
  }
  if (node.type === 'compare_text') {
    return <div className="node-config node-config-stack compare-text-config">
      {!isConnected('text_a') && <label className="node-config-fallback"><span>Text A</span>{comparisonInput('text_a', 'Text A')}</label>}
      {!isConnected('text_b') && <label className="node-config-fallback"><span>Text B</span>{comparisonInput('text_b', 'Text B')}</label>}
      {!isConnected('operator') && <AnimatedDropdown value={node.data?.operator ?? 'equals'} onChange={(value) => update('operator', value)} onPointerDown={(event) => event.stopPropagation()} ariaLabel="Text comparison operator" options={[{ value: 'equals', label: 'Equals' }, { value: 'contains', label: 'Contains' }, { value: 'startsWith', label: 'Starts with' }, { value: 'endsWith', label: 'Ends with' }]} className="node-select" />}
      {!isConnected('ignore_case') && <FallbackCheckbox label="Ignore case" checked={node.data?.ignore_case ?? false} onChange={(value) => update('ignore_case', value)} />}
    </div>;
  }
  if (node.type === 'loop_count') {
    return <div className="node-config node-config-stack">
      {!isConnected('count') && <FallbackField label="Iterations"><NodeNumberInput min="0" max="1000" step="1" value={node.data?.count ?? 1} onChange={(event) => update('count', numericNodeInputValue(event.target.value, { min: 0, max: 1000, integer: true }))} onPointerDown={(event) => event.stopPropagation()} aria-label="Loop iteration count" /></FallbackField>}
    </div>;
  }
  if (node.type === 'repeat_while') {
    return <div className="node-config node-config-stack">
      {!isConnected('interval_ms') && <FallbackField label="Wait between passes (ms)"><NodeNumberInput min="100" max="604800000" step="100" value={node.data?.interval_ms ?? 500} onChange={(event) => update('interval_ms', numericNodeInputValue(event.target.value, { min: 100, max: 604800000, fallback: 500 }))} onPointerDown={(event) => event.stopPropagation()} aria-label="Repeat interval in milliseconds" /></FallbackField>}
      <span className="node-config-hint">At least 100 ms. Set Condition false to stop; an always-true condition keeps the task running.</span>
    </div>;
  }
  if (node.type === 'delay') {
    return <div className="node-config node-config-stack">
      {!isConnected('ms') && <FallbackField label="Wait (ms)"><NodeNumberInput min="0" max="604800000" step="1000" value={node.data?.ms ?? 1000} onChange={(event) => update('ms', numericNodeInputValue(event.target.value, { min: 0, max: 604800000 }))} onPointerDown={(event) => event.stopPropagation()} aria-label="Wait duration in milliseconds" /></FallbackField>}
      <span className="node-config-hint">Maximum wait: 7 days per run.</span>
    </div>;
  }
  if (node.type === 'wait_until_condition') {
    return <div className="node-config node-config-stack">
      {!isConnected('timeout_ms') && <FallbackField label="Timeout (ms)"><NodeNumberInput min="1" max="86400000" value={node.data?.timeout_ms ?? 30000} onChange={(event) => update('timeout_ms', numericNodeInputValue(event.target.value, { min: 1, max: 86400000, fallback: 1 }))} onPointerDown={(event) => event.stopPropagation()} aria-label="Condition wait timeout in milliseconds" /></FallbackField>}
      {!isConnected('interval_ms') && <FallbackField label="Check every (ms)"><NodeNumberInput min="50" max="10000" value={node.data?.interval_ms ?? 250} onChange={(event) => update('interval_ms', numericNodeInputValue(event.target.value, { min: 50, max: 10000, fallback: 50 }))} onPointerDown={(event) => event.stopPropagation()} aria-label="Condition check interval in milliseconds" /></FallbackField>}
    </div>;
  }
  if (node.type === 'wait_until_time') {
    return <div className="node-config node-config-stack">
      {!isConnected('time') && <FallbackField label="Time (ISO or timestamp)"><input value={node.data?.time ?? ''} onChange={(event) => update('time', event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="2026-10-17T12:00:00Z" aria-label="Time to continue" /></FallbackField>}
    </div>;
  }
  const schemaControls = renderSchemaControls(node, nodeDef.editorControls, update, connectedInputIds, graphVariables, callableGraphs);
  if (node.type.startsWith('math_')) {
    const numericInputs = nodeDef.inputs.filter((pin) => pin.type === 'number' && !isConnected(pin.id));
    if (!numericInputs.length) return schemaControls;
    return <div className="node-config node-config-stack">
      {numericInputs.map((pin) => <FallbackField key={pin.id} label={pin.label}><NodeNumberInput step="any" value={node.data?.[pin.id] ?? pin.defaultValue ?? 0} onChange={(event) => update(pin.id, numericNodeInputValue(event.target.value, { fallback: Number(pin.defaultValue) || 0 }))} onPointerDown={(event) => event.stopPropagation()} aria-label={pin.label} /></FallbackField>)}
      {schemaControls}
    </div>;
  }
  return schemaControls;
}

const NodeFallbackTextStudioContext = React.createContext(null);

function FallbackField({ label, children, keepVisible = false }) {
  const openFallbackTextStudio = React.useContext(NodeFallbackTextStudioContext);
  const compactFallback = React.useContext(CompactFallbackContext);
  const fieldIndex = compactFallback ? compactFallback.countRef.current++ : -1;
  const hasDropdown = (child) => React.isValidElement(child) && (child.type === AnimatedDropdown || React.Children.toArray(child.props.children).some(hasDropdown));
  const hasStoredValue = (child) => {
    if (!React.isValidElement(child)) return false;
    const value = child.props.value;
    if (value !== undefined && value !== null && value !== '' && value !== false && value !== 0) return true;
    return React.Children.toArray(child.props.children).some(hasStoredValue);
  };
  const trackChange = (child) => {
    if (!React.isValidElement(child)) return child;
    const props = {};
    if (typeof child.props.onChange === 'function') props.onChange = (...args) => {
      compactFallback.changedFieldsRef.current.add(fieldIndex);
      return child.props.onChange(...args);
    };
    if (child.props.children != null) props.children = React.Children.map(child.props.children, trackChange);
    return Object.keys(props).length ? React.cloneElement(child, props) : child;
  };
  if (compactFallback) {
    const alwaysVisible = hasDropdown(children);
    const modified = keepVisible || compactFallback.changedFieldsRef.current.has(fieldIndex) || hasStoredValue(children);
    if (!compactFallback.expanded && fieldIndex >= 2 && !alwaysVisible && !modified) {
      if (compactFallback.controlShownRef.current) return null;
      compactFallback.controlShownRef.current = true;
      return <button type="button" className="node-fallback-more" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); compactFallback.onExpand?.(); }} onPointerEnter={compactFallback.onExpand}>Show more fields <ChevronDown size={11} /></button>;
    }
    children = trackChange(children);
  }
  const attachNumberTextStudio = (child) => {
    if (!React.isValidElement(child)) return child;
    if (child.type === NodeNumberInput) return React.cloneElement(child, { textStudioLabel: label });
    if (child.props.children == null) return child;
    const nestedChildren = React.Children.map(child.props.children, attachNumberTextStudio);
    return React.cloneElement(child, undefined, nestedChildren);
  };
  const childrenWereArray = Array.isArray(children);
  const attachedChildren = React.Children.toArray(children).map(attachNumberTextStudio);
  children = childrenWereArray ? attachedChildren : (attachedChildren[0] ?? null);
  const isTextField = React.isValidElement(children)
    && typeof children.props.onChange === 'function'
    && (children.type === 'textarea'
      || children.type === 'input'
      || children.type === DiscordTextField)
    && !['checkbox', 'color', 'file', 'hidden', 'radio', 'range', 'reset', 'submit', 'button'].includes(children.props.type);
  if (!isTextField) return <label className="node-config-fallback"><span>{label}</span>{children}</label>;
  const isPlainTextInput = children.type === 'input' && (!children.props.type || children.props.type === 'text');
  const isDiscordTextInput = children.type === DiscordTextField
    && (!children.props.as || children.props.as === 'input')
    && (!children.props.type || children.props.type === 'text')
    && !children.props.maskWhenInactive;
  const isDiscordTextArea = children.type === DiscordTextField && children.props.as === 'textarea';
  const isMultilineFallback = isPlainTextInput || isDiscordTextInput || isDiscordTextArea || children.type === 'textarea';
  let multilineField = children;
  if (isPlainTextInput) {
    const { type: _inputType, ...inputProps } = children.props;
    multilineField = React.createElement('textarea', { ...inputProps, rows: 1, wrap: 'soft', 'data-fallback-multiline': 'true' });
  } else if (isDiscordTextInput) {
    multilineField = React.cloneElement(children, { as: 'textarea', type: undefined, rows: 1, wrap: 'soft', 'data-fallback-multiline': 'true' });
  } else if (isDiscordTextArea) {
    multilineField = React.cloneElement(children, { rows: children.props.rows || 1, wrap: 'soft', 'data-fallback-multiline': 'true' });
  } else if (children.type === 'textarea') {
    multilineField = React.cloneElement(children, { rows: children.props.rows || 1, wrap: 'soft', 'data-fallback-multiline': 'true' });
  }
  const onOpenTextEditor = children.props.onOpenTextEditor || (isMultilineFallback && openFallbackTextStudio
    ? (draftValue = children.props.value ?? '') => openFallbackTextStudio(label, String(draftValue ?? ''), children.props.maxLength, (nextValue) => {
      children.props.onChange?.({ target: { value: nextValue }, currentTarget: { value: nextValue } });
      return true;
    })
    : undefined);
  const longTextEditor = isMultilineFallback && onOpenTextEditor
    ? { label, maxLength: children.props.maxLength, rows: 14 }
    : null;
  return <label className="node-config-fallback"><span>{label}</span><DraftedTextField field={multilineField} showCharacterLimit={Boolean(children.props.maxLength)} showCharacterCount={children.props.maxLength == null} longTextEditor={longTextEditor} onOpenTextEditor={onOpenTextEditor} /></label>;
}

function DraftedTextField({ field, showCharacterLimit = false, showCharacterCount = false, longTextEditor = null, onOpenTextEditor: onOpenTextEditorProp, onDraftValueChangeRef }) {
  const externalValue = String(field.props.value ?? '');
  const [draft, setDraft] = React.useState(externalValue);
  const [focused, setFocused] = React.useState(false);
  const [overflowsFallback, setOverflowsFallback] = React.useState(false);
  const fieldRef = React.useRef(null);
  const draftRef = React.useRef(externalValue);
  const composingRef = React.useRef(false);
  const pendingCommitValueRef = React.useRef(null);
  const onChangeRef = React.useRef(field.props.onChange);
  onChangeRef.current = field.props.onChange;
  const writerRef = React.useRef(null);
  if (!writerRef.current) {
    writerRef.current = createDebouncedFieldWriter((value) => {
      pendingCommitValueRef.current = String(value ?? '');
      onChangeRef.current?.({ target: { value }, currentTarget: { value } });
    });
  }
  if (onDraftValueChangeRef) onDraftValueChangeRef.current = (value) => {
    writerRef.current.cancel();
    const nextValue = String(value ?? '');
    draftRef.current = nextValue;
    setDraft(nextValue);
  };

  React.useEffect(() => {
    if (focused) return;
    if (pendingCommitValueRef.current !== null) {
      if (externalValue !== pendingCommitValueRef.current) return;
      pendingCommitValueRef.current = null;
    }
    draftRef.current = externalValue;
    setDraft(externalValue);
  }, [externalValue, focused]);
  React.useEffect(() => () => writerRef.current?.flush(), []);
  const resizeFallbackTextArea = (element = fieldRef.current) => {
    if (!element?.matches?.('[data-fallback-multiline="true"]')) return;
    element.style.height = 'auto';
    const fullHeight = element.scrollHeight;
    const maxHeight = 144;
    const nextOverflow = fullHeight > maxHeight;
    setOverflowsFallback((current) => current === nextOverflow ? current : nextOverflow);
    element.style.height = `${Math.min(fullHeight, maxHeight)}px`;
    element.style.overflowY = nextOverflow ? 'auto' : 'hidden';
  };
  React.useLayoutEffect(() => resizeFallbackTextArea(), [draft, focused]);

  const onChange = (event) => {
    const value = event.target.value;
    resizeFallbackTextArea(event.target);
    draftRef.current = value;
    setDraft(value);
    if (!composingRef.current) writerRef.current.schedule(value);
  };
  const onCompositionStart = (event) => {
    writerRef.current.flush();
    composingRef.current = true;
    field.props.onCompositionStart?.(event);
  };
  const onCompositionEnd = (event) => {
    composingRef.current = false;
    const value = event.target.value;
    resizeFallbackTextArea(event.target);
    draftRef.current = value;
    setDraft(value);
    writerRef.current.schedule(value);
    field.props.onCompositionEnd?.(event);
  };
  const onOpenTextEditor = onOpenTextEditorProp || field.props.onOpenTextEditor
    ? (...args) => {
      writerRef.current.flush();
      return (onOpenTextEditorProp || field.props.onOpenTextEditor)?.(draftRef.current, ...args);
    }
    : undefined;

  const exceededCharacterLimit = Number.isFinite(Number(field.props.maxLength))
    && Number(field.props.maxLength) > 0
    && draft.length > Number(field.props.maxLength);
  const shouldUseTextStudio = exceededCharacterLimit || overflowsFallback || (externalValue.length > LONG_TEXT_THRESHOLD && !focused);
  React.useEffect(() => {
    if (shouldUseTextStudio) {
      writerRef.current?.flush();
      if (focused) setFocused(false);
    }
  }, [focused, shouldUseTextStudio]);
  if (longTextEditor && shouldUseTextStudio) {
    return <DiscordLongTextField
      value={draft}
      onOpenEditor={onOpenTextEditor}
      label={longTextEditor.label}
      maxLength={longTextEditor.maxLength}
      rows={longTextEditor.rows}
      force={exceededCharacterLimit || overflowsFallback}
    />;
  }

  const { onOpenTextEditor: _fieldOpenTextEditor, maxLength, ...fieldDomProps } = field.props;
  if ((field.type === 'input' || field.type === 'textarea') && maxLength != null) {
    fieldDomProps.maxLength = getExpandedTextLimit(maxLength);
    fieldDomProps['data-soft-maxlength'] = maxLength;
  }
  const textField = React.cloneElement(field, {
    ...fieldDomProps,
    ref: fieldRef,
    value: draft,
    onChange,
    onFocus: (event) => {
      setFocused(true);
      field.props.onFocus?.(event);
    },
    onBlur: (event) => {
      if (composingRef.current) {
        composingRef.current = false;
        draftRef.current = event.target.value;
        writerRef.current.schedule(draftRef.current);
      }
      writerRef.current.flush();
      setFocused(false);
      field.props.onBlur?.(event);
    },
    onCompositionStart,
    onCompositionEnd,
    ...(onOpenTextEditor && !['input', 'textarea'].includes(field.type) ? { onOpenTextEditor } : {})
  });
  const multilineField = field.type === 'textarea' || field.props.as === 'textarea';
  if (showCharacterLimit) return <CharacterLimit className={multilineField ? 'is-below' : ''} value={draft} maxLength={field.props.maxLength}>{textField}</CharacterLimit>;
  return showCharacterCount ? <CharacterCount value={draft}>{textField}</CharacterCount> : textField;
}

function FallbackCheckbox({ label, checked, onChange }) {
  return <div className="node-checkbox-label"><AnimatedCheckbox checked={checked} onChange={onChange} onPointerDown={(event) => event.stopPropagation()} label={label} /><span>{label}</span></div>;
}

function CommandNameField({ value, onChange, prefix = '', label = 'Command name' }) {
  return <CharacterLimit className="command-name-limit" value={value ?? ''} maxLength={32}>
    <div className="command-name-entry">{prefix && <b>{prefix}</b>}<input value={value ?? ''} autoCapitalize="none" autoCorrect="off" spellCheck={false} onChange={onChange} onPointerDown={(event) => event.stopPropagation()} placeholder="Command name" aria-label={label} /></div>
  </CharacterLimit>;
}

function CommandAvailabilityControls({ node, update }) {
  const usesAppDefaults = !Array.isArray(node.data?.integrationTypes) && !Array.isArray(node.data?.contexts);
  const integrationTypes = Array.isArray(node.data?.integrationTypes) ? node.data.integrationTypes : [];
  const commandContexts = Array.isArray(node.data?.contexts) ? node.data.contexts : [];
  const toggleSelection = (key, current, value) => {
    const next = current.includes(value) ? current.filter((item) => item !== value) : [...current, value];
    if (next.length) update(key, next);
  };
  return <details className="slash-command-availability">
    <summary>Installation and context</summary>
    <label className="slash-command-choice"><AnimatedCheckbox checked={usesAppDefaults} label="Use application defaults" onChange={(value) => update({ integrationTypes: value ? undefined : [0], contexts: value ? undefined : [0] })} onPointerDown={(event) => event.stopPropagation()} /><span>Use application defaults</span></label>
    <div className={`slash-command-choice-list ${usesAppDefaults ? 'is-disabled' : ''}`}>
      <span className="slash-command-choice-heading">Installations</span>
      {[[0, 'Server install'], [1, 'User install']].map(([value, label]) => <label className="slash-command-choice" key={value}><AnimatedCheckbox checked={integrationTypes.includes(value)} label={label} disabled={usesAppDefaults} onChange={() => toggleSelection('integrationTypes', integrationTypes, value)} onPointerDown={(event) => event.stopPropagation()} /><span>{label}</span></label>)}
      <span className="slash-command-choice-heading">Where it can be used</span>
      {[[0, 'Server channels'], [1, 'Bot DMs'], [2, 'Private channels']].map(([value, label]) => <label className="slash-command-choice" key={value}><AnimatedCheckbox checked={commandContexts.includes(value)} label={label} disabled={usesAppDefaults} onChange={() => toggleSelection('contexts', commandContexts, value)} onPointerDown={(event) => event.stopPropagation()} /><span>{label}</span></label>)}
      <small>Private channels require user installation. The application must support each selected install type.</small>
    </div>
  </details>;
}

function CommandPermissionControls({ node, onOpenPermissionStudio }) {
  const permissionBits = String(node.data?.defaultMemberPermissions ?? '').trim();
  const selectedPermissions = bitfieldToPermissions(permissionBits).map((key) => DISCORD_PERMISSIONS.find((permission) => permission.key === key)?.label || key);
  const summary = permissionBits === '0'
    ? 'Administrators only'
    : selectedPermissions.length === 1
      ? selectedPermissions[0]
      : selectedPermissions.length > 1
        ? `${selectedPermissions.length} permissions`
        : 'Everyone';
  return <section className="slash-command-options-compact">
    <div><strong>Who can use this command</strong><span>{summary}</span></div>
    <button type="button" className="node-config-action node-config-studio-action is-static-hover" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.preventDefault(); event.stopPropagation(); onOpenPermissionStudio?.(node); }}><Plus size={12} /> Edit command permissions</button>
  </section>;
}

function hasFileTransfer(event) {
  return Array.from(event.dataTransfer?.types || []).includes('Files');
}

function uniqueAttachmentFilename(filename, files) {
  const original = String(filename || 'attachment.bin').replace(/[\\/\0-\x1f]/g, '_').slice(0, 120) || 'attachment.bin';
  const used = new Set(files.map((file) => String(file.filename || file.name || '').toLocaleLowerCase()));
  if (!used.has(original.toLocaleLowerCase())) return original;

  const dot = original.lastIndexOf('.');
  const hasExtension = dot > 0;
  const stem = hasExtension ? original.slice(0, dot) : original;
  const extension = hasExtension ? original.slice(dot) : '';
  for (let index = 1; index < 10000; index += 1) {
    const prefix = index === 1 ? 'attachment-' : `attachment-${index}-`;
    const availableStemLength = Math.max(1, 120 - prefix.length - extension.length);
    const candidate = `${prefix}${stem.slice(0, availableStemLength)}${extension}`;
    if (!used.has(candidate.toLocaleLowerCase())) return candidate;
  }
  return `attachment-${Date.now()}-${original}`.slice(0, 120);
}

function SingleMediaPicker({ value = '', mediaAssets = [], onUploadMedia, onLoadMediaContent, onChange, label = 'Project Media File', imageOnly = false, allowUrl = false }) {
  const [mediaPickerOpen, setMediaPickerOpen] = React.useState(false);
  const [mediaPickerFilter, setMediaPickerFilter] = React.useState('all');
  const [mediaPickerQuery, setMediaPickerQuery] = React.useState('');
  const [mediaPickerView, setMediaPickerView] = useMediaView();
  const [error, setError] = React.useState('');
  const [autoSelectedFirst, setAutoSelectedFirst] = React.useState(true);
  const [pickerContextMenu, setPickerContextMenu] = React.useState(null);
  const [mediaPreview, setMediaPreview] = React.useState(null);
  const [fileDropActive, setFileDropActive] = React.useState(false);
  const [uploadQueue, setUploadQueue] = React.useState([]);
  const pickerContextMenuRef = React.useRef(null);
  const fileInputRef = React.useRef(null);
  const uploading = uploadQueue.some((item) => item.state === 'queued' || item.state === 'uploading');
  const selectedAsset = mediaAssets.find((asset) => asset?.id === value && (!imageOnly || mediaKind(asset) === 'image')) || null;
  const isPreviewableAsset = (asset) => imageOnly
    ? mediaKind(asset) === 'image'
    : ['image', 'audio', 'video'].includes(mediaKind(asset));

  const filteredMedia = mediaAssets.filter((asset) => {
    const kind = mediaKind(asset);
    const name = `${asset.filename || ''} ${asset.contentType || ''}`.toLowerCase();
    const matchesFilter = imageOnly ? kind === 'image' : mediaPickerFilter === 'all' || kind === mediaPickerFilter || (mediaPickerFilter === 'files' && kind === 'file');
    return matchesFilter && name.includes(mediaPickerQuery.trim().toLowerCase());
  });

  const orderedMedia = React.useMemo(() => {
    if (!autoSelectedFirst || !selectedAsset) return filteredMedia;
    const selectedId = selectedAsset.id;
    return [...filteredMedia].sort((left, right) => {
      const leftRank = left.id === selectedId ? 0 : 1;
      const rightRank = right.id === selectedId ? 0 : 1;
      if (leftRank !== rightRank) return leftRank - rightRank;
      return 0;
    });
  }, [autoSelectedFirst, filteredMedia, selectedAsset]);

  const uploadFiles = async (fileList) => {
    let selected = Array.from(fileList || []);
    if (uploading) return;
    if (!onUploadMedia) { setError('Media uploads are unavailable right now.'); return; }
    if (!selected.length) return;
    const rejected = imageOnly
      ? selected.filter((file) => mediaKind({ filename: file.name, contentType: file.type }) !== 'image')
      : [];
    if (rejected.length) {
      setError('Choose a supported image file such as PNG, JPEG, GIF, WebP, or AVIF.');
      selected = selected.filter((file) => !rejected.includes(file));
      if (!selected.length) return;
    }
    setError('');
    const jobs = selected.map((file, index) => ({ id: `${Date.now()}_${index}_${Math.random()}`, file }));
    setUploadQueue(jobs.map(({ id, file }) => ({ id, name: file.name, state: 'queued', progress: 0 })));
    const uploaded = [];
    const failed = [];
    for (const job of jobs) {
      setUploadQueue((current) => current.map((item) => item.id === job.id ? { ...item, state: 'uploading' } : item));
      try {
        const asset = await onUploadMedia(job.file, (progress) => {
          setUploadQueue((current) => current.map((item) => item.id === job.id ? { ...item, progress } : item));
        });
        if (!asset?.id) throw new Error('The workspace did not return the uploaded media.');
        uploaded.push(asset);
        setUploadQueue((current) => current.map((item) => item.id === job.id ? { ...item, state: 'success', progress: 100 } : item));
      } catch (uploadError) {
        failed.push(uploadError);
        setUploadQueue((current) => current.map((item) => item.id === job.id ? { ...item, state: 'error', message: uploadError.message || 'Upload failed' } : item));
      }
    }
    if (uploaded.length) {
      onChange(uploaded[0].id);
      setAutoSelectedFirst(false);
    }
    setError(failed.length
      ? `${failed[0].message || 'Upload failed.'}${failed.length > 1 ? ` (${failed.length} files failed.)` : ''}`
      : rejected.length ? 'Unsupported files were skipped. Choose a supported image file such as PNG, JPEG, GIF, WebP, or AVIF.' : '');
    if (!failed.length && uploaded.length) setMediaPickerOpen(false);
  };
  const onFiles = (event) => {
    const selected = Array.from(event.target.files || []);
    event.target.value = '';
    void uploadFiles(selected);
  };
  const handleFileDragOver = (event) => {
    if (!hasFileTransfer(event)) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'copy';
    setFileDropActive(true);
  };
  const handleFileDragLeave = (event) => {
    if (!hasFileTransfer(event)) return;
    if (!event.currentTarget.contains(event.relatedTarget)) setFileDropActive(false);
  };
  const handleFileDrop = (event) => {
    if (!hasFileTransfer(event)) return;
    event.preventDefault();
    event.stopPropagation();
    setFileDropActive(false);
    void uploadFiles(event.dataTransfer.files);
  };

  React.useEffect(() => {
    if (!mediaPickerOpen) return undefined;
    const closeOnEscape = (event) => { if (event.key === 'Escape') setMediaPickerOpen(false); };
    document.addEventListener('keydown', closeOnEscape);
    return () => { document.removeEventListener('keydown', closeOnEscape); };
  }, [mediaPickerOpen]);

  React.useEffect(() => {
    if (!pickerContextMenu) return undefined;
    const close = (event) => {
      if (event.target instanceof Node && pickerContextMenuRef.current?.contains(event.target)) return;
      setPickerContextMenu(null);
    };
    const onKeyDown = (event) => { if (event.key === 'Escape') setPickerContextMenu(null); };
    document.addEventListener('pointerdown', close, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', close, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [pickerContextMenu]);

  const openPickerPreview = async (asset) => {
    if (!asset) return;
    const kind = mediaKind(asset);
    if (!['image', 'audio', 'video'].includes(kind)) return;
    let full = asset;
    if (!full.data && onLoadMediaContent) full = await onLoadMediaContent(asset).catch(() => asset);
    const previewList = mediaAssets.filter(isPreviewableAsset);
    const nextAsset = { ...asset, ...full, data: full.data || asset.preview || '', id: asset.id, filename: asset.filename };
    setMediaPreview(nextAsset);
    setPickerContextMenu(null);
    if (previewList.length <= 1) {
      setMediaPreview(nextAsset);
      return;
    }
    setMediaPreview({ ...nextAsset, __previewList: previewList });
  };

  return <>
    <FallbackField label={label}>
      <div className="node-attachment-picker" onPointerDown={(event) => event.stopPropagation()}>
        <button type="button" className="node-attachment-choose node-attachment-choose--wide" onClick={() => { setMediaPickerFilter(imageOnly ? 'image' : 'all'); setAutoSelectedFirst(true); setError(''); setUploadQueue([]); setMediaPickerOpen(true); }}>
          {selectedAsset ? `Choose ${imageOnly ? 'image' : 'file'} • ${selectedAsset.filename}` : `Choose ${imageOnly ? 'image' : 'file'}`}
        </button>
        <input ref={fileInputRef} className="node-attachment-file-input" type="file" accept={imageOnly ? 'image/avif,image/gif,image/jpeg,image/png,image/webp,.avif,.gif,.jpg,.jpeg,.png,.webp' : undefined} onChange={onFiles} />
        {mediaPickerOpen && createPortal(<div className="project-asset-picker-backdrop" role="presentation" onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); }} onPointerDown={(event) => { if (event.target === event.currentTarget) setMediaPickerOpen(false); }}>
          <section className={`project-asset-picker${fileDropActive ? ' is-file-drag-over' : ''}`} role="dialog" aria-modal="true" aria-label={imageOnly ? 'Choose an image from project media' : 'Choose project media'} data-arc-media-drop-target onDragOver={handleFileDragOver} onDragLeave={handleFileDragLeave} onDrop={handleFileDrop} onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); }}>
            {fileDropActive && <div className="project-media-drop-overlay" aria-live="polite"><Upload size={20} /><span>Drop files to upload</span></div>}
            <header><div><strong>Choose {imageOnly ? 'an image' : 'project media'}</strong><small>{imageOnly ? 'Select an image from this project' : 'Select a file from this project'}</small></div><div className="project-asset-picker-header-actions"><button type="button" className="project-media-upload" disabled={!onUploadMedia || uploading} onClick={() => fileInputRef.current?.click()}><Upload size={13} /> {uploading ? 'Uploading...' : 'Upload from device'}</button><button type="button" onClick={() => setMediaPickerOpen(false)} aria-label="Close media picker"><X size={15} /></button></div></header>
            {!!uploadQueue.length && <div className="node-attachment-upload-queue node-attachment-picker-queue" aria-live="polite">{uploadQueue.map((item) => <div key={item.id}><span>{item.name}</span>{item.state === 'queued' || item.state === 'uploading' ? <progress max="100" value={item.progress} aria-label={`${item.name} upload progress`} /> : <small className={item.state === 'error' ? 'is-error' : ''}>{item.state === 'success' ? 'Uploaded' : item.message || 'Failed'}</small>}</div>)}</div>}
            {error && <p className="project-media-error" role="alert">{error}</p>}
            <div className="project-asset-picker-tools"><label><Search size={13} /><input autoFocus value={mediaPickerQuery} onChange={(event) => setMediaPickerQuery(event.target.value)} placeholder={imageOnly ? 'Search project images' : 'Search project files'} /></label>{!imageOnly && <AnimatedDropdown ariaLabel="Filter file types" className="project-asset-picker-filter" value={mediaPickerFilter} onChange={setMediaPickerFilter} searchable={false} options={[{ value: 'all', label: 'All supported types' }, { value: 'image', label: 'Images' }, { value: 'video', label: 'Videos' }, { value: 'audio', label: 'Audio' }, { value: 'files', label: 'Other files' }]} />}<button type="button" className={mediaPickerView === 'grid' ? 'is-active' : ''} aria-label="Grid view" title="Grid view" onClick={() => setMediaPickerView('grid')}><FileImage size={13} /></button><button type="button" className={mediaPickerView === 'list' ? 'is-active' : ''} aria-label="List view" title="List view" onClick={() => setMediaPickerView('list')}><List size={13} /></button></div>
            <div className={`project-asset-picker-grid${mediaPickerView === 'list' ? ' is-list' : ''}`}>{orderedMedia.map((asset) => { const kind = mediaKind(asset); const Icon = kind === 'image' ? FileImage : kind === 'video' ? FileVideo : kind === 'audio' ? AudioLines : File; const canPreview = ['image', 'audio', 'video'].includes(kind); return <button type="button" className={`project-asset-picker-card${selectedAsset?.id === asset.id ? ' is-selected' : ''}`} key={asset.id || asset.filename} onContextMenu={(event) => {
              event.preventDefault();
              event.stopPropagation();
              setPickerContextMenu({ x: event.clientX, y: event.clientY, asset });
            }} onClick={() => { setAutoSelectedFirst(false); onChange(asset.id); setMediaPickerOpen(false); }} title={'Use ' + asset.filename}><span>{asset.preview && (kind === 'image' || kind === 'video') ? <img src={asset.preview} alt="" /> : <Icon size={23} />} {selectedAsset?.id === asset.id && <i aria-hidden="true">✓</i>}</span><strong>{asset.filename}</strong><small>{asset.contentType || 'File'}{canPreview ? ' • View media' : ''}</small></button>; })}{!orderedMedia.length && <p>{mediaAssets.length ? imageOnly ? 'No project images match your search.' : 'No files match this filter.' : 'No project media yet. Upload files from this window or use the Assets tab.'}</p>}</div>
          </section>
        </div>, document.body)}
        {pickerContextMenu && createPortal(<div ref={pickerContextMenuRef} className="canvas-context-menu attachment-context-menu project-asset-picker-context-menu" role="menu" style={{ left: pickerContextMenu.x, top: pickerContextMenu.y }} onPointerDown={(event) => event.stopPropagation()}>
          {['image', 'audio', 'video'].includes(mediaKind(pickerContextMenu.asset)) && <button role="menuitem" onClick={() => { void openPickerPreview(pickerContextMenu.asset); }}><span>View media</span></button>}
          <button role="menuitem" onClick={() => { setAutoSelectedFirst(false); onChange(pickerContextMenu.asset.id); setPickerContextMenu(null); setMediaPickerOpen(false); }}><span>Choose {imageOnly ? 'image' : 'file'}</span></button>
        </div>, document.body)}
        {mediaPreview && <MediaPreviewModal asset={mediaPreview.__previewList ? { ...mediaPreview, id: mediaPreview.id, filename: mediaPreview.filename } : mediaPreview} assets={mediaPreview.__previewList || mediaAssets.filter(isPreviewableAsset)} onNavigate={async (asset) => {
          const previewList = mediaAssets.filter(isPreviewableAsset);
          const next = previewList.find((item) => item.id === asset.id) || asset;
          let full = next;
          if (!full.data && onLoadMediaContent) full = await onLoadMediaContent(next).catch(() => next);
          setMediaPreview({ ...next, ...full, data: full.data || next.preview || '' });
        }} onClose={() => setMediaPreview(null)} />}
        {error && <small className="node-attachment-error" role="alert">{error}</small>}
      </div>
    </FallbackField>
    {allowUrl && <FallbackField label={`${label} URL (optional)`}><input
      type="url"
      value={selectedAsset ? '' : String(value || '')}
      onChange={(event) => onChange(event.target.value)}
      onPointerDown={(event) => event.stopPropagation()}
      placeholder="https://... or data:image/..."
      aria-label={`${label} URL`}
    /></FallbackField>}
  </>;
}

function AttachmentPicker({ files = [], authToken = '', mediaAssets = [], onUploadMedia, onLoadMediaContent, onChange }) {
  const [error, setError] = React.useState('');
  const [mediaPreview, setMediaPreview] = React.useState(null);
  const [mediaPickerOpen, setMediaPickerOpen] = React.useState(false);
  const [mediaPickerFilter, setMediaPickerFilter] = React.useState('all');
  const [mediaPickerQuery, setMediaPickerQuery] = React.useState('');
  const [selectedMediaIds, setSelectedMediaIds] = React.useState([]);
  const [autoSelectedFirst, setAutoSelectedFirst] = React.useState(true);
  const [mediaPickerView, setMediaPickerView] = useMediaView();
  const [urlEntryOpen, setUrlEntryOpen] = React.useState(false);
  const [url, setUrl] = React.useState('');
  const [filename, setFilename] = React.useState('');
  const [urlLoading, setUrlLoading] = React.useState(false);
  const [uploadQueue, setUploadQueue] = React.useState([]);
  const [fileDropActive, setFileDropActive] = React.useState(false);
  const [contextMenu, setContextMenu] = React.useState(null);
  const contextMenuRef = React.useRef(null);
  const fileInputRef = React.useRef(null);
  React.useEffect(() => {
    if (!mediaPickerOpen) return undefined;
    const closeOnEscape = (event) => { if (event.key === 'Escape') setMediaPickerOpen(false); };
    document.addEventListener('keydown', closeOnEscape);
    return () => { document.removeEventListener('keydown', closeOnEscape); };
  }, [mediaPickerOpen]);
  const uploadFiles = async (fileList) => {
    const selected = Array.from(fileList || []);
    if (!onUploadMedia) { setError('Media uploads are unavailable right now.'); return; }
    if (files.length + selected.length > 10) { setError('Choose up to 10 files.'); return; }
    if (selected.some((file) => file.name.length > 120)) { setError('Filenames must be 120 characters or fewer.'); return; }
    if (selected.some((file) => !file.size)) { setError('Empty files cannot be attached.'); return; }
    if (selected.some((file) => file.size > 20 * 1024 * 1024)) { setError('Each file must be 20 MiB or smaller.'); return; }
    const existingBytes = files.reduce((total, file) => total + (Number(file.size) || Math.floor(String(file.data || '').split(',').pop().length * 3 / 4)), 0);
    if (existingBytes + selected.reduce((total, file) => total + file.size, 0) > 24 * 1024 * 1024) { setError('Files must total 24 MiB or less.'); return; }
    setError('');
    const jobs = selected.map((file, index) => ({ id: `${Date.now()}_${index}_${Math.random()}`, file }));
    setUploadQueue((current) => [...current, ...jobs.map(({ id, file }) => ({ id, name: file.name, state: 'queued', progress: 0 }))]);
    let nextFiles = files;
    let cursor = 0;
    const worker = async () => {
      while (cursor < jobs.length) {
        const job = jobs[cursor++];
        setUploadQueue((current) => current.map((item) => item.id === job.id ? { ...item, state: 'uploading' } : item));
        try {
          const asset = await onUploadMedia(job.file, (progress) => setUploadQueue((current) => current.map((item) => item.id === job.id ? { ...item, progress } : item)));
          nextFiles = [...nextFiles.filter((item) => item.id !== asset.id && String(item.filename || '').toLowerCase() !== asset.filename.toLowerCase()), { ...asset }];
          onChange(nextFiles);
          setUploadQueue((current) => current.map((item) => item.id === job.id ? { ...item, state: 'success', progress: 100 } : item));
          window.setTimeout(() => setUploadQueue((current) => current.filter((item) => item.id !== job.id)), 1800);
        } catch (uploadError) {
          setUploadQueue((current) => current.map((item) => item.id === job.id ? { ...item, state: 'error', message: uploadError.message || 'Upload failed' } : item));
          window.setTimeout(() => setUploadQueue((current) => current.filter((item) => item.id !== job.id)), 3000);
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(3, jobs.length) }, worker));
  };
  const onFiles = (event) => {
    const selected = Array.from(event.target.files || []);
    event.target.value = '';
    void uploadFiles(selected);
  };
  const handleFileDragOver = (event) => {
    if (!hasFileTransfer(event)) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'copy';
    setFileDropActive(true);
  };
  const handleFileDragLeave = (event) => {
    if (!hasFileTransfer(event)) return;
    if (!event.currentTarget.contains(event.relatedTarget)) setFileDropActive(false);
  };
  const handleFileDrop = (event) => {
    if (!hasFileTransfer(event)) return;
    event.preventDefault();
    event.stopPropagation();
    setFileDropActive(false);
    void uploadFiles(event.dataTransfer.files);
  };
  const remove = (index) => onChange(files.filter((_, fileIndex) => fileIndex !== index));
  const filteredMedia = mediaAssets.filter((asset) => {
    const kind = mediaKind(asset);
    const name = `${asset.filename || ''} ${asset.contentType || ''}`.toLowerCase();
    const matchesFilter = mediaPickerFilter === 'all' || mediaPickerFilter === 'files' ? mediaPickerFilter === 'all' || kind === 'file' : kind === mediaPickerFilter;
    return matchesFilter && name.includes(mediaPickerQuery.trim().toLowerCase());
  });
  const orderedMedia = React.useMemo(() => {
    if (!autoSelectedFirst || !files.length) return filteredMedia;
    const preferredIds = new Set(files.map((file) => file.id).filter(Boolean));
    if (!preferredIds.size) return filteredMedia;
    return [...filteredMedia].sort((left, right) => {
      const leftRank = preferredIds.has(left.id) ? 0 : 1;
      const rightRank = preferredIds.has(right.id) ? 0 : 1;
      if (leftRank !== rightRank) return leftRank - rightRank;
      return 0;
    });
  }, [autoSelectedFirst, files, filteredMedia]);
  const toggleMediaSelection = (asset) => {
    setAutoSelectedFirst(false);
    setSelectedMediaIds((current) => current.includes(asset.id)
      ? current.filter((id) => id !== asset.id)
      : [...current, asset.id]);
  };
  const addSelectedMedia = () => {
    const selected = mediaAssets.filter((asset) => selectedMediaIds.includes(asset.id));
    const availableMediaIds = new Set(mediaAssets.map((asset) => asset.id));
    let merged = files.filter((file) => !availableMediaIds.has(file.id) || selectedMediaIds.includes(file.id));
    let totalBytes = merged.reduce((total, file) => total + (Number(file.size) || Math.floor(String(file.data || '').split(',').pop().length * 3 / 4)), 0);
    let rejected = 0;
    for (const asset of selected) {
      if (merged.some((file) => file.id === asset.id)) continue;
      const assetBytes = Number(asset.size) || 0;
      if (merged.length >= 10 || totalBytes + assetBytes > 24 * 1024 * 1024) { rejected += 1; continue; }
      merged.push({ ...asset, filename: uniqueAttachmentFilename(asset.filename, merged) });
      totalBytes += assetBytes;
    }
    onChange(merged);
    setSelectedMediaIds([]);
    setMediaPickerOpen(false);
    setError(rejected ? `${rejected} file${rejected === 1 ? ' was' : 's were'} not added because this message allows 10 files and 24 MiB total.` : '');
  };
  const openContextMenu = (event) => {
    event.preventDefault();
    event.stopPropagation();
    const menuWidth = 164;
    const menuHeight = 40;
    setContextMenu({
      left: Math.max(8, Math.min(event.clientX, window.innerWidth - menuWidth - 8)),
      top: Math.max(8, Math.min(event.clientY, window.innerHeight - menuHeight - 8))
    });
  };
  React.useEffect(() => {
    if (!contextMenu) return undefined;
    const close = (event) => {
      if (contextMenuRef.current?.contains(event.target)) return;
      setContextMenu(null);
    };
    const onKeyDown = (event) => { if (event.key === 'Escape') setContextMenu(null); };
    document.addEventListener('pointerdown', close, true);
    document.addEventListener('keydown', onKeyDown, true);
    const removePageBlurListener = onPageBlur(() => setContextMenu(null));
    return () => {
      document.removeEventListener('pointerdown', close, true);
      document.removeEventListener('keydown', onKeyDown, true);
      removePageBlurListener();
    };
  }, [contextMenu]);
  const addUrl = async (event) => {
    event.preventDefault();
    let parsed;
    try { parsed = new URL(url.trim()); } catch { setError('Enter a valid public HTTP or HTTPS URL.'); return; }
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) { setError('Use an HTTP or HTTPS URL without embedded credentials.'); return; }
    if (files.length >= 10) { setError('Choose up to 10 files.'); return; }
    const pathName = parsed.pathname.split('/').filter(Boolean).pop() || 'attachment.bin';
    let inferredName = pathName;
    try { inferredName = decodeURIComponent(pathName); } catch { }
    const cleanName = String(filename.trim() || inferredName).replace(/[\\/\0-\x1f]/g, '_').slice(0, 100) || 'attachment.bin';
    if (files.some((file) => String(file.filename || file.name || '').toLowerCase() === cleanName.toLowerCase())) { setError('Each attachment needs a unique filename.'); return; }
    setError('');
    setUrlLoading(true);
    try {
      const response = await fetch(apiUrl('/api/graphs/attachment-url'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-arc-token': authToken },
        body: JSON.stringify({ url: parsed.href, filename: cleanName })
      });
      let result = {};
      try { result = await response.json(); } catch { }
      if (!response.ok || !result.file?.id) throw new Error(result.error || 'Could not download this attachment.');
      const currentBytes = files.reduce((total, file) => total + (Number(file.size) || Math.floor(String(file.data || '').split(',').pop().length * 3 / 4)), 0);
      const addedBytes = Number(result.file.size) || 0;
      if (currentBytes + addedBytes > 24 * 1024 * 1024) throw new Error('Files must total 24 MiB or less.');
      onChange([...files, result.file]);
      setUrl('');
      setFilename('');
      setUrlEntryOpen(false);
    } catch (downloadError) { setError(downloadError.message || 'Could not download this attachment.'); }
    finally { setUrlLoading(false); }
  };
  return <>
    <div className="node-attachment-picker" onPointerDown={(event) => event.stopPropagation()}>
      <div className="node-attachment-heading"><span>Attachments</span><span>{files.length} / 10 · 20 MiB each</span></div>
      <button className="node-attachment-choose" type="button" onClick={() => { setMediaPickerFilter('all'); setAutoSelectedFirst(true); const availableMediaIds = new Set(mediaAssets.map((asset) => asset.id)); setSelectedMediaIds([...new Set(files.filter((file) => availableMediaIds.has(file.id)).map((file) => file.id))]); setMediaPickerOpen(true); }} onContextMenu={openContextMenu}>Choose files</button>
      <input ref={fileInputRef} className="node-attachment-file-input" type="file" multiple onChange={onFiles} />
      {mediaPickerOpen && createPortal(<div className="project-asset-picker-backdrop" role="presentation" onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); }} onPointerDown={(event) => { if (event.target === event.currentTarget) setMediaPickerOpen(false); }}>
        <section className={`project-asset-picker${fileDropActive ? ' is-file-drag-over' : ''}`} role="dialog" aria-modal="true" aria-label="Choose files from project media" data-arc-media-drop-target onDragOver={handleFileDragOver} onDragLeave={handleFileDragLeave} onDrop={handleFileDrop} onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); }}>
          {fileDropActive && <div className="project-media-drop-overlay" aria-live="polite"><Upload size={20} /><span>Drop files to upload</span></div>}
          <header><div><strong>Choose files</strong><small>Select one or more files from this project</small></div><div className="project-asset-picker-header-actions"><button type="button" className="project-media-upload" disabled={!onUploadMedia} onClick={() => fileInputRef.current?.click()}><Upload size={13} /> Upload from device</button><button type="button" onClick={() => setMediaPickerOpen(false)} aria-label="Close media picker"><X size={15} /></button></div></header>
          <div className="project-asset-picker-tools"><label><Search size={13} /><input autoFocus value={mediaPickerQuery} onChange={(event) => setMediaPickerQuery(event.target.value)} placeholder="Search project files" /></label><AnimatedDropdown ariaLabel="Filter file types" className="project-asset-picker-filter" value={mediaPickerFilter} onChange={setMediaPickerFilter} searchable={false} options={[{ value: 'all', label: 'All file types' }, { value: 'image', label: 'Images' }, { value: 'video', label: 'Videos' }, { value: 'audio', label: 'Audio' }, { value: 'files', label: 'Other files' }]} /><button type="button" className={mediaPickerView === 'grid' ? 'is-active' : ''} aria-label="Grid view" title="Grid view" onClick={() => setMediaPickerView('grid')}><FileImage size={13} /></button><button type="button" className={mediaPickerView === 'list' ? 'is-active' : ''} aria-label="List view" title="List view" onClick={() => setMediaPickerView('list')}><List size={13} /></button></div>
          {!!uploadQueue.length && <div className="node-attachment-upload-queue node-attachment-picker-queue" aria-live="polite">{uploadQueue.map((item) => <div key={item.id}><span>{item.name}</span>{item.state === 'queued' || item.state === 'uploading' ? <progress max="100" value={item.progress} aria-label={`${item.name} upload progress`} /> : <small className={item.state === 'error' ? 'is-error' : ''}>{item.state === 'success' ? 'Uploaded' : item.message || 'Failed'}</small>}</div>)}</div>}
          <div className={`project-asset-picker-grid${mediaPickerView === 'list' ? ' is-list' : ''}`}>{orderedMedia.map((asset) => { const kind = mediaKind(asset); const Icon = kind === 'image' ? FileImage : kind === 'video' ? FileVideo : kind === 'audio' ? AudioLines : File; const canPreview = ['image', 'audio', 'video'].includes(kind); return <button type="button" className={`project-asset-picker-card${selectedMediaIds.includes(asset.id) ? ' is-selected' : ''}`} key={asset.id} aria-pressed={selectedMediaIds.includes(asset.id)} onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); setContextMenu({ left: event.clientX, top: event.clientY, asset }); }} onClick={() => toggleMediaSelection(asset)} title={'Select ' + asset.filename}><span>{asset.preview && (kind === 'image' || kind === 'video') ? <img src={asset.preview} alt="" /> : <Icon size={23} />}{selectedMediaIds.includes(asset.id) && <i aria-hidden="true">✓</i>}</span><strong>{asset.filename}</strong><small>{asset.contentType} · {Math.ceil(Number(asset.size || 0) / 1024)} KB{canPreview ? ' • View media' : ''}</small></button>; })}{!orderedMedia.length && <p>{mediaAssets.length ? 'No files match this filter.' : 'No project media yet. Upload files from this window or use the Assets tab.'}</p>}</div>
          <footer><span>{selectedMediaIds.length} selected</span><button type="button" onClick={addSelectedMedia}>Apply selection</button></footer>
        </section>
      </div>, document.body)}
      {files.length > 0 && <div className="node-attachment-list">{files.map((file, index) => {
        const kind = mediaKind(file);
        const source = typeof file.data === 'string' && file.data.startsWith('data:image/') ? file.data : mediaAssets.find((asset) => asset.id === file.id)?.preview || '';
        const openPreview = async () => {
          let full = file;
          if (!file.data && file.id && onLoadMediaContent) full = await onLoadMediaContent(file).catch(() => file);
          setMediaPreview({ ...file, ...full, data: full.data || source });
        };
        const Icon = kind === 'image' ? FileImage : kind === 'video' ? FileVideo : kind === 'audio' ? AudioLines : File;
        return <div className="node-attachment-item" key={`${file.filename}-${index}`}>
          {kind !== 'file' && <button className="node-attachment-open-image" type="button" aria-label={`Preview ${file.filename}`} title={`Open ${kind} player`} onClick={() => void openPreview()}>{kind === 'image' && source ? <img src={source} alt="" /> : <Icon size={15} />}</button>}
          {kind === 'file' && <span className="node-attachment-file-icon" aria-hidden="true"><File size={15} /></span>}
          <span className="node-attachment-filename" title={file.url || undefined}>{file.filename}{file.url ? ' · URL' : ''}</span>
          <button className="node-attachment-remove" type="button" onClick={() => remove(index)} aria-label={`Remove ${file.filename}`} title={`Remove ${file.filename}`}><X size={12} /></button>
        </div>;
      })}</div>}
      {!!uploadQueue.length && !mediaPickerOpen && <div className="node-attachment-upload-queue" aria-live="polite">{uploadQueue.map((item) => <div key={item.id}><span>{item.name}</span>{item.state === 'queued' || item.state === 'uploading' ? <progress max="100" value={item.progress} aria-label={`${item.name} upload progress`} /> : <small className={item.state === 'error' ? 'is-error' : ''}>{item.state === 'success' ? 'Uploaded' : item.message || 'Failed'}</small>}</div>)}</div>}
      {urlEntryOpen && <form className="node-attachment-url-form" onSubmit={addUrl}>
        <input type="url" value={url} onChange={(event) => { setUrl(event.target.value); setError(''); }} onPointerDown={(event) => event.stopPropagation()} placeholder="https://example.com/image.png" aria-label="Attachment URL" autoCapitalize="none" autoCorrect="off" spellCheck="false" required disabled={urlLoading} />
        <input value={filename} onChange={(event) => setFilename(event.target.value)} onPointerDown={(event) => event.stopPropagation()} placeholder="Filename (optional)" aria-label="Attachment filename" maxLength={100} autoCapitalize="none" autoCorrect="off" spellCheck="false" disabled={urlLoading} />
        <div><button type="button" disabled={urlLoading} onClick={() => { setUrlEntryOpen(false); setError(''); }}>Cancel</button><button type="submit" disabled={urlLoading}>{urlLoading ? 'Downloading…' : 'Add URL'}</button></div>
      </form>}
      <small className="node-config-hint">24 MiB total per message. URL files are downloaded into the graph and included in exports. Embed images can use attachment://filename.</small>
      {error && <small className="node-attachment-error" role="alert">{error}</small>}
      {contextMenu && createPortal(<div ref={contextMenuRef} className="canvas-context-menu attachment-context-menu project-asset-picker-context-menu" role="menu" style={{ left: contextMenu.left, top: contextMenu.top }} onPointerDown={(event) => event.stopPropagation()}>
        {contextMenu.asset && ['image', 'audio', 'video'].includes(mediaKind(contextMenu.asset)) && <button role="menuitem" onClick={() => { void (async () => { let full = contextMenu.asset; if (!full.data && onLoadMediaContent) full = await onLoadMediaContent(contextMenu.asset).catch(() => contextMenu.asset); setMediaPreview({ ...contextMenu.asset, ...full, data: full.data || contextMenu.asset.preview || '' }); setContextMenu(null); })(); }}><span>View media</span></button>}
        <button role="menuitem" onClick={() => { setUrlEntryOpen(true); setContextMenu(null); setError(''); }}><span>Use URL</span></button>
      </div>, document.body)}
    </div>
    <MediaPreviewModal asset={mediaPreview} onClose={() => setMediaPreview(null)} />
  </>;
}
