import { describe, expect, it, vi } from "vitest";
import { getRangeCutoff } from "@/components/HistoryDashboard";

describe("getRangeCutoff", () => {
  it("returns 0 for the all range", () => {
    expect(getRangeCutoff("all")).toBe(0);
  });

  it("returns local midnight for today", () => {
    const cutoff = getRangeCutoff("today");
    const date = new Date(cutoff);
    expect(date.getHours()).toBe(0);
    expect(date.getMinutes()).toBe(0);
    expect(date.getSeconds()).toBe(0);
  });

  it("looks back 7 and 30 days", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-22T12:00:00Z"));
    expect(getRangeCutoff("7d")).toBe(Date.now() - 7 * 24 * 60 * 60 * 1000);
    expect(getRangeCutoff("30d")).toBe(Date.now() - 30 * 24 * 60 * 60 * 1000);
    vi.useRealTimers();
  });
});
