import { describe, expect, it } from "vitest";
import manifest from "@/app/manifest";
import { buildCsp } from "@/lib/csp";
import { scrubEvent } from "@/lib/error-report";

describe("buildCsp", (): void => {
  it("solo permite scripts con el nonce", (): void => {
    const csp: string = buildCsp("abc", false);
    expect(csp).toContain("script-src 'self' 'nonce-abc' 'strict-dynamic';");
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).toContain("frame-ancestors 'none'");
  });

  it("permite eval solo en desarrollo", (): void => {
    expect(buildCsp("abc", true)).toContain("'unsafe-eval'");
  });
});

describe("scrubEvent", (): void => {
  it("quita tokens, correos, cookies y datos de la persona", (): void => {
    const event: Record<string, unknown> & { request: { url: string; method: string } } = {
      message: "Falló /acceso/tok_en-1 de ana.p@correo.com.gt",
      user: { id: "1" },
      extra: { arguments: ["secreto"] },
      request: {
        url: "https://abona.example/r/0123.firma-_x?x=1",
        method: "GET",
        cookies: { sesion: "secreto" },
        headers: { cookie: "secreto" },
      } as { url: string; method: string },
    };
    expect(scrubEvent(event)).toEqual({
      message: "Falló /acceso/[token] de [correo]",
      request: { url: "https://abona.example/r/[token]", method: "GET" },
    });
  });
});

describe("manifest", (): void => {
  it("tiene lo que Android e iOS piden para instalarla", (): void => {
    const { display, start_url, icons }: ReturnType<typeof manifest> = manifest();
    expect({ display, start_url }).toEqual({ display: "standalone", start_url: "/" });
    expect(icons?.map(({ sizes, purpose }: { sizes?: string; purpose?: string }): string => `${sizes} ${purpose ?? "any"}`)).toEqual([
      "192x192 any",
      "512x512 any",
      "512x512 maskable",
    ]);
  });
});
