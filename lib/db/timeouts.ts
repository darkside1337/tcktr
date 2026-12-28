// Applied both at client startup and transaction-locally: Hyperdrive and
// Supavisor pool connections and do not reliably forward startup parameters.
export const DATABASE_CONNECTION_TIMEOUT_MS = 10_000;
export const DATABASE_STATEMENT_TIMEOUT_MS = 10_000;
export const DATABASE_IDLE_IN_TRANSACTION_TIMEOUT_MS = 10_000;
