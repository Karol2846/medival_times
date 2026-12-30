import { expect, test } from "vitest";
import { toastDuration } from "./duration";

test("dłuższy tekst wisi dłużej, ale nie bez końca", () => {
  expect(toastDuration("Usunięto.")).toBe(4000);
  expect(toastDuration("x".repeat(100))).toBeGreaterThan(toastDuration("x".repeat(50)));
  expect(toastDuration("x".repeat(1000))).toBe(12_000);
});
