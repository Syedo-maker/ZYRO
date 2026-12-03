/**
 * Platform admin security (2026-12), the parts that need no database: authenticator codes (RFC 6238),
 * the encrypted secret, recovery codes, the admin password rule, the address prefix in the security
 * log, the two-step challenge, the hidden terminal prompt, and that nothing in the API can write the
 * platform admin role.
 */
process.env.JWT_ACCESS_SECRET ??= "a-unit-test-secret-that-is-long-enough-0123456789";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { PassThrough } from "node:stream";
import { randomBytes } from "node:crypto";
import { base32Decode, base32Encode, codeAt, matchStep, newSecret, otpauthUri, STEP_SECONDS } from "../../src/modules/adminSecurity/totp";
import { open, parseKey, seal } from "../../src/modules/adminSecurity/secretBox";
import { hashRecoveryCode, looksLikeRecoveryCode, newRecoveryCodes, normalizeRecoveryCode } from "../../src/modules/adminSecurity/recoveryCodes";
import { checkAdminPassword } from "../../src/modules/adminSecurity/adminPassword";
import { ipPrefix } from "../../src/modules/adminSecurity/securityAudit";
import { ask, PromptCancelled } from "../../scripts/lib/terminalPrompt";

describe("authenticator codes (RFC 6238)", () => {
  // The RFC's own test secret, "12345678901234567890", and its published SHA-1 results (last 6 digits).
  const rfcSecret = base32Encode(Buffer.from("12345678901234567890"));
  it.each([
    [59, "287082"],
    [1111111109, "081804"],
    [1111111111, "050471"],
    [1234567890, "005924"],
    [2000000000, "279037"],
  ])("at %i seconds the code is %s", (seconds, code) => {
    expect(codeAt(rfcSecret, Math.floor(seconds / STEP_SECONDS))).toBe(code);
  });

  it("base32 goes both ways, and a new secret is 160 bits", () => {
    const bytes = randomBytes(20);
    expect(base32Decode(base32Encode(bytes)).equals(bytes)).toBe(true);
    expect(base32Decode(newSecret())).toHaveLength(20);
  });

  it("accepts the code from one step either side, never older ones, and never the same step twice", () => {
    const secret = newSecret();
    const now = Date.UTC(2026, 11, 4, 12, 0, 15);
    const step = Math.floor(now / 1000 / STEP_SECONDS);
    expect(matchStep(secret, codeAt(secret, step), now, null)).toBe(step);
    expect(matchStep(secret, codeAt(secret, step - 1), now, null)).toBe(step - 1);
    expect(matchStep(secret, codeAt(secret, step + 1), now, null)).toBe(step + 1);
    expect(matchStep(secret, codeAt(secret, step - 2), now, null)).toBeNull();
    expect(matchStep(secret, codeAt(secret, step), now, step)).toBeNull();
    expect(matchStep(secret, `${codeAt(secret, step).slice(0, 3)} ${codeAt(secret, step).slice(3)}`, now, null)).toBe(step);
    expect(matchStep(secret, "12345", now, null)).toBeNull();
  });

  it("builds the standard otpauth link for the QR code", () => {
    expect(otpauthUri("JBSWY3DPEHPK3PXP", "me@example.com")).toBe(
      "otpauth://totp/ZYRO%3Ame%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=ZYRO&algorithm=SHA1&digits=6&period=30"
    );
  });
});

describe("the encrypted secret", () => {
  const key = randomBytes(32);
  it("opens with the key, and never shows the secret when stored", () => {
    const sealed = seal("JBSWY3DPEHPK3PXP", key);
    expect(sealed).not.toContain("JBSWY3DPEHPK3PXP");
    expect(open(sealed, key)).toBe("JBSWY3DPEHPK3PXP");
    expect(seal("JBSWY3DPEHPK3PXP", key)).not.toBe(sealed); // a fresh nonce each time
  });

  it("refuses a different key and a changed value", () => {
    const sealed = seal("JBSWY3DPEHPK3PXP", key);
    expect(() => open(sealed, randomBytes(32))).toThrow();
    const parts = sealed.split(".");
    parts[3] = Buffer.from("tampered").toString("base64url");
    expect(() => open(parts.join("."), key)).toThrow();
  });

  it("only takes a key of exactly 32 bytes", () => {
    expect(parseKey(randomBytes(32).toString("base64"))).not.toBeNull();
    expect(parseKey(randomBytes(16).toString("base64"))).toBeNull();
    expect(parseKey(undefined)).toBeNull();
  });
});

describe("recovery codes", () => {
  it("makes 10 different codes like ABCDE-FGHJK, without look-alike characters", () => {
    const codes = newRecoveryCodes();
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    for (const c of codes) expect(c).toMatch(/^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/);
  });

  it("matches in any case, with or without the dash, by hash only", () => {
    const [code] = newRecoveryCodes(1);
    expect(hashRecoveryCode(code.toLowerCase().replace("-", " "))).toBe(hashRecoveryCode(code));
    expect(hashRecoveryCode(code)).not.toContain(normalizeRecoveryCode(code));
    expect(looksLikeRecoveryCode(code)).toBe(true);
    expect(looksLikeRecoveryCode("123456")).toBe(false);
  });
});

describe("the admin password rule", () => {
  const email = "owner.person@example.com";
  it("accepts a long, unusual password", () => {
    expect(checkAdminPassword("Copper-Kettle-Sings-At-Dawn-7", email)).toEqual({ ok: true, problems: [] });
  });

  it.each([
    ["short", "Sh0rt-but-ok", /at least 14/],
    ["well known", "correcthorsebatterystaple", /well-known/],
    ["well known with digits", "qwertyuiop12345!!", /well-known/],
    ["the demo password", "Demo-Video-2026", /demo password/],
    ["the email name", "owner.person-forever-2026", /email name/],
    ["the product name", "my-zyro-shop-is-great", /"zyro"/],
    ["one character repeated", "aaaaaaaaaaaaaaaaaaaa", /6 different/],
    ["spaces at the ends", " Copper-Kettle-Sings ", /space/],
  ])("refuses %s", (_label, password, problem) => {
    const verdict = checkAdminPassword(password, email);
    expect(verdict.ok).toBe(false);
    expect(verdict.problems.join(" ")).toMatch(problem);
    expect(verdict.problems.join(" ")).not.toContain(password.trim());
  });
});

describe("the security log's address", () => {
  it("keeps only the start of the address", () => {
    expect(ipPrefix("203.0.113.77")).toBe("203.0.113.x");
    expect(ipPrefix("::ffff:198.51.100.4")).toBe("198.51.100.x");
    expect(ipPrefix("2001:db8:85a3:8d3:1319:8a2e:370:7348")).toBe("2001:db8:85a3::x");
    expect(ipPrefix(undefined)).toBeNull();
    expect(ipPrefix("not an address")).toBeNull();
  });
});

describe("the two-step challenge", () => {
  it("is not an access token, and an access token is not a challenge", async () => {
    const { twoFactorChallenge } = await import("../../src/modules/adminSecurity/challenge");
    const { accessToken } = await import("../../src/lib/jwt");
    const challenge = twoFactorChallenge.sign("user-1");
    expect(twoFactorChallenge.verify(challenge)).toBe("user-1");
    expect(() => accessToken.verify(challenge)).toThrow();
    expect(twoFactorChallenge.verify(accessToken.sign("user-1"))).toBeNull();
    expect(twoFactorChallenge.verify(`${challenge}x`)).toBeNull();
  });
});

describe("the hidden terminal prompt", () => {
  function fakeTerminal() {
    const input = Object.assign(new PassThrough(), { isTTY: true, isRaw: false, setRawMode(raw: boolean) { input.isRaw = raw; return input; } });
    let shown = "";
    const output = { write: (s: string) => ((shown += s), true) };
    return { input: input as unknown as NodeJS.ReadStream, output: output as unknown as NodeJS.WriteStream, shown: () => shown, type: (s: string) => input.write(s) };
  }

  it("shows nothing of a hidden answer, and handles backspace", async () => {
    const t = fakeTerminal();
    const answer = ask("Password: ", { hidden: true }, t.input, t.output);
    t.type("secrett\u007f-value");
    t.type("\r");
    await expect(answer).resolves.toBe("secret-value");
    expect(t.shown()).toBe("Password: \n");
  });

  it("ignores arrow keys, and Ctrl+C or Escape cancels", async () => {
    const t = fakeTerminal();
    const answer = ask("Email: ", {}, t.input, t.output);
    t.type("\u001b[D");
    t.type("\u0003");
    await expect(answer).rejects.toBeInstanceOf(PromptCancelled);
  });

  it("refuses to read from a pipe or a file", () => {
    const piped = Object.assign(new PassThrough(), { isTTY: false }) as unknown as NodeJS.ReadStream;
    expect(() => ask("Password: ", { hidden: true }, piped)).toThrow(/real terminal/);
  });
});

describe("who can write the platform admin role", () => {
  function files(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const full = path.join(dir, name);
      return statSync(full).isDirectory() ? files(full) : full.endsWith(".ts") ? [full] : [];
    });
  }

  it("no API code sets platformRole to SUPER_ADMIN: only the admin command's functions do", () => {
    const src = path.resolve(__dirname, "../../src");
    const writers = files(src).filter((f) => /platformRole:\s*"SUPER_ADMIN"/.test(readFileSync(f, "utf8")));
    expect(writers.map((f) => path.relative(src, f).replace(/\\/g, "/"))).toEqual(["modules/adminSecurity/adminAccounts.ts"]);
  });

  it("no route module imports the admin command's functions", () => {
    const src = path.resolve(__dirname, "../../src");
    const importers = files(src).filter((f) => !f.includes(`${path.sep}adminSecurity${path.sep}`) && /adminSecurity\/adminAccounts/.test(readFileSync(f, "utf8")));
    expect(importers).toEqual([]);
  });
});
