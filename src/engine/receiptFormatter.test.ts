/// <reference types="node" />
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
      billingMonth: '2026-11',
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
    assert.match(text, /November 2026/);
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

  it('includes Water Minimum Share and Less Minimum Credit lines in single water receipt', () => {
    const water = calculateBillingCycle({
      utilityType: 'water',
      billingMonth: '2026-11',
      mainBillAmount: 490,
      mainTotalUsage: 24,
      landlordDeductionAmount: 100,
      waterMinimumCharge: 175,
      rateMode: 'derived_from_gross_bill',
      ratePrecision: 'truncate_4',
      rootRemainderRule: 'landlord_absorbs',
      nodes: [
        {
          kind: 'unit',
          id: 'sir-dan',
          name: 'Bottom Floor',
          tenantName: 'Sir Dan',
          occupancyStatus: 'occupied',
          meterMode: 'submetered',
          previousReading: 137,
          currentReading: 149,
          sharesRemainder: false,
        },
        {
          kind: 'unit',
          id: 'prince',
          name: 'Upper Unit A',
          tenantName: 'Prince',
          occupancyStatus: 'occupied',
          meterMode: 'absorber',
          sharesRemainder: true,
        },
      ],
    });

    const sirDanText = formatTenantUtilityReceipt('Main Residence', water, water.unitBills[0]);
    assert.match(sirDanText, /Rate: ₱20\.4166 \/ m³/);
    assert.match(sirDanText, /Water Minimum Share: \+₱37\.50/);
    assert.match(sirDanText, /Amount Due: ₱282\.50/);

    const princeText = formatTenantUtilityReceipt('Main Residence', water, water.unitBills[1]);
    assert.match(princeText, /Less Minimum Credit: -₱175\.00/);
    assert.match(princeText, /Water Minimum Share: \+₱37\.50/);
    assert.match(princeText, /Amount Due: ₱107\.50/);
  });
});
