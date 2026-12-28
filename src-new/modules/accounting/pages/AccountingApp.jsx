import { createElement, useState } from 'react';
import { ChartColumn, ClipboardCheck, History as HistoryIcon, House, Landmark, LogOut, Menu, Plus, RotateCcw, ShoppingCart, Store, TrendingUp, Users, Vault } from 'lucide-react';
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Sheet } from '../components/ui';
import { AccountingDataProvider } from '../hooks/useAccountingData';
import Capital from './Capital';
import History from './History';
import Home from './Home';
import Landlord from './Landlord';
import { NewOperationMenu, OperationScreen } from './NewOperation';
import PartyDetail from './PartyDetail';
import Parties from './Parties';
import Reports from './Reports';
import Reset from './Reset';
import Treasury from './Treasury';
import Summaries from './Summaries';
import './AccountingApp.css';

const BASE = '/admin/accounts';

const MAIN_NAV = [
  { to: BASE, label: 'الرئيسية', icon: House, end: true },
  { to: `${BASE}/treasury`, label: 'الخزنة', icon: Vault },
  { to: `${BASE}/new`, label: 'تسجيل', icon: Plus, primary: true },
  { to: `${BASE}/parties`, label: 'الأطراف', icon: Users },
  { to: `${BASE}/history`, label: 'السجل', icon: HistoryIcon },
];

const MORE_NAV = [
  { to: `${BASE}/customers`, label: 'ديون الزبائن', icon: Users },
  { to: `${BASE}/purchases`, label: 'المشتريات', icon: ShoppingCart },
  { to: `${BASE}/sales`, label: 'المبيعات', icon: TrendingUp },
  { to: `${BASE}/reports`, label: 'التقارير', icon: ChartColumn },
  { to: `${BASE}/landlord`, label: 'حساب المؤجّر', icon: Landmark },
  { to: `${BASE}/capital`, label: 'الجرد ورأس المال', icon: ClipboardCheck },
  { to: `${BASE}/reset`, label: 'إعادة ضبط الحسابات', icon: RotateCcw },
];

const navClass = ({ isActive }) => `ac-nav-item ${isActive ? 'is-active' : ''}`;

export default function AccountingApp() {
  const navigate = useNavigate();
  const location = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);
  const inForm = /\/new\/[^/]+/.test(location.pathname);

  return (
    <AccountingDataProvider>
      <div className={`ac-app ${inForm ? 'is-form' : ''}`} dir="rtl">
        <aside className="ac-sidebar">
          <div className="ac-brand"><span><Store size={20} /></span><div><strong>Chocair Fresh</strong><small>الحسابات</small></div></div>
          <nav aria-label="التنقل في الحسابات">
            {[...MAIN_NAV, ...MORE_NAV].map(({ to, label, icon, end }) => (
              <NavLink key={to} to={to} end={end} className={navClass}>{createElement(icon, { size: 18 })}<span>{label}</span></NavLink>
            ))}
          </nav>
          <button type="button" className="ac-nav-item ac-exit" onClick={() => navigate('/admin')}><LogOut size={18} /><span>العودة للوحة الإدارة</span></button>
        </aside>

        <div className="ac-main">
          <header className="ac-topbar">
            <div className="ac-brand"><span><Store size={18} /></span><strong>الحسابات</strong></div>
            <button type="button" className="ac-icon-btn" onClick={() => setMoreOpen(true)} aria-label="المزيد"><Menu size={22} /></button>
          </header>
          <main className="ac-content">
            <Routes>
              <Route index element={<Home />} />
              <Route path="new" element={<NewOperationMenu />} />
              <Route path="new/:type" element={<OperationScreen />} />
              <Route path="history" element={<History />} />
              <Route path="parties" element={<Parties />} />
              <Route path="parties/:id" element={<PartyDetail />} />
              <Route path="customers" element={<Summaries key="customers" section="customers" />} />
              <Route path="purchases" element={<Summaries key="purchases" section="purchases" />} />
              <Route path="sales" element={<Summaries key="sales" section="sales" />} />
              <Route path="treasury" element={<Summaries key="treasury" section="treasury" />} />
              <Route path="treasury/manage" element={<Treasury />} />
              <Route path="reports" element={<Reports />} />
              <Route path="landlord" element={<Summaries key="landlord" section="landlord" />} />
              <Route path="landlord/manage" element={<Landlord />} />
              <Route path="capital" element={<Capital />} />
              <Route path="reset" element={<Reset />} />
              <Route path="*" element={<Navigate to={BASE} replace />} />
            </Routes>
          </main>
        </div>

        <nav className="ac-bottomnav" aria-label="التنقل السريع">
          {MAIN_NAV.map(({ to, label, icon, end, primary }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => `${navClass({ isActive })} ${primary ? 'is-primary' : ''}`}>
              <span className="ac-nav-icon">{createElement(icon, { size: primary ? 26 : 22 })}</span>
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <Sheet open={moreOpen} onClose={() => setMoreOpen(false)} title="المزيد">
          <div className="ac-more">
            {MORE_NAV.map(({ to, label, icon }) => (
              <button type="button" key={to} className="ac-more-item" onClick={() => { setMoreOpen(false); navigate(to); }}>{createElement(icon, { size: 20 })}{label}</button>
            ))}
            <button type="button" className="ac-more-item" onClick={() => navigate('/admin')}><LogOut size={20} />العودة للوحة الإدارة</button>
          </div>
        </Sheet>
      </div>
    </AccountingDataProvider>
  );
}
