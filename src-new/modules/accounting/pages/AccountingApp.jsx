import { createElement, useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Banknote,
  Calculator,
  CircleDollarSign,
  ClipboardList,
  FileChartColumn,
  LogOut,
  Menu,
  ReceiptText,
  Shield,
  Store,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import accountingApi, {
  accountingErrorMessage,
  clearAccountingSession,
  hasAccountingSession,
  saveAccountingSession,
} from '../services/accountingApi';
import './AccountingApp.css';

const pages = [
  { id: 'dashboard', label: 'الرئيسية', icon: Calculator },
  { id: 'accounts', label: 'الحسابات', icon: Wallet },
  { id: 'transactions', label: 'الحركات المالية', icon: ReceiptText },
  { id: 'purchases', label: 'المشتريات', icon: Store },
  { id: 'suppliers', label: 'الموردون', icon: Users },
  { id: 'customers', label: 'العملاء', icon: Users },
  { id: 'employees', label: 'الموظفون', icon: Users },
  { id: 'debts', label: 'الديون', icon: ClipboardList },
  { id: 'cash', label: 'الصندوق', icon: Banknote },
  { id: 'safe', label: 'الخزنة', icon: Shield },
  { id: 'daily-closings', label: 'الإقفال اليومي', icon: ClipboardList },
  { id: 'owner-withdrawals', label: 'سحوبات المالك', icon: Banknote },
  { id: 'landlord-transactions', label: 'حساب المالك', icon: Store },
  { id: 'inventory-valuations', label: 'تقييم المخزون', icon: ClipboardList },
  { id: 'reports', label: 'التقارير', icon: FileChartColumn },
];

const endpointForPage = (page) => page === 'dashboard' ? '/dashboard' : `/${page}`;
const money = (value) => `${Number(value || 0).toLocaleString('ar-LB')} ل.ل`;
const dateLabel = (value) => value ? new Date(value).toLocaleDateString('ar-LB') : '—';

function AccountingLogin({ onLogin }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const { data } = await accountingApi.post('/auth/login', { username, password });
      saveAccountingSession(data.token, data.user);
      onLogin(data.user);
    } catch (requestError) {
      setError(accountingErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="accounting-login-page" dir="rtl">
      <form className="accounting-login-card" onSubmit={submit}>
        <div className="accounting-login-mark"><Calculator size={27} /></div>
        <span className="accounting-eyebrow">CHOCAIR FRESH</span>
        <h1>نظام الحسابات</h1>
        <p>سجّل الدخول بحسابك المالي المستقل</p>
        <label>
          اسم المستخدم
          <input autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} required />
        </label>
        <label>
          كلمة المرور
          <input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
        </label>
        {error && <div className="accounting-error" role="alert">{error}</div>}
        <button className="accounting-primary-btn" type="submit" disabled={submitting}>
          {submitting ? 'جارٍ التحقق...' : 'دخول'}
        </button>
        <small>هذا الدخول مستقل عن حساب إدارة المتجر.</small>
      </form>
    </main>
  );
}

function RecordForm({ page, onSaved }) {
  const [form, setForm] = useState({
    type: page === 'purchases' ? 'expense' : 'income',
    category: page === 'purchases' ? 'purchase' : '',
    description: '',
    amount: '',
    account: page === 'safe' ? 'safe' : 'cash',
    direction: 'in',
    name: '',
    phone: '',
    notes: '',
    position: '',
    salary: '',
    dueDate: '',
    date: new Date().toISOString().slice(0, 10),
    cashCounted: '',
    safeCounted: '',
    quantity: '',
    unitValue: '',
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const update = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));
  const isFinancialRecord = ['transactions', 'purchases', 'cash', 'safe'].includes(page);
  const isPartyRecord = ['suppliers', 'customers', 'employees'].includes(page);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setSaving(true);
    try {
      let payload;
      if (page === 'daily-closings') {
        await accountingApi.post('/daily-closings', {
          date: form.date,
          cashCounted: form.cashCounted,
          safeCounted: form.safeCounted,
          notes: form.notes,
        });
      } else if (page === 'owner-withdrawals') {
        await accountingApi.post('/owner-withdrawals', {
          description: form.description,
          amount: form.amount,
        });
      } else if (page === 'landlord-transactions') {
        await accountingApi.post('/landlord-transactions', {
          direction: form.direction,
          description: form.description,
          amount: form.amount,
        });
      } else if (page === 'inventory-valuations') {
        await accountingApi.post('/inventory-valuations', {
          description: form.description,
          quantity: form.quantity,
          unitValue: form.unitValue,
          notes: form.notes,
        });
      } else if (isFinancialRecord) {
        payload = {
          ...form,
          type: page === 'purchases' ? 'expense' : form.type,
          category: page === 'purchases' ? 'purchase' : (page === 'cash' || page === 'safe' ? 'cash_management' : form.category),
          account: page === 'cash' ? 'cash' : page === 'safe' ? 'safe' : form.account,
          description: form.description || form.category || 'حركة مالية',
          ...(page === 'cash' || page === 'safe' ? { direction: form.direction } : {}),
        };
        if (page === 'cash' || page === 'safe') await accountingApi.post(`/${page}`, payload);
        else await accountingApi.post(`/${page}`, payload);
      } else if (isPartyRecord) {
        await accountingApi.post(`/${page}`, form);
      } else {
        await accountingApi.post('/debts', {
          name: form.name,
          direction: form.direction === 'in' ? 'owed_to_us' : 'we_owe',
          amount: form.amount,
          dueDate: form.dueDate || undefined,
          notes: form.notes,
        });
      }
      setForm((current) => ({
        ...current,
        name: '',
        phone: '',
        description: '',
        amount: '',
        notes: '',
        salary: '',
        cashCounted: '',
        safeCounted: '',
        quantity: '',
        unitValue: '',
      }));
      await onSaved();
    } catch (requestError) {
      setError(accountingErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="accounting-record-form" onSubmit={submit}>
      <h2>{['transactions', 'purchases', 'cash', 'safe'].includes(page) ? 'إضافة حركة جديدة' : 'إضافة سجل جديد'}</h2>
      {isFinancialRecord ? (
        <>
          {page === 'transactions' && (
            <label>نوع الحركة<select value={form.type} onChange={update('type')}><option value="income">إيراد</option><option value="expense">مصروف</option></select></label>
          )}
          {(page === 'transactions' || page === 'purchases') && <label>التصنيف<input value={form.category} onChange={update('category')} required={page === 'transactions'} /></label>}
          <label>البيان<input value={form.description} onChange={update('description')} /></label>
          <label>المبلغ<input type="number" min="0.01" step="0.01" value={form.amount} onChange={update('amount')} required /></label>
          {(page === 'transactions' || page === 'purchases') && (
            <label>الحساب<select value={form.account} onChange={update('account')}><option value="cash">الصندوق</option><option value="safe">الخزنة</option><option value="bank">المصرف</option></select></label>
          )}
          {(page === 'cash' || page === 'safe') && (
            <label>الاتجاه<select value={form.direction} onChange={update('direction')}><option value="in">إيداع / قبض</option><option value="out">سحب / دفع</option></select></label>
          )}
        </>
      ) : isPartyRecord ? (
        <>
          <label>الاسم<input value={form.name} onChange={update('name')} required /></label>
          <label>الهاتف<input value={form.phone} onChange={update('phone')} /></label>
          {page === 'employees' && <><label>الوظيفة<input value={form.position} onChange={update('position')} /></label><label>الراتب<input type="number" min="0" value={form.salary} onChange={update('salary')} /></label></>}
          <label>ملاحظات<textarea value={form.notes} onChange={update('notes')} rows="2" /></label>
        </>
      ) : page === 'daily-closings' ? (
        <>
          <label>التاريخ<input type="date" value={form.date} onChange={update('date')} required /></label>
          <label>النقد في الصندوق<input type="number" min="0" step="0.01" value={form.cashCounted} onChange={update('cashCounted')} required /></label>
          <label>النقد في الخزنة<input type="number" min="0" step="0.01" value={form.safeCounted} onChange={update('safeCounted')} required /></label>
          <label>ملاحظات<textarea value={form.notes} onChange={update('notes')} rows="2" /></label>
        </>
      ) : page === 'inventory-valuations' ? (
        <>
          <label>وصف المخزون<input value={form.description} onChange={update('description')} required /></label>
          <label>الكمية<input type="number" min="0" step="0.01" value={form.quantity} onChange={update('quantity')} required /></label>
          <label>قيمة الوحدة<input type="number" min="0" step="0.01" value={form.unitValue} onChange={update('unitValue')} required /></label>
          <label>ملاحظات<textarea value={form.notes} onChange={update('notes')} rows="2" /></label>
        </>
      ) : ['owner-withdrawals', 'landlord-transactions'].includes(page) ? (
        <>
          {page === 'landlord-transactions' && <label>الاتجاه<select value={form.direction} onChange={update('direction')}><option value="in">إيراد / قبض</option><option value="out">مصروف / دفع</option></select></label>}
          <label>البيان<input value={form.description} onChange={update('description')} required /></label>
          <label>المبلغ<input type="number" min="0.01" step="0.01" value={form.amount} onChange={update('amount')} required /></label>
        </>
      ) : (
        <>
          <label>الاسم / الجهة<input value={form.name} onChange={update('name')} required /></label>
          <label>اتجاه الدين<select value={form.direction} onChange={update('direction')}><option value="in">مستحق لنا</option><option value="out">مستحق علينا</option></select></label>
          <label>المبلغ<input type="number" min="0.01" step="0.01" value={form.amount} onChange={update('amount')} required /></label>
          <label>تاريخ الاستحقاق<input type="date" value={form.dueDate} onChange={update('dueDate')} /></label>
          <label>ملاحظات<textarea value={form.notes} onChange={update('notes')} rows="2" /></label>
        </>
      )}
      {error && <div className="accounting-error" role="alert">{error}</div>}
      <button className="accounting-primary-btn" disabled={saving}>{saving ? 'جارٍ الحفظ...' : 'حفظ السجل'}</button>
    </form>
  );
}

function RecordsTable({ page, data }) {
  if (!Array.isArray(data) || data.length === 0) return <div className="accounting-empty">لا توجد سجلات بعد.</div>;
  const records = data.slice(0, 100);
  return (
    <div className="accounting-table-wrap">
      <table className="accounting-table">
        <thead><tr><th>التاريخ</th><th>البيان</th><th>التصنيف</th><th>المبلغ</th><th>الحساب / الحالة</th></tr></thead>
        <tbody>
          {records.map((record) => (
            <tr key={record._id}>
              <td>{dateLabel(record.transactionDate || record.createdAt || record.date)}</td>
              <td>{record.description || record.name || record.category || '—'}</td>
              <td>{record.category || record.position || record.direction || (record.quantity != null ? `كمية ${record.quantity}` : '—')}</td>
              <td>{record.amount != null ? money(record.amount) : record.balance != null ? money(record.balance) : record.salary != null ? money(record.salary) : record.quantity != null ? money(record.quantity * record.unitValue) : '—'}</td>
              <td>{record.account || record.status || (page === 'reports' ? record.count : record.type || '—')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DashboardCards({ data }) {
  const cards = [
    { label: 'إجمالي الإيرادات', value: data?.totals?.income, icon: CircleDollarSign },
    { label: 'إجمالي المصروفات', value: data?.totals?.expense, icon: Wallet },
    { label: 'صافي الحركة', value: data?.totals?.profit, icon: Calculator },
    { label: 'حركات مسجلة', value: data?.counts?.transactions ?? 0, icon: ReceiptText, numeric: true },
  ];
  return (
    <div className="accounting-stat-grid">
      {cards.map(({ label, value, icon: Icon, numeric }) => (
        <article className="accounting-stat-card" key={label}>
          <span className="accounting-stat-icon">{createElement(Icon, { size: 20 })}</span>
          <span>{label}</span>
          <strong>{numeric ? Number(value || 0).toLocaleString('ar-LB') : money(value)}</strong>
        </article>
      ))}
    </div>
  );
}

export default function AccountingApp() {
  const location = useLocation();
  const navigate = useNavigate();
  const [user, setUser] = useState(() => {
    if (!hasAccountingSession()) return null;
    try {
      return JSON.parse(sessionStorage.getItem('chocair_accounting_user') || 'null');
    } catch {
      return null;
    }
  });
  const [pageData, setPageData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const page = useMemo(() => {
    const slug = location.pathname.split('/').filter(Boolean).at(-1);
    return pages.some((item) => item.id === slug) ? slug : 'dashboard';
  }, [location.pathname]);

  const loadPage = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await accountingApi.get(endpointForPage(page));
      setPageData(data);
    } catch (requestError) {
      if (requestError.response?.status === 401) {
        clearAccountingSession();
        setUser(null);
      } else {
        setError(accountingErrorMessage(requestError));
      }
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    if (user) loadPage();
  }, [loadPage, user]);

  const logout = () => {
    clearAccountingSession();
    setUser(null);
    navigate('/admin/accounts', { replace: true });
  };

  if (!user) return <AccountingLogin onLogin={setUser} />;

  const activePage = pages.find((item) => item.id === page) || pages[0];
  const navigatePage = (id) => {
    navigate(`/admin/accounts/${id}`);
    setSidebarOpen(false);
  };

  return (
    <div className="accounting-layout" dir="rtl">
      {sidebarOpen && <button className="accounting-backdrop" onClick={() => setSidebarOpen(false)} aria-label="إغلاق القائمة" />}
      <aside className={`accounting-sidebar ${sidebarOpen ? 'is-open' : ''}`}>
        <div className="accounting-brand">
          <span className="accounting-brand-icon"><Calculator size={21} /></span>
          <div><strong>Chocair Fresh</strong><small>الحسابات المستقلة</small></div>
          <button className="accounting-close-menu" onClick={() => setSidebarOpen(false)} aria-label="إغلاق القائمة"><X size={20} /></button>
        </div>
        <nav className="accounting-nav" aria-label="التنقل في الحسابات">
          <span className="accounting-nav-caption">الإدارة المالية</span>
          {pages.map(({ id, label, icon: Icon }) => (
            <button key={id} className={`accounting-nav-item ${page === id ? 'active' : ''}`} onClick={() => navigatePage(id)}>
              {createElement(Icon, { size: 18 })}<span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="accounting-user">
          <div className="accounting-user-avatar">{user.displayName?.slice(0, 1) || 'م'}</div>
          <div className="accounting-user-name"><strong>{user.displayName || user.username}</strong><small>مستخدم حسابات</small></div>
          <button onClick={logout} title="تسجيل الخروج" aria-label="تسجيل الخروج"><LogOut size={18} /></button>
        </div>
      </aside>

      <main className="accounting-main">
        <header className="accounting-header">
          <button className="accounting-menu-toggle" onClick={() => setSidebarOpen(true)} aria-label="فتح القائمة"><Menu size={21} /></button>
          <div><span className="accounting-eyebrow">نظام مالي منفصل</span><h1>{activePage.label}</h1></div>
          <div className="accounting-header-user">{user.displayName || user.username}</div>
        </header>
        <section className="accounting-content">
          {error && <div className="accounting-error accounting-page-error" role="alert">{error}</div>}
          {loading && <div className="accounting-loading">جارٍ تحميل البيانات...</div>}
          {!loading && page === 'dashboard' && (
            <>
              <p className="accounting-welcome">مرحباً {user.displayName || user.username}، هذه بياناتك المالية المُدخلة يدوياً.</p>
              <DashboardCards data={pageData} />
              <div className="accounting-info-note"><Shield size={18} /> بيانات هذا النظام مستقلة ولا تتم مزامنتها مع طلبات المتجر.</div>
            </>
          )}
          {!loading && page !== 'dashboard' && (
            <div className="accounting-workspace">
              {!['reports', 'accounts'].includes(page) && <RecordForm page={page} onSaved={loadPage} />}
              <div className="accounting-records-panel">
                <h2>{page === 'reports' ? 'ملخص الحركات' : `السجلات - ${activePage.label}`}</h2>
                {page === 'cash' || page === 'safe' ? (
                  <div className="accounting-balance-card"><span>الرصيد الحالي</span><strong>{money(pageData?.[page])}</strong></div>
                ) : page === 'reports' ? (
                  <RecordsTable page={page} data={pageData?.byType?.map((row, index) => ({
                    _id: `${row._id.type}-${row._id.account}-${index}`,
                    category: row._id.type,
                    description: row._id.account,
                    amount: row.total,
                    count: row.count,
                  }))} />
                ) : (
                  <RecordsTable page={page} data={pageData} />
                )}
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
