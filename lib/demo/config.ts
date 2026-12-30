import "server-only";

// Only the exact value "1" enables each switch; anything else keeps demo
// surfaces and provisioning off.
export function isDemoEnabled(): boolean {
  return process.env.DEMO_ENABLED === "1";
}
