import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { HexAlphaColorPicker, HexColorInput, HexColorPicker } from 'react-colorful';
import { Pencil, X } from 'lucide-react';
import { getArcUiScale } from '../../core/uiScale.js';
import { normalizeColorForPicker } from '../../core/colorUtils.js';
//
const THEME_VARIABLES = [
  '--panel', '--panel-raised', '--panel-hover', '--field', '--line', '--line-soft', '--line-strong',
  '--text', '--text-secondary', '--muted', '--faint', '--accent', '--accent-strong', '--accent-soft',
  '--focus-ring', '--shadow', '--font-primary', '--arc-font-scale'
];

export function ColorSwatchPicker({
  className = '',
  color,
  value,
  onChange,
  onBlur,
  title,
  ariaLabel,
  alpha = false,
  showValue = false,
  disabled = false,
  ...rest
}) {
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const popoverRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [popoverLayout, setPopoverLayout] = useState(null);
  const pickerColor = normalizeColorForPicker(value ?? color, alpha);
  const faceColor = color || pickerColor;
  const scale = getArcUiScale();

  const closePicker = () => {
    setOpen(false);
    onBlur?.(pickerColor);
  };

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return undefined;
    const updateLayout = () => {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      const viewportWidth = window.visualViewport?.width || document.documentElement.clientWidth || window.innerWidth;
      const viewportHeight = window.visualViewport?.height || document.documentElement.clientHeight || window.innerHeight;
      const margin = 10;
      const width = Math.min(280, Math.max(0, (viewportWidth - margin * 2) / scale));
      let maxHeight = Math.max(0, (viewportHeight - margin * 2) / scale);
      let pickerHeight = Math.max(72, Math.min(200, maxHeight - 110));
      const popover = popoverRef.current?.getBoundingClientRect();
      const scaledWidth = popover?.width || width * scale;
      const naturalHeight = Math.min(350 * scale, viewportHeight - margin * 2);
      const scaledHeight = popover?.height || naturalHeight;
      const belowSpace = Math.max(0, viewportHeight - rect.bottom - margin);
      const aboveSpace = Math.max(0, rect.top - margin);
      const placeBelow = belowSpace >= naturalHeight || belowSpace >= aboveSpace;
      const availableSpace = placeBelow ? belowSpace : aboveSpace;
      if (availableSpace < naturalHeight) {
        maxHeight = Math.min(maxHeight, availableSpace / scale);
        pickerHeight = Math.max(72, Math.min(200, maxHeight - 110));
      }
      const preferredLeft = rect.left + scaledWidth <= viewportWidth - margin
        ? rect.left
        : rect.right - scaledWidth;
      const left = Math.max(margin, Math.min(preferredLeft, viewportWidth - scaledWidth - margin));
      const top = placeBelow
        ? rect.bottom + margin
        : Math.max(margin, rect.top - scaledHeight - margin);
      const source = window.getComputedStyle(trigger);
      const style = {};
      for (const property of THEME_VARIABLES) {
        const token = source.getPropertyValue(property).trim();
        if (token) style[property] = token;
      }
      const themeRoot = trigger.closest('[data-theme]') || document.documentElement;
      const nextLayout = {
        left,
        top,
        scale,
        width,
        maxHeight,
        pickerHeight,
        theme: themeRoot.getAttribute('data-theme') || 'dark',
        colorTheme: themeRoot.getAttribute('data-color-theme') || 'default',
        releaseChannel: themeRoot.getAttribute('data-release-channel') || 'stable',
        style
      };
      setPopoverLayout((current) => current
        && current.left === left
        && current.top === top
        && current.width === width
        && current.maxHeight === maxHeight
        && current.pickerHeight === pickerHeight
        && current.scale === scale
        ? current
        : nextLayout);
    };
    updateLayout();
    window.addEventListener('resize', updateLayout);
    window.addEventListener('scroll', updateLayout, true);
    window.visualViewport?.addEventListener('resize', updateLayout);
    window.visualViewport?.addEventListener('scroll', updateLayout);
    return () => {
      window.removeEventListener('resize', updateLayout);
      window.removeEventListener('scroll', updateLayout, true);
      window.visualViewport?.removeEventListener('resize', updateLayout);
      window.visualViewport?.removeEventListener('scroll', updateLayout);
    };
  }, [open, scale, popoverLayout?.width, popoverLayout?.maxHeight, popoverLayout?.pickerHeight]);

  useEffect(() => {
    if (!open) return undefined;
    const closeOutside = (event) => {
      if (!rootRef.current?.contains(event.target) && !popoverRef.current?.contains(event.target)) closePicker();
    };
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closePicker();
      }
    };
    document.addEventListener('pointerdown', closeOutside, true);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside, true);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open, pickerColor, onBlur]);

  const handleChange = (nextColor) => onChange?.(normalizeColorForPicker(nextColor, alpha));
  const Picker = alpha ? HexAlphaColorPicker : HexColorPicker;

  return <>
    <span ref={rootRef} className={`color-swatch-picker ${className}`} {...rest}>
      <button
        ref={triggerRef}
        type="button"
        className={`color-swatch-trigger${open ? ' is-open' : ''}`}
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={ariaLabel || title || 'Choose color'}
        title={title}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={() => setOpen((current) => !current)}
      >
        <span className="color-swatch-face" style={{ backgroundColor: faceColor }} aria-hidden="true" />
        {showValue && <code>{pickerColor}</code>}
        <Pencil strokeWidth={2} className="color-swatch-pencil" aria-hidden="true" />
      </button>
    </span>
    {open && popoverLayout && createPortal(
      <div
        ref={popoverRef}
        className="color-picker-popover"
        data-theme={popoverLayout.theme}
        data-color-theme={popoverLayout.colorTheme}
        data-release-channel={popoverLayout.releaseChannel}
        role="dialog"
        aria-label={title || 'Choose color'}
        style={{
          ...popoverLayout.style,
          left: popoverLayout.left,
          top: popoverLayout.top,
          width: popoverLayout.width,
          maxHeight: popoverLayout.maxHeight,
          '--color-picker-height': `${popoverLayout.pickerHeight}px`,
          transform: `scale(${popoverLayout.scale})`,
          transformOrigin: 'top left'
        }}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <header className="color-picker-popover-header">
          <strong>{title || 'Choose color'}</strong>
          <button type="button" className="color-picker-close" onClick={closePicker} aria-label="Close color picker"><X size={14} /></button>
        </header>
        <Picker color={pickerColor} onChange={handleChange} aria-label={title || 'Color'} />
        <label className="color-picker-hex-row">
          <span>HEX</span>
          <HexColorInput
            color={pickerColor}
            onChange={handleChange}
            prefixed
            alpha={alpha}
            className="color-picker-hex-input"
            aria-label="Hex color value"
            spellCheck={false}
          />
        </label>
      </div>,
      document.body
    )}
  </>;
}
