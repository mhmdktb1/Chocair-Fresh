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
| `expense` / `employee_payment` / `owner_withdrawal` / `landlord_take` | expense / salary paid / owner withdrawn / landlord owes us, paid from treasury or register |
| `landlord_settle` | landlord debt -amount, treasury +amount |
| `daily_closing` | treasury +(counted - register float), sales = collection + register payouts + new customer debts |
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

- Customer, supplier and landlord balances can never become negative after any create, edit or cancel.
- A closed day is frozen: register payouts and customer debts for that date are rejected until the closing is cancelled.
- Editing replaces the operation in place and keeps the previous version in `revisions`. Cancelling marks it `voided` (kept in history, excluded from balances).
- Writes are serialized and idempotent (`clientId`), so double taps never double-count.

## Layout

`models/` (parties, operations, settings, audit log) - `services/operationBuilders.js` (the effects of each operation) - `services/operationService.js` (create / correct / void guards) - `services/balanceService.js` and `reportService.js` (derived balances and reports) - `controllers/`, `routes/`, `middleware/`, `utils/`, `tests/`.

## Configuration

No accounting-specific environment variables are required.
