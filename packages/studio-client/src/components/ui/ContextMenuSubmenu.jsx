import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { getArcUiScale } from '../../core/uiScale.js';
//
export function ContextMenuSubmenu({
  label,
  children,
  ariaLabel = label,
  nativeLabel = label,
  separatorAfter = false,
  keepOpenOnSelect = false,
  onClose,
  maxWidth = 360,
  maxHeight = 320,
  uiScale = getArcUiScale()
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const [placement, setPlacement] = useState({ side: 'right', top: 0, width: maxWidth, maxHeight });
  const submenuRef = useRef(null);
  const panelRef = useRef(null);
  const closeTimerRef = useRef(null);

  useEffect(() => () => {
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
  }, []);

  const updatePlacement = useCallback(() => {
    const submenu = submenuRef.current;
    if (!submenu) return;
    const bounds = submenu.getBoundingClientRect();
    const rightSpace = Math.max(0, (window.innerWidth - bounds.right - 8) / uiScale);
    const leftSpace = Math.max(0, (bounds.left - 8) / uiScale);
    const opensLeft = rightSpace < Math.min(280, maxWidth) && leftSpace > rightSpace;
    const availableWidth = opensLeft ? leftSpace : rightSpace;
    const width = Math.max(1, Math.min(maxWidth, availableWidth));
    const boundedMaxHeight = Math.max(1, Math.min(maxHeight, window.innerHeight / uiScale - 16 / uiScale));
    const panelHeight = (panelRef.current?.getBoundingClientRect().height || 0) / uiScale;
    const maxTop = Math.max(8, window.innerHeight - panelHeight * uiScale - 8);
    const topPx = Math.max(8, Math.min(bounds.top, maxTop));
    setPlacement({ side: opensLeft ? 'left' : 'right', top: (topPx - bounds.top) / uiScale, width, maxHeight: boundedMaxHeight });
  }, [maxHeight, maxWidth, uiScale]);

  useLayoutEffect(() => {
    if (isOpen) updatePlacement();
  }, [isOpen, children, updatePlacement]);

  useEffect(() => {
    if (!isOpen || !panelRef.current) return undefined;
    const observer = new ResizeObserver(updatePlacement);
    observer.observe(panelRef.current);
    return () => observer.disconnect();
  }, [isOpen, updatePlacement]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleResize = () => updatePlacement();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [isOpen, updatePlacement]);

  useEffect(() => {
    if (!isPinned) return undefined;
    const closeForAnotherSubmenu = (event) => {
      if (!(event.target instanceof Element)) return;
      const targetTrigger = event.target.closest('.context-menu-submenu-trigger');
      const menu = submenuRef.current?.parentElement?.closest('[role="menu"]');
      if (!targetTrigger || !menu?.contains(targetTrigger) || submenuRef.current?.contains(targetTrigger)) return;
      setIsPinned(false);
      setIsOpen(false);
    };
    document.addEventListener('click', closeForAnotherSubmenu, true);
    return () => document.removeEventListener('click', closeForAnotherSubmenu, true);
  }, [isPinned]);

  const enterSubmenu = () => {
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    updatePlacement();
    setIsOpen(true);
  };

  const leaveSubmenu = (event) => {
    const relatedTarget = event.relatedTarget;
    if (relatedTarget instanceof Node && submenuRef.current?.contains(relatedTarget)) return;
    if (isPinned) return;
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => {
      setIsOpen(false);
      closeTimerRef.current = null;
    }, 180);
  };

  const content = typeof children === 'function' ? children({ isOpen }) : children;

  return <>
    <div
      ref={submenuRef}
      className={`context-menu-submenu${isOpen ? ' is-open' : ''}${placement.side === 'left' ? ' opens-left' : ''}`}
      data-native-submenu
      data-native-label={nativeLabel}
      aria-label={ariaLabel}
      onPointerEnter={enterSubmenu}
      onPointerLeave={leaveSubmenu}
      onFocusCapture={enterSubmenu}
      onBlurCapture={(event) => {
        if (!isPinned && !event.currentTarget.contains(event.relatedTarget)) leaveSubmenu(event);
      }}
    >
      <button
        type="button"
        role="menuitem"
        className="context-menu-heading context-menu-submenu-trigger"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={() => {
          if (isOpen && isPinned) {
            if (closeTimerRef.current) {
              window.clearTimeout(closeTimerRef.current);
              closeTimerRef.current = null;
            }
            setIsPinned(false);
            setIsOpen(false);
            return;
          }
          enterSubmenu();
          setIsPinned(true);
        }}
      >
        {label}
      </button>
      <div
        ref={panelRef}
        className="context-menu-submenu-panel"
        role="menu"
        data-native-submenu-items
        onPointerEnter={enterSubmenu}
        onPointerLeave={leaveSubmenu}
        onClick={(event) => {
          if (keepOpenOnSelect || !(event.target instanceof Element)) return;
          const item = event.target.closest('button, [role="menuitem"]');
          if (!item || item.closest('[data-native-menu-ignore], .context-menu-submenu-trigger')) return;
          setIsPinned(false);
          setIsOpen(false);
          onClose?.();
        }}
        style={{
          '--context-submenu-top': `${placement.top}px`,
          '--context-submenu-width': `${placement.width}px`,
          '--context-submenu-max-height': `${placement.maxHeight}px`
        }}
      >
        {content}
      </div>
    </div>
    {separatorAfter && <div className="context-menu-separator" data-native-submenu-end role="separator" aria-hidden="true" />}
  </>;
}
