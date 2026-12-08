import { expect, test } from "vitest";
import extension from "../src/index.ts";

test("exports an extension factory", () => {
  expect(typeof extension).toBe("function");
});
