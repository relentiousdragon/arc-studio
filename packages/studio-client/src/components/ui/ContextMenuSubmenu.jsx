import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { getArcUiScale } from '../../core/uiScale.js';
//
export function ContextMenuSubmenu({
  label,
  children,
  ariaLabel = label,
  nativeLabel = label,
  separatorAfter = false,
  keepOpenOnSelect = false,
  scrollable = false,
  onClose,
  maxWidth = 360,
  maxHeight = 320,
  uiScale = getArcUiScale()
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const [scrollDirection, setScrollDirection] = useState(0);
  const [canScrollUp, setCanScrollUp] = useState(false);
  const [canScrollDown, setCanScrollDown] = useState(false);
  const [placement, setPlacement] = useState({ side: 'right', top: 0, width: maxWidth, maxHeight });
  const submenuRef = useRef(null);
  const panelRef = useRef(null);
  const listRef = useRef(null);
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

  const updateScrollState = useCallback(() => {
    const list = listRef.current;
    if (!list || !scrollable) return;
    setCanScrollUp(list.scrollTop > 1);
    setCanScrollDown(list.scrollTop + list.clientHeight < list.scrollHeight - 1);
  }, [scrollable]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    updatePlacement();
    updateScrollState();
  }, [isOpen, children, updatePlacement, updateScrollState]);

  useEffect(() => {
    if (!isOpen || !panelRef.current) return undefined;
    const observer = new ResizeObserver(() => {
      updatePlacement();
      updateScrollState();
    });
    observer.observe(panelRef.current);
    if (listRef.current) observer.observe(listRef.current);
    return () => observer.disconnect();
  }, [isOpen, updatePlacement, updateScrollState]);

  useEffect(() => {
    if (!isOpen || !scrollable || !listRef.current) return undefined;
    const observer = new MutationObserver(updateScrollState);
    observer.observe(listRef.current, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [isOpen, scrollable, updateScrollState]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleResize = () => updatePlacement();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [isOpen, updatePlacement]);

  useEffect(() => {
    if (!isOpen || !scrollDirection || !scrollable) return undefined;
    const timer = window.setInterval(() => {
      if (!listRef.current) return;
      const previousTop = listRef.current.scrollTop;
      listRef.current.scrollTop += scrollDirection * 12;
      if (listRef.current.scrollTop === previousTop) setScrollDirection(0);
    }, 30);
    return () => window.clearInterval(timer);
  }, [isOpen, scrollDirection, scrollable]);

  useEffect(() => {
    if (!isPinned) return undefined;
    const closeForAnotherSubmenu = (event) => {
      if (!(event.target instanceof Element)) return;
      const targetTrigger = event.target.closest('.context-menu-submenu-trigger');
      const menu = submenuRef.current?.parentElement?.closest('[role="menu"]');
      if (!targetTrigger || !menu?.contains(targetTrigger) || submenuRef.current?.contains(targetTrigger)) return;
      setIsPinned(false);
      setIsOpen(false);
      setScrollDirection(0);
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
      setScrollDirection(0);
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
            setScrollDirection(0);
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
        onPointerEnter={enterSubmenu}
        onPointerLeave={leaveSubmenu}
        onClick={(event) => {
          if (keepOpenOnSelect || !(event.target instanceof Element)) return;
          const item = event.target.closest('button, [role="menuitem"]');
          if (!item || item.closest('[data-native-menu-ignore], .context-menu-submenu-trigger')) return;
          setIsPinned(false);
          setIsOpen(false);
          setScrollDirection(0);
          onClose?.();
        }}
        style={{
          '--context-submenu-top': `${placement.top}px`,
          '--context-submenu-width': `${placement.width}px`,
          '--context-submenu-max-height': `${placement.maxHeight}px`
        }}
      >
        {scrollable
          ? <>
            {canScrollUp && <button type="button" className="context-menu-submenu-scroll" data-native-menu-ignore aria-label="Scroll submenu up" onPointerEnter={() => setScrollDirection(-1)} onPointerLeave={() => setScrollDirection(0)} onClick={() => { if (listRef.current) listRef.current.scrollTop -= 120; }}><ChevronUp size={13} /></button>}
            <div ref={listRef} className="context-menu-submenu-list" data-native-submenu-items onScroll={updateScrollState}>{content}</div>
            {canScrollDown && <button type="button" className="context-menu-submenu-scroll" data-native-menu-ignore aria-label="Scroll submenu down" onPointerEnter={() => setScrollDirection(1)} onPointerLeave={() => setScrollDirection(0)} onClick={() => { if (listRef.current) listRef.current.scrollTop += 120; }}><ChevronDown size={13} /></button>}
          </>
          : <div data-native-submenu-items>{content}</div>}
      </div>
    </div>
    {separatorAfter && <div className="context-menu-separator" data-native-submenu-end role="separator" aria-hidden="true" />}
  </>;
}
