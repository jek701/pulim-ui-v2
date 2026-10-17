import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEventHandler } from 'react';
import { shouldDismissSheet } from '../utils/swipeDismiss';

const findScrollableParent = (target: EventTarget | null, boundary: HTMLElement) => {
  let element = target instanceof HTMLElement ? target : null;
  while (element) {
    const { overflowY } = window.getComputedStyle(element);
    if (element.scrollHeight > element.clientHeight + 1 && /auto|scroll/.test(overflowY)) return element;
    if (element === boundary) break;
    element = element.parentElement;
  }
  return null;
};

type Gesture = {
  startY: number;
  startX: number;
  handoffY: number | null;
  scrollable: HTMLElement | null;
  lastY: number;
  lastAt: number;
  velocity: number;
  pointerId?: number;
  touchId?: number;
};

export const useSwipeDismiss = (onDismiss: () => void | boolean | Promise<void | boolean>) => {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const elementRef = useRef<HTMLElement | null>(null);
  const swipeLayerRef = useRef<HTMLDivElement | null>(null);
  const onDismissRef = useRef(onDismiss);
  const gestureRef = useRef<Gesture | null>(null);

  useEffect(() => { onDismissRef.current = onDismiss; }, [onDismiss]);

  // Move only the outer layer; dragging does not re-render the form or its fields.
  const paint = useCallback((distance: number, dragging: boolean) => {
    const layer = swipeLayerRef.current;
    if (!layer) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    layer.style.transition = dragging || reduce ? 'none' : 'transform 220ms var(--ease-out)';
    layer.style.transform = `translate3d(0, ${distance}px, 0)`;
  }, []);

  const cancelGesture = useCallback(() => {
    gestureRef.current = null;
    paint(0, false);
  }, [paint]);

  const beginGesture = useCallback((x: number, y: number, target: EventTarget | null, pointerId?: number, touchId?: number) => {
    const boundary = elementRef.current;
    if (!boundary || gestureRef.current) return;
    // Range controls own their own drag; pulling them must never move the sheet.
    if (target instanceof Element && target.closest('input[type="range"], [data-no-sheet-drag]')) return;
    const scrollable = findScrollableParent(target, boundary);
    gestureRef.current = {
      startY: y, startX: x, handoffY: scrollable && scrollable.scrollTop > 0 ? null : y,
      scrollable, lastY: y, lastAt: performance.now(), velocity: 0, pointerId, touchId,
    };
  }, []);

  const moveGesture = useCallback((x: number, y: number, preventDefault: () => void) => {
    const gesture = gestureRef.current;
    if (!gesture) return;
    const totalY = y - gesture.startY;
    const totalX = Math.abs(x - gesture.startX);
    if (totalY < -12 || (totalX > Math.abs(totalY) && totalX > 14)) {
      cancelGesture();
      return;
    }
    if (gesture.handoffY === null) {
      if (gesture.scrollable && gesture.scrollable.scrollTop > 0) return;
      gesture.handoffY = y;
      gesture.lastY = y;
      gesture.lastAt = performance.now();
    }
    const distance = Math.max(0, y - gesture.handoffY);
    const now = performance.now();
    const elapsed = now - gesture.lastAt;
    if (elapsed > 0) gesture.velocity = (y - gesture.lastY) / elapsed;
    gesture.lastY = y;
    gesture.lastAt = now;
    if (distance > 4) preventDefault();
    paint(distance, true);
  }, [cancelGesture, paint]);

  const finishGesture = useCallback((y: number) => {
    const gesture = gestureRef.current;
    if (!gesture) return;
    const distance = gesture.handoffY === null ? 0 : Math.max(0, y - gesture.handoffY);
    // A paused finger is no longer a flick. Never reuse an old fast movement.
    const velocity = performance.now() - gesture.lastAt > 100 ? 0 : gesture.velocity;
    gestureRef.current = null;
    if (shouldDismissSheet(distance, velocity)) {
      void Promise.resolve(onDismissRef.current()).then(closed => {
        if (closed === false) paint(0, false);
      });
    } else paint(0, false);
  }, [paint]);

  const swipeRef = useCallback((node: HTMLElement | null) => {
    elementRef.current = node;
    setElement(node);
    if (!node) gestureRef.current = null;
  }, []);

  useEffect(() => {
    if (!element) return;
    const handleTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) { cancelGesture(); return; }
      const touch = event.touches[0];
      beginGesture(touch.clientX, touch.clientY, event.target, undefined, touch.identifier);
    };
    const handleTouchMove = (event: TouchEvent) => {
      if (event.touches.length !== 1) { cancelGesture(); return; }
      const touch = event.touches[0];
      if (gestureRef.current?.touchId !== touch.identifier) return;
      moveGesture(touch.clientX, touch.clientY, () => { if (event.cancelable) event.preventDefault(); });
    };
    const handleTouchEnd = (event: TouchEvent) => {
      const touch = Array.from(event.changedTouches).find(item => item.identifier === gestureRef.current?.touchId);
      if (touch) finishGesture(touch.clientY);
    };
    element.addEventListener('touchstart', handleTouchStart, { passive: true });
    element.addEventListener('touchmove', handleTouchMove, { passive: false });
    element.addEventListener('touchend', handleTouchEnd, { passive: true });
    element.addEventListener('touchcancel', cancelGesture, { passive: true });
    return () => {
      element.removeEventListener('touchstart', handleTouchStart);
      element.removeEventListener('touchmove', handleTouchMove);
      element.removeEventListener('touchend', handleTouchEnd);
      element.removeEventListener('touchcancel', cancelGesture);
    };
  }, [element, beginGesture, cancelGesture, finishGesture, moveGesture]);

  const onPointerDown = useCallback<PointerEventHandler<HTMLElement>>(event => {
    if (event.pointerType === 'touch' || !event.isPrimary || event.button !== 0) return;
    beginGesture(event.clientX, event.clientY, event.target, event.pointerId);
  }, [beginGesture]);
  const onPointerMove = useCallback<PointerEventHandler<HTMLElement>>(event => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const dy = event.clientY - gesture.startY;
    // Capture after an actual downward drag; ordinary clicks still reach buttons.
    if (dy > 4 && Math.abs(event.clientX - gesture.startX) < dy && !event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    moveGesture(event.clientX, event.clientY, () => event.preventDefault());
  }, [moveGesture]);
  const onPointerUp = useCallback<PointerEventHandler<HTMLElement>>(event => {
    if (gestureRef.current?.pointerId === event.pointerId) finishGesture(event.clientY);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }, [finishGesture]);

  return { swipeRef, swipeLayerRef, swipeAreaProps: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: cancelGesture } };
};
