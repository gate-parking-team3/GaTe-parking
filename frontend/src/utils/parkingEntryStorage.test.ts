import {
  getParkingEntryTime,
  pruneParkingEntryTimes,
  removeParkingEntryTime,
  setParkingEntryTime,
} from "./parkingEntryStorage";

describe("parkingEntryStorage", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("stores, reads, and removes entryTime per reservation id", () => {
    const t1 = "2026-11-16T08:05:00.000Z";
    const t2 = "2026-11-16T09:15:00.000Z";

    setParkingEntryTime("r1", t1);
    setParkingEntryTime("r2", t2);

    expect(localStorage.getItem("gate-parking:entry:r1")).toBe(t1);
    expect(getParkingEntryTime("r1")).toBe(t1);
    expect(getParkingEntryTime("r2")).toBe(t2);

    removeParkingEntryTime("r1");
    expect(getParkingEntryTime("r1")).toBeNull();
    expect(getParkingEntryTime("r2")).toBe(t2);
  });

  it("ignores invalid stored values and refuses to store invalid dates", () => {
    localStorage.setItem("gate-parking:entry:r1", "not-a-date");
    localStorage.setItem("gate-parking:entry:r2", "   ");
    expect(getParkingEntryTime("r1")).toBeNull();
    expect(getParkingEntryTime("r2")).toBeNull();

    setParkingEntryTime("r3", "invalid");
    expect(localStorage.getItem("gate-parking:entry:r3")).toBeNull();
  });

  it("prunes entries for reservations that are no longer active without touching other keys", () => {
    localStorage.setItem("gate-parking-token", "keep-me");
    setParkingEntryTime("r-active", "2026-11-16T08:00:00.000Z");
    setParkingEntryTime("r-ended", "2026-11-16T07:00:00.000Z");

    pruneParkingEntryTimes(["r-active"]);

    expect(getParkingEntryTime("r-active")).toBe("2026-11-16T08:00:00.000Z");
    expect(getParkingEntryTime("r-ended")).toBeNull();
    expect(localStorage.getItem("gate-parking-token")).toBe("keep-me");
  });

  it("handles localStorage errors safely", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "key").mockImplementation(() => {
      throw new Error("blocked");
    });

    expect(getParkingEntryTime("r1")).toBeNull();
    expect(() =>
      setParkingEntryTime("r1", "2026-11-16T08:00:00.000Z"),
    ).not.toThrow();
    expect(() => removeParkingEntryTime("r1")).not.toThrow();
    expect(() => pruneParkingEntryTimes([])).not.toThrow();
  });
});
