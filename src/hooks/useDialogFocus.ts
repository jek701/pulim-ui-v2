import { useCallback, useLayoutEffect, useRef, useState } from 'react';

type Entry = { root: HTMLElement; opener: HTMLElement | null };
const dialogs: Entry[] = [];
let pageOpener: HTMLElement | null = null;
const originalInert = new Map<HTMLElement, boolean>();
const syncInert = () => {
  const top = dialogs.at(-1)?.root;
  for (const node of Array.from(document.body.children)) {
    if (!(node instanceof HTMLElement)) continue;
    if (!originalInert.has(node)) originalInert.set(node, node.inert);
    node.inert = top ? node !== top && !node.contains(top) : originalInert.get(node)!;
  }
  if (!top) originalInert.clear();
};
const focusable = (root: HTMLElement) => Array.from(root.querySelectorAll<HTMLElement>(
  'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [tabindex]:not([tabindex="-1"])',
)).filter(node => !node.closest('[inert]') && node.getClientRects().length > 0);

export const useDialogFocus = (onClose: (instant?: boolean) => void) => {
  const [root, setRoot] = useState<HTMLElement | null>(null);
  const closeRef = useRef(onClose);
  const openerRef = useRef<HTMLElement | null>(document.activeElement instanceof HTMLElement ? document.activeElement : null);
  useLayoutEffect(() => { closeRef.current = onClose; }, [onClose]);
  const dialogRef = useCallback((node: HTMLElement | null) => {
    if (node) {
      // Capture at render, before descendant autoFocus commits.
      const active = openerRef.current;
      if (active && active !== document.body && !active.closest('[role="dialog"]')) pageOpener = active;
      openerRef.current = active && active !== document.body ? active : pageOpener;
    }
    setRoot(node);
  }, []);
  useLayoutEffect(() => {
    if (!root) return;
    const entry = { root, opener: openerRef.current };
    dialogs.push(entry);
    syncInert();
    (focusable(root)[0] ?? root).focus({ preventScroll: true });
    const handleKey = (event: KeyboardEvent) => {
      if (dialogs.at(-1) !== entry) return;
      if (event.key === 'Escape') {
        event.preventDefault(); event.stopImmediatePropagation();
        const picker = root.querySelector<HTMLDetailsElement>('details[data-account-picker][open]');
        if (picker) { picker.open = false; picker.querySelector('summary')?.focus(); return; }
        closeRef.current(true);
      }
      if (event.key !== 'Tab') return;
      const items = focusable(root);
      const first = items[0]; const last = items.at(-1);
      if (!first || !last) { event.preventDefault(); root.focus(); return; }
      if (event.shiftKey && (document.activeElement === first || !root.contains(document.activeElement))) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !root.contains(document.activeElement))) {
        event.preventDefault(); first.focus();
      }
    };
    document.addEventListener('keydown', handleKey, true);
    return () => {
      document.removeEventListener('keydown', handleKey, true);
      dialogs.splice(dialogs.indexOf(entry), 1);
      syncInert();
      // Wait for React to remove the closing portal and restore its parent.
      queueMicrotask(() => {
        const parent = dialogs.at(-1)?.root;
        const opener = entry.opener;
        if (opener?.isConnected && !opener.closest('[inert]') && (!parent || parent.contains(opener))) {
          opener.focus({ preventScroll: true });
        } else if (parent) (focusable(parent)[0] ?? parent).focus({ preventScroll: true });
        else if (pageOpener?.isConnected && !pageOpener.closest('[inert]')) pageOpener.focus({ preventScroll: true });
      });
    };
  }, [root]);
  return dialogRef;
};
