import test from 'node:test';
import assert from 'node:assert/strict';
import { summaryMetrics } from './summaryMetrics.js';

test('customer summaries do not access landlord-only data', () => {
  const customerResponse = { report: { byCurrency: { USD: {}, LBP: {} } }, days: [] };
  assert.deepEqual(summaryMetrics('customers', customerResponse.report.byCurrency.USD, customerResponse, 'USD'), []);
  assert.deepEqual(summaryMetrics('customers', customerResponse.report.byCurrency.LBP, customerResponse, 'LBP'), []);
});

test('landlord summaries use the selected currency and preserve balance details', () => {
  const data = {
    landlordTotals: {
      USD: { given: 12, rentAccrued: 20, rentPaid: 5, rentOffset: 3, electricityTotal: 10, electricityShare: 4 },
      LBP: { given: 120, rentAccrued: 200, rentPaid: 50, rentOffset: 30, electricityTotal: 100, electricityShare: 40 },
    },
    landlordOwed: { USD: { owesUs: 4, weOwe: 20 }, LBP: { owesUs: 40, weOwe: 200 } },
  };
  const metrics = summaryMetrics('landlord', { landlord: { closing: -160 } }, data, 'LBP');
  assert.deepEqual(metrics.map((item) => item.value), [120, 200, 50, 30, 100, 40, -160, 40, 200]);
  assert.doesNotThrow(() => summaryMetrics('landlord', undefined, null, 'USD'));
});
