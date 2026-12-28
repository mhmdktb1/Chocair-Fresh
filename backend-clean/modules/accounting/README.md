# Accounting module

A small double-entry-style engine for the shop's real daily workflow. It is mounted at `/api/accounting`, protected by the existing `protect` + `admin` middleware (any store admin; no separate login, token or secret), and stores everything in `accounting_*` collections of the existing database (`MONGO_URI`). It never reads or writes e-commerce collections.

## Core idea: one operation, all effects

The user records **one operation** (purchase, supplier payment, customer debt, ...). Each operation declares its **effects** on a fixed set of ledgers, and every balance is a sum over the effects of *active* operations. There are no stored counters, so balances can never drift.

| Operation | Effects |
| --- | --- |
| `purchase` (total, paid now, source) | purchases +total, supplier debt +total, supplier debt -paid, paid from treasury (-) or register (register payout) |
| `supplier_payment` | supplier debt -amount, treasury -amount or register payout. Not a purchase |
| `customer_debt` | customer debt +amount, credit sales +amount (counted as sales at closing) |
| `customer_payment` | customer debt -amount, treasury +amount. Not a sale |
| `expense` / `employee_payment` / `owner_withdrawal` | expense / salary paid / owner withdrawn, paid from treasury or register |
| `landlord_take` (loan or rent advance) | landlord balance +amount (component `loan` or `rent`), paid from treasury or register |
| `landlord_settle` (applyTo, destination) | landlord component -amount; cash goes to the treasury, to the register (`register_in`, not sales) or nowhere (external) |
| `landlord_offset` | nets a loan / electricity / opening balance against rent owed, no cash |
| `landlord_rent` (automatic) | one per month on the 1st: expense +rent, landlord balance -rent. Key `rent:YYYY-MM` keeps it unique |
| `electricity_bill` (month, total, source) | full cash out; shop share (default 60%) is an expense, landlord share is a receivable (`electricity`) |
| `daily_closing` | treasury +(counted - register float), sales = collection + register payouts + new customer debts - register receipts |
| `register_float` | the fixed cash that stays in the register (optionally moved from/to the treasury) |
| `treasury_other`, `opening_balance` | explicit treasury movements / opening debts |
| `stocktake` | capital snapshot; an optional counted treasury posts a visible reconciliation adjustment |

## Business rules (confirmed with the owner)

- Two currencies, **USD and LBP**, tracked separately everywhere. There is no exchange rate; one operation uses one currency. Money is stored as integers (USD cents, whole LBP).
- Every payment is marked as paid **from the daily register** or **from the treasury**.
- **Daily sales** = (counted cash - fixed register float) + all cash paid from the register that day + new customer debts that day. The collection (counted - float) goes to the treasury.
- Cash paid from the register is added back into daily sales (it came from the day's takings); cash paid from the treasury is not.
- Collecting a customer debt (straight into the treasury) is never sales. Paying a supplier debt is never a purchase.
- Owners are tracked individually; salary balances accrue in full each month from the employee's start month.
- The treasury may go negative but this raises a visible warning instead of blocking work.

## Consistency and corrections

- Customer and supplier balances can never become negative after any create, edit or cancel; landlord loan and electricity components cannot either (rent and the net balance may be negative).
- A closed day is frozen: register payouts, register receipts and customer debts for that date are rejected until the closing is cancelled.
- Editing replaces the operation in place and keeps the previous version in `revisions`. Cancelling marks it `voided` (kept in history, excluded from balances).
- Writes are serialized and idempotent (`clientId`), so double taps never double-count.
- Admins can reset accounting via `POST /reset` with the explicit confirmation phrase shown in the UI. It permanently deletes all accounting operations and added parties, restores the default owners and landlord, retains the audit log and rent/electricity settings, and resumes rent accrual the following month. Store orders and user accounts are untouched. A failed reset may be partial and must be inspected before retrying.

## Landlord account (signed, two-way)

- One balance per currency: **positive = the landlord owes us, negative = we owe him**. It is split into components stored in `effects.category`: `rent`, `loan`, `electricity`, `opening`.
- Rent is configured in `PUT /landlord/settings` (`accounting_settings`, key `landlord`: monthly amounts by start month and the electricity share). Accruals are created lazily and idempotently; a cancelled month is never recreated. Changing the amount affects only months not yet accrued; accrued months are corrected by editing that operation.
- A loan never reduces rent automatically. Repayments must name the component they settle and cannot exceed it; a net-off (`landlord_offset`) is the only way to cancel a loan against rent.
- Cash received from the landlord is never sales: into the register it is subtracted at closing, into the treasury it never was sales.
- Known limitation: cash handed to the landlord from the register still counts as sales at closing (agreed rule); later repayments do not reverse that.

## Reports and profit

- `GET /analytics?from&to&group&compare` aggregates the same effects (never separate counters) per currency: sales, purchases, expenses, cash, landlord, employees, plus a daily/weekly/monthly series and the previous equal-length period. `GET /operations` supports drill-down filters (`type`, `ledger`, `category`, `source`, `partyId`, `q`, `sort`).
- **Estimated profit** = closed-day sales - purchases (a proxy for cost of goods) - operating costs (expenses incl. rent and the electricity share, plus accrued salaries). It is always labelled an estimate.
- **Inventory-adjusted profit** is shown only when stocktakes exist exactly at `from - 1` and `to`: COGS = opening inventory + purchases - closing inventory.
- `GET /summaries/:section?from&to` supplies the Arabic daily summaries (`customers`, `purchases`, `sales`, `treasury`, `landlord`). Activity totals use the selected period; outstanding debts and closing balances include prior activity through `to`. Electricity is attributed to the bill month, as in the landlord ledger. The landlord's separately labelled current balance is not restricted to the period.
- Owner withdrawals and landlord loans are never expenses. Credit sales count only for closed days.

## Layout

`models/` (parties, operations, settings, audit log) - `services/operationBuilders.js` and `landlordService.js` (the effects of each operation) - `services/operationService.js` (create / correct / void guards) - `services/balanceService.js`, `reportService.js` and `analyticsService.js` (derived balances and reports) - `controllers/`, `routes/`, `middleware/`, `utils/`, `tests/`.

## Configuration

No accounting-specific environment variables are required.
