# Accounting module

The accounting API is mounted at `/api/accounting` and stores its records in a dedicated MongoDB database. Accounting operations do not read or synchronize store orders, products, or customers.

## Admin access

Opening `/admin/accounts` requires an existing Chocair Fresh admin session. The page exchanges that admin token at `/api/accounting/auth/admin-session`; the backend verifies the user with the existing admin middleware, creates or reuses a separate `accounting_users` record, and returns an accounting-only JWT that expires after four hours. All accounting data endpoints require that accounting JWT.

Any user marked as an admin in Chocair Fresh can access the accounting app. The standalone accounting username/password screen and credentials have been removed.

## Backend configuration

- `ACCOUNTING_MONGO_URI`: URI for a database whose name differs from `MONGO_URI`.
- `ACCOUNTING_JWT_SECRET`: unique secret of at least 32 characters; it must differ from `JWT_SECRET`.

Configure these values in the backend deployment environment, not the frontend or a committed environment file. Render declares them as unsynchronized values so deployment owners can supply the private settings.
