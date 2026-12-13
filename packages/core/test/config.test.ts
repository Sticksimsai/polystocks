import { describe, expect, it } from "vitest";
import { dripConfig, loadEnv, riskConfig } from "../src/config.js";

describe("env", () => {
  it("applies safe defaults", () => {
    const env = loadEnv({ DATABASE_URL: "postgres://u:p@localhost:5432/db" });
    expect(env.TRADING_MODE).toBe("paper");
    expect(env.KILL_SWITCH).toBe(false);
    expect(env.AI_TREASURY_BPS).toBe(8000);
    expect(riskConfig(env).enabledVenues).toEqual(["hyperliquid"]);
    expect(dripConfig(env).minIntervalSec).toBe(20);
  });

  it("refuses to boot without a database", () => {
    expect(() => loadEnv({})).toThrow(/DATABASE_URL/);
  });

  it("drops unknown venues", () => {
    const env = loadEnv({ DATABASE_URL: "postgres://localhost/db", ENABLED_VENUES: "hyperliquid,binance" });
    expect(riskConfig(env).enabledVenues).toEqual(["hyperliquid"]);
  });
});
