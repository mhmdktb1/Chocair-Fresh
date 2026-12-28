import { useState } from 'react';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Zap } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { AmountField, Field } from '../components/fields';
import { Collapsible } from '../components/Collapsible';
import InfoTip from '../components/InfoTip';
import OperationDetail from '../components/OperationDetail';
import { Alert, DataState, Isolated, PageTitle, Segmented } from '../components/ui';
import accountingApi, { accountingErrorMessage } from '../services/accountingApi';
import { useAccountingData, useRefresh } from '../hooks/useAccountingData';
import { CURRENCY_OPTIONS, dateLabel, formatMoney, todayLocal } from '../utils/format';

const COMPONENTS = [
  ['rent', 'الإيجار', (value) => (value < 0 ? 'مستحق للمؤجّر علينا' : value > 0 ? 'دفعات مقدمة زائدة' : '')],
  ['loan', 'القروض والسحوبات', (value) => (value > 0 ? 'المؤجّر مدين لنا' : '')],
  ['electricity', 'حصة الكهرباء (40%)', (value) => (value > 0 ? 'المؤجّر مدين لنا' : '')],
  ['opening', 'رصيد افتتاحي', (value) => (value > 0 ? 'المؤجّر مدين لنا' : value < 0 ? 'نحن ندين له' : '')],
];

const monthTitle = (month) => new Date(`${month}-01T00:00:00`).toLocaleDateString('ar-LB', { month: 'long', year: 'numeric' });
const COMPONENT_LABEL = { rent: 'إيجار', loan: 'قرض', electricity: 'كهرباء', opening: 'افتتاحي' };

function netText(value) {
  if (value > 0) return 'المؤجّر مدين لنا';
  if (value < 0) return 'نحن ندين للمؤجّر';
  return 'الحساب متعادل';
}

function SettingsForm({ settings, hasHistory, onSaved }) {
  const { refresh } = useRefresh();
  const [rent, setRent] = useState(settings.rentAmount ? String(settings.rentAmount) : '');
  const [from, setFrom] = useState(todayLocal().slice(0, 7));
  const [currency, setCurrency] = useState(settings.currency);
  const [pct, setPct] = useState(String(settings.electricityShopPct));
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const { data } = await accountingApi.put('/landlord/settings', { rentAmount: rent, rentFrom: from, currency, electricityShopPct: pct });
      setNotice(data.settings.note || 'تم الحفظ');
      refresh();
      onSaved?.();
    } catch (requestError) {
      setError(accountingErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="ac-form-inline">
      {!hasHistory && <Field label="عملة الإيجار"><Segmented value={currency} onChange={setCurrency} options={CURRENCY_OPTIONS} /></Field>}
      <AmountField
        label="الإيجار الشهري"
        tip={'يُسجَّل الإيجار تلقائياً كمصروف ومستحق للمؤجّر في أول كل شهر، حتى لو لم يُدفع، ولا يتكرر.\n\nتغيير المبلغ يسري من الشهر الذي تختاره فصاعداً ولا يعدّل الأشهر المسجلة.'}
        currency={currency}
        value={rent}
        onChange={setRent}
      />
      <Field label="يبدأ من شهر">
        <input className="ac-text" type="month" value={from} max={todayLocal().slice(0, 7)} onChange={(event) => event.target.value && setFrom(event.target.value)} />
      </Field>
      <Field label="حصتنا من فاتورة الكهرباء (%)" tip="الباقي يُسجَّل مستحقاً على المؤجّر. الافتراضي 60% علينا و40% عليه.">
        <input className="ac-text" inputMode="numeric" value={pct} onChange={(event) => setPct(event.target.value.replace(/\D/g, '').slice(0, 3))} />
      </Field>
      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert>{notice}</Alert>}
      <button type="button" className="ac-btn ac-btn-primary ac-btn-block" disabled={saving} onClick={save}>حفظ الإعدادات</button>
    </div>
  );
}

export default function Landlord() {
  const navigate = useNavigate();
  const { data, loading, error } = useAccountingData('/landlord');
  const [openId, setOpenId] = useState(null);
  const currencies = data ? ['USD', 'LBP'].filter((code) => code === data.settings.currency || data.balance[code]?.net || data.totals[code]?.loansGiven || data.totals[code]?.rentAccrued) : [];
  const months = [...(data?.lines || []).reduce((map, line) => map.set(line.date.slice(0, 7), [...(map.get(line.date.slice(0, 7)) || []), line]), new Map())];
  const go = (type) => () => navigate(`/admin/accounts/new/${type}`);

  return (
    <div className="ac-page">
      <PageTitle title="حساب المؤجّر" action={<InfoTip title="كيف يعمل الحساب؟">{'حساب واحد باتجاهين: الرصيد الموجب يعني أن المؤجّر مدين لنا، والسالب يعني أننا ندين له، والصفر متعادل.\n\nالإيجار والقروض وحصة الكهرباء تُحفظ كل واحدة بشكل منفصل، فلا يخفّض القرضُ الإيجارَ تلقائياً، إلا إذا سجّلت مقاصة.\n\nعند استلام مبلغ منه تحدد أي جزء يسدّد وأين ذهب النقد: الخزنة أو الصندوق اليومي أو خارج صندوقنا.'}</InfoTip>} />
      <DataState loading={loading && !data} error={error}>
        {data && (
          <>
            {currencies.map((code) => {
              const block = data.balance[code] || { net: 0 };
              return (
                <section key={code} className={`ac-hero ac-landlord-hero ${block.net < 0 ? 'is-negative' : ''}`}>
                  <div className="ac-hero-top"><span>{netText(block.net)}</span></div>
                  <strong className="ac-money">{formatMoney(Math.abs(block.net), code)}</strong>
                </section>
              );
            })}
            {!currencies.length && <section className="ac-hero ac-landlord-hero"><div className="ac-hero-top"><span>الحساب متعادل</span></div><strong className="ac-money">$0.00</strong></section>}

            <div className="ac-actions ac-actions-4">
              <button type="button" className="ac-action tone-red" onClick={go('landlord_take')}><span className="ac-tile-icon"><ArrowUpRight size={24} /></span><span>إعطاء مبلغ</span></button>
              <button type="button" className="ac-action tone-green" onClick={go('landlord_settle')}><span className="ac-tile-icon"><ArrowDownLeft size={24} /></span><span>استلام مبلغ</span></button>
              <button type="button" className="ac-action tone-orange" onClick={go('electricity_bill')}><span className="ac-tile-icon"><Zap size={24} /></span><span>فاتورة كهرباء</span></button>
              <button type="button" className="ac-action tone-blue" onClick={go('landlord_offset')}><span className="ac-tile-icon"><ArrowLeftRight size={24} /></span><span>مقاصة</span></button>
            </div>

            {currencies.map((code) => (
              <section key={code} className="ac-card">
                {COMPONENTS.map(([key, label, note]) => {
                  const value = data.balance[code]?.[key] || 0;
                  if (key === 'opening' && !value) return null;
                  return (
                    <div className="ac-list-row" key={key}>
                      <span>{label}{note(value) && <small className="ac-row-note"> {note(value)}</small>}</span>
                      <b className="ac-money">{formatMoney(value, code)}</b>
                    </div>
                  );
                })}
                <div className="ac-list-row is-strong"><span>الصافي</span><b className="ac-money">{formatMoney(data.balance[code]?.net || 0, code)}</b></div>
              </section>
            ))}

            <Collapsible title="إعدادات الإيجار والكهرباء" summary={data.settings.rentAmount ? formatMoney(data.settings.rentAmount, data.settings.currency) : 'غير مفعّل'} defaultOpen={!data.settings.rentStart}>
              {data.settings.accrueFrom && <p className="ac-hint">بعد إعادة ضبط الحسابات، يبدأ احتساب الإيجار من <bdi dir="ltr">{data.settings.accrueFrom}</bdi>.</p>}
              <SettingsForm settings={data.settings} hasHistory={data.settings.rentHistory.length > 0} />
            </Collapsible>

            {currencies.map((code) => {
              const t = data.totals[code] || {};
              return (
                <Collapsible key={code} title={`ملخص الحركات (${code})`}>
                  <div className="ac-list-row"><span>إيجار مستحق (مجموع)</span><b className="ac-money">{formatMoney(t.rentAccrued || 0, code)}</b></div>
                  <div className="ac-list-row"><span>دفعات الإيجار والمقاصات</span><b className="ac-money">{formatMoney(t.rentPaid || 0, code)}</b></div>
                  <div className="ac-list-row"><span>حصة الكهرباء على المؤجّر</span><b className="ac-money">{formatMoney(t.electricityShare || 0, code)}</b></div>
                  <div className="ac-list-row"><span>المسدَّد من الكهرباء</span><b className="ac-money">{formatMoney(t.electricityRepaid || 0, code)}</b></div>
                  <div className="ac-list-row"><span>قروض وسحوبات أُعطيت</span><b className="ac-money">{formatMoney(t.loansGiven || 0, code)}</b></div>
                  <div className="ac-list-row"><span>المسدَّد من القروض</span><b className="ac-money">{formatMoney(t.loansRepaid || 0, code)}</b></div>
                </Collapsible>
              );
            })}

            <section className="ac-section">
              <h2>كشف الحساب</h2>
              {data.lines.length === 0 ? <p className="ac-state">لا توجد حركات بعد. فعّل الإيجار من الإعدادات أو سجّل أول حركة.</p> : months.map(([month, lines], index) => (
                <Collapsible key={month} title={monthTitle(month)} summary={`${lines.length}`} defaultOpen={index === 0} className="is-flush">
                  <div className="ac-statement">
                    {lines.map((line, lineIndex) => (
                      <button type="button" key={`${line.opId}-${lineIndex}`} className="ac-statement-row" onClick={() => setOpenId(line.opId)}>
                        <span className="ac-statement-main"><strong><Isolated text={line.summary} /> <span className="ac-badge is-tag">{COMPONENT_LABEL[line.component]}</span></strong><small>{dateLabel(line.date)}{line.note ? ` • ${line.note}` : ''}</small></span>
                        <span className={`ac-statement-amount ${line.amount > 0 ? 'is-up' : 'is-down'}`}>{line.amount > 0 ? '+' : ''}{formatMoney(line.amount, line.currency)}</span>
                        <span className="ac-statement-balance">{formatMoney(line.balance, line.currency)}</span>
                      </button>
                    ))}
                  </div>
                </Collapsible>
              ))}
            </section>
          </>
        )}
      </DataState>
      <OperationDetail id={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}
