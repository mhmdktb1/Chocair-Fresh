# Accounting module

The accounting API is mounted at `/api/accounting` and uses the existing MongoDB connection configured by `MONGO_URI`. Its models write only to dedicated `accounting_*` collections in that same database; accounting operations do not read or synchronize store orders, products, or customers.

## Admin access

Opening `/admin/accounts` requires an existing Chocair Fresh admin session. The page exchanges that admin token at `/api/accounting/auth/admin-session`; the backend verifies the user with the existing admin middleware, creates or reuses a separate `accounting_users` record, and returns an accounting-only JWT that expires after four hours. All accounting data endpoints require that accounting JWT.

Any user marked as an admin in Chocair Fresh can access the accounting app. The standalone accounting username/password screen and credentials have been removed.

## Database and backend configuration

- `MONGO_URI`: the existing store database URI; accounting uses this connection and does not create another database connection.
- `ACCOUNTING_JWT_SECRET`: unique secret of at least 32 characters; it must differ from `JWT_SECRET`.

Render generates `ACCOUNTING_JWT_SECRET` from the Blueprint configuration. Other deployments must provide a unique secret of at least 32 characters in the backend environment, not the frontend or a committed environment file. No `ACCOUNTING_MONGO_URI` or additional database hosting is required.
