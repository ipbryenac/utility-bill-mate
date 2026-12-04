import type { BillingCalculationResult, UnitBillLine } from './types.ts';

export function formatPeso(amount: number): string {
  return `₱${amount.toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatRate(rate: number): string {
  if (!Number.isFinite(rate) || rate === 0) return '₱0.00';
  return `₱${rate.toFixed(4)}`;
}

export function formatMonthLabel(billingMonth: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(billingMonth.trim());
  if (!match) return billingMonth;
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const date = new Date(year, monthIndex, 1);
  if (Number.isNaN(date.getTime())) return billingMonth;
  return date.toLocaleString('en-US', { month: 'long', year: 'numeric' });
}

export function formatTenantUtilityReceipt(
  buildingName: string,
  result: BillingCalculationResult,
  line: UnitBillLine
): string {
  const title = result.utilityType === 'electric' ? 'Electric Bill' : 'Water Bill';
  const tenantDisplay = line.tenantName?.trim() || line.unitName;
  const monthLabel = formatMonthLabel(result.billingMonth);

  const lines: string[] = [
    `${buildingName} — ${title} (${monthLabel})`,
    `Tenant: ${tenantDisplay} (${line.unitName})`,
  ];

  if (line.meterMode === 'fixed_amount') {
    lines.push(`Fixed Charge: ${formatPeso(line.amountRounded)}`);
  } else {
    if (line.previousReading !== null && line.currentReading !== null) {
      lines.push(
        `Meter: ${line.previousReading} → ${line.currentReading} (${line.baseUsage} ${result.unitLabel})`
      );
    } else if (line.meterMode === 'absorber') {
      lines.push(`Metered/Absorbed Usage: ${line.baseUsage} ${result.unitLabel}`);
    }

    if (line.remainderUsage > 0) {
      lines.push(`Shared Hallway/Common: +${line.remainderUsage} ${result.unitLabel}`);
      lines.push(`Total Usage: ${line.totalUsage} ${result.unitLabel}`);
    }

    lines.push(`Rate: ${formatRate(line.effectiveRate)} / ${result.unitLabel}`);
    if ((line.minimumCreditAmount ?? 0) > 0) {
      lines.push(`Less Minimum Credit: -${formatPeso(line.minimumCreditAmount ?? 0)}`);
    }
    if ((line.minimumShareAmount ?? 0) > 0) {
      lines.push(`Water Minimum Share: +${formatPeso(line.minimumShareAmount ?? 0)}`);
    }
    lines.push(`Amount Due: ${formatPeso(line.amountRounded)}`);
  }

  return lines.join('\n');
}

export function formatCombinedTenantStatement(params: {
  buildingName: string;
  billingMonth: string;
  unitName: string;
  tenantName: string | null;
  monthlyRent?: number;
  electric?: { result: BillingCalculationResult; line: UnitBillLine } | null;
  water?: { result: BillingCalculationResult; line: UnitBillLine } | null;
}): string {
  const tenantDisplay = params.tenantName?.trim() || params.unitName;
  const monthLabel = formatMonthLabel(params.billingMonth);
  const lines: string[] = [
    `${params.buildingName} — Monthly Statement (${monthLabel})`,
    `Tenant: ${tenantDisplay} (${params.unitName})`,
    '--------------------------------',
  ];

  let total = 0;
  if (params.monthlyRent && params.monthlyRent > 0) {
    lines.push(`Rent: ${formatPeso(params.monthlyRent)}`);
    total += params.monthlyRent;
  }

  if (params.electric) {
    const { result, line } = params.electric;
    lines.push(
      `Electric (${line.totalUsage} ${result.unitLabel} @ ${formatRate(result.effectiveRate)}): ${formatPeso(line.amountRounded)}`
    );
    total += line.amountRounded;
  }

  if (params.water) {
    const { result, line } = params.water;
    lines.push(
      `Water (${line.totalUsage} ${result.unitLabel} @ ${formatRate(result.effectiveRate)}): ${formatPeso(line.amountRounded)}`
    );
    total += line.amountRounded;
  }

  lines.push('--------------------------------');
  lines.push(`TOTAL DUE: ${formatPeso(total)}`);
  return lines.join('\n');
}
