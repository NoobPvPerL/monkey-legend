# Exact upstream inputs
The staging branch is additive. The production entry point, candidate game code,
candidate gateway and all original SQL files stay unchanged. The only copied
gateway file is byte-identical to the baseline's gateway.ts. The fixture runner
is adapted from the existing deterministic native PostgreSQL multiplayer driver.

Local preflight (not a public acceptance result): root and runner lockfile installs, TypeScript/client/server build, original overlay generation check, native PostgreSQL 17.12 atomic initialization and patch/verification, ready checks, rejection of anonymous requests, and no private schema access for the runtime role. Both modes completed the two-room WebSocket smoke (4 players and 1 spectator per room), 20 authoritative ACKs per mode. This is not a Render deployment and does not replace the full public acceptance suite.
