export function summaryMetrics(section, view, data, currency) {
  if (section === 'purchases') return [
    { label: 'إجمالي المشتريات', value: view?.purchases.total },
    { label: 'المدفوع عند الشراء', value: view?.purchases.paidAtPurchase, metric: 'purchasePaid' },
    { label: 'المسجل ديناً عند الشراء', value: view?.purchases.onCredit, metric: 'purchaseCredit' },
  ];
  if (section === 'sales') return [
    { label: 'إجمالي المبيعات', value: view?.totals.sales },
    { label: 'مبيعات نقدية', value: view?.cashSales, metric: 'cash' },
    { label: 'مبيعات بالدين', value: view?.totals.creditSales, metric: 'credit' },
  ];
  if (section === 'treasury') return [
    { label: 'الوارد', value: view?.cash.treasuryIn, metric: 'in' },
    { label: 'الصادر', value: view?.cash.treasuryOut, metric: 'out' },
    { label: 'الرصيد بنهاية الفترة', value: view?.cash.treasuryClosing, metric: 'balance', note: 'يشمل الحركات السابقة' },
  ];
  if (section === 'landlord') return [
    { label: 'المبالغ المعطاة للمؤجّر', value: data?.landlordTotals[currency].given, metric: 'given' },
    { label: 'الإيجار المستحق', value: data?.landlordTotals[currency].rentAccrued, metric: 'rentAccrued' },
    { label: 'الإيجار المدفوع نقداً', value: data?.landlordTotals[currency].rentPaid, metric: 'rentPaid' },
    { label: 'مقاصة الإيجار', value: data?.landlordTotals[currency].rentOffset, metric: 'rentOffset' },
    { label: 'فواتير الكهرباء', value: data?.landlordTotals[currency].electricityTotal, metric: 'electricityTotal' },
    { label: 'حصة المؤجّر من الكهرباء', value: data?.landlordTotals[currency].electricityShare, metric: 'electricityShare', note: 'حسب نسبة الفاتورة المسجلة' },
    { label: 'الصافي بنهاية الفترة', value: view?.landlord.closing, metric: 'balance', note: 'موجب لنا، سالب علينا' },
    { label: 'لنا بنهاية الفترة', value: data?.landlordOwed[currency].owesUs, metric: 'balance', note: 'قبل المقاصة بين الأرصدة' },
    { label: 'علينا بنهاية الفترة', value: data?.landlordOwed[currency].weOwe, metric: 'balance', note: 'قبل المقاصة بين الأرصدة' },
  ];
  return [];
}
