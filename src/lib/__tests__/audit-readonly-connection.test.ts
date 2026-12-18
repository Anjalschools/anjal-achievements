import { describe, expect, it } from "vitest";
import { findWriteActions, resolveAuditConnection } from "../audit-readonly-connection";

const REMOTE = "mongodb+srv://u:p@cluster.example.net/";

describe("resolveAuditConnection", () => {
  it("refuses the app MONGODB_URI when it is remote", () => {
    expect(() => resolveAuditConnection({ MONGODB_URI: REMOTE })).toThrow(/Refusing/);
  });
  it("allows a local app URI", () => {
    const c = resolveAuditConnection({ MONGODB_URI: "mongodb://127.0.0.1:27017" });
    expect(c.remote).toBe(false);
    expect(c.dbName).toBe("anjal_achievements");
  });
  it("requires read-only confirmation for a remote audit URI", () => {
    expect(() => resolveAuditConnection({ AUDIT_MONGODB_URI: REMOTE, AUDIT_DB_NAME: "x" })).toThrow(/CONFIRM_READONLY/);
  });
  it("requires an explicit db name for a remote audit URI", () => {
    expect(() => resolveAuditConnection({ AUDIT_MONGODB_URI: REMOTE, AUDIT_CONFIRM_READONLY: "yes" })).toThrow(/AUDIT_DB_NAME/);
  });
  it("accepts a confirmed remote audit URI and prefers it over MONGODB_URI", () => {
    const c = resolveAuditConnection({ AUDIT_MONGODB_URI: REMOTE, AUDIT_DB_NAME: "db", AUDIT_CONFIRM_READONLY: "yes", MONGODB_URI: "mongodb://127.0.0.1" });
    expect(c).toEqual({ uri: REMOTE, dbName: "db", remote: true });
  });
  it("fails when nothing is configured", () => {
    expect(() => resolveAuditConnection({})).toThrow();
  });
  it("never leaks the URI in error messages", () => {
    try { resolveAuditConnection({ MONGODB_URI: REMOTE }); } catch (e) { expect(String(e)).not.toContain("cluster.example.net"); }
  });
});

describe("findWriteActions", () => {
  it("passes read-only privileges", () => {
    expect(findWriteActions([{ actions: ["find", "listCollections"] }])).toEqual([]);
  });
  it("reports write actions", () => {
    expect(findWriteActions([{ actions: ["find", "insert"] }, { actions: ["update", "find"] }])).toEqual(["insert", "update"]);
  });
});
