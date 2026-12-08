import React, { useEffect, useState } from 'react';
import { Calculator, LayoutDashboard, ArrowLeftRight, ShoppingCart, Users, BriefcaseBusiness, Scale, Wallet, Landmark, FileBarChart, LogOut, Menu, X } from 'lucide-react';
import { accountingApi } from '../services/accountingApi';
import './AccountingApp.css';

const nav = [
  { id: 'dashboard', label: 'لوحة الحسابات', icon: LayoutDashboard },
  { id: 'transactions', label: 'المعاملات', icon: ArrowLeftRight },
  { id: 'purchases', label: 'المشتريات', icon: ShoppingCart },
  { id: 'suppliers', label: 'الموردون', icon: Users },
  { id: 'customers', label: 'العملاء', icon: Users },
  { id: 'employees', label: 'الموظفون', icon: BriefcaseBusiness },
  { id: 'debts', label: 'الديون', icon: Scale },
  { id: 'cash', label: 'الصندوق والخزنة', icon: Wallet },
  { id: 'reports', label: 'التقارير', icon: FileBarChart },
];

const AccountingApp = () => {
  const [token, setToken] = useState(() => localStorage.getItem('chocair_accounting_token'));
  const [user, setUser] = useState(null);
  const [active, setActive] = useState('dashboard');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [login, setLogin] = useState({ username: '', password: '' });
  const [loginError, setLoginError] = useState('');
  const [loading, setLoading] = useState(false);
  const [dashboard, setDashboard] = useState(null);

  useEffect(() => {
    if (!token) return;
    accountingApi.get('/me').then(({ data }) => setUser(data.user)).catch(() => {
      localStorage.removeItem('chocair_accounting_token');
      setToken(null);
    });
  }, [token]);

  useEffect(() => {
    if (!token) return;
    if (active === 'dashboard') accountingApi.get('/dashboard').then(({ data }) => setDashboard(data)).catch(() => setDashboard(null));
  }, [active, token]);


  const handleLogin = async (event) => {
    event.preventDefault();
    setLoading(true); setLoginError('');
    try {
      const { data } = await accountingApi.post('/auth/login', login);
      localStorage.setItem('chocair_accounting_token', data.token);
      setUser(data.user); setToken(data.token);
    } catch (error) {
      setLoginError(error.response?.data?.message || 'تعذر تسجيل الدخول');
    } finally { setLoading(false); }
  };

  const logout = () => {
    localStorage.removeItem('chocair_accounting_token');
    setToken(null); setUser(null);
  };

  if (!token) return (
    <div className="accounting-login-wrap">
      <form className="accounting-login-card" onSubmit={handleLogin} dir="rtl">
        <div className="accounting-login-icon"><Calculator size={30} /></div>
        <h2>تسجيل دخول الحسابات</h2>
        <p>جلسة مستقلة لا ترتبط بحساب المتجر الإلكتروني</p>
        <label>اسم المستخدم<input value={login.username} onChange={(e) => setLogin({ ...login, username: e.target.value })} autoComplete="username" required /></label>
        <label>كلمة المرور<input type="password" value={login.password} onChange={(e) => setLogin({ ...login, password: e.target.value })} autoComplete="current-password" required /></label>
        {loginError && <div className="accounting-login-error">{loginError}</div>}
        <button type="submit" disabled={loading}>{loading ? 'جاري الدخول...' : 'دخول'}</button>
      </form>
    </div>
  );

  const activeItem = nav.find((item) => item.id === active) || nav[0];

  return (
    <div className="accounting-app" dir="rtl">
      {mobileOpen && <div className="accounting-backdrop" onClick={() => setMobileOpen(false)} />}
      <aside className={`accounting-sidebar ${mobileOpen ? 'open' : ''}`}>
        <div className="accounting-brand"><div className="accounting-brand-icon"><Calculator size={21} /></div><div><strong>الحسابات</strong><span>التطبيق المالي المستقل</span></div><button className="accounting-close" onClick={() => setMobileOpen(false)}><X size={18} /></button></div>
        <nav>{nav.map((item) => { const Icon = item.icon; return <button key={item.id} className={active === item.id ? 'active' : ''} onClick={() => { setActive(item.id); setMobileOpen(false); }}><Icon size={18} /><span>{item.label}</span></button>; })}</nav>
        <button className="accounting-logout" onClick={logout}><LogOut size={17} /><span>تسجيل الخروج</span></button>
      </aside>
      <main className="accounting-main">
        <header className="accounting-header"><button className="accounting-menu" onClick={() => setMobileOpen(true)}><Menu size={20} /></button><div><span>الحسابات المالية</span><h1>{activeItem.label}</h1></div><div className="accounting-user"><div>{user?.displayName?.charAt(0) || 'ح'}</div><span>{user?.displayName || 'مستخدم'}</span></div></header>
        <AccountingPage active={active} dashboard={dashboard} />
      </main>
    </div>
  );
};

const AccountingPage = ({ active, dashboard }) => {
  const [records, setRecords] = useState([]);
  const [recordLoading, setRecordLoading] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({});

  useEffect(() => {
    if (active === 'dashboard') return;
    if (!['transactions', 'purchases', 'suppliers', 'customers', 'employees', 'debts', 'cash', 'reports'].includes(active)) return;
    setRecordLoading(true); setError('');
    const path = active === 'cash' ? '/cash' : `/${active}`;
    accountingApi.get(path).then(({ data }) => setRecords(Array.isArray(data) ? data : [])).catch((err) => setError(err.response?.data?.message || 'تعذر تحميل البيانات')).finally(() => setRecordLoading(false));
  }, [active]);

  if (active === 'dashboard') {
    const totals = dashboard?.totals || {};
    const counts = dashboard?.counts || {};
    return <section className="accounting-content"><div className="accounting-kpis"><Kpi label="الإيرادات" value={totals.income} tone="green" /><Kpi label="المصروفات" value={totals.expense} tone="orange" /><Kpi label="صافي الربح" value={totals.profit} tone="blue" /><Kpi label="الديون المفتوحة" value={counts.openDebts} tone="red" /></div><div className="accounting-grid"><Panel title="ملخص الكيان"><Stat label="المعاملات" value={counts.transactions} /><Stat label="الموردون" value={counts.suppliers} /><Stat label="العملاء" value={counts.customers} /><Stat label="الموظفون" value={counts.employees} /></Panel><Panel title="حالة النظام"><div className="accounting-status"><span /> التطبيق المالي مستقل عن المتجر والطلبات</div></Panel></div></section>;
  }

  if (active === 'reports') return <Reports />;
  if (active === 'cash') return <CashPage />;

  const isTransactions = active === 'transactions' || active === 'purchases';
  const submitRecord = async (event) => {
    event.preventDefault();
    try {
      const payload = isTransactions ? { ...form, amount: Number(form.amount), type: form.type || 'income', direction: form.direction || 'in', category: form.category || (active === 'purchases' ? 'purchase' : 'general') } : form;
      await accountingApi.post(`/${active}`, payload);
      setForm({});
      setRecordLoading(true);
      const { data } = await accountingApi.get(`/${active}`);
      setRecords(Array.isArray(data) ? data : []);
    } catch (err) { setError(err.response?.data?.message || 'تعذر حفظ السجل'); }
    finally { setRecordLoading(false); }
  };

  return <section className="accounting-content"><div className="accounting-grid accounting-grid-form"><Panel title="إضافة جديد"><form className="accounting-record-form" onSubmit={submitRecord}>
    {isTransactions ? <><input placeholder="المبلغ" type="number" min="0" step="0.01" value={form.amount || ''} onChange={(e) => setForm({ ...form, amount: e.target.value })} required /><select value={form.direction || 'in'} onChange={(e) => setForm({ ...form, direction: e.target.value, type: e.target.value === 'in' ? 'income' : 'expense' })}><option value="in">دخل</option><option value="out">مصروف</option></select><input placeholder="الفئة" value={form.category || ''} onChange={(e) => setForm({ ...form, category: e.target.value })} /><input placeholder="الوصف" value={form.description || ''} onChange={(e) => setForm({ ...form, description: e.target.value })} /></> : <><input placeholder="الاسم" value={form.name || form.partyName || ''} onChange={(e) => setForm({ ...form, name: e.target.value, partyName: e.target.value })} required /><input placeholder="الهاتف" value={form.phone || ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} /><input placeholder="ملاحظات / المبلغ" value={form.notes || form.amount || ''} onChange={(e) => setForm({ ...form, notes: e.target.value, amount: e.target.value && !isNaN(e.target.value) ? Number(e.target.value) : undefined })} /></>}
    <button type="submit">حفظ</button></form>{error && <div className="accounting-inline-error">{error}</div>}</Panel><Panel title="السجلات"><RecordList records={records} loading={recordLoading} /></Panel></div></section>;
};

const Kpi = ({ label, value, tone }) => <div className={`accounting-kpi ${tone}`}><span>{label}</span><strong>{Number(value || 0).toLocaleString()}</strong></div>;
const Panel = ({ title, children }) => <div className="accounting-panel"><h3>{title}</h3>{children}</div>;
const Stat = ({ label, value }) => <div className="accounting-stat"><span>{label}</span><strong>{value || 0}</strong></div>;
const RecordList = ({ records, loading }) => loading ? <div className="accounting-empty">جاري التحميل...</div> : records.length ? <div className="accounting-records">{records.map((record) => <div key={record._id} className="accounting-record"><div><strong>{record.name || record.partyName || record.description || record.category || 'سجل مالي'}</strong><span>{record.phone || record.type || record.account || ''}</span></div><b>{record.amount !== undefined ? Number(record.amount).toLocaleString() : ''}</b></div>)}</div> : <div className="accounting-empty">لا توجد سجلات بعد</div>;

const CashPage = () => {
  const [data, setData] = useState({ cash: [], safe: [] }); const [error, setError] = useState('');
  useEffect(() => { accountingApi.get('/cash').then(({ data }) => setData(data)).catch((err) => setError(err.response?.data?.message || 'تعذر التحميل')); }, []);
  return <section className="accounting-content"><div className="accounting-grid"><Panel title="الصندوق"><RecordList records={data.cash} loading={false} /></Panel><Panel title="الخزنة"><RecordList records={data.safe} loading={false} /></Panel></div>{error && <div className="accounting-inline-error">{error}</div>}</section>;
};

const Reports = () => {
  const [report, setReport] = useState(null); const [error, setError] = useState('');
  useEffect(() => { accountingApi.get('/reports').then(({ data }) => setReport(data)).catch((err) => setError(err.response?.data?.message || 'تعذر إنشاء التقرير')); }, []);
  return <section className="accounting-content"><Panel title="تقرير المعاملات"><div className="accounting-records">{report?.byType?.map((row, index) => <div className="accounting-record" key={index}><div><strong>{row._id.type}</strong><span>{row._id.account}</span></div><b>{row.total.toLocaleString()} ({row.count})</b></div>)}</div>{error && <div className="accounting-inline-error">{error}</div>}</Panel></section>;
};

export default AccountingApp;
