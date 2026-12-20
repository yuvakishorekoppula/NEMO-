import { computeFinancialSummary, formatMoney } from '../types';
import type { WorkspaceSnapshot } from '../services/storage';

const EXPORT_DATE = () => new Date().toISOString().slice(0, 10);

/**
 * Escapes a value for CSV and mitigates spreadsheet formula injection (=, +, -, @, tab, CR).
 */
export function escapeCsvCell(raw: string | number | boolean | null | undefined): string {
  const str = String(raw ?? '');
  const trimmed = str;
  const isFormulaRisk =
    typeof raw === 'string' &&
    trimmed.length > 0 &&
    /^[=+\-@\t\r]/.test(trimmed);
  const safe = isFormulaRisk ? `'${trimmed}` : trimmed;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function escapeHtml(raw: string | number | null | undefined): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sourceLabel(source: string): string {
  switch (source) {
    case 'manual':
      return 'Manual';
    case 'statement':
      return 'Bank Statement';
    case 'voice':
      return 'Voice';
    case 'ai_chat':
      return 'Nemo Chat';
    case 'skipped_win':
      return 'Skipped Purchase Win';
    default:
      return source || 'Manual';
  }
}

export function buildFinanceCsv(workspace: WorkspaceSnapshot): string {
  const { profile, incomes, expenses, budgets, goals } = workspace;
  const summary = computeFinancialSummary(profile, incomes, expenses, budgets, goals);
  const exportDate = EXPORT_DATE();
  const rows: Array<Array<string | number>> = [];

  rows.push(['NEMO Financial Export']);
  rows.push(['Account Holder', profile.displayName]);
  rows.push(['Export Date', exportDate]);
  rows.push(['Currency', profile.currency]);
  rows.push(['Primary Goal', profile.primaryGoal || 'Not set']);
  rows.push([]);

  rows.push(['MONTHLY SUMMARY']);
  rows.push(['Metric', 'Amount', 'Formatted', 'Notes']);
  rows.push([
    'Effective Monthly Income',
    summary.effectiveMonthlyIncome.toFixed(2),
    formatMoney(summary.effectiveMonthlyIncome, profile.currency),
    summary.incomeProvenance === 'actual' ? 'Recorded actual' : 'Estimated baseline',
  ]);
  rows.push([
    'Recorded Actual Income',
    summary.totalActualIncome.toFixed(2),
    formatMoney(summary.totalActualIncome, profile.currency),
    `${incomes.length} income entr${incomes.length === 1 ? 'y' : 'ies'}`,
  ]);
  rows.push([
    'Total Monthly Expenses',
    summary.totalMonthlyExpenses.toFixed(2),
    formatMoney(summary.totalMonthlyExpenses, profile.currency),
    summary.expenseProvenance === 'actual' ? 'Includes recorded actuals' : 'Estimates only',
  ]);
  rows.push([
    'Overall Monthly Budget',
    profile.overallMonthlyBudget.toFixed(2),
    formatMoney(profile.overallMonthlyBudget, profile.currency),
    '',
  ]);
  rows.push([
    'Monthly Savings Target',
    summary.savingsTarget.toFixed(2),
    formatMoney(summary.savingsTarget, profile.currency),
    '',
  ]);
  rows.push([
    'Available Balance',
    summary.availableBalance.toFixed(2),
    formatMoney(summary.availableBalance, profile.currency),
    `${formatMoney(summary.safeToSpendDaily, profile.currency)}/day safe to spend`,
  ]);
  rows.push([]);

  rows.push(['TRANSACTIONS']);
  rows.push([
    'Date',
    'Type',
    'Category / Source',
    'Description',
    'Amount',
    'Currency',
    'Recorded Via',
    'Entry Type',
    'Recurring',
  ]);

  const txRows = [
    ...incomes.map((inc) => ({
      date: inc.date,
      row: [
        inc.date,
        'Income',
        inc.source,
        inc.description || inc.source,
        inc.amount.toFixed(2),
        profile.currency,
        inc.frequency,
        inc.provenance === 'estimate' ? 'Estimate' : 'Actual',
        inc.frequency === 'One-time' ? 'No' : 'Yes',
      ],
    })),
    ...expenses.map((exp) => ({
      date: exp.date,
      row: [
        exp.date,
        exp.source === 'skipped_win' ? 'Savings Win' : 'Expense',
        exp.category,
        exp.description,
        exp.source === 'skipped_win' ? exp.amount.toFixed(2) : (-Math.abs(exp.amount)).toFixed(2),
        profile.currency,
        sourceLabel(exp.source),
        exp.provenance === 'estimate' ? 'Estimate' : 'Actual',
        exp.isRecurring ? 'Yes' : 'No',
      ],
    })),
  ].sort((a, b) => b.date.localeCompare(a.date));

  if (txRows.length === 0) {
    rows.push(['No transactions recorded yet.']);
  } else {
    for (const item of txRows) rows.push(item.row);
  }
  rows.push([]);

  rows.push(['CATEGORY BUDGETS']);
  rows.push(['Category', 'Monthly Limit', 'Spent This Month', 'Remaining', 'Status']);
  if (summary.budgetComparisons.length === 0) {
    rows.push(['No category budgets configured.']);
  } else {
    for (const b of summary.budgetComparisons) {
      const status =
        b.monthlyLimit <= 0
          ? 'No Limit'
          : b.spent > b.monthlyLimit
            ? 'Over Budget'
            : b.ratio >= 0.85
              ? 'Near Limit'
              : 'On Track';
      rows.push([
        b.category,
        b.monthlyLimit.toFixed(2),
        b.spent.toFixed(2),
        b.remaining.toFixed(2),
        status,
      ]);
    }
  }
  rows.push([]);

  rows.push(['SAVINGS GOALS']);
  rows.push(['Goal', 'Target Amount', 'Saved Amount', 'Progress (%)', 'Target Date']);
  if (goals.length === 0) {
    rows.push(['No savings goals yet.']);
  } else {
    for (const g of goals) {
      const pct = g.targetAmount > 0 ? Math.min(100, Math.round((g.savedAmount / g.targetAmount) * 100)) : 0;
      rows.push([
        g.title,
        g.targetAmount.toFixed(2),
        g.savedAmount.toFixed(2),
        `${pct}%`,
        g.targetDate || 'No target date',
      ]);
    }
  }

  // Prepend UTF-8 BOM so Microsoft Excel renders currency symbols (₹, €, £) properly
  return '\uFEFF' + rows.map((r) => r.map(escapeCsvCell).join(',')).join('\r\n');
}

export function buildFinanceReportHtml(workspace: WorkspaceSnapshot): string {
  const { profile, incomes, expenses, budgets, goals } = workspace;
  const summary = computeFinancialSummary(profile, incomes, expenses, budgets, goals);
  const exportDate = EXPORT_DATE();
  const fmt = (n: number) => escapeHtml(formatMoney(n, profile.currency));

  const txItems = [
    ...incomes.map((inc) => ({
      date: inc.date,
      type: 'Income',
      category: inc.source,
      description: inc.description || inc.source,
      amountText: `+${formatMoney(inc.amount, profile.currency)}`,
      amountClass: 'pos',
      meta: `${inc.frequency} · ${inc.provenance === 'estimate' ? 'Estimate' : 'Actual'}`,
    })),
    ...expenses.map((exp) => ({
      date: exp.date,
      type: exp.source === 'skipped_win' ? 'Savings Win' : 'Expense',
      category: exp.category,
      description: exp.description,
      amountText:
        exp.source === 'skipped_win'
          ? `+${formatMoney(exp.amount, profile.currency)}`
          : `-${formatMoney(exp.amount, profile.currency)}`,
      amountClass: exp.source === 'skipped_win' ? 'pos' : 'neg',
      meta: `${sourceLabel(exp.source)}${exp.isRecurring ? ' · Recurring' : ''} · ${exp.provenance === 'estimate' ? 'Estimate' : 'Actual'}`,
    })),
  ].sort((a, b) => b.date.localeCompare(a.date));

  const txRowsHtml =
    txItems.length === 0
      ? `<tr><td colspan="5" class="empty">No transactions recorded yet.</td></tr>`
      : txItems
          .map(
            (t) => `
          <tr>
            <td class="mono">${escapeHtml(t.date)}</td>
            <td>${escapeHtml(t.type)}</td>
            <td>${escapeHtml(t.category)}</td>
            <td>
              <div class="desc">${escapeHtml(t.description)}</div>
              <div class="meta">${escapeHtml(t.meta)}</div>
            </td>
            <td class="num ${t.amountClass}">${escapeHtml(t.amountText)}</td>
          </tr>`
          )
          .join('');

  const budgetRowsHtml =
    summary.budgetComparisons.length === 0
      ? `<tr><td colspan="4" class="empty">No category budgets configured.</td></tr>`
      : summary.budgetComparisons
          .map((b) => {
            const pct = b.monthlyLimit > 0 ? Math.min(100, Math.round(b.ratio * 100)) : 0;
            const status = b.monthlyLimit > 0 && b.spent > b.monthlyLimit ? 'Over budget' : `${pct}% used`;
            return `
          <tr>
            <td>${escapeHtml(b.category)}</td>
            <td class="num">${fmt(b.monthlyLimit)}</td>
            <td class="num">${fmt(b.spent)}</td>
            <td class="num ${b.remaining < 0 ? 'neg' : ''}">${fmt(b.remaining)} <span class="meta">(${escapeHtml(status)})</span></td>
          </tr>`;
          })
          .join('');

  const goalRowsHtml =
    goals.length === 0
      ? `<tr><td colspan="4" class="empty">No savings goals yet.</td></tr>`
      : goals
          .map((g) => {
            const pct = g.targetAmount > 0 ? Math.min(100, Math.round((g.savedAmount / g.targetAmount) * 100)) : 0;
            return `
          <tr>
            <td>${escapeHtml(g.title)}</td>
            <td class="num">${fmt(g.savedAmount)}</td>
            <td class="num">${fmt(g.targetAmount)}</td>
            <td class="num">${pct}%${g.targetDate ? ` <span class="meta">· ${escapeHtml(g.targetDate)}</span>` : ''}</td>
          </tr>`;
          })
          .join('');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>NEMO Financial Report — ${escapeHtml(exportDate)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #FAF8F5; color: #0F172A; margin: 0; padding: 32px 20px; }
    .wrap { max-width: 860px; margin: 0 auto; background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 16px; padding: 32px; }
    header { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; border-bottom: 1px solid #E2E8F0; padding-bottom: 18px; margin-bottom: 24px; }
    .brand { font-size: 22px; font-weight: 800; color: #0D7A6F; letter-spacing: -0.02em; }
    .sub { color: #64748B; font-size: 13px; margin-top: 4px; }
    .print-btn { background: #0D7A6F; color: #FFFFFF; border: 0; border-radius: 10px; padding: 10px 16px; font-size: 13px; font-weight: 600; cursor: pointer; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(175px, 1fr)); gap: 12px; margin-bottom: 28px; }
    .kpi { background: #FAF8F5; border: 1px solid #ECEAE4; border-radius: 12px; padding: 14px 16px; }
    .kpi-label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: #64748B; font-weight: 600; }
    .kpi-val { font-size: 20px; font-weight: 700; margin-top: 4px; color: #0F172A; }
    .kpi-note { font-size: 12px; color: #64748B; margin-top: 2px; }
    h2 { font-size: 15px; font-weight: 700; color: #0D7A6F; margin: 24px 0 10px; text-transform: uppercase; letter-spacing: 0.04em; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th { text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: #64748B; border-bottom: 2px solid #E2E8F0; padding: 8px 6px; }
    td { border-bottom: 1px solid #F1F5F9; padding: 10px 6px; vertical-align: top; }
    .num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .mono { font-variant-numeric: tabular-nums; white-space: nowrap; color: #475569; }
    .pos { color: #0D7A6F; font-weight: 600; }
    .neg { color: #BE123C; font-weight: 600; }
    .desc { font-weight: 500; color: #0F172A; }
    .meta { font-size: 11px; color: #64748B; margin-top: 2px; }
    .empty { color: #64748B; text-align: center; padding: 18px; }
    footer { margin-top: 28px; padding-top: 14px; border-top: 1px solid #E2E8F0; font-size: 12px; color: #64748B; display: flex; justify-content: space-between; }
    @media print {
      body { background: #FFFFFF; padding: 0; }
      .wrap { border: 0; border-radius: 0; padding: 0; }
      .print-btn { display: none; }
    }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div>
        <div class="brand">NEMO Financial Report</div>
        <div class="sub">${escapeHtml(profile.displayName)} · Exported ${escapeHtml(exportDate)} · Currency: ${escapeHtml(profile.currency)}</div>
        ${profile.primaryGoal ? `<div class="sub">Goal: ${escapeHtml(profile.primaryGoal)}</div>` : ''}
      </div>
      <button class="print-btn" onclick="window.print()">Print / Save as PDF</button>
    </header>

    <section class="grid">
      <div class="kpi">
        <div class="kpi-label">Monthly Income</div>
        <div class="kpi-val">${fmt(summary.effectiveMonthlyIncome)}</div>
        <div class="kpi-note">${escapeHtml(summary.incomeProvenance === 'actual' ? 'Recorded actual' : 'Estimated baseline')}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Monthly Expenses</div>
        <div class="kpi-val">${fmt(summary.totalMonthlyExpenses)}</div>
        <div class="kpi-note">${escapeHtml(summary.expenseProvenance === 'actual' ? 'Recorded + recurring' : 'Estimated')}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Available Balance</div>
        <div class="kpi-val">${fmt(summary.availableBalance)}</div>
        <div class="kpi-note">${fmt(summary.safeToSpendDaily)}/day safe to spend</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Overall Budget</div>
        <div class="kpi-val">${fmt(profile.overallMonthlyBudget)}</div>
        <div class="kpi-note">Savings target: ${fmt(summary.savingsTarget)}</div>
      </div>
    </section>

    <h2>Transactions (${txItems.length})</h2>
    <table>
      <thead>
        <tr>
          <th>Date</th>
          <th>Type</th>
          <th>Category</th>
          <th>Description</th>
          <th class="num">Amount</th>
        </tr>
      </thead>
      <tbody>${txRowsHtml}</tbody>
    </table>

    <h2>Category Budgets</h2>
    <table>
      <thead>
        <tr>
          <th>Category</th>
          <th class="num">Limit</th>
          <th class="num">Spent</th>
          <th class="num">Remaining</th>
        </tr>
      </thead>
      <tbody>${budgetRowsHtml}</tbody>
    </table>

    <h2>Savings Goals</h2>
    <table>
      <thead>
        <tr>
          <th>Goal</th>
          <th class="num">Saved</th>
          <th class="num">Target</th>
          <th class="num">Progress</th>
        </tr>
      </thead>
      <tbody>${goalRowsHtml}</tbody>
    </table>

    <footer>
      <span>Generated by NEMO Money Companion</span>
      <span>${escapeHtml(exportDate)}</span>
    </footer>
  </div>
</body>
</html>`;
}

function triggerBlobDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadFinanceCsv(workspace: WorkspaceSnapshot): void {
  const csv = buildFinanceCsv(workspace);
  triggerBlobDownload(csv, `nemo-finance-export-${EXPORT_DATE()}.csv`, 'text/csv;charset=utf-8;');
}

export function downloadFinanceReport(workspace: WorkspaceSnapshot): void {
  const html = buildFinanceReportHtml(workspace);
  triggerBlobDownload(html, `nemo-finance-report-${EXPORT_DATE()}.html`, 'text/html;charset=utf-8;');
}

export function downloadFinanceJsonBackup(workspace: WorkspaceSnapshot): void {
  const payload = {
    format: 'nemo-backup-v1',
    exportedAt: new Date().toISOString(),
    ...workspace,
  };
  triggerBlobDownload(
    JSON.stringify(payload, null, 2),
    `nemo-finance-backup-${EXPORT_DATE()}.json`,
    'application/json;charset=utf-8;'
  );
}
