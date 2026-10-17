import {useEffect, useLayoutEffect, useRef, useState, type ReactNode} from 'react';
import {useTranslation} from 'react-i18next';
import {
    HiArrowRightOnRectangle,
    HiCalendarDays,
    HiBell,
    HiCheck,
    HiChevronDown,
    HiChevronLeft,
    HiChevronRight,
    HiChevronUp,
    HiCircleStack,
    HiClipboardDocument,
    HiDevicePhoneMobile,
    HiExclamationTriangle,
    HiEnvelope,
    HiKey,
    HiLanguage,
    HiLockClosed,
    HiPencil,
    HiPaperAirplane,
    HiPlus,
    HiShieldCheck,
    HiSquares2X2,
    HiStar,
    HiTag,
    HiTrash,
    HiWallet,
} from 'react-icons/hi2';
import {signOut} from 'firebase/auth';
import {auth} from '../firebase';
import {useApp} from '../context';
import {useCategories} from '../hooks/useCategories';
import {useTransactions} from '../hooks/useTransactions';
import {useBudgets} from '../hooks/useBudgets';
import {useEntitlements} from '../hooks/useEntitlements';
import {useUserSettings} from '../hooks/useUserSettings';
import {useNotificationSettings} from '../hooks/useNotificationSettings';
import {useShortcutToken} from '../hooks/useShortcutToken';
import {usePremiumGate, PremiumBadge} from '../components/PremiumLock';
import {useConfirm} from '../components/ConfirmDialog';
import dayjs from '../utils/dayjs';
import type {NewCategory} from '../hooks/useCategories';
import type {Category, CategoryType, Subcategory} from '../types';
import Modal from '../components/Modal';
import {Input, Select} from '../components/FormField';
import {BudgetInput} from '../components/NumberInput';
import {formatAmount} from '../utils/format';
import Onboarding from './Onboarding';
import EmojiInput from '../components/EmojiInput';
import HomeWidgetsSettings from '../components/HomeWidgetsSettings';
import WorkspaceSwitcher from '../components/WorkspaceSwitcher';
import {resolveHomeWidgets, type HomeWidgetSetting} from '../utils/homeWidgets';
import {DEFAULT_CATEGORIES} from '../utils/defaultCategories';
import {SHORTCUT_INSTALL_URL} from '../utils/shortcut';
import {telegramBotUsername} from '../utils/telegram';
import styles from './Settings.module.css';
import CommunicationCenter from '../communications/CommunicationCenter';
import {useCommunications} from '../hooks/useCommunications';
import {communicationsEnabled} from '../communications/config';

const COLORS = ['#30D158', '#0A84FF', '#5E5CE6', '#BF5AF2', '#FF9F0A', '#FF375F', '#FF453A', '#5AC8FA', '#FFD60A', '#636366'];
const ICON_SUGGESTIONS = ['💼', '💻', '📈', '🎁', '🏪', '💰', '🍔', '🚗', '🛍️', '💡', '🎮', '🏥', '📚', '🏠', '✈️', '💈', '📦', '🏦', '🎓', '🍕'];

const EMPTY_CAT = (): NewCategory => ({name: '', icon: '📦', color: '#5E5CE6', type: 'expense'});

const DEFAULT_CATEGORY_KEYS: Record<string, string> = {
    Salary: 'salary',
    Freelance: 'freelance',
    Investments: 'investments',
    Gift: 'gift',
    Business: 'business',
    'Other Income': 'other_income',
    Food: 'food',
    Transport: 'transport',
    Shopping: 'shopping',
    Bills: 'bills',
    Entertainment: 'entertainment',
    Health: 'health',
    Education: 'education',
    Housing: 'housing',
    Travel: 'travel',
    Beauty: 'beauty',
    Other: 'other',
};

const isDefaultCategory = (category: { name: string; icon: string; type: CategoryType }) => (
    DEFAULT_CATEGORIES.some(defaultCategory => (
        defaultCategory.name === category.name
        && defaultCategory.icon === category.icon
        && defaultCategory.type === category.type
    ))
);

type SettingsView = 'home' | 'account' | 'widgets' | 'language' | 'planning' | 'categories' | 'budgets' | 'data' | 'shortcut' | 'messages';

interface MenuRowProps {
    icon: ReactNode;
    title: string;
    subtitle?: string;
    value?: string;
    onClick: () => void;
}

const MenuRow = ({icon, title, subtitle, value, onClick}: MenuRowProps) => (
    <button className={styles.menuRow} type="button" onClick={onClick}>
        <span className={styles.menuIcon}>{icon}</span>
        <span className={styles.menuCopy}>
      <span className={styles.menuTitle}>{title}</span>
            {subtitle && <span className={styles.menuSubtitle}>{subtitle}</span>}
    </span>
        {value && <span className={styles.menuValue}>{value}</span>}
        <HiChevronRight className={styles.menuChevron} size={17}/>
    </button>
);

interface SubpageHeaderProps {
    title: string;
    subtitle?: string;
    icon?: ReactNode;
    onBack: () => void;
}

const SubpageHeader = ({title, subtitle, icon, onBack}: SubpageHeaderProps) => {
    const {t} = useTranslation();

    return (
        <>
            <header className={styles.subpageHeader}>
                <button className={styles.backBtn} type="button" onClick={onBack} aria-label={t('common.back')}>
                    <HiChevronLeft size={22}/>
                </button>
                <div className={styles.subpageHeading}>
                    <h1>{title}</h1>
                </div>
            </header>
            {subtitle && (
                <section className={styles.subpageIntro}>
                    {icon && <span className={styles.subpageIntroIcon}>{icon}</span>}
                    <p>{subtitle}</p>
                </section>
            )}
        </>
    );
};

const Settings = () => {
    const {t, i18n} = useTranslation();
    const {user, profile, saveProfile, linkedAuthMethods, activeTab, setActiveTab, tabResetNonce} = useApp();
    const [view, setView] = useState<SettingsView>(() => (
        new URLSearchParams(window.location.search).get('section') === 'budgets' ? 'budgets' : 'home'
    ));
    useEffect(() => {
        const url = new URL(window.location.href);
        if (url.searchParams.get('section') !== 'budgets') return;
        url.searchParams.delete('section');
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    }, []);
    const pageRef = useRef<HTMLDivElement>(null);
    const [editingProfile, setEditingProfile] = useState(false);
    const [profileName, setProfileName] = useState(profile?.name ?? '');
    const [profileNameSaving, setProfileNameSaving] = useState(false);
    const [profileNameError, setProfileNameError] = useState(false);
    const {
        categories,
        subcategories,
        addCategory,
        updateCategory,
        removeCategory,
        addSubcategory,
        updateSubcategory,
        removeSubcategory,
    } = useCategories(user?.uid ?? null);
    const {clearAll: clearAllTransactions} = useTransactions(user?.uid ?? null);
    const {budgets, setBudget, getBudget} = useBudgets(user?.uid ?? null);
    const {
        plannedExpenseVisibility,
        setPlannedExpenseVisibility,
    } = useUserSettings(user?.uid ?? null);
    const {isPremium, isTrial, trialDaysLeft, aiUsed, canStartTrial} = useEntitlements();
    const notificationSettings = useNotificationSettings(user?.uid ?? null);
    const shortcut = useShortcutToken(user?.uid ?? null, isPremium);
    const communications = useCommunications(communicationsEnabled ? user?.uid ?? null : null);
    // The plain key exists only in this state, right after it is issued.
    const [shortcutKey, setShortcutKey] = useState<string | null>(null);
    const [shortcutBusy, setShortcutBusy] = useState(false);
    const [shortcutError, setShortcutError] = useState(false);
    const [shortcutCopied, setShortcutCopied] = useState(false);
    const premiumGate = usePremiumGate();
    const {confirm, node: confirmNode} = useConfirm();

    const [catTab, setCatTab] = useState<'expense' | 'income'>('expense');
    const [expandedCat, setExpandedCat] = useState<string | null>(null);
    const [showAddCat, setShowAddCat] = useState(false);
    const [editingCategory, setEditingCategory] = useState<Category | null>(null);
    const [showAddSub, setShowAddSub] = useState<string | null>(null);
    const [editingSubcategory, setEditingSubcategory] = useState<Subcategory | null>(null);
    const [catForm, setCatForm] = useState<NewCategory>(EMPTY_CAT());
    const [subName, setSubName] = useState('');
    const [saving, setSaving] = useState(false);

    const accountName = profile?.name?.trim()
        || user?.displayName?.trim()
        || user?.email
        || user?.phoneNumber
        || '';
    const accountInitial = accountName.trim().charAt(0).toUpperCase() || '#';
    // With no profile name set, accountName already falls back to the email, so
    // repeating it as the subtitle printed the same address twice.
    const rawContact = user?.phoneNumber ?? user?.email ?? '';
    const profileContact = rawContact && rawContact !== accountName
        ? rawContact
        : t('settings.personal_account');
    const setFormField = <K extends keyof NewCategory>(key: K, value: NewCategory[K]) =>
        setCatForm(form => ({...form, [key]: value}));

    const closeCategoryModal = () => {
        setShowAddCat(false);
        setEditingCategory(null);
        setCatForm(EMPTY_CAT());
    };

    const openEditCategory = (category: Category) => {
        setEditingCategory(category);
        setCatForm({
            name: getCategoryDisplayName(category),
            icon: category.icon,
            color: category.color,
            type: category.type,
        });
        setShowAddCat(true);
    };

    const handleSaveCategory = async () => {
        if (!catForm.name.trim()) return;
        if (!editingCategory && !isPremium) {
            premiumGate.open('categories');
            return;
        }
        setSaving(true);
        try {
            const data = {...catForm, name: catForm.name.trim()};
            if (editingCategory) await updateCategory(editingCategory.id, data);
            else await addCategory(data);
            closeCategoryModal();
        } finally {
            setSaving(false);
        }
    };

    const closeSubcategoryModal = () => {
        setShowAddSub(null);
        setEditingSubcategory(null);
        setSubName('');
    };

    const openEditSubcategory = (subcategory: Subcategory) => {
        setEditingSubcategory(subcategory);
        setShowAddSub(subcategory.categoryId);
        setSubName(subcategory.name);
    };

    const handleSaveSub = async (catId: string) => {
        if (!subName.trim()) return;
        if (!editingSubcategory && !isPremium) {
            premiumGate.open('categories');
            return;
        }
        setSaving(true);
        try {
            const data = {name: subName.trim(), categoryId: catId};
            if (editingSubcategory) await updateSubcategory(editingSubcategory.id, data);
            else await addSubcategory(data);
            closeSubcategoryModal();
        } finally {
            setSaving(false);
        }
    };

    const switchLanguage = (language: string) => {
        i18n.changeLanguage(language);
        localStorage.setItem('lang', language);
        if (language === 'en' || language === 'ru' || language === 'uz') {
            void saveProfile({language}).catch(error => console.warn('[profile] language sync failed:', error));
        }
    };

    const filteredCats = categories.filter(category => category.type === catTab || category.type === 'both');
    const expenseCategories = categories.filter(category => category.type === 'expense' || category.type === 'both');
    const getSubs = (categoryId: string) => subcategories.filter(subcategory => subcategory.categoryId === categoryId);
    const getCategoryDisplayName = (category: { name: string; icon: string; type: CategoryType }) => {
        if (!isDefaultCategory(category)) return category.name;
        const key = DEFAULT_CATEGORY_KEYS[category.name];
        return key ? t(`settings.default_category_${key}`) : category.name;
    };
    const enabledWidgets = resolveHomeWidgets(profile?.homeWidgets).filter(widget => widget.enabled).length;
    const activeBudgets = budgets.filter(budget => budget.amount > 0).length;
    const currentLanguage = i18n.language === 'uz'
        ? t('settings.lang_uz')
        : i18n.language === 'ru'
            ? t('settings.lang_ru')
            : t('settings.lang_en');
    const plannedVisibilityText = t(`settings.planned_visibility_${plannedExpenseVisibility}`);
    const premiumUntil = profile?.subscription?.premiumUntil;
    const aiUsageLine = isPremium
        ? t('settings.sub_premium_active')
        : t('premium.ai_usage_banner', {used: aiUsed, limit: 10});

    useEffect(() => {
        setProfileName(profile?.name ?? '');
    }, [profile?.name]);

    const saveProfileName = async () => {
        const name = profileName.trim();
        if (!name || profileNameSaving) return;
        setProfileNameSaving(true);
        setProfileNameError(false);
        try {
            await saveProfile({name});
            setProfileName(name);
        } catch {
            setProfileNameError(true);
        } finally {
            setProfileNameSaving(false);
        }
    };

    useLayoutEffect(() => {
        if (pageRef.current) pageRef.current.scrollTop = 0;
    }, [view]);

    useLayoutEffect(() => {
        if (activeTab !== 'settings') setActiveTab('settings');
    }, [activeTab, setActiveTab]);

    // Tapping the Settings tab while already inside a subpage returns to the hub.
    const firstResetNonce = useRef(tabResetNonce);
    useLayoutEffect(() => {
        if (tabResetNonce === firstResetNonce.current) return;
        setView('home');
        setEditingProfile(false);
    }, [tabResetNonce]);

    if (editingProfile) {
        return (
            <div className={styles.profileEditor}>
                <Onboarding editing onDone={() => setEditingProfile(false)}/>
            </div>
        );
    }

    const renderPremiumCard = () => (
        <button
            type="button"
            className={`${styles.premiumCard} ${isPremium ? styles.premiumCardActive : ''}`}
            onClick={() => premiumGate.open('generic')}
        >
            <span className={styles.premiumIcon}><HiStar size={21}/></span>
            <span className={styles.premiumCopy}>
        <strong>
          {isPremium
              ? (isTrial ? t('settings.sub_premium_trial') : t('settings.sub_premium_title'))
              : t('settings.sub_free_title')}
        </strong>
        <small>
          {isPremium && isTrial && trialDaysLeft != null
              ? t('settings.sub_trial_days_left', {n: trialDaysLeft})
              : isPremium && premiumUntil
                  ? t('settings.sub_renews_on', {date: dayjs(premiumUntil).format('D MMM YYYY')})
                  : aiUsageLine}
        </small>
      </span>
            <span className={styles.premiumAction}>
        {isPremium
            ? t('settings.sub_manage_btn')
            : canStartTrial
                ? t('settings.sub_start_trial_btn')
                : t('settings.sub_upgrade_btn')}
      </span>
        </button>
    );

    const renderHome = () => (
        <>
            <header className={styles.pageHeader}>
                <div>
                    <p className={styles.eyebrow}>Pulim</p>
                    <h1>{t('settings.title')}</h1>
                </div>
            </header>

            <div className={styles.homeTop}>
                <button className={styles.profileCard} type="button" onClick={() => setView('account')}>
                    <span className={styles.profileAvatar}>{accountInitial}</span>
                    <span className={styles.profileInfo}>
            <span className={styles.profileEmail}>{accountName}</span>
            {profileContact && <span className={styles.profileContact}>{profileContact}</span>}
          </span>
                    <HiChevronRight className={styles.menuChevron} size={18}/>
                </button>
                {renderPremiumCard()}
            </div>

            <section className={styles.menuSection}>
                <p className={styles.sectionLabel}>{t('family.workspace_label')}</p>
                <WorkspaceSwitcher/>
            </section>

            <section className={styles.menuSection}>
                <p className={styles.sectionLabel}>{t('settings.quick_settings')}</p>
                <div className={styles.menuGroup}>
                    <div className={styles.quickSettingRow}>
                        <span className={`${styles.menuIcon} ${styles.menuIconAccent}`}><HiBell size={18}/></span>
                        <span className={styles.menuCopy}>
                            <span className={styles.menuTitle}>{t('settings.notifications_title')}</span>
                            <span className={styles.menuSubtitle}>
                                {profile?.notifications?.telegram.status === 'reachable'
                                    ? t('settings.notifications_reachable')
                                    : profile?.notifications?.telegram.status === 'blocked'
                                        ? t('settings.notifications_blocked')
                                        : t('settings.notifications_unreachable')}
                            </span>
                            {profile?.notifications?.telegram.status !== 'reachable' && telegramBotUsername() && (
                                <a
                                    className={styles.inlineAction}
                                    href={`https://t.me/${telegramBotUsername()}?start=notify`}
                                    target="_blank"
                                    rel="noreferrer"
                                >
                                    {t('settings.notifications_open_bot')}
                                </a>
                            )}
                            {notificationSettings.error && <span className={styles.menuSubtitle}>{notificationSettings.error}</span>}
                        </span>
                        <button
                            type="button"
                            role="switch"
                            aria-checked={profile?.notifications?.enabled !== false}
                            aria-label={t('settings.notifications_toggle')}
                            disabled={notificationSettings.saving || !profile?.notifications}
                            className={`${styles.preferenceSwitch} ${profile?.notifications?.enabled !== false ? styles.preferenceSwitchOn : ''}`}
                            onClick={() => {
                                void notificationSettings.setEnabled(profile?.notifications?.enabled === false).catch(() => undefined);
                            }}
                        >
                            <span className={styles.preferenceThumb}/>
                        </button>
                    </div>
                    <div className={styles.quickSettingRow}>
                        <span className={`${styles.menuIcon} ${styles.menuIconAccent}`}><HiPaperAirplane size={18}/></span>
                        <span className={styles.menuCopy}>
                            <span className={styles.menuTitle}>
                                {t('settings.section_telegram_entry')}
                            </span>
                            <span className={styles.menuSubtitle}>
                                {profile?.telegramChatIds && profile.telegramChatIds.length > 0
                                    ? t('settings.telegram_entry_hint')
                                    : t('settings.telegram_entry_not_linked')}
                            </span>
                            {(!profile?.telegramChatIds || profile.telegramChatIds.length === 0) && telegramBotUsername() && (
                                <a
                                    href={`https://t.me/${telegramBotUsername()}`}
                                    target="_blank"
                                    rel="noreferrer"
                                >
                                    {t('settings.telegram_entry_open_bot')}
                                </a>
                            )}
                        </span>
                        {profile?.telegramChatIds && profile.telegramChatIds.length > 0 && (
                            <button
                                type="button"
                                role="switch"
                                aria-checked={profile.telegramQuickEntryEnabled !== false}
                                aria-label={t('settings.telegram_entry_toggle')}
                                className={`${styles.preferenceSwitch} ${profile.telegramQuickEntryEnabled !== false ? styles.preferenceSwitchOn : ''}`}
                                onClick={() => {
                                    void saveProfile({telegramQuickEntryEnabled: profile.telegramQuickEntryEnabled === false});
                                }}
                            >
                                <span className={styles.preferenceThumb}/>
                            </button>
                        )}
                    </div>
                    {communicationsEnabled && (
                        <MenuRow
                            icon={<HiEnvelope size={19}/>}
                            title={t('settings.messages_title')}
                            subtitle={t('settings.messages_hint')}
                            value={communications.unread ? String(communications.unread) : undefined}
                            onClick={() => setView('messages')}
                        />
                    )}
                    <MenuRow
                        icon={<HiDevicePhoneMobile size={19}/>}
                        title={t('settings.shortcut_title')}
                        subtitle={t('settings.shortcut_menu_desc')}
                        value={isPremium
                            ? (shortcut.status?.active ? t('settings.shortcut_connected') : undefined)
                            : t('premium.badge')}
                        onClick={() => setView('shortcut')}
                    />
                    <MenuRow
                        icon={<HiLanguage size={19}/>}
                        title={t('settings.section_language')}
                        value={currentLanguage}
                        onClick={() => setView('language')}
                    />
                </div>
            </section>

            <section className={styles.menuSection}>
                <p className={styles.sectionLabel}>{t('settings.personalization')}</p>
                <div className={styles.menuGroup}>
                    <MenuRow
                        icon={<HiSquares2X2 size={19}/>}
                        title={t('settings.section_home_widgets')}
                        subtitle={t('settings.menu_home_widgets_desc')}
                        value={t('settings.enabled_count', {count: enabledWidgets})}
                        onClick={() => setView('widgets')}
                    />
                    <MenuRow
                        icon={<HiTag size={19}/>}
                        title={t('settings.section_categories')}
                        subtitle={t('settings.menu_categories_desc')}
                        value={String(categories.length)}
                        onClick={() => setView('categories')}
                    />
                    <MenuRow
                        icon={<HiWallet size={19}/>}
                        title={t('settings.section_budgets')}
                        subtitle={t('settings.menu_budgets_desc')}
                        value={t('settings.active_count', {count: activeBudgets})}
                        onClick={() => setView('budgets')}
                    />
                </div>
            </section>

            <section className={styles.menuSection}>
                <p className={styles.sectionLabel}>{t('settings.planning_group')}</p>
                <div className={styles.menuGroup}>
                    <MenuRow icon={<HiCalendarDays size={19}/>} title={t('ui.calendar_entry')} onClick={() => setActiveTab('calendar')} />
                    <MenuRow
                        icon={<HiCalendarDays size={19}/>}
                        title={t('settings.section_planned_expenses')}
                        subtitle={t('settings.menu_planning_desc')}
                        value={plannedVisibilityText}
                        onClick={() => setView('planning')}
                    />
                </div>
            </section>

            <section className={styles.menuSection}>
                <p className={styles.sectionLabel}>{t('settings.account_and_data')}</p>
                <div className={styles.menuGroup}>
                    <MenuRow
                        icon={<HiShieldCheck size={19}/>}
                        title={t('settings.account_security')}
                        subtitle={t('settings.menu_account_desc')}
                        value={t('settings.methods_count', {count: linkedAuthMethods.length})}
                        onClick={() => setView('account')}
                    />
                    <MenuRow
                        icon={<HiCircleStack size={19}/>}
                        title={t('settings.data_title')}
                        subtitle={t('settings.menu_data_desc')}
                        onClick={() => setView('data')}
                    />
                </div>
            </section>
        </>
    );

    const renderAccount = () => (
        <>
            <SubpageHeader
                title={t('settings.account_security')}
                subtitle={t('settings.account_page_hint')}
                icon={<HiShieldCheck size={25}/>}
                onBack={() => setView('home')}
            />
            <div className={styles.detailSection}>
                <div className={styles.accountSummary}>
                    <span className={styles.profileAvatar}>{accountInitial}</span>
                    <span className={styles.profileInfo}>
            <span className={styles.profileEmail}>{accountName}</span>
            {profileContact && <span className={styles.profileContact}>{profileContact}</span>}
                    </span>
                </div>
                <div className={styles.accountNameEditor}>
                    <label htmlFor="profile-name">{t('settings.profile_name_label')}</label>
                    <p>{t('settings.profile_name_hint')}</p>
                    <div>
                        <input
                            id="profile-name"
                            value={profileName}
                            maxLength={60}
                            placeholder={t('settings.profile_name_placeholder')}
                            onChange={event => setProfileName(event.target.value)}
                            onKeyDown={event => {
                                if (event.key === 'Enter') void saveProfileName();
                            }}
                        />
                        <button
                            type="button"
                            disabled={!profileName.trim() || profileNameSaving || profileName.trim() === (profile?.name ?? '').trim()}
                            onClick={() => void saveProfileName()}
                        >
                            {profileNameSaving ? t('common.saving') : t('common.save')}
                        </button>
                    </div>
                    {profileNameError && <span>{t('common.error_save')}</span>}
                </div>
            </div>

            <section className={styles.detailSection}>
                <p className={styles.sectionLabel}>{t('settings.connected_methods')}</p>
                <div className={styles.methodList}>
                    {linkedAuthMethods.length > 0 ? linkedAuthMethods.map(method => (
                        <div className={styles.methodRow} key={method}>
                            <span>{t(`auth.method_${method}`)}</span>
                            <span className={styles.connectedBadge}><HiCheck size={13}/>{t('settings.connected')}</span>
                        </div>
                    )) : (
                        <p className={styles.emptyText}>{t('settings.no_connected_methods')}</p>
                    )}
                </div>
            </section>

            <section className={styles.detailSection}>
                <button className={styles.signOutAction} type="button" onClick={() => signOut(auth)}>
                    <HiArrowRightOnRectangle size={18}/>{t('settings.btn_signout')}
                </button>
            </section>
        </>
    );

    const renderWidgets = () => (
        <>
            <SubpageHeader
                title={t('settings.section_home_widgets')}
                subtitle={t('settings.home_widgets_hint')}
                icon={<HiSquares2X2 size={25}/>}
                onBack={() => setView('home')}
            />
            <div className={styles.detailSection}>
                <HomeWidgetsSettings
                    value={profile?.homeWidgets ?? null}
                    onChange={(next: HomeWidgetSetting[]) => saveProfile({homeWidgets: next})}
                />
            </div>
        </>
    );

    const renderLanguage = () => (
        <>
            <SubpageHeader
                title={t('settings.section_language')}
                subtitle={t('settings.language_page_hint')}
                icon={<HiLanguage size={25}/>}
                onBack={() => setView('home')}
            />
            <div className={styles.detailSection}>
                <div className={styles.languageList}>
                    {(['uz', 'en', 'ru'] as const).map(language => (
                        <button
                            className={`${styles.languageRow} ${i18n.language === language ? styles.languageRowActive : ''}`}
                            type="button"
                            key={language}
                            onClick={() => switchLanguage(language)}
                        >
                            <span>{t(`settings.lang_${language}`)}</span>
                            {i18n.language === language && <HiCheck size={18}/>}
                        </button>
                    ))}
                </div>
            </div>
        </>
    );

    const renderPlanning = () => (
        <>
            <SubpageHeader
                title={t('settings.section_planned_expenses')}
                subtitle={t('settings.planned_expenses_hint')}
                icon={<HiCalendarDays size={25}/>}
                onBack={() => setView('home')}
            />
            <div className={styles.detailSection}>
                <div className={styles.settingCard}>
                    <Select
                        label={t('settings.planned_visibility_label')}
                        value={plannedExpenseVisibility}
                        onChange={event => setPlannedExpenseVisibility(event.target.value as typeof plannedExpenseVisibility)}
                        options={[
                            {value: 'hidden', label: t('settings.planned_visibility_hidden')},
                            {value: '7d', label: t('settings.planned_visibility_7d')},
                            {value: '14d', label: t('settings.planned_visibility_14d')},
                            {value: 'this_month', label: t('settings.planned_visibility_this_month')},
                            {value: 'next_month', label: t('settings.planned_visibility_next_month')},
                        ]}
                    />
                </div>
            </div>
        </>
    );

    const renderCategoryItem = (category: Category) => {
        const subs = getSubs(category.id);
        const expanded = expandedCat === category.id;

        return (
            <div key={category.id} className={`${styles.catItem} ${expanded ? styles.catItemExpanded : ''}`}>
                <div className={styles.catRow}>
                    <div className={styles.catIconWrap} style={{background: category.color + '22'}}>
                        <span>{category.icon}</span>
                    </div>
                    <button type="button" className={styles.catName} aria-expanded={expanded} onClick={() => setExpandedCat(expanded ? null : category.id)}>{getCategoryDisplayName(category)}</button>
                    {subs.length > 0 && <span className={styles.subCount}>{subs.length}</span>}
                    <div className={styles.catRowActions}>
                        <button className={styles.catEditBtn} type="button" aria-label={t('common.edit')}
                                onClick={event => {
                                    event.stopPropagation();
                                    openEditCategory(category);
                                }}>
                            <HiPencil size={14}/>
                        </button>
                        <button type="button" className={styles.catExpandBtn} aria-label={getCategoryDisplayName(category)} aria-expanded={expanded} onClick={() => setExpandedCat(expanded ? null : category.id)}>{expanded ? <HiChevronUp size={17}/> : <HiChevronDown size={17}/>}</button>
                    </div>
                </div>
                {expanded && (
                    <div className={styles.subSection}>
                        <div className={styles.subSectionHeader}>
                            <span>{t('settings.subcategories_title')}</span>
                            <button className={styles.addSubBtn} type="button"
                                    onClick={() => setShowAddSub(category.id)}>
                                <HiPlus size={13}/>{t('common.add')}
                            </button>
                        </div>
                        {subs.length === 0 && <p className={styles.subEmpty}>{t('settings.no_subcategories')}</p>}
                        {subs.map(subcategory => (
                            <div key={subcategory.id} className={styles.subItem}>
                                <span className={styles.subItemIcon}><HiTag size={13}/></span>
                                <span className={styles.subItemName}>{subcategory.name}</span>
                                <span className={styles.subItemActions}>
                  <button className={styles.subEditBtn} type="button" aria-label={t('common.edit')}
                          onClick={() => openEditSubcategory(subcategory)}>
                    <HiPencil size={13}/>
                  </button>
                  <button className={styles.subDeleteBtn} type="button" aria-label={t('common.delete')}
                          onClick={async () => {
                              const ok = await confirm({
                                  title: t('settings.confirm_delete_subcategory'),
                                  message: subcategory.name,
                                  confirmLabel: t('common.delete'),
                              });
                              if (ok) removeSubcategory(subcategory.id);
                          }}>
                    <HiTrash size={13}/>
                  </button>
                </span>
                            </div>
                        ))}
                        <button className={styles.deleteCategoryBtn} type="button" onClick={async () => {
                            const ok = await confirm({
                                title: t('settings.confirm_delete_category'),
                                message: `${category.icon} ${getCategoryDisplayName(category)}`,
                                detail: subs.length > 0 ? t('settings.confirm_delete_category_subs', {count: subs.length}) : undefined,
                                confirmLabel: t('common.delete'),
                            });
                            if (ok) removeCategory(category.id);
                        }}>
                            <HiTrash size={13}/>{t('settings.delete_category_action')}
                        </button>
                    </div>
                )}
            </div>
        );
    };

    /**
     * One budget row. On the free plan the field is genuinely locked rather than
     * accepting input it will never save, and the paywall opens on interaction.
     */
    const renderBudgetRow = (budgetId: string, icon: string, label: string) => (
        <div className={styles.budgetItem} key={budgetId}>
            <span className={styles.budgetIcon} aria-hidden="true">{icon}</span>
            <span className={styles.budgetName}>{label}</span>
            <div className={styles.budgetInputWrap}>
                <BudgetInput
                    key={getBudget(budgetId)?.amount ?? budgetId}
                    className={`${styles.budgetInput} ${!isPremium ? styles.budgetInputLocked : ''}`}
                    placeholder="0"
                    aria-label={t('settings.budget_field_label', {category: label})}
                    initialValue={getBudget(budgetId)?.amount}
                    locked={!isPremium}
                    onLockedActivate={() => premiumGate.open('budgets')}
                    onSave={value => {
                        if (value >= 0) setBudget(budgetId, value, 'UZS');
                    }}
                />
                {!isPremium && <HiLockClosed className={styles.budgetLockIcon} size={13} aria-hidden="true"/>}
            </div>
            <span className={styles.budgetCurrency}>UZS</span>
        </div>
    );

    const renderBudgetCategory = (category: Category) =>
        renderBudgetRow(category.id, category.icon, getCategoryDisplayName(category));

    const renderCategories = () => (
        <>
            <SubpageHeader
                title={t('settings.section_categories')}
                subtitle={t('settings.categories_page_hint')}
                icon={<HiTag size={25}/>}
                onBack={() => setView('home')}
            />
            <section className={styles.detailSection}>
                <div className={styles.sectionHeader}>
                    <p className={styles.inlinePremiumLabel}>
                        {catTab === 'expense' ? t('settings.tab_expense') : t('settings.tab_income')}
                        {!isPremium && <PremiumBadge/>}
                    </p>
                    <button
                        className={styles.smallAddBtn}
                        type="button"
                        onClick={() => isPremium ? setShowAddCat(true) : premiumGate.open('categories')}
                    >
                        {!isPremium ? <HiLockClosed size={12}/> : <HiPlus size={14}/>}{t('common.add')}
                    </button>
                </div>

                <div className={styles.catTypeTabs}>
                    <button className={`${styles.catTypeBtn} ${catTab === 'expense' ? styles.catTypeActive : ''}`}
                            onClick={() => setCatTab('expense')}>{t('settings.tab_expense')}</button>
                    <button className={`${styles.catTypeBtn} ${catTab === 'income' ? styles.catTypeActive : ''}`}
                            onClick={() => setCatTab('income')}>{t('settings.tab_income')}</button>
                </div>

                <div className={styles.catList}>
                    {filteredCats.length === 0 && (
                        <p className={styles.emptyText}>{catTab === 'expense' ? t('settings.no_expense_cats') : t('settings.no_income_cats')}</p>
                    )}
                    {filteredCats.map(renderCategoryItem)}
                </div>
            </section>
        </>
    );

    const renderBudgets = () => (
        <>
            <SubpageHeader
                title={t('settings.section_budgets')}
                subtitle={t('settings.budgets_page_hint')}
                icon={<HiWallet size={25}/>}
                onBack={() => setView('home')}
            />
            <section className={styles.detailSection}>
                {!isPremium &&
                    <div className={styles.premiumNotice}><PremiumBadge/>{t('settings.budgets_premium_hint')}</div>}

                <div className={styles.budgetList}>
                    {renderBudgetRow('__income__', '💰', t('settings.label_salary'))}
                    {renderBudgetRow('__debts__', '💳', t('settings.label_debt_payments'))}

                    {expenseCategories.map(renderBudgetCategory)}

                    {getBudget('__subscription__') && (getBudget('__subscription__')?.amount ?? 0) > 0 && (
                        <div className={`${styles.budgetItem} ${styles.budgetAutoItem}`}>
                            <span className={styles.budgetIcon}>📡</span>
                            <span className={styles.budgetName}>{t('settings.label_subscriptions')}</span>
                            <span
                                className={styles.budgetAutoValue}>{formatAmount(getBudget('__subscription__')?.amount ?? 0).replace(/\s*UZS$/, '')}</span>
                            <span className={styles.budgetCurrency}>UZS</span>
                        </div>
                    )}
                </div>
            </section>
        </>
    );

    const renderData = () => (
        <>
            <SubpageHeader
                title={t('settings.data_title')}
                subtitle={t('settings.data_page_hint')}
                icon={<HiCircleStack size={25}/>}
                onBack={() => setView('home')}
            />
            <section className={styles.detailSection}>
                <div className={styles.dangerCard}>
                    <div className={styles.dangerCopy}>
                        <HiExclamationTriangle size={20}/>
                        <div>
                            <strong>{t('settings.btn_clear_transactions')}</strong>
                            <p>{t('settings.clear_transactions_hint')}</p>
                        </div>
                    </div>
                    <button
                        className={styles.dangerBtn}
                        type="button"
                        onClick={async () => {
                            const ok = await confirm({
                                title: t('settings.btn_clear_transactions'),
                                message: t('settings.confirm_clear_transactions'),
                                warning: t('common.action_irreversible'),
                                confirmLabel: t('settings.btn_clear_transactions'),
                            });
                            if (!ok) return;
                            await clearAllTransactions();
                        }}
                    >
                        <HiTrash size={16}/>{t('settings.btn_clear_transactions')}
                    </button>
                </div>
            </section>
        </>
    );

    const renderMessages = () => (
        <>
            <SubpageHeader
                title={t('settings.messages_title')}
                subtitle={t('settings.messages_hint')}
                icon={<HiEnvelope size={25}/>}
                onBack={() => setView('home')}
            />
            <section className={styles.detailSection}><CommunicationCenter/></section>
        </>
    );

    const runShortcutAction = async (action: () => Promise<void>) => {
        setShortcutBusy(true);
        setShortcutError(false);
        try {
            await action();
        } catch {
            setShortcutError(true);
        } finally {
            setShortcutBusy(false);
        }
    };

    const issueShortcutKey = async () => {
        if (shortcut.status?.active) {
            const ok = await confirm({
                title: t('settings.shortcut_regenerate_confirm'),
                detail: t('settings.shortcut_regenerate_detail'),
                confirmLabel: t('settings.shortcut_regenerate'),
            });
            if (!ok) return;
        }
        await runShortcutAction(async () => {
            setShortcutCopied(false);
            setShortcutKey(await shortcut.issue());
        });
    };

    const revokeShortcutKey = async () => {
        const ok = await confirm({
            title: t('settings.shortcut_revoke_confirm'),
            detail: t('settings.shortcut_revoke_detail'),
            confirmLabel: t('settings.shortcut_revoke'),
        });
        if (!ok) return;
        await runShortcutAction(async () => {
            await shortcut.revoke();
            setShortcutKey(null);
        });
    };

    const copyShortcutKey = async () => {
        if (!shortcutKey) return;
        try {
            await navigator.clipboard.writeText(shortcutKey);
            setShortcutCopied(true);
        } catch {
            // Clipboard can be blocked inside some webviews; the key stays selectable.
            setShortcutCopied(false);
        }
    };

    const renderShortcut = () => {
        const status = shortcut.status;
        return (
            <>
                <SubpageHeader
                    title={t('settings.shortcut_title')}
                    subtitle={t('settings.shortcut_page_hint')}
                    icon={<HiDevicePhoneMobile size={25}/>}
                    onBack={() => setView('home')}
                />
                {!isPremium ? (
                    <section className={styles.detailSection}>
                        <div className={styles.premiumNotice}><PremiumBadge/>{t('settings.shortcut_premium_hint')}</div>
                        <button className={styles.saveBtn} type="button" onClick={() => premiumGate.open('generic')}>
                            {t('settings.shortcut_premium_cta')}
                        </button>
                    </section>
                ) : (
                    <>
                        <section className={styles.detailSection}>
                            <p className={styles.sectionLabel}>{t('settings.shortcut_steps_title')}</p>
                            <ol className={styles.shortcutSteps}>
                                <li>{t('settings.shortcut_step_key')}</li>
                                <li>{t('settings.shortcut_step_install')}</li>
                                <li>{t('settings.shortcut_step_run')}</li>
                            </ol>
                        </section>

                        <section className={styles.detailSection}>
                            <p className={styles.sectionLabel}>{t('settings.shortcut_key_title')}</p>
                            {shortcutKey ? (
                                <div className={styles.shortcutKeyCard}>
                                    <code className={styles.shortcutKey}>{shortcutKey}</code>
                                    <p className={styles.shortcutKeyHint}>{t('settings.shortcut_new_key_hint')}</p>
                                    <button className={styles.saveBtn} type="button" onClick={copyShortcutKey}>
                                        <span className={styles.shortcutBtnLabel}>
                                            {shortcutCopied ? <HiCheck size={18}/> : <HiClipboardDocument size={18}/>}
                                            {shortcutCopied ? t('settings.shortcut_copied') : t('settings.shortcut_copy')}
                                        </span>
                                    </button>
                                </div>
                            ) : status?.active ? (
                                <div className={styles.methodList}>
                                    <div className={styles.methodRow}>
                                        <span className={styles.shortcutKeyMeta}>
                                            <strong>{t('settings.shortcut_key_active', {hint: status.hint ?? ''})}</strong>
                                            <small>
                                                {status.createdAt ? t('settings.shortcut_key_created', {date: dayjs(status.createdAt).format('D MMM YYYY')}) : ''}
                                                {' · '}
                                                {status.lastUsedAt
                                                    ? t('settings.shortcut_key_last_used', {date: dayjs(status.lastUsedAt).format('D MMM, HH:mm')})
                                                    : t('settings.shortcut_key_never_used')}
                                            </small>
                                        </span>
                                        <span className={styles.connectedBadge}><HiCheck size={13}/>{t('settings.shortcut_connected')}</span>
                                    </div>
                                </div>
                            ) : (
                                <button
                                    className={`${styles.saveBtn} ${shortcutBusy || shortcut.loading ? styles.disabled : ''}`}
                                    type="button"
                                    disabled={shortcutBusy || shortcut.loading}
                                    onClick={() => void issueShortcutKey()}
                                >
                                    <span className={styles.shortcutBtnLabel}><HiKey size={18}/>{t('settings.shortcut_create_key')}</span>
                                </button>
                            )}
                            {shortcutError && <p className={styles.shortcutError}>{t('settings.shortcut_error')}</p>}
                        </section>

                        {shortcutKey && (
                            <section className={styles.detailSection}>
                                <a
                                    className={styles.shortcutInstall}
                                    href={SHORTCUT_INSTALL_URL}
                                    target="_blank"
                                    rel="noreferrer"
                                    onClick={() => void copyShortcutKey()}
                                >
                                    <HiDevicePhoneMobile size={18}/>{t('settings.shortcut_copy_install')}
                                </a>
                            </section>
                        )}

                        {status?.active && (
                            <section className={styles.detailSection}>
                                <div className={styles.dangerCard}>
                                    <button
                                        className={styles.shortcutSecondary}
                                        type="button"
                                        disabled={shortcutBusy}
                                        onClick={() => void issueShortcutKey()}
                                    >
                                        <HiKey size={16}/>{t('settings.shortcut_regenerate')}
                                    </button>
                                    <button
                                        className={styles.dangerBtn}
                                        type="button"
                                        disabled={shortcutBusy}
                                        onClick={() => void revokeShortcutKey()}
                                    >
                                        <HiTrash size={16}/>{t('settings.shortcut_revoke')}
                                    </button>
                                </div>
                            </section>
                        )}
                    </>
                )}
            </>
        );
    };

    const subcategoryParent = categories.find(category => category.id === showAddSub);

    const content: Record<SettingsView, () => ReactNode> = {
        home: renderHome,
        account: renderAccount,
        widgets: renderWidgets,
        language: renderLanguage,
        planning: renderPlanning,
        categories: renderCategories,
        budgets: renderBudgets,
        data: renderData,
        shortcut: renderShortcut,
        messages: renderMessages,
    };

    return (
        <div className={styles.page} ref={pageRef}>
            <div className={styles.pageContent} key={view}>{content[view]()}</div>

            {showAddCat && (
                <Modal
                    title={t(editingCategory ? 'settings.modal_edit_category' : 'settings.modal_new_category')}
                    draft={catForm}
                    onClose={closeCategoryModal}
                    footer={
                        <button className={`${styles.saveBtn} ${saving || !catForm.name.trim() ? styles.disabled : ''}`}
                                onClick={handleSaveCategory} disabled={saving || !catForm.name.trim()}>
                            {saving ? t('common.saving') : t(editingCategory ? 'settings.btn_save_category' : 'settings.btn_add_category')}
                        </button>
                    }
                >
                    <div className={styles.categoryForm}>
                        <div className={styles.formCard}>
                            <Input
                                autoFocus
                                label={t('common.name')}
                                placeholder={t('settings.category_name_placeholder')}
                                value={catForm.name}
                                onChange={event => setFormField('name', event.target.value)}
                            />
                            <div>
                                <p className={styles.pickLabel}>{t('common.type')}</p>
                                <div className={styles.typePicker}>
                                    {(['expense', 'income', 'both'] as const).map(type => (
                                        <button
                                            type="button"
                                            key={type}
                                            aria-pressed={catForm.type === type}
                                            className={`${styles.typePickerBtn} ${catForm.type === type ? styles.typePickerActive : ''}`}
                                            onClick={() => setFormField('type', type)}
                                        >
                                            {t(`settings.type_${type}`)}
                                        </button>
                                    ))}
                                </div>
                            </div>
                            <details className={styles.categoryAppearance}>
                                <summary>
                                    <span className={styles.categoryAppearanceIcon}
                                        style={{background: `${catForm.color}22`}}>{catForm.icon}</span>
                                    <span>{t('settings.category_appearance')}</span>
                                    <span className={styles.categoryColorDot} style={{background: catForm.color}}/>
                                    <HiChevronRight size={18}/>
                                </summary>
                                <div className={styles.categoryAppearanceBody}>
                                    <EmojiInput
                                        label={t('settings.icon_label')}
                                        value={catForm.icon}
                                        onChange={icon => setFormField('icon', icon)}
                                        suggestions={ICON_SUGGESTIONS}
                                        placeholder={t('settings.emoji_placeholder')}
                                        compactSuggestions
                                        collapsibleInput
                                    />
                                    <div>
                                        <p className={styles.pickLabel}>{t('settings.color_label')}</p>
                                        <div className={styles.colorRow}>
                                            {COLORS.map(color => (
                                                <button
                                                    type="button"
                                                    key={color}
                                                    className={`${styles.colorBtn} ${catForm.color === color ? styles.colorActive : ''}`}
                                                    style={{background: color}}
                                                    onClick={() => setFormField('color', color)}
                                                    aria-label={color}
                                                />
                                            ))}
                                        </div>
                                    </div>
                                </div>
                            </details>
                        </div>
                    </div>
                </Modal>
            )}

            {showAddSub && (
                <Modal
                    title={t(editingSubcategory ? 'settings.modal_edit_subcategory' : 'settings.modal_new_subcategory')}
                    draft={subName}
                    onClose={closeSubcategoryModal}
                    footer={
                        <button className={`${styles.saveBtn} ${saving || !subName.trim() ? styles.disabled : ''}`}
                                onClick={() => handleSaveSub(showAddSub)} disabled={saving || !subName.trim()}>
                            {saving ? t('common.saving') : t(editingSubcategory ? 'settings.btn_save_subcategory' : 'settings.btn_add_subcategory_save')}
                        </button>
                    }
                >
                    <div className={styles.subcategoryForm}>
                        {subcategoryParent && (
                            <div className={styles.parentCategoryCard}
                                 style={{borderColor: `${subcategoryParent.color}55`}}>
                                <span className={styles.parentCategoryIcon}
                                      style={{background: `${subcategoryParent.color}22`}}>{subcategoryParent.icon}</span>
                                <span className={styles.parentCategoryCopy}>
                  <small>{t('settings.subcategory_parent_label')}</small>
                  <strong>{getCategoryDisplayName(subcategoryParent)}</strong>
                </span>
                                <HiChevronRight size={18}/>
                            </div>
                        )}
                        <div className={styles.formCard}>
                            <Input
                                autoFocus
                                label={t('settings.subcategory_name_label')}
                                placeholder={t('settings.subcategory_name_placeholder')}
                                value={subName}
                                onChange={event => setSubName(event.target.value)}
                            />
                            <p className={styles.formHint}>{t('settings.subcategory_form_hint')}</p>
                        </div>
                    </div>
                </Modal>
            )}

            {premiumGate.node}

            {confirmNode}
        </div>
    );
};

export default Settings;
