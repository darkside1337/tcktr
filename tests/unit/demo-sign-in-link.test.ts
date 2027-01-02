import { describe, expect, it } from "vitest";

import {
  demoSignInLinkFromEnv,
  getDemoSignInHref,
  resolveDemoSignInLink,
} from "@/lib/demo/sign-in-link";

const HOSTED_APP = "https://tcktr.example.com";
const LOOPBACK_APPS = [
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "http://[::1]:3000",
];

describe("demo sign-in link: hidden behavior", () => {
  it("returns hidden when DEMO_ENABLED is not exactly 1, ignoring signInUrl", () => {
    for (const demoEnabled of [undefined, "", "0", "true", "2", " 1"]) {
      for (const signInUrl of [
        undefined,
        "javascript:alert(1)",
        "//evil.com",
        "   ",
        "https://user:pass@example.com",
      ]) {
        expect(
          resolveDemoSignInLink({
            demoEnabled,
            signInUrl,
            appUrl: HOSTED_APP,
          }),
        ).toEqual({ status: "hidden" });
      }
    }
  });

  it("returns hidden when DEMO_ENABLED=1 and signInUrl is undefined or empty", () => {
    for (const appUrl of [undefined, HOSTED_APP, "http://localhost:3000"]) {
      expect(
        resolveDemoSignInLink({
          demoEnabled: "1",
          signInUrl: undefined,
          appUrl,
        }),
      ).toEqual({ status: "hidden" });
      expect(
        resolveDemoSignInLink({
          demoEnabled: "1",
          signInUrl: "",
          appUrl,
        }),
      ).toEqual({ status: "hidden" });
    }
  });
});

describe("demo sign-in link: loopback app origin", () => {
  it.each(LOOPBACK_APPS)(
    "accepts same-origin relative paths for %s",
    (appUrl) => {
      expect(
        resolveDemoSignInLink({
          demoEnabled: "1",
          signInUrl: "/login",
          appUrl,
        }),
      ).toEqual({ status: "link", href: "/login" });

      expect(
        resolveDemoSignInLink({
          demoEnabled: "1",
          signInUrl: "  /login?next=%2Ftickets#top  ",
          appUrl,
        }),
      ).toEqual({ status: "link", href: "/login?next=%2Ftickets#top" });
    },
  );

  it.each(LOOPBACK_APPS)(
    "accepts absolute loopback http(s) URLs for %s",
    (appUrl) => {
      const destinations = [
        "http://localhost:3001/login",
        "https://127.0.0.1:8443/login",
        "http://[::1]:4000/login",
      ];

      for (const signInUrl of destinations) {
        expect(
          resolveDemoSignInLink({
            demoEnabled: "1",
            signInUrl,
            appUrl,
          }),
        ).toEqual({ status: "link", href: signInUrl });
      }
    },
  );

  it("normalizes loopback app and destination hosts via URL", () => {
    expect(
      resolveDemoSignInLink({
        demoEnabled: "1",
        signInUrl: "  HTTPS://LOCALHOST:443/Login  ",
        appUrl: "http://LOCALHOST:3000",
      }),
    ).toEqual({ status: "link", href: "https://localhost/Login" });

    expect(
      resolveDemoSignInLink({
        demoEnabled: "1",
        signInUrl: "http://127.1:3001/login",
        appUrl: "http://127.0.0.1:3000",
      }),
    ).toEqual({ status: "link", href: "http://127.0.0.1:3001/login" });
  });

  it("requires loopback relative destinations to start with a single slash", () => {
    for (const signInUrl of ["login", "./login", "?demo=busy", "#x"]) {
      expect(
        resolveDemoSignInLink({
          demoEnabled: "1",
          signInUrl,
          appUrl: "http://localhost:3000",
        }).status,
      ).toBe("invalid");
    }

    for (const signInUrl of ["/login", "/login?x=1", "/login#x"]) {
      expect(
        resolveDemoSignInLink({
          demoEnabled: "1",
          signInUrl,
          appUrl: "http://localhost:3000",
        }),
      ).toEqual({ status: "link", href: signInUrl });
    }
  });

  it("treats trailing-dot localhost app URLs as loopback", () => {
    expect(
      resolveDemoSignInLink({
        demoEnabled: "1",
        signInUrl: "/login",
        appUrl: "http://localhost.:3000",
      }),
    ).toEqual({ status: "link", href: "/login" });

    expect(
      resolveDemoSignInLink({
        demoEnabled: "1",
        signInUrl: "/login",
        appUrl: "http://evil.localhost.:3000",
      }),
    ).toEqual({ status: "link", href: "/login" });
  });

  it("keeps trailing-dot localhost relative destinations valid", () => {
    expect(
      resolveDemoSignInLink({
        demoEnabled: "1",
        signInUrl: "/login?next=%2Ftickets",
        appUrl: "http://localhost.:3000",
      }),
    ).toEqual({ status: "link", href: "/login?next=%2Ftickets" });

    expect(
      resolveDemoSignInLink({
        demoEnabled: "1",
        signInUrl: "/login",
        appUrl: "http://app.localhost.:3000",
      }),
    ).toEqual({ status: "link", href: "/login" });
  });

  it("does not treat a 127-prefixed hostname as loopback", () => {
    expect(
      resolveDemoSignInLink({
        demoEnabled: "1",
        signInUrl: "http://127.example.com/login",
        appUrl: "http://localhost:3000",
      }).status,
    ).toBe("invalid");
  });

  it("classifies only true IPv4-mapped IPv6 loopback forms", () => {
    expect(
      resolveDemoSignInLink({
        demoEnabled: "1",
        signInUrl: "http://[::ffff:7f00:2]/login",
        appUrl: "http://localhost:3000",
      }),
    ).toEqual({ status: "link", href: "http://[::ffff:7f00:2]/login" });

    expect(
      resolveDemoSignInLink({
        demoEnabled: "1",
        signInUrl: "http://[::ffff:0:7f00:1]/login",
        appUrl: "http://localhost:3000",
      }).status,
    ).toBe("invalid");

    expect(
      resolveDemoSignInLink({
        demoEnabled: "1",
        signInUrl: "https://[::ffff:0:7f00:1]/login",
        appUrl: HOSTED_APP,
      }),
    ).toEqual({ status: "link", href: "https://[::ffff:0:7f00:1]/login" });
  });

  it("rejects absolute non-loopback destinations from a loopback app", () => {
    const result = resolveDemoSignInLink({
      demoEnabled: "1",
      signInUrl: "https://app.example.com/login",
      appUrl: "http://localhost:3000",
    });

    expect(result.status).toBe("invalid");
  });

  it("rejects non-http(s) app URLs as an unusable origin", () => {
    for (const appUrl of ["ftp://localhost:3000", "javascript:alert(1)"]) {
      expect(
        resolveDemoSignInLink({
          demoEnabled: "1",
          signInUrl: "/login",
          appUrl,
        }).status,
      ).toBe("invalid");
    }
  });
});

describe("demo sign-in link: hosted app origin", () => {
  it("accepts an absolute https URL on a different origin", () => {
    const result = resolveDemoSignInLink({
      demoEnabled: "1",
      signInUrl: "  https://APP.Example.com:443/Login?next=%2F  ",
      appUrl: HOSTED_APP,
    });

    expect(result).toEqual({
      status: "link",
      href: "https://app.example.com/Login?next=%2F",
    });
  });

  it("counts missing, unparsable or non-http(s) app URL as hosted and fails closed", () => {
    for (const appUrl of [
      undefined,
      "",
      "not a url",
      "tcktr.example.com",
      "ftp://tcktr.example.com",
    ]) {
      for (const signInUrl of ["/login", "https://other.example.com/login"]) {
        const result = resolveDemoSignInLink({
          demoEnabled: "1",
          signInUrl,
          appUrl,
        });
        expect(result.status).toBe("invalid");
      }
    }
  });

  it("accepts same-origin absolute https and root-relative destinations", () => {
    for (const signInUrl of [
      "https://tcktr.example.com/login",
      "https://TCKTR.example.com:443/login?next=%2F",
      "/login",
      "  /login?next=%2Ftickets#top  ",
    ]) {
      expect(
        resolveDemoSignInLink({
          demoEnabled: "1",
          signInUrl,
          appUrl: HOSTED_APP,
        }).status,
      ).toBe("link");
    }

    expect(
      resolveDemoSignInLink({
        demoEnabled: "1",
        signInUrl: "https://tcktr.example.com/login",
        appUrl: HOSTED_APP,
      }),
    ).toEqual({ status: "link", href: "https://tcktr.example.com/login" });

    expect(
      resolveDemoSignInLink({
        demoEnabled: "1",
        signInUrl: "  /login?next=%2Ftickets#top  ",
        appUrl: HOSTED_APP,
      }),
    ).toEqual({ status: "link", href: "/login?next=%2Ftickets#top" });
  });

  it("rejects http, bare relative and protocol-relative destinations", () => {
    const values = [
      "http://app.example.com/login",
      "http://other.example.com/login",
      "login",
      "./login",
      "//tcktr.example.com/login",
    ];

    for (const signInUrl of values) {
      expect(
        resolveDemoSignInLink({
          demoEnabled: "1",
          signInUrl,
          appUrl: HOSTED_APP,
        }).status,
      ).toBe("invalid");
    }
  });

  it("accepts same-origin hosts with trailing dots in either direction", () => {
    const cases = [
      [HOSTED_APP, "https://tcktr.example.com./login"],
      ["https://tcktr.example.com.", "https://tcktr.example.com/login"],
      ["https://app.tcktr.example.com", "https://app.tcktr.example.com./login"],
      ["https://app.tcktr.example.com.", "https://app.tcktr.example.com/login"],
    ] as const;

    for (const [appUrl, signInUrl] of cases) {
      const result = resolveDemoSignInLink({
        demoEnabled: "1",
        signInUrl,
        appUrl,
      });
      expect(result.status).toBe("link");
    }
  });

  it("accepts the default port as same-origin and a distinct port as its own origin", () => {
    expect(
      resolveDemoSignInLink({
        demoEnabled: "1",
        signInUrl: "https://tcktr.example.com:443/login",
        appUrl: HOSTED_APP,
      }),
    ).toEqual({ status: "link", href: "https://tcktr.example.com/login" });

    expect(
      resolveDemoSignInLink({
        demoEnabled: "1",
        signInUrl: "https://tcktr.example.com:8443/login",
        appUrl: HOSTED_APP,
      }),
    ).toEqual({
      status: "link",
      href: "https://tcktr.example.com:8443/login",
    });
  });

  it("treats a 127-prefixed hostname app URL as hosted and keeps hosted rules", () => {
    expect(
      resolveDemoSignInLink({
        demoEnabled: "1",
        signInUrl: "/login",
        appUrl: "http://127.example.com",
      }),
    ).toEqual({ status: "link", href: "/login" });

    expect(
      resolveDemoSignInLink({
        demoEnabled: "1",
        signInUrl: "https://other.example.com/login",
        appUrl: "http://127.example.com",
      }),
    ).toEqual({ status: "link", href: "https://other.example.com/login" });
  });

  it.each([
    "https://localhost/login",
    "https://LOCALHOST/login",
    "https://localhost./login",
    "https://evil.localhost./login",
    "https://127.0.0.1/login",
    "https://127.0.0.1./login",
    "https://127.0.0.2/login",
    "https://127.1/login",
    "https://2130706433/login",
    "https://[::1]/login",
    "https://[0:0:0:0:0:0:0:1]/login",
    "https://[::ffff:127.0.0.1]/login",
    "https://[::ffff:7f00:1]/login",
  ])("rejects loopback destination %s from a hosted app", (signInUrl) => {
    expect(
      resolveDemoSignInLink({
        demoEnabled: "1",
        signInUrl,
        appUrl: HOSTED_APP,
      }).status,
    ).toBe("invalid");
  });
});

describe("demo sign-in link: trap cases", () => {
  it("rejects whitespace-only configured values", () => {
    for (const appUrl of [HOSTED_APP, "http://localhost:3000"]) {
      const result = resolveDemoSignInLink({
        demoEnabled: "1",
        signInUrl: "   \t  ",
        appUrl,
      });
      expect(result.status).toBe("invalid");
      if (result.status === "invalid") {
        expect(result.reason.length).toBeGreaterThan(0);
      }
    }
  });

  it("rejects backslashes, protocol-relative and normalized // pathnames on loopback", () => {
    const values = [
      "\\\\evil.com",
      "/\\evil.com",
      "//evil.com",
      " //evil.com",
      "/.//evil.com",
      "/login/..//evil.com",
    ];

    for (const signInUrl of values) {
      expect(
        resolveDemoSignInLink({
          demoEnabled: "1",
          signInUrl,
          appUrl: "http://localhost:3000",
        }).status,
      ).toBe("invalid");
    }
  });

  it("rejects embedded credentials on absolute URLs", () => {
    const values = [
      "https://user:pass@other.example.com/login",
      "https://user@other.example.com/login",
      "http://user:pass@localhost:3001/login",
      "https://:@other.example.com/login",
    ];

    for (const signInUrl of values) {
      for (const appUrl of [HOSTED_APP, "http://localhost:3000"]) {
        expect(
          resolveDemoSignInLink({
            demoEnabled: "1",
            signInUrl,
            appUrl,
          }).status,
        ).toBe("invalid");
      }
    }
  });

  it("rejects non-http(s) schemes", () => {
    const values = [
      "javascript:alert(1)",
      "JavaScript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "mailto:user@example.com",
      "file:///etc/passwd",
    ];

    for (const signInUrl of values) {
      for (const appUrl of [HOSTED_APP, "http://localhost:3000"]) {
        expect(
          resolveDemoSignInLink({
            demoEnabled: "1",
            signInUrl,
            appUrl,
          }).status,
        ).toBe("invalid");
      }
    }
  });

  it("rejects control characters and newlines", () => {
    const values = [
      "/login\n",
      "/lo\tgin",
      "/login\r\nSet-Cookie: x=1",
      "https://other.example.com/\u0000login",
      "/login\u001f",
    ];

    for (const signInUrl of values) {
      for (const appUrl of [HOSTED_APP, "http://localhost:3000"]) {
        expect(
          resolveDemoSignInLink({
            demoEnabled: "1",
            signInUrl,
            appUrl,
          }).status,
        ).toBe("invalid");
      }
    }
  });
});

describe("env helpers", () => {
  it("reads DEMO_ENABLED, DEMO_SIGN_IN_URL and NEXT_PUBLIC_APP_URL", () => {
    expect(
      demoSignInLinkFromEnv({
        DEMO_ENABLED: "1",
        DEMO_SIGN_IN_URL: "/login",
        NEXT_PUBLIC_APP_URL: "http://localhost:3000",
      }),
    ).toEqual({ status: "link", href: "/login" });

    expect(demoSignInLinkFromEnv({})).toEqual({ status: "hidden" });
  });

  it("getDemoSignInHref returns null when hidden and href when valid", () => {
    expect(
      getDemoSignInHref({
        DEMO_ENABLED: "0",
        DEMO_SIGN_IN_URL: "javascript:alert(1)",
      }),
    ).toBeNull();
    expect(getDemoSignInHref({ DEMO_ENABLED: "1" })).toBeNull();
    expect(
      getDemoSignInHref({
        DEMO_ENABLED: "1",
        DEMO_SIGN_IN_URL: "https://other.example.com/login",
        NEXT_PUBLIC_APP_URL: HOSTED_APP,
      }),
    ).toBe("https://other.example.com/login");
  });

  it("getDemoSignInHref throws on invalid configuration", () => {
    expect(() =>
      getDemoSignInHref({
        DEMO_ENABLED: "1",
        DEMO_SIGN_IN_URL: "javascript:alert(1)",
        NEXT_PUBLIC_APP_URL: HOSTED_APP,
      }),
    ).toThrow(/DEMO_SIGN_IN_URL|invalid/i);

    expect(() =>
      getDemoSignInHref({
        DEMO_ENABLED: "1",
        DEMO_SIGN_IN_URL: "/login",
        NEXT_PUBLIC_APP_URL: undefined,
      }),
    ).toThrow();
  });
});
