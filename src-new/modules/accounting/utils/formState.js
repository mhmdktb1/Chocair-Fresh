// Turns a saved operation back into form values for editing.
export const formFromOperation = (operation) => {
  const payload = operation.payload || {};
  if (operation.type === 'daily_closing') {
    return { date: operation.date, counted: payload.counted || {}, note: operation.note || '' };
  }
  if (operation.type === 'stocktake') {
    return {
      date: operation.date,
      inventory: payload.inventory || {},
      countedTreasury: payload.countedTreasury || {},
      note: operation.note || '',
    };
  }
  const form = { ...payload, date: operation.date, note: operation.note || '' };
  Object.keys(form).forEach((key) => {
    if (typeof form[key] === 'number') form[key] = String(form[key]);
  });
  if (operation.type === 'purchase') {
    const paid = Number(payload.paidNow) || 0;
    form.payment = paid === 0 ? 'credit' : paid === Number(payload.total) ? 'cash' : 'partial';
    form.paidNow = paid ? String(paid) : '';
  }
  if (operation.type === 'treasury_other') form.reason = operation.note || '';
  if (operation.type === 'landlord_rent') form.currency = operation.currency;
  if (operation.type === 'opening_balance') form.openDir = payload.direction === 'we_owe' ? 'we_owe' : 'owes_us';
  if (operation.type === 'register_float') {
    form.floatUSD = payload.target?.USD != null ? String(payload.target.USD) : '';
    form.floatLBP = payload.target?.LBP != null ? String(payload.target.LBP) : '';
    form.adjustTreasury = payload.adjustTreasury !== false;
  }
  return form;
};
