import { useState, useMemo } from 'react';
import { useData, type Category, type Spend } from '../../context/DataContext';
import { Search, Calendar, CalendarRange, ChevronDown, CreditCard, List } from 'lucide-react';
import { format, parseISO, isSameMonth, isValid, startOfMonth, endOfMonth } from 'date-fns';
import { cn } from '../../lib/utils';

export type HistoryFilterMode = 'month' | 'range';

const isPayment = (s: Spend) => s.description === 'Bill Settled' || s.amount < 0;
const isExpense = (s: Spend) => s.description !== 'Bill Settled' && s.amount > 0;

const sumSpent = (list: Spend[]) => list.filter(isExpense).reduce((sum, s) => sum + s.amount, 0);
const sumSettled = (list: Spend[]) => list.filter(isPayment).reduce((sum, s) => sum + Math.abs(s.amount), 0);
const countExpenses = (list: Spend[]) => list.filter(isExpense).length;

const money = (n: number, digits = 2) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: digits })}`;
const expenseLabel = (n: number) => `${n} ${n === 1 ? 'expense' : 'expenses'}`;

const toDay = (d: Date) => format(d, 'yyyy-MM-dd');
const prettyDay = (day: string) => {
    const d = parseISO(day);
    return isValid(d) ? format(d, 'dd MMM, yyyy') : day;
};

const monthBounds = (month: string) => {
    const d = parseISO(month + '-01');
    return isValid(d) ? { from: toDay(startOfMonth(d)), to: toDay(endOfMonth(d)) } : { from: '', to: '' };
};

const UNKNOWN_CARD = '__unknown__';

type CardGroup = {
    id: string;
    category?: Category;
    items: Spend[];
    spent: number;
    settled: number;
    count: number;
};

const inputClass = "bg-muted/50 border border-input rounded-lg py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-primary/50 in-[.dark]:scheme-dark";

function SpendRow({ spend, category, grouped }: { spend: Spend; category?: Category; grouped?: boolean }) {
    const payment = isPayment(spend);

    return (
        <div className={cn(
            "flex justify-between items-center p-3",
            !grouped && "bg-card border border-border rounded-xl shadow-sm"
        )}>
            <div className="flex items-center gap-3 min-w-0">
                {!grouped && (
                    <div
                        className="w-10 h-10 rounded-full flex items-center justify-center text-xl shrink-0"
                        style={{ backgroundColor: category?.color || '#ccc', color: 'white' }}
                    >
                        {category?.name[0]}
                    </div>
                )}
                <div className="min-w-0">
                    <p className={`font-medium truncate ${payment ? 'text-emerald-500 font-semibold' : ''}`}>{spend.description}</p>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                        <span>{format(parseISO(spend.date), 'dd MMM, yyyy')}</span>
                        {spend.subcategory && (
                            <span className="bg-muted px-1.5 py-0.5 rounded text-[10px]">{spend.subcategory}</span>
                        )}
                    </div>
                </div>
            </div>
            <div className="text-right whitespace-nowrap ml-2">
                <p className={`font-bold ${payment ? 'text-emerald-500' : 'text-foreground'}`}>
                    {payment ? `-₹${Math.abs(spend.amount).toLocaleString('en-IN')}` : `₹${spend.amount.toLocaleString('en-IN')}`}
                </p>
                {spend.isRecurring && (
                    <p className="text-[10px] text-blue-500 font-medium">EMI</p>
                )}
                {payment && (
                    <p className="text-[10px] text-emerald-500 font-medium">Payment</p>
                )}
            </div>
        </div>
    );
}

export function SpendHistory({ initialMode = 'range' }: { initialMode?: HistoryFilterMode }) {
    const { spends, categories } = useData();
    const [searchTerm, setSearchTerm] = useState('');
    const [mode, setMode] = useState<HistoryFilterMode>(initialMode);
    const [monthFilter, setMonthFilter] = useState(() => format(new Date(), 'yyyy-MM'));
    const [fromDate, setFromDate] = useState(() => monthBounds(monthFilter).from);
    const [toDate, setToDate] = useState(() => monthBounds(monthFilter).to);
    const [rangeEdited, setRangeEdited] = useState(false);
    const [groupByCard, setGroupByCard] = useState(true);
    const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());

    const invalidRange = mode === 'range' && !!fromDate && !!toDate && fromDate > toDate;

    const switchMode = (next: HistoryFilterMode) => {
        // Start the range from the selected month until the user customizes it
        if (next === 'range' && !rangeEdited) {
            const bounds = monthBounds(monthFilter);
            setFromDate(bounds.from);
            setToDate(bounds.to);
        }
        setMode(next);
    };

    const applyRange = (from: string, to: string) => {
        setFromDate(from);
        setToDate(to);
        setRangeEdited(true);
    };

    const categoryById = useMemo(() => new Map(categories.map(c => [c.id, c])), [categories]);

    const filteredSpends = useMemo(() => {
        if (invalidRange) return [];
        const filterMonth = parseISO(monthFilter + '-01');
        const term = searchTerm.trim() ? searchTerm.toLowerCase() : '';

        return spends.filter(spend => {
            // 1. Date Filter
            const spendDate = parseISO(spend.date);
            if (!isValid(spendDate)) return false;
            if (mode === 'range') {
                // Compare whole calendar days so both ends of the range are included
                const day = toDay(spendDate);
                if (fromDate && day < fromDate) return false;
                if (toDate && day > toDate) return false;
            } else if (!isSameMonth(spendDate, filterMonth)) {
                return false;
            }

            // 2. Search Filter
            if (term) {
                const category = categoryById.get(spend.categoryId);
                const matchesDesc = spend.description.toLowerCase().includes(term);
                const matchesCat = category?.name.toLowerCase().includes(term);
                const matchesSub = spend.subcategory?.toLowerCase().includes(term);

                return matchesDesc || matchesCat || matchesSub;
            }
            return true;
        })
            .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()); // Newest first
    }, [spends, categoryById, searchTerm, mode, monthFilter, fromDate, toDate, invalidRange]);

    const totalSpentFiltered = useMemo(() => sumSpent(filteredSpends), [filteredSpends]);
    const totalPaymentsFiltered = useMemo(() => sumSettled(filteredSpends), [filteredSpends]);

    const cardGroups = useMemo(() => {
        const buckets = new Map<string, Spend[]>();
        for (const spend of filteredSpends) {
            const key = categoryById.has(spend.categoryId) ? spend.categoryId : UNKNOWN_CARD;
            const bucket = buckets.get(key);
            if (bucket) bucket.push(spend);
            else buckets.set(key, [spend]);
        }

        const groups: CardGroup[] = Array.from(buckets, ([id, items]) => ({
            id,
            category: categoryById.get(id),
            items,
            spent: sumSpent(items),
            settled: sumSettled(items),
            count: countExpenses(items),
        }));
        // Highest spend first, deleted cards last
        return groups.sort((a, b) =>
            Number(!a.category) - Number(!b.category) || b.spent - a.spent);
    }, [filteredSpends, categoryById]);

    const toggleGroup = (id: string) => {
        setCollapsed(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    const rangeSummary =
        fromDate && toDate ? `${prettyDay(fromDate)} – ${prettyDay(toDate)}`
            : fromDate ? `From ${prettyDay(fromDate)} onwards`
                : toDate ? `Up to ${prettyDay(toDate)}`
                    : 'All dates';

    return (
        <div className="space-y-4">
            {/* Filters */}
            <div className="bg-background pt-2 pb-4 space-y-3 border-b border-border">
                <div className="relative">
                    <input
                        type="text"
                        placeholder="Search transactions..."
                        aria-label="Search transactions"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="w-full bg-muted/50 border border-input rounded-lg pl-10 pr-4 py-3 focus:outline-none focus:ring-2 focus:ring-primary/50"
                    />
                    <Search className="w-5 h-5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                </div>

                <div className="grid grid-cols-2 gap-1 p-1 bg-muted rounded-lg" role="group" aria-label="Filter by">
                    {([
                        { value: 'month', label: 'Month', Icon: Calendar },
                        { value: 'range', label: 'Date range', Icon: CalendarRange },
                    ] as const).map(({ value, label, Icon }) => (
                        <button
                            key={value}
                            type="button"
                            aria-pressed={mode === value}
                            onClick={() => switchMode(value)}
                            className={cn(
                                "flex items-center justify-center gap-2 py-1.5 rounded-md text-sm font-medium transition-colors",
                                mode === value ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                            )}
                        >
                            <Icon className="w-4 h-4" />
                            {label}
                        </button>
                    ))}
                </div>

                {mode === 'range' && (
                    <div className="space-y-2">
                        <div className="grid grid-cols-2 gap-2">
                            <label className="block min-w-0">
                                <span className="block text-xs font-medium text-muted-foreground mb-1">From</span>
                                <input
                                    type="date"
                                    value={fromDate}
                                    max="9999-12-31"
                                    onChange={(e) => applyRange(e.target.value, toDate)}
                                    aria-invalid={invalidRange}
                                    className={cn(inputClass, "w-full min-w-0 px-2", invalidRange && "border-red-500")}
                                />
                            </label>
                            <label className="block min-w-0">
                                <span className="block text-xs font-medium text-muted-foreground mb-1">To</span>
                                <input
                                    type="date"
                                    value={toDate}
                                    max="9999-12-31"
                                    onChange={(e) => applyRange(fromDate, e.target.value)}
                                    aria-invalid={invalidRange}
                                    className={cn(inputClass, "w-full min-w-0 px-2", invalidRange && "border-red-500")}
                                />
                            </label>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-xs min-h-5">
                            {invalidRange ? (
                                <p role="alert" className="text-red-500 font-medium">The From date must be on or before the To date.</p>
                            ) : (
                                <p className="text-muted-foreground">{rangeSummary}</p>
                            )}
                            <div className="shrink-0 font-medium text-primary">
                                {invalidRange ? (
                                    <button type="button" className="hover:underline" onClick={() => applyRange(toDate, fromDate)}>Swap dates</button>
                                ) : (fromDate || toDate) && (
                                    <button type="button" className="hover:underline" onClick={() => applyRange('', '')}>Clear dates</button>
                                )}
                            </div>
                        </div>
                    </div>
                )}

                <div className="flex items-center justify-between gap-3">
                    {mode === 'month' ? (
                        <div className="relative">
                            <input
                                type="month"
                                aria-label="Month"
                                value={monthFilter}
                                onChange={(e) => setMonthFilter(e.target.value)}
                                className={cn(inputClass, "pl-9 pr-3")}
                            />
                            <Calendar className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                        </div>
                    ) : (
                        <p className="text-sm text-muted-foreground">
                            {expenseLabel(countExpenses(filteredSpends))}
                            {cardGroups.length > 0 && ` · ${cardGroups.length} ${cardGroups.length === 1 ? 'card' : 'cards'}`}
                        </p>
                    )}
                    <div className="text-right">
                        <p className="text-xs text-muted-foreground">Total Spent</p>
                        <p className="text-lg font-bold text-primary">{money(totalSpentFiltered)}</p>
                        {totalPaymentsFiltered > 0 && (
                            <p className="text-[10px] text-emerald-500 font-medium">Settled: {money(totalPaymentsFiltered, 0)}</p>
                        )}
                    </div>
                </div>

                <div className="flex items-center gap-2" role="group" aria-label="View">
                    {([
                        { grouped: true, label: 'By card', Icon: CreditCard },
                        { grouped: false, label: 'By date', Icon: List },
                    ]).map(({ grouped, label, Icon }) => (
                        <button
                            key={label}
                            type="button"
                            aria-pressed={groupByCard === grouped}
                            onClick={() => setGroupByCard(grouped)}
                            className={cn(
                                "flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border transition-colors",
                                groupByCard === grouped
                                    ? "border-primary bg-primary/10 text-primary"
                                    : "border-border text-muted-foreground hover:bg-muted"
                            )}
                        >
                            <Icon className="w-3.5 h-3.5" />
                            {label}
                        </button>
                    ))}
                </div>
            </div>

            {/* List */}
            {!invalidRange && (
                <div className={cn("pb-20", groupByCard ? "space-y-4" : "space-y-3")}>
                    {filteredSpends.length === 0 ? (
                        <div className="text-center py-10 opacity-50">
                            <p>No transactions found.</p>
                        </div>
                    ) : groupByCard ? (
                        cardGroups.map(group => {
                            const name = group.category?.name || 'Deleted card';
                            const color = group.category?.color || '#94a3b8';
                            const isOpen = !collapsed.has(group.id);
                            return (
                                <section key={group.id} aria-label={name} className="relative overflow-hidden rounded-xl border border-border bg-card shadow-sm">
                                    <div className="absolute left-0 top-0 bottom-0 w-1.5" style={{ backgroundColor: color }} />
                                    <h2 className="sr-only">{name}</h2>
                                        <button
                                            type="button"
                                            aria-expanded={isOpen}
                                            onClick={() => toggleGroup(group.id)}
                                            className="w-full flex items-center justify-between gap-3 p-3 pl-5 text-left bg-muted/40 hover:bg-muted/70 transition-colors"
                                        >
                                            <span className="flex items-center gap-3 min-w-0">
                                                <span className="p-2 rounded-lg shrink-0" style={{ color, backgroundColor: `${color}15` }}>
                                                    <CreditCard className="w-5 h-5" />
                                                </span>
                                                <span className="block min-w-0">
                                                    <span className="block font-semibold text-sm truncate">{name}</span>
                                                    {group.category?.cardNumber && (
                                                        <span className="block text-[10px] text-muted-foreground font-mono break-words">{group.category.cardNumber}</span>
                                                    )}
                                                    <span className="block text-xs text-muted-foreground">{expenseLabel(group.count)}</span>
                                                </span>
                                            </span>
                                            <span className="flex items-center gap-2 shrink-0">
                                                <span className="block text-right">
                                                    <span className="block font-bold text-primary whitespace-nowrap">{money(group.spent)}</span>
                                                    {group.settled > 0 && (
                                                        <span className="block text-[10px] text-emerald-500 font-medium">Settled: {money(group.settled, 0)}</span>
                                                    )}
                                                </span>
                                                <ChevronDown className={cn("w-4 h-4 text-muted-foreground transition-transform", isOpen && "rotate-180")} />
                                            </span>
                                        </button>
                                    {isOpen && (
                                        <div className="divide-y divide-border border-t border-border pl-2">
                                            {group.items.map(spend => (
                                                <SpendRow key={spend.id} spend={spend} category={group.category} grouped />
                                            ))}
                                        </div>
                                    )}
                                </section>
                            );
                        })
                    ) : (
                        filteredSpends.map(spend => (
                            <SpendRow key={spend.id} spend={spend} category={categoryById.get(spend.categoryId)} />
                        ))
                    )}
                </div>
            )}
        </div>
    );
}
