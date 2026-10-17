import { useTranslation } from 'react-i18next';
import { HiBanknotes, HiCreditCard, HiChevronRight } from 'react-icons/hi2';
import type { Card } from '../../types';
import { resolveAccountColor } from '../../utils/accountColors';
import { formatAmount } from '../../utils/format';
import styles from '../FinanceRow.module.css';

export default function AccountRow({ card, hidden = false, showChevron = true }: { card: Card; hidden?: boolean; showChevron?: boolean }) {
  const { t } = useTranslation();
  const credit = card.cardType === 'credit';
  const amount = credit ? Math.max(0, (card.limit ?? 0) - card.balance) : card.balance;
  const color = resolveAccountColor(card);
  return <div className={styles.row}>
    <span className={styles.icon} style={{ color: color.to, background: `color-mix(in srgb, ${color.from} 18%, var(--surface))` }}>
      {card.cardType === 'cash' ? <HiBanknotes size={22} /> : <HiCreditCard size={22} />}
    </span>
    <div className={styles.main}>
      <strong>{card.name}</strong>
      <span>{card.ownerName ? `${card.ownerName} · ` : ''}{card.bank || t(`accounts.type_${card.cardType}_title`)} · {card.currency}</span>
      {!credit && card.includeInTotalBalance === false && <small>{t('accounts.excluded_chip')}</small>}
      {card.familyAccess?.enabled && <small>{t('family.connected_chip')}</small>}
    </div>
    <div className={styles.value}>
      <strong>{hidden || card.balanceHidden ? '••••••' : formatAmount(amount, card.currency)}</strong>
      {credit && <span>{t('accounts.available')}</span>}
    </div>
    {showChevron && <HiChevronRight size={15} className={styles.chevron} aria-hidden />}
  </div>;
}
