import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { calculateBillingCycle } from './billingEngine.ts';
import {
  formatCombinedTenantStatement,
  formatMonthLabel,
  formatTenantUtilityReceipt,
} from './receiptFormatter.ts';

describe('receiptFormatter', () => {
  it('formats single utility receipt cleanly for Messenger/SMS', () => {
    const result = calculateBillingCycle({
      utilityType: 'electric',
      billingMonth: '2024-11',
      mainBillAmount: 3291.77,
      mainTotalUsage: 222,
      rateMode: 'derived_from_net_bill',
      ratePrecision: 'truncate_4',
      rootRemainderRule: 'landlord_absorbs',
      nodes: [
        {
          kind: 'unit',
          id: 'prince',
          name: 'Upper Unit',
          tenantName: 'Prince',
          occupancyStatus: 'occupied',
          meterMode: 'submetered',
          previousReading: 1665,
          currentReading: 1699,
          sharesRemainder: false,
        },
        {
          kind: 'unit',
          id: 'sir-dan',
          name: 'Bottom Floor',
          tenantName: 'Sir Dan',
          occupancyStatus: 'occupied',
          meterMode: 'absorber',
          sharesRemainder: false,
        },
      ],
    });

    const prince = result.unitBills[0];
    const text = formatTenantUtilityReceipt('Main Residence', result, prince);
    assert.match(text, /November 2024/);
    assert.match(text, /1665 → 1699 \(34 kWh\)/);
    assert.match(text, /₱14\.8277 \/ kWh/);
    assert.match(text, /₱504\.14/);
  });

  it('formats month label and combined statement with rent + utilities', () => {
    assert.equal(formatMonthLabel('2026-12'), 'December 2026');

    const electric = calculateBillingCycle({
      utilityType: 'electric',
      billingMonth: '2026-12',
      mainBillAmount: 1500,
      mainTotalUsage: 100,
      rateMode: 'derived_from_net_bill',
      rootRemainderRule: 'landlord_absorbs',
      nodes: [
        {
          kind: 'unit',
          id: 'u1',
          name: 'Unit A',
          tenantName: 'Prince',
          occupancyStatus: 'occupied',
          meterMode: 'submetered',
          previousReading: 100,
          currentReading: 140,
          sharesRemainder: false,
        },
      ],
    });

    const water = calculateBillingCycle({
      utilityType: 'water',
      billingMonth: '2026-12',
      mainBillAmount: 400,
      mainTotalUsage: 20,
      landlordDeductionAmount: 100,
      rateMode: 'derived_from_net_bill',
      rootRemainderRule: 'landlord_absorbs',
      nodes: [
        {
          kind: 'unit',
          id: 'u1',
          name: 'Unit A',
          tenantName: 'Prince',
          occupancyStatus: 'occupied',
          meterMode: 'absorber',
          sharesRemainder: false,
        },
      ],
    });

    const statement = formatCombinedTenantStatement({
      buildingName: 'Main Residence',
      billingMonth: '2026-12',
      unitName: 'Unit A',
      tenantName: 'Prince',
      monthlyRent: 4500,
      electric: { result: electric, line: electric.unitBills[0] },
      water: { result: water, line: water.unitBills[0] },
    });

    assert.match(statement, /Rent: ₱4,500\.00/);
    assert.match(statement, /Electric \(40 kWh/);
    assert.match(statement, /Water \(20 m³/);
    assert.match(statement, /TOTAL DUE: ₱5,400\.00/);
  });
});
