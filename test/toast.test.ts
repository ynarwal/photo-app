import { expect, it } from "vitest";
import { Toast } from "../src/core/toast";

it("the shared toast markup is a status popover", () => {
  const html = String(Toast());
  expect(html).toContain('id="toast"');
  expect(html).toContain('role="status"');
  expect(html).toContain('popover="manual"');
});
