# Accounting module

The accounting API is mounted at `/api/accounting`. It uses the existing MongoDB connection (`MONGO_URI`) and writes only to dedicated `accounting_*` collections in that database. It never reads or synchronizes store orders, products, or customers.

## Access

Every accounting route uses the existing `protect` and `admin` middleware, so any Chocair Fresh admin can open `/admin/accounts` with their normal admin session. There is no separate accounting login, token, or secret.

## Configuration

No accounting-specific environment variables are required.
