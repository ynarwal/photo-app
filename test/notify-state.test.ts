import { describe, expect, it } from "vitest";
import { NOTIFY_VIEWS, notifyState, notifyView, parseStatus, type Device } from "../src/features/notifications/client/_notify-state";

const ANDROID: Device = { userAgent: "Mozilla/5.0 (Linux; Android 16) Chrome/140", touchPoints: 5, isStandalone: false, canPush: true, permission: "default" };
const IPHONE: Device = { ...ANDROID, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)", canPush: false };
const MAC: Device = { ...ANDROID, userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", touchPoints: 0 };

describe("what a device can do about notifications", () => {
  it("is on only while the browser still allows it", () => {
    expect(notifyState({ ...ANDROID, permission: "granted" }, true)).toBe("on");
    expect(notifyState({ ...ANDROID, permission: "granted" }, false)).toBe("off");
    expect(notifyState(ANDROID, true)).toBe("off");
    expect(notifyState({ ...ANDROID, permission: "denied" }, true)).toBe("blocked");
  });

  it("asks an iPhone or iPad to use the Home Screen first", () => {
    expect(notifyState(IPHONE, false)).toBe("needs-home-screen");
    expect(notifyState({ ...MAC, touchPoints: 5 }, false)).toBe("needs-home-screen");
    expect(notifyState({ ...IPHONE, isStandalone: true, canPush: true }, false)).toBe("off");
    expect(notifyState(MAC, false)).toBe("off");
  });

  it("reads the server's answer, and takes anything else as switched off", () => {
    expect(parseStatus({ publicKey: "key", isOn: true })).toEqual({ publicKey: "key", isOn: true });
    for (const other of [null, "x", {}, { publicKey: null, isOn: false }]) expect(parseStatus(other)).toEqual({ publicKey: null, isOn: false });
  });

  it("says when the browser can't, and offers a button only when it helps", () => {
    expect(notifyState({ ...MAC, canPush: false }, false)).toBe("unsupported");
    const withButton = Object.entries(NOTIFY_VIEWS).filter(([, view]) => view.button !== null);
    expect(withButton.map(([state]) => state)).toEqual(["on", "off"]);
  });

  it("says so once notifications are on", () => {
    expect(notifyView("on", false).note).toBe(`Notifications are on. ${NOTIFY_VIEWS.off.note}`);
  });

  it("promises a guest at most one an hour, and says the same as to a host otherwise", () => {
    expect(notifyView("off", true).note).toContain("At most one notification an hour");
    expect(notifyView("off", false)).toBe(NOTIFY_VIEWS.off);
    const guestIsOn = notifyView("on", true).note;
    expect(guestIsOn).toBe(`Notifications are on. ${notifyView("off", true).note}`);
    expect(notifyView("blocked", true)).toBe(NOTIFY_VIEWS.blocked);
  });
});
