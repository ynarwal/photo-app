import { describe, expect, it } from "vitest";
import { CROWD_DOTS } from "../src/app-icon";
import { PEOPLE, angleTowards, angleTowardsCard, finishesSentence, hasArrived, listenerCount, personSize, seats, walk, type Person, type Stage } from "../src/features/feedback/client/_crowd";

const LAPTOP: Stage = { width: 1400, height: 700, card: { left: 420, top: 132, width: 560, height: 440 } };
const PHONE: Stage = { width: 390, height: 700, card: { left: 16, top: 132, width: 358, height: 440 } };
const SMALL_PHONE: Stage = { width: 280, height: 700, card: { left: 16, top: 132, width: 248, height: 440 } };

function isOnCard({ x, y }: { x: number; y: number }, { card }: Stage): boolean {
  return x > card.left && x < card.left + card.width && y > card.top && y < card.top + card.height;
}

describe("the feedback page's crowd", () => {
  it("has one person for each person in the app icon", () => {
    expect(CROWD_DOTS.filter((dot) => !dot.isLens)).toHaveLength(PEOPLE);
    expect(CROWD_DOTS.filter((dot) => dot.isLens)).toHaveLength(1);
  });

  it.each([["a laptop", LAPTOP], ["a phone", PHONE], ["a very narrow phone", SMALL_PHONE]])("gives everyone a place off the card on %s", (_, stage) => {
    const places = seats(stage);
    expect(places).toHaveLength(PEOPLE);
    for (const { near, away } of places) {
      expect(isOnCard(near, stage)).toBe(false);
      expect(isOnCard(away, stage)).toBe(false);
    }
  });

  it("stands beside the card only where there is room", () => {
    const beside = (stage: Stage) => seats(stage).filter(({ near }) => near.x < stage.card.left - 10).length;
    expect(beside(LAPTOP)).toBeGreaterThan(3);
    expect(beside(PHONE)).toBe(0);
  });

  it("starts with some people in view and the rest out of sight", () => {
    const inView = seats(LAPTOP).filter(({ away }) => away.x > 0 && away.x < LAPTOP.width);
    expect(inView).toHaveLength(10);
  });

  it("brings a few people over when someone starts, and everyone for a longer note", () => {
    expect(listenerCount(0, false)).toBe(0);
    expect(listenerCount(0, true)).toBe(3);
    expect(listenerCount(1, true)).toBe(4);
    expect(listenerCount(40, false)).toBe(13);
    expect(listenerCount(2000, true)).toBe(PEOPLE);
  });

  it("has a few children in it", () => {
    const sizes = Array.from({ length: PEOPLE }, (_, i) => personSize(i));
    expect(sizes.filter((size) => size < 0.9)).toHaveLength(4);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(1.1);
  });

  it("faces the card from every side", () => {
    expect(angleTowards({ x: 0, y: 0 }, { x: 0, y: -10 })).toBeCloseTo(0);
    expect(angleTowards({ x: 0, y: 0 }, { x: 10, y: 0 })).toBeCloseTo(Math.PI / 2);
    expect(Math.abs(angleTowardsCard({ x: 700, y: 60 }, LAPTOP))).toBeCloseTo(Math.PI);
    expect(angleTowardsCard({ x: 380, y: 300 }, LAPTOP)).toBeCloseTo(Math.PI / 2);
    expect(angleTowardsCard({ x: 1020, y: 300 }, LAPTOP)).toBeCloseTo(-Math.PI / 2);
  });

  it("walks to its place, looking ahead on the way and at the card once there", () => {
    const goal = { x: 300, y: 0, angle: Math.PI };
    let person: Person = { x: 0, y: 0, angle: 0, stride: 0 };
    for (let i = 0; i < 40; i++) person = walk(person, goal, 16);
    expect(person.x).toBeGreaterThan(100);
    expect(person.x).toBeLessThan(200);
    expect(person.angle).toBeCloseTo(Math.PI / 2, 1);
    expect(hasArrived(person, goal)).toBe(false);
    for (let i = 0; i < 300; i++) person = walk(person, goal, 16);
    expect(hasArrived(person, goal)).toBe(true);
  });

  it("turns the short way round, and never jumps after a paused tab", () => {
    const turned = walk({ x: 0, y: 0, angle: 3, stride: 0 }, { x: 0, y: 0, angle: -3 }, 16);
    expect(turned.angle).toBeGreaterThan(3);
    const back = walk({ x: 0, y: 0, angle: -3, stride: 0 }, { x: 0, y: 0, angle: 3 }, 16);
    expect(back.angle).toBeLessThan(-3);
    expect(walk({ x: 0, y: 0, angle: 0, stride: 0 }, { x: 900, y: 0, angle: 0 }, 60_000).x).toBeLessThan(20);
  });

  it("nods once at the end of a sentence, and not when one is deleted", () => {
    expect(finishesSentence("It stopped", "It stopped.")).toBe(true);
    expect(finishesSentence("Why", "Why?")).toBe(true);
    expect(finishesSentence("Wow!", "Wow!!")).toBe(false);
    expect(finishesSentence("It stopped.x", "It stopped.")).toBe(false);
    expect(finishesSentence("It", "It s")).toBe(false);
  });
});
