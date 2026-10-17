import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { HiXMark } from 'react-icons/hi2';
import { useTranslation } from 'react-i18next';
import { useModalClose } from '../hooks/useModalClose';
import { useSwipeDismiss } from '../hooks/useSwipeDismiss';
import { useDialogFocus } from '../hooks/useDialogFocus';
import styles from './Modal.module.css';
import { useConfirm } from './ConfirmDialog';

interface Props {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  beforeClose?: () => boolean | Promise<boolean>;
  draft?: unknown;
}

const Modal: React.FC<Props> = ({ title, onClose, children, footer, beforeClose, draft }) => {
  const { t } = useTranslation();
  const titleId = useId();
  const initialDraft = useRef(JSON.stringify(draft));
  const { confirm, node: discardNode } = useConfirm();
  const guard = async () => {
    if (beforeClose && !(await beforeClose())) return false;
    if (draft === undefined || initialDraft.current === JSON.stringify(draft)) return true;
    return confirm({
      title: t('add_transaction.discard_title'),
      detail: t('add_transaction.discard_detail'),
      confirmLabel: t('add_transaction.discard_confirm'),
      cancelLabel: t('common.cancel'),
    });
  };
  const { isClosing, requestClose } = useModalClose(onClose, 240, guard);
  const dialogRef = useDialogFocus(requestClose);
  const { swipeRef, swipeAreaProps, swipeLayerRef } = useSwipeDismiss(requestClose);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previousOverflow; };
  }, []);

  return <>{createPortal(
    <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} className={`${styles.overlay} ${isClosing ? styles.overlayClosing : ''}`} onClick={requestClose}>
      <div className={styles.swipeLayer} ref={swipeLayerRef}>
        <div
          ref={swipeRef}
          className={`${styles.sheet} ${isClosing ? styles.sheetClosing : ''}`}
          onClick={e => e.stopPropagation()}
          {...swipeAreaProps}
        >
          <div className={styles.swipeArea}>
            <div className={styles.handle} />
            <div className={styles.header}>
              <h2 id={titleId}>{title}</h2>
              <button className={styles.close} aria-label={t('common.close')} onClick={requestClose}><HiXMark size={20} /></button>
            </div>
          </div>
          <div className={styles.body}>{children}</div>
          {footer && <div className={styles.footer}>{footer}</div>}
        </div>
      </div>
    </div>,
    document.body,
  )}{discardNode}</>;
};

export default Modal;
