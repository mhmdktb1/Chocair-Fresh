// The landlord account is one signed balance made of separate components.
// Sign convention: positive = the landlord owes the shop, negative = the shop owes the landlord.
export const COMPONENTS = ['rent', 'loan', 'electricity', 'opening'];

export const COMPONENT_LABEL = {
  rent: 'الإيجار',
  loan: 'القروض والسحوبات',
  electricity: 'حصة الكهرباء',
  opening: 'الرصيد الافتتاحي',
};

// Older records have no component: they were "money given" / "repayments", i.e. loans.
export const componentOf = (category) => {
  if (category === 'رصيد افتتاحي') return 'opening';
  return COMPONENTS.includes(category) ? category : 'loan';
};

export const emptyComponents = () => ({ rent: 0, loan: 0, electricity: 0, opening: 0, net: 0 });
