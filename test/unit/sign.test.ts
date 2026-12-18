import { describe, expect, it } from "vitest";
import { authHeader, NonceSource, sign } from "../../src/bitso/sign.js";

// Vectores calculados aparte con Python (hmac + hashlib), no con este código.
describe("sign", () => {
  it("firma un GET sin query", () => {
    expect(sign("test-secret", "1700000000000", "GET", "/api/v3/balance/")).toBe(
      "f56805a0f080723b606e880303d5d9cd726ee2818f3ecbeeedf385bc05563e40",
    );
  });
  it("incluye el query string en la firma", () => {
    expect(sign("test-secret", "1700000000001", "GET", "/api/v3/ticker/?book=btc_mxn")).toBe(
      "0dda77be79e5e60f72cd6181946d50d55e9c42d10123a5bb0b1504ef984e7604",
    );
  });
  it("incluye el cuerpo y usa el método en mayúsculas", () => {
    expect(
      sign(
        "otro-secreto",
        "1700000000000123456",
        "post",
        "/api/v4/currency_conversions",
        '{"from_currency":"mxn"}',
      ),
    ).toBe("b53beb7226479636ecefa8e398f1902e0a1f4aa551175938c7e0dd20b7c09fd8");
  });
  it("arma la cabecera", () => {
    expect(authHeader("k", "1", "abc")).toBe("Bitso k:1:abc");
  });
});

describe("NonceSource", () => {
  it("v1 crece aunque el reloj no avance o retroceda", () => {
    let t = 1_700_000_000_000;
    const n = new NonceSource("v1", () => t);
    const a = BigInt(n.next());
    const b = BigInt(n.next());
    t -= 5000;
    const c = BigInt(n.next());
    expect(b > a && c > b).toBe(true);
    expect(n.next()).toMatch(/^\d{13}$/);
  });
  it("v2 tiene 19 dígitos y crece", () => {
    const n = new NonceSource(
      "v2",
      () => 1_700_000_000_000,
      () => 999_999,
    );
    const a = n.next();
    const b = n.next();
    expect(a).toBe("1700000000000999999");
    expect(BigInt(b) > BigInt(a)).toBe(true);
  });
});
