import {
  Banknote,
  BookUser,
  CalendarCheck,
  ClipboardCheck,
  Coins,
  HandCoins,
  Landmark,
  PiggyBank,
  Receipt,
  ShoppingCart,
  UserRound,
  Vault,
  Wallet,
} from 'lucide-react';
import { formatMoney } from './format';

export const OPERATIONS = {
  purchase: { label: 'شراء بضاعة', hint: 'من سوق الجملة أو مورد', icon: ShoppingCart, tone: 'orange', parties: ['wholesale', 'supplier'] },
  supplier_payment: { label: 'دفع لمورد أو سوق', hint: 'تسديد دين أو تسوية الأسبوع', icon: HandCoins, tone: 'orange', parties: ['wholesale', 'supplier'] },
  customer_debt: { label: 'بيع بالدين', hint: 'زبون أخذ بضاعة ولم يدفع', icon: BookUser, tone: 'blue', parties: ['customer'] },
  customer_payment: { label: 'تحصيل دين زبون', hint: 'يدخل الخزنة مباشرة', icon: Wallet, tone: 'green', parties: ['customer'] },
  expense: { label: 'مصروف', hint: 'كهرباء، نقل، أكياس...', icon: Receipt, tone: 'red' },
  employee_payment: { label: 'دفعة موظف', hint: 'راتب أو سلفة', icon: UserRound, tone: 'purple', parties: ['employee'] },
  owner_withdrawal: { label: 'سحب مالك', hint: 'أنس، يوسف وغيرهم', icon: Banknote, tone: 'red', parties: ['owner'] },
  landlord_take: { label: 'أخذ المؤجّر مبلغاً', hint: 'يُسجَّل كمستحق عليه', icon: Landmark, tone: 'slate', parties: ['landlord'] },
  landlord_settle: { label: 'تسوية من المؤجّر', hint: 'أرجع المؤجّر مبلغاً', icon: Landmark, tone: 'green', parties: ['landlord'] },
  daily_closing: { label: 'إقفال اليوم', hint: 'عدّ الصندوق وتحويله للخزنة', icon: CalendarCheck, tone: 'green' },
  treasury_other: { label: 'حركة أخرى للخزنة', hint: 'إيداع أو سحب بسبب خاص', icon: Vault, tone: 'slate' },
  register_float: { label: 'العهدة الثابتة', hint: 'المبلغ الذي يبقى في الصندوق', icon: Coins, tone: 'slate' },
  opening_balance: { label: 'رصيد افتتاحي', hint: 'ديون وأرصدة سابقة', icon: PiggyBank, tone: 'slate', parties: ['wholesale', 'supplier', 'customer', 'landlord'] },
  stocktake: { label: 'جرد رأس المال', hint: 'كل شهرين أو ثلاثة', icon: ClipboardCheck, tone: 'blue' },
};

export const HOME_ACTIONS = ['purchase', 'supplier_payment', 'customer_debt', 'expense'];

export const SHORT_LABEL = {
  purchase: 'شراء',
  supplier_payment: 'دفع لمورد',
  customer_debt: 'بيع بالدين',
  customer_payment: 'تحصيل دين',
  expense: 'مصروف',
  employee_payment: 'دفعة موظف',
  owner_withdrawal: 'سحب مالك',
  landlord_take: 'المؤجّر أخذ',
  landlord_settle: 'المؤجّر سدّد',
  daily_closing: 'إقفال اليوم',
  treasury_other: 'حركة للخزنة',
  register_float: 'العهدة',
  opening_balance: 'رصيد افتتاحي',
  stocktake: 'جرد',
};

export const NEW_GROUPS = [
  { title: 'العمليات اليومية', types: ['purchase', 'supplier_payment', 'customer_debt', 'customer_payment', 'expense'] },
  { title: 'الأشخاص', types: ['employee_payment', 'owner_withdrawal', 'landlord_take', 'landlord_settle'] },
];

export const MORE_OPERATIONS = ['daily_closing', 'treasury_other', 'register_float', 'opening_balance', 'stocktake'];

export const HISTORY_FILTERS = [
  { id: 'all', label: 'الكل', types: '' },
  { id: 'purchases', label: 'المشتريات', types: 'purchase,supplier_payment' },
  { id: 'sales', label: 'المبيعات والديون', types: 'customer_debt,customer_payment,daily_closing' },
  { id: 'expenses', label: 'المصاريف', types: 'expense' },
  { id: 'people', label: 'الأشخاص', types: 'employee_payment,owner_withdrawal,landlord_take,landlord_settle' },
  { id: 'cash', label: 'الخزنة', types: 'treasury_other,register_float,opening_balance,stocktake' },
];

export const PARTY_TABS = [
  { id: 'suppliers', label: 'الموردون', types: ['wholesale', 'supplier'], add: ['wholesale', 'supplier'] },
  { id: 'customers', label: 'الزبائن', types: ['customer'], add: ['customer'] },
  { id: 'employees', label: 'الموظفون', types: ['employee'], add: ['employee'] },
  { id: 'owners', label: 'المالكون', types: ['owner'], add: ['owner'] },
  { id: 'landlord', label: 'المؤجّر', types: ['landlord'], add: [] },
];

export const PARTY_TYPE_LABEL = {
  wholesale: 'سوق جملة',
  supplier: 'مورد',
  customer: 'زبون',
  employee: 'موظف',
  owner: 'مالك',
  landlord: 'مؤجّر',
};

// The main action that fits each kind of party, used for one-tap buttons on lists.
export const PARTY_ACTIONS = {
  wholesale: [{ type: 'supplier_payment', label: 'دفع' }],
  supplier: [{ type: 'supplier_payment', label: 'دفع' }],
  customer: [{ type: 'customer_payment', label: 'تحصيل' }, { type: 'customer_debt', label: 'دين جديد' }],
  employee: [{ type: 'employee_payment', label: 'دفعة' }],
  owner: [{ type: 'owner_withdrawal', label: 'سحب' }],
  landlord: [{ type: 'landlord_take', label: 'أخذ مبلغاً' }, { type: 'landlord_settle', label: 'تسوية' }],
};

export const BALANCE_LABEL = {
  wholesale: 'علينا',
  supplier: 'علينا',
  customer: 'لنا',
  landlord: 'مستحق لنا',
  employee: 'متبقي',
  owner: 'مسحوبات',
};

export const EXPENSE_CATEGORIES = ['كهرباء', 'نقل وتوصيل', 'أكياس وتغليف', 'صيانة', 'اشتراكات', 'نظافة', 'أخرى'];

export const balanceText = (party) => {
  const parts = ['USD', 'LBP'].filter((currency) => party.balance?.[currency]).map((currency) => formatMoney(party.balance[currency], currency));
  return parts.length ? `${BALANCE_LABEL[party.type]} ${parts.join(' + ')}` : '';
};
