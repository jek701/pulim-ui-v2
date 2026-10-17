import { useCallback, useEffect, useRef, useState } from 'react';

export const useModalClose = (onClose: () => void, duration = 240, beforeClose?: () => boolean | Promise<boolean>) => {
  const [isClosing, setIsClosing] = useState(false);
  const closingRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const onCloseRef = useRef(onClose);
  const guardRef = useRef(beforeClose);
  const pendingRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    onCloseRef.current = onClose;
    guardRef.current = beforeClose;
  }, [onClose, beforeClose]);

  const requestClose = useCallback(async (instant?: unknown) => {
    if (closingRef.current || pendingRef.current) return false;
    if (guardRef.current) {
      pendingRef.current = true;
      try {
        if (!(await guardRef.current()) || !mountedRef.current) return false;
      } finally {
        pendingRef.current = false;
      }
    }
    closingRef.current = true;
    setIsClosing(true);

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    timerRef.current = window.setTimeout(() => onCloseRef.current(), reducedMotion || instant === true ? 0 : duration);
    return true;
  }, [duration]);

  const resetClose = useCallback(() => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = null;
    closingRef.current = false;
    setIsClosing(false);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  return { isClosing, requestClose, resetClose };
};
