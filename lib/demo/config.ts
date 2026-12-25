import "server-only";

// Only the exact value "1" enables each switch; anything else keeps demo
// surfaces and provisioning off.
export function isDemoEnabled(): boolean {
  return process.env.DEMO_ENABLED === "1";
}

export function isDemoUploadsEnabled(): boolean {
  return process.env.DEMO_UPLOADS_ENABLED === "1";
}
