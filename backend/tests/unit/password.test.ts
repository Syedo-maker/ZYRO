import bcrypt from "bcryptjs";
import { password } from "../../src/lib/password";

test("opens passwords saved before, refuses a wrong one, and says when a hash is not one", async () => {
  const before = await bcrypt.hash("Existing-password-1é", 4);
  expect(await password.verify("Existing-password-1é", before)).toBe(true);
  expect(await password.verify("wrong", before)).toBe(false);
  expect(await password.verify("x", "not-a-hash")).toBe(false);
  expect(await password.hash("New-password-1")).toMatch(/^\$2[aby]\$12\$/);
});

test("the server keeps answering while many passwords are checked", async () => {
  const hash = await password.hash("busy-hour");
  let worst = 0;
  let last = performance.now();
  const beat = setInterval(() => {
    worst = Math.max(worst, performance.now() - last);
    last = performance.now();
  }, 5);
  expect(await Promise.all(Array.from({ length: 8 }, () => password.verify("busy-hour", hash)))).toEqual(Array(8).fill(true));
  clearInterval(beat);
  // On the main thread this gap was over 1,000 ms; a busy test machine still stays far under it.
  expect(worst).toBeLessThan(500);
});
