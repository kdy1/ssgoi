import { afterEach, describe, expect, it, vi } from "vitest";
import type { Platform, SggoiTransition, SsgoiConfig } from "../types";

type CurrentPlatform = "ios" | "android" | "desktop";

const TEST_TRANSITION: SggoiTransition = {
  in: () => ({
    tick: () => {},
  }),
  out: () => ({
    tick: () => {},
  }),
};

const BASE_CONFIG: SsgoiConfig = {
  transitions: [
    {
      from: "/from",
      to: "/to",
      transition: TEST_TRANSITION,
    },
  ],
};

function hasTickConfig(
  config: Awaited<ReturnType<NonNullable<SggoiTransition["out"]>>>,
): boolean {
  return typeof config === "object" && config !== null && "tick" in config;
}

async function createTestContext(options?: {
  config?: SsgoiConfig;
  platform?: CurrentPlatform;
  isBackNavigation?: boolean;
}) {
  vi.resetModules();

  const platform = options?.platform ?? "ios";
  const isBackNavigation = options?.isBackNavigation ?? true;

  const directionDetector = {
    initialize: vi.fn(),
    onPageEnter: vi.fn(() => "push" as const),
    isBack: vi.fn(() => isBackNavigation),
  };

  vi.doMock("../utils", async () => {
    const actual = await vi.importActual<typeof import("../utils")>("../utils");

    return {
      ...actual,
      matchPlatform: (platforms: Platform[]) => {
        if (platforms.length === 0) {
          return false;
        }
        if (platforms.includes("all")) {
          return true;
        }
        if (platform === "ios") {
          return platforms.includes("ios");
        }
        if (platform === "android") {
          return platforms.includes("android");
        }
        return platforms.includes("desktop");
      },
    };
  });

  vi.doMock("./create-navigation-direction-detector", () => ({
    createNavigationDirectionDetector: () => directionDetector,
  }));

  const { createSggoiTransitionContext } = await import(
    "./create-ssgoi-transition-context"
  );

  const context = createSggoiTransitionContext(options?.config ?? BASE_CONFIG, {
    createNavigationDetector: () => ({
      trigger: () => {},
      get: async () => ({ from: "/from", to: "/to" }),
    }),
  });

  return { context, directionDetector };
}

afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe("createSggoiTransitionContext animateOnBack", () => {
  it("keeps default iOS back-skip behavior when animateOnBack is not set", async () => {
    const { context, directionDetector } = await createTestContext({
      config: BASE_CONFIG,
      platform: "ios",
      isBackNavigation: true,
    });

    expect(context.hasMatchingTransition("/from", "/to")).toBe(false);
    expect(directionDetector.initialize).toHaveBeenCalledTimes(1);

    const transition = context.getTransition("/from");
    const outConfig = await transition.out!({ style: {} } as HTMLElement);
    expect(hasTickConfig(outConfig)).toBe(false);
  });

  it("runs back animation on iOS when animateOnBack includes ios", async () => {
    const { context, directionDetector } = await createTestContext({
      config: {
        ...BASE_CONFIG,
        animateOnBack: ["ios"],
      },
      platform: "ios",
      isBackNavigation: true,
    });

    expect(context.hasMatchingTransition("/from", "/to")).toBe(true);
    expect(directionDetector.initialize).not.toHaveBeenCalled();

    const transition = context.getTransition("/from");
    const outConfig = await transition.out!({ style: {} } as HTMLElement);
    expect(hasTickConfig(outConfig)).toBe(true);
  });

  it("applies animateOnBack override only on matching platforms", async () => {
    const config: SsgoiConfig = {
      ...BASE_CONFIG,
      skipAnimationOnBack: ["all"],
      animateOnBack: ["ios"],
    };

    const ios = await createTestContext({
      config,
      platform: "ios",
      isBackNavigation: true,
    });
    expect(ios.context.hasMatchingTransition("/from", "/to")).toBe(true);
    const iosOut = await ios.context.getTransition("/from").out!({
      style: {},
    } as HTMLElement);
    expect(hasTickConfig(iosOut)).toBe(true);

    const android = await createTestContext({
      config,
      platform: "android",
      isBackNavigation: true,
    });
    expect(android.context.hasMatchingTransition("/from", "/to")).toBe(false);
    const androidOut = await android.context.getTransition("/from").out!({
      style: {},
    } as HTMLElement);
    expect(hasTickConfig(androidOut)).toBe(false);
  });

  it("runs back animation on all platforms when skipAnimationOnBack is empty", async () => {
    const { context, directionDetector } = await createTestContext({
      config: {
        ...BASE_CONFIG,
        skipAnimationOnBack: [],
      },
      platform: "ios",
      isBackNavigation: true,
    });

    expect(context.hasMatchingTransition("/from", "/to")).toBe(true);
    expect(directionDetector.initialize).not.toHaveBeenCalled();

    const outConfig = await context.getTransition("/from").out!({
      style: {},
    } as HTMLElement);
    expect(hasTickConfig(outConfig)).toBe(true);
  });

  it("applies animateOnBack override with deprecated skipOnIosSwipe path", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const { context, directionDetector } = await createTestContext({
      config: {
        ...BASE_CONFIG,
        skipOnIosSwipe: true,
        animateOnBack: ["ios"],
      },
      platform: "ios",
      isBackNavigation: true,
    });

    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(context.hasMatchingTransition("/from", "/to")).toBe(true);
    expect(directionDetector.initialize).not.toHaveBeenCalled();

    const outConfig = await context.getTransition("/from").out!({
      style: {},
    } as HTMLElement);
    expect(hasTickConfig(outConfig)).toBe(true);
  });
});
