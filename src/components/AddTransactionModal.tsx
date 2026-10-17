import {useState, useMemo, useRef} from 'react';
import {
    HiCheck,
    HiCreditCard,
    HiArrowsUpDown,
    HiBars3,
    HiMagnifyingGlass,
    HiChevronDown,
    HiBanknotes,
    HiBuildingLibrary,
    HiXMark,
    HiPlus,
    HiLockClosed,
} from 'react-icons/hi2';
import {useTranslation} from 'react-i18next';
import {
    DndContext,
    closestCenter,
    PointerSensor,
    TouchSensor,
    useSensor,
    useSensors,
    type DragEndEvent,
} from '@dnd-kit/core';
import {
    SortableContext,
    useSortable,
    verticalListSortingStrategy,
    arrayMove,
} from '@dnd-kit/sortable';
import {CSS} from '@dnd-kit/utilities';
import Modal from './Modal';
import {Input, Textarea} from './FormField';
import {NumberInput} from './NumberInput';
import type {Category, Subcategory, Currency, Card, Transaction, CardType} from '../types';
import type {NewTransaction} from '../hooks/useTransactions';
import type {NewCategory, NewSubcategory} from '../hooks/useCategories';
import {CURRENCIES} from '../utils/currencies';
import {getRateToBase, BASE_CURRENCY} from '../utils/nbuRates';
import {formatAmount, toDateInput} from '../utils/format';
import {useCategoryName} from '../utils/categoryName';
import {useConfirm} from './ConfirmDialog';
import {rankCategoriesByUsage, suggestTransactionAmounts} from '../utils/transactionSuggestions';
import {useEntitlements} from '../hooks/useEntitlements';
import {usePremiumGate} from './PremiumLock';
import EmojiInput from './EmojiInput';
import styles from './AddTransactionModal.module.css';

const CATEGORY_COLORS = ['#30D158', '#0A84FF', '#5E5CE6', '#BF5AF2', '#FF9F0A', '#FF375F', '#FF453A', '#5AC8FA', '#FFD60A', '#636366'];
const CATEGORY_ICONS = ['🍔', '🚗', '🛍️', '💡', '🎮', '🏥', '📚', '🏠', '✈️', '💈', '📦', '🏦', '💼', '💻', '📈', '🎁'];

function applyOrder(cards: Card[], order: string[]): Card[] {
    if (!order.length) return cards;
    return [...cards].sort((a, b) => {
        const ai = order.indexOf(a.id);
        const bi = order.indexOf(b.id);
        if (ai === -1 && bi === -1) return 0;
        if (ai === -1) return 1;
        if (bi === -1) return -1;
        return ai - bi;
    });
}

interface SortableCardItemProps {
    card: Card;
}

function SortableCardItem({card}: SortableCardItemProps) {
    const {t} = useTranslation();
    const {attributes, listeners, setNodeRef, transform, transition, isDragging} = useSortable({id: card.id});

    const style = {
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.5 : 1,
    };

    return (
        <div ref={setNodeRef} style={style} className={styles.reorderItem}>
            <HiCreditCard size={14} className={styles.reorderCardIcon}/>
            <span className={styles.reorderName}>{card.name}</span>
            <span className={styles.reorderCur}>{card.currency}</span>
            <button
                className={styles.dragHandle}
                {...attributes}
                {...listeners}
                type="button"
                aria-label={t('add_transaction.drag_to_reorder')}
            >
                <HiBars3 size={18}/>
            </button>
        </div>
    );
}

interface Props {
    categories: Category[];
    subcategories: Subcategory[];
    transactions: Transaction[];
    cards: Card[];
    cardOrder: string[];
    userId?: string;
    initialData?: Transaction;
    onAdd: (data: NewTransaction) => Promise<void>;
    onClose: () => void;
    onReturn?: () => void;
    onSaveCardOrder: (ids: string[]) => Promise<void>;
    onAddCategory?: (data: NewCategory) => Promise<Category>;
    onAddSubcategory?: (data: NewSubcategory) => Promise<Subcategory>;
    recentCardIds?: string[];
}

const AddTransactionModal: React.FC<Props> = ({
                                                  categories, subcategories, transactions, cards, cardOrder, initialData,
                                                  onAdd, onClose, onReturn, onSaveCardOrder, onAddCategory, onAddSubcategory,
                                                  recentCardIds = [],
                                              }) => {
    const {t, i18n} = useTranslation();
    const categoryName = useCategoryName();
    const {confirm, node: confirmNode} = useConfirm();
    const {isPremium} = useEntitlements();
    const premiumGate = usePremiumGate();
    const editing = !!initialData;
    const [type, setType] = useState<'income' | 'expense'>(initialData?.type ?? 'expense');
    const [amount, setAmount] = useState(initialData ? String(initialData.amount) : '');
    const [currency, setCurrency] = useState<Currency>(initialData?.currency ?? 'UZS');
    const [categoryId, setCategoryId] = useState(initialData?.categoryId ?? '');
    const [subcategoryId, setSubcategoryId] = useState(initialData?.subcategoryId ?? '');
    const [cardId, setCardId] = useState(initialData?.cardId ?? (cards.length === 1 ? cards[0].id : ''));
    const [date, setDate] = useState(initialData ? toDateInput(initialData.date) : toDateInput(Date.now()));
    const [comment, setComment] = useState(initialData?.comment ?? '');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [showReorder, setShowReorder] = useState(false);
    const [showCardPicker, setShowCardPicker] = useState(false);
    const [cardSearch, setCardSearch] = useState('');
    const [showAllCategories, setShowAllCategories] = useState(false);
    const [showDetails, setShowDetails] = useState(Boolean(initialData?.comment)
        || Boolean(initialData && toDateInput(initialData.date) !== toDateInput(Date.now())));
    const [showAddCategory, setShowAddCategory] = useState(false);
    const [categoryForm, setCategoryForm] = useState<NewCategory>({
        name: '',
        icon: '📦',
        color: '#5E5CE6',
        type: 'expense',
    });
    const [showAddSubcategory, setShowAddSubcategory] = useState(false);
    const [subcategoryName, setSubcategoryName] = useState('');
    const [subcategorySaving, setSubcategorySaving] = useState(false);
    const [subcategoryError, setSubcategoryError] = useState('');
    const [categorySaving, setCategorySaving] = useState(false);
    const [categoryError, setCategoryError] = useState('');

    const initialSnapshot = useRef(JSON.stringify({
        type: initialData?.type ?? 'expense',
        amount: initialData ? String(initialData.amount) : '',
        currency: initialData?.currency ?? 'UZS',
        categoryId: initialData?.categoryId ?? '',
        subcategoryId: initialData?.subcategoryId ?? '',
        cardId: initialData?.cardId ?? (cards.length === 1 ? cards[0].id : ''),
        date: initialData ? toDateInput(initialData.date) : toDateInput(Date.now()),
        comment: initialData?.comment ?? '',
    }));
    const isDirty = JSON.stringify({ type, amount, currency, categoryId, subcategoryId, cardId, date, comment })
        !== initialSnapshot.current;

    /**
     * Closing with edits in progress used to discard them without a word. Ask first —
     * the transaction data itself was never at risk, but the typing was.
     */
    const canClose = async () => {
        if (showAddCategory || showAddSubcategory || premiumGate.isOpen) return false;
        if (!isDirty || saving) return true;
        const ok = await confirm({
            title: t('add_transaction.discard_title'),
            detail: t('add_transaction.discard_detail'),
            confirmLabel: t('add_transaction.discard_confirm'),
        });
        return ok;
    };

    const sortedCards = useMemo(() => applyOrder(cards, cardOrder), [cards, cardOrder]);
    const selectedCard = useMemo(() => cards.find(card => card.id === cardId), [cards, cardId]);

    const recentCards = useMemo(() => {
        const byId = new Map(sortedCards.map(card => [card.id, card]));
        return recentCardIds.map(id => byId.get(id)).filter((card): card is Card => Boolean(card)).slice(0, 3);
    }, [recentCardIds, sortedCards]);

    const cardGroups = useMemo(() => {
        const query = cardSearch.trim().toLocaleLowerCase();
        const matches = sortedCards.filter(card => {
            if (!query) return true;
            return [card.name, card.bank, card.currency, card.cardType, t(`add_transaction.account_${card.cardType}`)]
                .some(value => value.toLocaleLowerCase().includes(query));
        });
        const recentIds = new Set(query ? [] : recentCards.map(card => card.id));
        const group = (type: CardType) => matches.filter(card => card.cardType === type && !recentIds.has(card.id));
        return {
            recent: query ? [] : recentCards,
            debit: group('debit'),
            credit: group('credit'),
            cash: group('cash'),
        };
    }, [cardSearch, recentCards, sortedCards, t]);

    const sensors = useSensors(
        useSensor(PointerSensor, {activationConstraint: {distance: 5}}),
        useSensor(TouchSensor, {activationConstraint: {delay: 150, tolerance: 5}})
    );

    const handleDragEnd = (event: DragEndEvent) => {
        const {active, over} = event;
        if (!over || active.id === over.id) return;
        const oldIndex = sortedCards.findIndex(c => c.id === active.id);
        const newIndex = sortedCards.findIndex(c => c.id === over.id);
        const newOrder = arrayMove(sortedCards, oldIndex, newIndex).map(c => c.id);
        onSaveCardOrder(newOrder);
    };

    const filteredCats = useMemo(() => rankCategoriesByUsage(
        categories.filter(category => category.type === type || category.type === 'both'),
        transactions,
        type,
    ), [categories, transactions, type]);
    const visibleCats = showAllCategories ? filteredCats : (() => {
        const first = filteredCats.slice(0, 6);
        const selected = filteredCats.find(cat => cat.id === categoryId);
        return selected && !first.includes(selected) ? [...first.slice(0, 5), selected] : first;
    })();
    const amountSuggestions = useMemo(() => suggestTransactionAmounts(
        transactions,
        type,
        currency,
        categoryId,
    ), [categoryId, currency, transactions, type]);
    const filteredSubs = subcategories.filter(s => s.categoryId === categoryId);
    const cardRequired = cards.length > 0;
    const canSave = !!amount && parseFloat(amount) > 0 && !!categoryId && (!cardRequired || !!cardId);
    // Name the first missing requirement rather than leaving the dimmed button
    // unexplained.
    const missingRequirement = !amount || parseFloat(amount) <= 0
        ? t('add_transaction.missing_amount')
        : !categoryId
            ? t('add_transaction.missing_category')
            : cardRequired && !cardId
                ? t('add_transaction.missing_account')
                : null;

    const selectCard = (id: string) => {
        setCardId(id);
        const card = cards.find(c => c.id === id);
        if (card) setCurrency(card.currency);
        setShowCardPicker(false);
        setCardSearch('');
    };

    const cardIcon = (card: Card) => {
        if (card.cardType === 'cash') return <HiBanknotes size={18}/>;
        if (card.cardType === 'credit') return <HiCreditCard size={18}/>;
        return <HiBuildingLibrary size={18}/>;
    };

    const accountDisplayAmount = (card: Card) => card.cardType === 'credit'
        ? Math.max((card.limit ?? card.balance) - card.balance, 0)
        : card.balance;

    const accountOwnerLabel = (card: Card) => card.isHouseholdAccount
        ? t('family.shared_money')
        : card.ownerName
            ? t('family.member_card', {name: card.ownerName})
            : '';

    const accountAmountLabel = (card: Card) => card.balanceHidden
        ? '••••••'
        : formatAmount(accountDisplayAmount(card), card.currency);

    const renderCardOption = (card: Card) => (
        <button
            type="button"
            key={card.id}
            className={`${styles.accountOption} ${cardId === card.id ? styles.accountOptionActive : ''}`}
            onClick={() => selectCard(card.id)}
        >
            <span className={`${styles.accountIcon} ${styles[`accountIcon_${card.cardType}`]}`}>
                {cardIcon(card)}
            </span>
            <span className={styles.accountMain}>
                <span className={styles.accountName}>{card.name}</span>
                <span className={styles.accountMeta}>
                    {t(`add_transaction.account_${card.cardType}`)}{card.bank ? ` · ${card.bank}` : ''}
                    {accountOwnerLabel(card) ? ` · ${accountOwnerLabel(card)}` : ''}
                </span>
            </span>
            <span className={styles.accountAmount}>
                <span>{accountAmountLabel(card)}</span>
                <small>{card.balanceHidden ? t('family.balance_hidden') : t(card.cardType === 'credit' ? 'add_transaction.account_available' : 'add_transaction.account_balance')}</small>
            </span>
            {cardId === card.id && <HiCheck className={styles.accountCheck} size={18}/>}
        </button>
    );

    const renderCardGroup = (title: string, groupCards: Card[]) => {
        if (!groupCards.length) return null;
        return (
            <section className={styles.accountGroup}>
                <p className={styles.accountGroupTitle}>{title}</p>
                <div className={styles.accountGroupList}>{groupCards.map(renderCardOption)}</div>
            </section>
        );
    };

    const openAddCategory = () => {
        if (!isPremium) {
            premiumGate.open('categories');
            return;
        }
        setCategoryForm({
            name: '',
            icon: type === 'income' ? '💰' : '📦',
            color: '#5E5CE6',
            type,
        });
        setCategoryError('');
        setShowAddCategory(true);
    };

    const handleAddCategory = async () => {
        if (!onAddCategory || !categoryForm.name.trim() || categorySaving) return;
        setCategorySaving(true);
        setCategoryError('');
        try {
            const category = await onAddCategory({...categoryForm, name: categoryForm.name.trim()});
            setCategoryId(category.id);
            setSubcategoryId('');
            setShowAddCategory(false);
        } catch {
            setCategoryError(t('common.error_save'));
        } finally {
            setCategorySaving(false);
        }
    };

    const handleAddSubcategory = async () => {
        if (!onAddSubcategory || !categoryId || !subcategoryName.trim() || subcategorySaving) return;
        setSubcategorySaving(true);
        setSubcategoryError('');
        try {
            const subcategory = await onAddSubcategory({categoryId, name: subcategoryName.trim()});
            setSubcategoryId(subcategory.id);
            setShowAddSubcategory(false);
        } catch {
            setSubcategoryError(t('common.error_save'));
        } finally {
            setSubcategorySaving(false);
        }
    };

    const handleSave = async () => {
        if (!canSave) return;
        setSaving(true);
        setError('');
        try {
            const amt = parseFloat(amount);
            const txDate = new Date(date).getTime();
            let baseAmount: number | undefined;
            let fxRate: number | undefined;
            let fxRateSource: 'NBU' | 'manual' | undefined;
            if (currency !== BASE_CURRENCY) {
                const rate = await getRateToBase(currency, txDate);
                if (rate && rate > 0) {
                    fxRate = rate;
                    baseAmount = Math.round(amt * rate);
                    fxRateSource = 'NBU';
                }
            }
            await onAdd({
                amount: amt,
                currency,
                type,
                categoryId,
                subcategoryId: subcategoryId || undefined,
                cardId: cardId || undefined,
                comment: comment.trim() || undefined,
                date: txDate,
                baseAmount,
                fxRate,
                fxRateSource,
            });
            onClose();
        } catch (err: unknown) {
            const e = err as { message?: string };
            setError(e.message ?? 'Failed to save. Please try again.');
        } finally {
            setSaving(false);
        }
    };

    return (
        <>
            <Modal
            title={editing ? t('add_transaction.title_edit') : t('add_transaction.title_new')}
            onClose={onClose}
            beforeClose={canClose}
            footer={
                <>
                    {error && <p className={styles.errorMsg}>{error}</p>}
                    {!error && !saving && missingRequirement && (
                        <p className={styles.missingHint} role="status">{missingRequirement}</p>
                    )}
                    <button
                        className={`${styles.saveBtn} ${!canSave || saving ? styles.disabled : ''}`}
                        onClick={handleSave}
                        disabled={!canSave || saving}
                    >
                        <HiCheck size={18}/>
                        {saving ? t('common.saving') : editing ? t('add_transaction.btn_update') : t('add_transaction.btn_save')}
                    </button>
                </>
            }
        >
            {/* Type toggle */}
            <div className={styles.typeRow}>
                <button
                    className={`${styles.typeBtn} ${type === 'expense' ? styles.expenseActive : ''}`}
                    aria-pressed={type === 'expense'}
                    onClick={() => {
                        setType('expense');
                        setCategoryId('');
                        setSubcategoryId('');
                    }}
                >
                    {t('add_transaction.type_expense')}
                </button>
                <button
                    className={`${styles.typeBtn} ${type === 'income' ? styles.incomeActive : ''}`}
                    aria-pressed={type === 'income'}
                    onClick={() => {
                        setType('income');
                        setCategoryId('');
                        setSubcategoryId('');
                    }}
                >
                    {t('add_transaction.type_income')}
                </button>
                {!editing && onReturn && (
                    <button
                        className={`${styles.typeBtn} ${styles.returnBtn}`}
                        onClick={async () => { if (await canClose()) onReturn?.(); }}
                    >
                        {t('add_transaction.type_return')}
                    </button>
                )}
            </div>

            {/* Amount + currency */}
            <div className={styles.amountRow}>
                <NumberInput
                    className={styles.amountInput}
                    aria-label={t('common.amount')}
                    placeholder="0"
                    value={amount}
                    onChange={setAmount}
                />
                <select
                    className={styles.currencyPick}
                    aria-label={t('common.currency')}
                    value={currency}
                    onChange={e => setCurrency(e.target.value as Currency)}
                >
                    {CURRENCIES.map(c => <option key={c.code} value={c.code}>{c.code}</option>)}
                </select>
            </div>
            <div className={styles.amountSuggestions} aria-label={t('add_transaction.amount_suggestions')}>
                {amountSuggestions.map(suggestion => {
                    const label = new Intl.NumberFormat(i18n.language, {
                        notation: 'compact',
                        maximumFractionDigits: 1,
                    }).format(suggestion);
                    return (
                        <button
                            type="button"
                            key={suggestion}
                            className={`${styles.amountSuggestion} ${Number(amount) === suggestion ? styles.amountSuggestionActive : ''}`}
                            onClick={() => setAmount(String(suggestion))}
                            aria-label={formatAmount(suggestion, currency)}
                        >
                            {label}
                        </button>
                    );
                })}
            </div>

            {/* Card picker */}
            {cards.length > 0 && (
                <div>
                    <div className={styles.cardLabelRow}>
                        <p className={styles.fieldLabel}>
                            {t(type === 'expense' ? 'add_transaction.account_from' : 'add_transaction.account_to')}
                            {' '}<span className={styles.required}>*</span>
                        </p>
                    </div>

                    {showReorder ? (
                        <div className={styles.reorderPanel}>
                            <div className={styles.reorderHeader}>
                                <span><HiArrowsUpDown size={15}/>{t('add_transaction.reorder_accounts')}</span>
                                <button type="button" onClick={() => setShowReorder(false)}>{t('common.done')}</button>
                            </div>
                            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                                <SortableContext items={sortedCards.map(c => c.id)} strategy={verticalListSortingStrategy}>
                                    <div className={styles.reorderList}>
                                        {sortedCards.map(card => (
                                            <SortableCardItem key={card.id} card={card}/>
                                        ))}
                                    </div>
                                </SortableContext>
                            </DndContext>
                        </div>
                    ) : (
                        <div className={styles.accountPickerWrap}>
                            <button
                                type="button"
                                className={`${styles.accountSelect} ${showCardPicker ? styles.accountSelectOpen : ''}`}
                                onClick={() => setShowCardPicker(open => !open)}
                                aria-expanded={showCardPicker}
                            >
                                {selectedCard ? (
                                    <>
                                        <span className={`${styles.accountIcon} ${styles[`accountIcon_${selectedCard.cardType}`]}`}>
                                            {cardIcon(selectedCard)}
                                        </span>
                                        <span className={styles.accountMain}>
                                            <span className={styles.accountName}>{selectedCard.name}</span>
                                            <span className={styles.accountMeta}>
                                                {t(`add_transaction.account_${selectedCard.cardType}`)}
                                                {selectedCard.bank ? ` · ${selectedCard.bank}` : ''}
                                                {accountOwnerLabel(selectedCard) ? ` · ${accountOwnerLabel(selectedCard)}` : ''} · {selectedCard.currency}
                                            </span>
                                        </span>
                                        <span className={styles.selectedAmount}>
                                            {accountAmountLabel(selectedCard)}
                                        </span>
                                    </>
                                ) : (
                                    <>
                                        <span className={`${styles.accountIcon} ${styles.accountIconEmpty}`}><HiCreditCard size={18}/></span>
                                        <span className={styles.accountPlaceholder}>{t('add_transaction.account_select')}</span>
                                    </>
                                )}
                                <HiChevronDown className={`${styles.accountChevron} ${showCardPicker ? styles.accountChevronOpen : ''}`} size={18}/>
                            </button>

                            {showCardPicker && (
                                <div className={styles.accountPicker}>
                                    <div className={styles.accountSearch}>
                                        <HiMagnifyingGlass size={18}/>
                                        <input
                                            type="search"
                                            aria-label={t('add_transaction.account_search')}
                                            value={cardSearch}
                                            onChange={event => setCardSearch(event.target.value)}
                                            placeholder={t('add_transaction.account_search')}
                                        />
                                        {cardSearch && (
                                            <button type="button" onClick={() => setCardSearch('')} aria-label={t('common.close')}>
                                                <HiXMark size={17}/>
                                            </button>
                                        )}
                                    </div>

                                    <div className={styles.accountResults}>
                                        {renderCardGroup(t('add_transaction.account_recent'), cardGroups.recent)}
                                        {renderCardGroup(t('add_transaction.account_debit'), cardGroups.debit)}
                                        {renderCardGroup(t('add_transaction.account_credit'), cardGroups.credit)}
                                        {renderCardGroup(t('add_transaction.account_cash'), cardGroups.cash)}
                                        {!cardGroups.recent.length && !cardGroups.debit.length && !cardGroups.credit.length && !cardGroups.cash.length && (
                                            <p className={styles.accountEmpty}>{t('add_transaction.account_no_results')}</p>
                                        )}
                                    </div>
                                    {cards.length > 1 && (
                                        <button
                                            type="button"
                                            className={styles.accountReorderAction}
                                            onClick={() => {
                                                setShowCardPicker(false);
                                                setShowReorder(true);
                                            }}
                                        >
                                            <HiArrowsUpDown size={15}/>
                                            {t('add_transaction.reorder_accounts')}
                                        </button>
                                    )}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            )}

            {/* Categories */}
            <div>
                <div className={styles.categoryHeader}>
                    <p className={styles.fieldLabel}>{t('add_transaction.category_label')}</p>
                    {filteredCats.length > 6 && <button type="button" aria-expanded={showAllCategories}
                        onClick={() => setShowAllCategories(value => !value)}>
                        {t(showAllCategories ? 'ui.fewer_categories' : 'ui.all_categories')}
                    </button>}
                </div>
                <div className={styles.catGrid}>
                    {visibleCats.map(cat => (
                        <button
                            key={cat.id}
                            aria-pressed={categoryId === cat.id}
                            className={`${styles.catItem} ${categoryId === cat.id ? styles.catActive : ''}`}
                            style={categoryId === cat.id ? {borderColor: cat.color} : {}}
                            onClick={() => {
                                setCategoryId(cat.id);
                                setSubcategoryId('');
                            }}
                        >
              <span className={styles.catIcon} style={{background: cat.color + '22'}}>
                {cat.icon}
              </span>
                            <span className={styles.catName}>{categoryName(cat)}</span>
                        </button>
                    ))}
                    {onAddCategory && (showAllCategories || filteredCats.length <= 6) && (
                        <button
                            type="button"
                            className={`${styles.catItem} ${styles.addCategoryItem}`}
                            onClick={openAddCategory}
                        >
                            <span className={`${styles.catIcon} ${styles.addCategoryIcon}`}>
                                {isPremium ? <HiPlus size={22}/> : <HiLockClosed size={17}/>}
                            </span>
                            <span className={styles.catName}>{t('settings.btn_add_category')}</span>
                        </button>
                    )}
                </div>
            </div>

            {/* Subcategories */}
            {categoryId && (filteredSubs.length > 0 || onAddSubcategory) && (
                <div>
                    <p className={styles.fieldLabel}>{t('add_transaction.subcategory_label')}</p>
                    <div className={styles.subRow}>
                        <button
                            className={`${styles.subChip} ${!subcategoryId ? styles.subActive : ''}`}
                            onClick={() => setSubcategoryId('')}
                        >
                            {t('add_transaction.subcategory_none')}
                        </button>
                        {filteredSubs.map(s => (
                            <button
                                key={s.id}
                                className={`${styles.subChip} ${subcategoryId === s.id ? styles.subActive : ''}`}
                                onClick={() => setSubcategoryId(s.id)}
                            >
                                {s.name}
                            </button>
                        ))}
                        {onAddSubcategory && (
                            <button
                                type="button"
                                className={styles.subChip}
                                onClick={() => {
                                    if (!isPremium) { premiumGate.open('categories'); return; }
                                    setSubcategoryName('');
                                    setSubcategoryError('');
                                    setShowAddSubcategory(true);
                                }}
                                aria-label={t('settings.btn_add_subcategory_save')}
                            >
                                {isPremium ? <HiPlus size={16}/> : <HiLockClosed size={16}/>}
                                {t('settings.btn_add_subcategory_save')}
                            </button>
                        )}
                    </div>
                </div>
            )}

            <button type="button" className={styles.detailsToggle} aria-expanded={showDetails}
                onClick={() => setShowDetails(value => !value)}>
                <span>{t('ui.transaction_details')}</span>
                <HiChevronDown size={18} style={{ transform: showDetails ? 'rotate(180deg)' : undefined }} />
            </button>
            {showDetails && <div className={styles.detailsFields}>
                <Input label={t('common.date')} type="date" value={date} onChange={e => setDate(e.target.value)}/>
                <Textarea label={t('add_transaction.comment_placeholder')}
                    placeholder={t('add_transaction.comment_placeholder')} value={comment}
                    onChange={e => setComment(e.target.value)} rows={2}/>
            </div>}
                {confirmNode}
            </Modal>

            {showAddCategory && (
                <Modal
                    title={t('settings.modal_new_category')}
                    draft={categoryForm}
                    onClose={() => !categorySaving && setShowAddCategory(false)}
                    footer={
                        <>
                            {categoryError && <p className={styles.errorMsg}>{categoryError}</p>}
                            <button
                                type="button"
                                className={`${styles.saveBtn} ${categorySaving || !categoryForm.name.trim() ? styles.disabled : ''}`}
                                onClick={handleAddCategory}
                                disabled={categorySaving || !categoryForm.name.trim()}
                            >
                                {categorySaving ? t('common.saving') : t('settings.btn_add_category')}
                            </button>
                        </>
                    }
                >
                    <div className={styles.quickCategoryForm}>
                        <div
                            className={styles.quickCategoryPreview}
                            style={{background: `${categoryForm.color}16`, borderColor: `${categoryForm.color}55`}}
                        >
                            <span style={{background: `${categoryForm.color}2b`}}>{categoryForm.icon}</span>
                            <strong>{categoryForm.name.trim() || t('settings.category_preview_placeholder')}</strong>
                        </div>
                        <Input
                            autoFocus
                            label={t('common.name')}
                            placeholder={t('settings.category_name_placeholder')}
                            value={categoryForm.name}
                            onChange={event => setCategoryForm(form => ({...form, name: event.target.value}))}
                        />
                        <EmojiInput
                            label={t('settings.icon_label')}
                            value={categoryForm.icon}
                            onChange={icon => setCategoryForm(form => ({...form, icon}))}
                            suggestions={CATEGORY_ICONS}
                            placeholder={t('settings.emoji_placeholder')}
                            compactSuggestions
                        />
                        <div>
                            <p className={styles.quickCategoryLabel}>{t('settings.color_label')}</p>
                            <div className={styles.quickCategoryColors}>
                                {CATEGORY_COLORS.map(color => (
                                    <button
                                        type="button"
                                        key={color}
                                        className={`${styles.quickCategoryColor} ${categoryForm.color === color ? styles.quickCategoryColorActive : ''}`}
                                        style={{background: color}}
                                        onClick={() => setCategoryForm(form => ({...form, color}))}
                                        aria-label={color}
                                    />
                                ))}
                            </div>
                        </div>
                    </div>
                </Modal>
            )}
            {showAddSubcategory && (
                <Modal
                    title={t('settings.modal_new_subcategory')}
                    draft={subcategoryName}
                    onClose={() => !subcategorySaving && setShowAddSubcategory(false)}
                    footer={<>
                        {subcategoryError && <p className={styles.errorMsg}>{subcategoryError}</p>}
                        <button type="button" className={styles.saveBtn}
                            disabled={subcategorySaving || !subcategoryName.trim()}
                            onClick={handleAddSubcategory}>
                            {subcategorySaving ? t('common.saving') : t('settings.btn_add_subcategory_save')}
                        </button>
                    </>}
                >
                    <div className={styles.quickCategoryForm}>
                        <p className={styles.fieldLabel}>
                            {t('settings.subcategory_parent_label')}: {categoryName(categories.find(category => category.id === categoryId)!)}
                        </p>
                        <Input autoFocus label={t('settings.subcategory_name_label')}
                            placeholder={t('settings.subcategory_name_placeholder')}
                            value={subcategoryName} onChange={event => setSubcategoryName(event.target.value)}/>
                    </div>
                </Modal>
            )}
            {premiumGate.node}
        </>
    );
};

export default AddTransactionModal;
