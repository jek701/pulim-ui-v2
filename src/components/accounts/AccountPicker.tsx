import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HiCheck, HiChevronDown, HiMagnifyingGlass } from 'react-icons/hi2';
import type { Card } from '../../types';
import { formatAmount } from '../../utils/format';
import styles from './AccountPicker.module.css';

interface Props { label: string; cards: Card[]; value: string; onChange: (id: string) => void; }
export default function AccountPicker({ label, cards, value, onChange }: Props) {
  const { t } = useTranslation();
  const id = useId();
  const details = useRef<HTMLDetailsElement>(null);
  const [search, setSearch] = useState('');
  const selected = cards.find(c => c.id === value);
  const balance = (card: Card) => card.balanceHidden ? '••••••' : formatAmount(card.cardType === 'credit' ? Math.max(0, (card.limit ?? 0) - card.balance) : card.balance, card.currency);
  const matches = cards.filter(card => `${card.name} ${card.bank} ${card.currency}`.toLocaleLowerCase().includes(search.toLocaleLowerCase().trim()));
  return <div className={styles.field}>
    <span id={id} className={styles.label}>{label}</span>
    <details data-account-picker ref={details} className={styles.picker}>
      <summary aria-labelledby={id + ' ' + id + '-value'}>
        <span id={id + '-value'}>{selected?.name || t('add_transaction.account_select')}{selected && <small>{balance(selected)} · {t(selected.cardType === 'credit' ? 'accounts.available' : 'add_transaction.account_balance')}</small>}</span>
        <HiChevronDown size={16} aria-hidden />
      </summary>
      <div className={styles.panel}>
        <label className={styles.search}><HiMagnifyingGlass size={18}/><input type="search" aria-label={t('add_transaction.account_search')} placeholder={t('add_transaction.account_search')} value={search} onChange={event => setSearch(event.target.value)}/></label>
        <div className={styles.options}>
          {matches.map(card => <button key={card.id} type="button" aria-pressed={card.id === value} onClick={() => {
            onChange(card.id); setSearch('');
            if (details.current) { details.current.open = false; details.current.querySelector('summary')?.focus(); }
          }}>
            <span><strong>{card.name}</strong><small>{card.bank || t(`accounts.type_${card.cardType}_title`)} · {card.currency}</small></span>
            <span className={styles.amount}>{balance(card)}<small>{t(card.cardType === 'credit' ? 'accounts.available' : 'add_transaction.account_balance')}</small></span>
            {value === card.id && <HiCheck size={17} aria-hidden/>}
          </button>)}
          {!matches.length && <p className={styles.empty}>{t('add_transaction.account_no_results')}</p>}
        </div>
      </div>
    </details>
  </div>;
}
