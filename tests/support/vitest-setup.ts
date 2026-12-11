import { loadTestEnv } from "./env";

// Runs before every test module in every project. Environment must exist
// before feature modules read it at import time.
loadTestEnv();
