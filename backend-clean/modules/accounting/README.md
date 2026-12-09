# Independent accounting module

The accounting API is mounted at `/api/accounting` and stores its records in its own MongoDB database connection. It does not import or query store models, orders, products, or customers.

Configure these backend environment variables before enabling accounting:

- `ACCOUNTING_MONGO_URI`: URI for a database whose name differs from `MONGO_URI`.
- `ACCOUNTING_JWT_SECRET`: unique secret; it must differ from `JWT_SECRET`.
- `ACCOUNTING_USER_1_USERNAME`, `ACCOUNTING_USER_1_PASSWORD`, `ACCOUNTING_USER_1_NAME` (repeat through user 3): three distinct login identities with passwords of at least 12 characters.

The configured credentials are hashed and stored in `accounting_users`; each user has the same `accounting_admin` role. Credential changes take effect after the backend restarts. Configure these values in the backend deployment environment, not the frontend or a committed environment file.

The separate frontend module uses `sessionStorage` and sends only its accounting token to `/api/accounting/*`. The login endpoint is the sole unauthenticated endpoint; all other accounting routes use the accounting-specific middleware.
