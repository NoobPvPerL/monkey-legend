// Opt-in synthetic fixtures; node runner requires the isolated fixture DB credential.
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {setTimeout as pause} from 'node:timers/promises';
import pg from 'pg';
import {io} from 'socket.io-client';
import {createGame,dispatch,legalSteps,validateState} from '../../packages/game-core/src/index.ts';
import {stage4Actions} from '../../packages/game-core/src/stage4-view.ts';
import {CURRENT_RULE_VERSION,REQUIRED_ENGINE_REVISION} from '../../packages/online/src/version.ts';
import {options,databaseOptions,confirmStage} from './config.mjs';
const config=options();
const {mode,origin,access,id,local}=config;
const waitMs=local?10000:60000;
const headers={'x-stage-access':access};
const admin=new pg.Pool({...databaseOptions(process.env.STAGE_FIXTURE_DATABASE_URL,'mlstage_fixture',local),max:4});
var expect = (a, m) => ({ toBe: (b) => assert.equal(a, b, m), toEqual: (b) => assert.deepEqual(a, b, m), toContain: (b) => assert.ok(Array.isArray(a) && a.includes(b), m), toHaveLength: (b) => assert.equal(a.length, b, m) });
var samples = Number(process.env.P310_SAMPLES ?? 100);
var rooms = Number(process.env.P310_ROOMS ?? 1);
var watcher = process.env.P310_WATCH === "1";
var teleport = process.env.P310_TELEPORT === "1";
var targetMs = 500;
var trace = process.env.P310_TRACE === "1";
var firstSeed = Number(process.env.P310_SEED ?? 42);
function stats(values) {
  const sorted = values.slice().sort((a, b) => a - b);
  if (!sorted.length) return { count: 0 };
  const pct = (p) => sorted[Math.ceil(p * sorted.length) - 1];
  return {
    count: sorted.length,
    min: sorted[0],
    mean: sorted.reduce((a, b) => a + b, 0) / sorted.length,
    p50: pct(0.5),
    p95: pct(0.95),
    p99: pct(0.99),
    max: sorted.at(-1),
    over500: sorted.filter((ms) => ms > targetMs).length
  };
}
function summary(rows) {
  const good = rows.filter((r) => r.success);
  return {
    attempts: rows.length,
    success: good.length,
    failures: rows.length - good.length,
    ackMs: stats(good.map((r) => r.ackMs)),
    failedAckMs: stats(rows.filter((r) => !r.success).map((r) => r.ackMs)),
    lastOtherPlayerMs: stats(good.flatMap((r) => r.peerMs ? [Math.max(...r.peerMs)] : [])),
    spectatorMs: stats(good.flatMap((r) => r.watchMs === void 0 ? [] : [r.watchMs]))
  };
}
function next(s) {
  const actor = s.choice?.actor ?? s.active, player = s.players[actor], c = s.choice;
  const candidates = [];
  if (c) {
    const base = { type: "choose", choice: c.id };
    if (c.kind.includes("discard") || c.kind === "xiao-overflow") candidates.push({ ...base, cards: player.hand.slice(0, c.count) });
    if (c.kind === "dadiwen-ap") candidates.push({ ...base, accept: true });
    if (c.kind === "board-guess") candidates.push({ ...base, guess: 3 });
    if (c.kind === "board-path" || c.kind === "gear-push") candidates.push({ ...base, option: Object.keys(c.options ?? {})[0] });
    if (c.cells?.length) candidates.push({ ...base, cell: c.cells[0] });
    if (c.cards?.length) candidates.push({ ...base, card: c.cards[0] });
    if (c.targets?.length) candidates.push({ ...base, target: c.targets[0] });
    candidates.push({ ...base, accept: false }, { ...base, card: null }, { ...base, accept: true }, base);
  } else if (s.phase === "moving") {
    const cells = legalSteps(s);
    if (cells.length && s.movement.path.length < 2) candidates.push({ type: "step", path: [cells[s.revision % cells.length]] });
    candidates.push({ type: "stop" });
  } else {
    const a = stage4Actions(s, actor);
    for (const card of player.hand) {
      const info = a.cards[card];
      if (!info?.playable || !info.allowed || info.blocked || info.needsQuote) continue;
      const targets = info.targeted ? info.targets.slice(0, 1) : [];
      const action = { type: "play", card, targets, northGroup: "others" };
      if (info.region) action.region = a.regions[0];
      if (info.costKind === "variable") action.x = 1;
      if (info.equipment?.required) action.replacement = info.equipment.cards[0];
      if (card.startsWith("basic-024#")) action.take = "hand";
      if (card.startsWith("basic-073#") && a.copyMounts.length) action.copy = a.copyMounts[0].card;
      if (info.elbow) action.direction = Object.keys(info.pushes[targets[0]] ?? {})[0];
      candidates.push(action);
    }
    if (!player.moved && player.ap) candidates.push({ type: "move" });
    candidates.push({ type: "end" });
  }
  for (const intent of candidates) {
    const cmd = { id: "predict-" + s.revision, revision: s.revision, actor, ...intent };
    const trial = dispatch(s, cmd, s.time + 1);
    if (trial.ok) return { intent, actor, trial: trial.state };
  }
  throw Error("No legal test input at " + s.revision + " / " + (c?.kind ?? s.phase));
}
function fixture(seed, segment) {
  let s = createGame({
    ruleVersion: "web-v0.1.20",
    mode: "ffa",
    seed,
    seats: [0, 1, 2, 3],
    first: 0,
    characters: ["character-008", teleport ? "character-037" : "character-015", "character-039", "character-021"]
  }, Date.now() - 1e3);
  if (segment === "late") {
    for (let n = 0; n < 500 && !s.result && s.round < 5; n++) s = next(s).trial;
    if (s.result || s.round < 5) throw Error("Fixture did not reach round 5: " + seed);
  }
  validateState(s);
  return s;
}
async function main() {
  expect(["clean", "patched"]).toContain(mode);
  expect(Number.isSafeInteger(firstSeed) && firstSeed > 0 && firstSeed < 1e6).toBe(true);
  if (samples >= 100) expect(firstSeed, "release gate uses the fixed roster sequence").toBe(42);
  expect(CURRENT_RULE_VERSION).toBe("web-v0.1.20");
  expect(REQUIRED_ENGINE_REVISION).toBe(31);
  expect(Number.isSafeInteger(samples) && samples > 0 && samples <= 1e3).toBe(true);
  expect(Number.isSafeInteger(rooms) && rooms > 0 && rooms <= 4).toBe(true);
  const db = admin, all = [], sockets = /* @__PURE__ */ new Set();
  const inputs = { fixture: "deterministic 42/142, early and late", baseSha: "4839c0111096322bc49814c311cd504a0e414e50", candidateSha: "be2c8b058ba1d09ab0fb3e0d7da6b3b70fac9ba5" };
  const readyMs = [], runId = Date.now(), dir = "artifacts/render-staging";
  await mkdir(dir, { recursive: true });
  const output = dir + "/socket-" + mode + "-" + runId + ".json";
  const failures = [];
  const report = () => ({
    mode,
    backend: "native PostgreSQL (isolated staging)",
    network: local ? "local loopback smoke only" : "Render HTTPS/WSS; fixture DB operations outside measured ACK",
    engineRevision: 31,
    ruleVersion: CURRENT_RULE_VERSION,
    samplesPerSegmentPerRoom: samples,
    rooms,
    watcher,
    teleport,
    trace,
    firstSeed,
    inputs,
    readyMs,
    byIntent: Object.fromEntries(Array.from(new Set(all.map((r) => r.intent))).sort().map((k) => [k, summary(all.filter((r) => r.intent === k))])),
    early: summary(all.filter((r) => r.segment === "early")),
    late: summary(all.filter((r) => r.segment === "late")),
    failures,
    acceptance: !local && mode === "patched" && samples >= 100 && all.length === 2 * samples * rooms && all.every((r) => r.success && r.ackMs <= targetMs && r.peerMs?.length === 3 && (!watcher || r.watchMs !== void 0)) && !failures.length
  });
  try {
    const dbname=await confirmStage(db,config);
    const url2=origin;
    const stageResponse = await fetch(url2 + "/stage-check", { headers, signal: AbortSignal.timeout(12e3) });
    assert.equal(stageResponse.status, 200, "test fixture auth and reachability");
    assert.deepEqual(await stageResponse.json(), { app: "monkey-legend-stage", mode, database: dbname, id });
    const bound = (await db.query("select current_database() name")).rows[0].name;
    assert.equal(bound, dbname, "fixture DB is isolated stage");
    for (let n = 0; n < 3; n++) {
      const start = performance.now(), response = await fetch(url2 + "/ready", { headers, signal: AbortSignal.timeout(12e3) });
      expect(response.status).toBe(200);
      expect((await response.json()).ok).toBe(true);
      readyMs.push(performance.now() - start);
    }
    async function play(room, segment) {
      let count = 0;
      for (let cycle = 0; count < samples && cycle < 12; cycle++) {
        const clients = [], views = [], received = /* @__PURE__ */ new Map();
        const seed = firstSeed + cycle + room * 100;
        try {
          for (let i = 0; i < (watcher ? 5 : 4); i++) {
            const client = io(url2, { transports: ["websocket"], reconnection: false, extraHeaders: headers, timeout: 12e3 });
            clients.push(client);
            sockets.add(client);
            client.on("snapshot", (snapshot) => {
              views[i] = snapshot;
              if (snapshot.game) {
                const key = i + ":" + snapshot.game.revision;
                if (!received.has(key)) received.set(key, performance.now());
              }
            });
            await new Promise((resolve,reject)=>{
              if(client.connected){resolve();return;}
              const timer=setTimeout(()=>{cleanup();reject(Error('WebSocket connect timed out'));},13000);
              const onConnect=()=>{cleanup();resolve()};
              const onError=(e)=>{cleanup();reject(Error('WebSocket connect failed: '+e.message))};
              function cleanup(){clearTimeout(timer);client.off('connect',onConnect);client.off('connect_error',onError)}
              client.once('connect',onConnect);client.once('connect_error',onError);
            });
            const reply = await client.timeout(waitMs).emitWithAck("attach", {
              name: "bench" + room + "seat" + i,
              token: randomBytes(32).toString("hex"),
              requestId: randomUUID(),
              ...i ? { op: i === 4 ? "watch" : "join", code: views[0].code } : { op: "create" }
            });
            if (!reply.ok || !reply.snapshot) throw Error("attach: " + reply.error);
            views[i]??=reply.snapshot;
          }
          if(local)process.stdout.write(JSON.stringify({room,segment,stage:"sockets-attached"})+"\n");
          const matchId = randomUUID(), roomId = views[0].roomId;
          let gameState = fixture(seed, segment);
          const seeded=await db.query("update ml_private.rooms set game=$1::jsonb,status='playing',match_id=$2,revision=revision+1 where id=$3", [JSON.stringify(gameState), matchId, roomId]);
          assert.equal(seeded.rowCount,1,"synthetic room must be seeded");
          const sync = async (rev) => {
            const deadline = performance.now() + waitMs;
            while (!clients.every((_, i) => views[i]?.matchId === matchId && views[i].game?.revision === rev)) {
              if (performance.now() > deadline) throw Error("peer sync failed at " + rev + ": " + views.map((v) => v.game?.revision));
              await pause(5);
            }
            if (!views.every((v, i) => v.seat === (i === 4 ? null : i))) throw Error("seat mismatch");
          };
          await sync(gameState.revision);
          while (count < samples && !gameState.result && (segment === "early" ? gameState.round < 5 : gameState.round >= 5)) {
            const { actor, intent } = next(gameState);
            const request = { op: "game", matchId, revision: gameState.revision, intent, requestId: randomUUID() };
            const row = {
              room,
              segment,
              seed,
              actor,
              revision: gameState.revision,
              round: gameState.round,
              bytes: Buffer.byteLength(JSON.stringify(gameState)),
              intent: intent.type === "choose" ? "choose:" + gameState.choice?.kind : intent.type === "play" ? "play:" + intent.card.split("#")[0] : intent.type,
              ackMs: 0,
              success: false
            };
            all.push(row);
            const start = performance.now();
            let reply;
            try {
              reply = await clients[actor].timeout(waitMs).emitWithAck("command", request);
            } catch (e) {
              row.error = String(e);
              throw e;
            } finally {
              row.ackMs = performance.now() - start;
            }
            const snap = reply.snapshot;
            if (!reply.ok || reply.duplicate || !snap || snap.roomId !== roomId || snap.seat !== actor || snap.matchId !== matchId || !snap.game || snap.game.revision <= gameState.revision || reply.matchId !== matchId || reply.appliedRevision !== snap.game.revision) {
              row.error = reply.error ?? "ACK did not advance this seat and match";
              throw Error(row.intent + ": " + row.error);
            }
            row.success = true;
            await sync(snap.game.revision);
            const delays = clients.map((_, i) => received.get(i + ":" + snap.game.revision) - start);
            if (!delays.every((ms) => Number.isFinite(ms) && ms >= 0)) throw Error("invalid snapshot correlation");
            row.peerMs = delays.slice(0, 4).filter((_, i) => i !== actor);
            if (watcher) row.watchMs = delays[4];
            gameState = (await db.query("select game from ml_private.rooms where id=$1", [roomId])).rows[0].game;
            if (gameState.revision !== snap.game.revision) throw Error("authoritative revision mismatch");
            count++;
            if (count % 10 === 0 || count === 1) process.stdout.write(JSON.stringify({ room, segment, count, ackMs: row.ackMs, round: row.round, intent: row.intent }) + "\n");
          }
        } finally {
          for (const client of clients) {
            client.disconnect();
            sockets.delete(client);
          }
        }
      }
      if (count !== samples) throw Error("incomplete sample set: " + segment + " " + count);
    }
    for (const segment of ["early", "late"]) {
      const results = await Promise.allSettled(Array.from({ length: rooms }, (_, i) => play(i, segment)));
      for (const result of results) if (result.status === "rejected") failures.push(segment + ": " + String(result.reason));
    }
  } catch (e) {
    failures.push(String(e));
  } finally {
    for (const socket of sockets) socket.disconnect();
    await db.end();
    const { byIntent, ...headline } = report();
    process.stdout.write(JSON.stringify({ ...headline, output }) + "\n");
    await writeFile(output, JSON.stringify({ ...report(), rows: all }, null, 2) + "\n");
  }
  expect(failures).toEqual([]);
  expect(all).toHaveLength(samples * rooms * 2);
  if (!local && mode === "patched" && samples >= 100) expect(report().acceptance, "Read " + output + "; all valid commands must be <=500 ms").toBe(true);
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
