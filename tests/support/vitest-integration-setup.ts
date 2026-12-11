import { assertLocalDatabase, loadTestEnv } from "./env";

// Integration runs SQL, including fixture cleanup. Fail closed before any
// test file is imported if the database is not the local stack.
loadTestEnv();
assertLocalDatabase();
