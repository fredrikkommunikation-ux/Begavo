import { assertEquals } from "jsr:@std/assert";
import {
  resolveVideoProvider,
  validateVideoGenerationRequest,
  type VideoProviderAdapter,
} from "./video-provider.ts";

const freeAdapter: VideoProviderAdapter = {
  id: "local-free",
  capabilities: ["text-to-video"],
  costClass: "free",
  async generate() {
    return { providerJobId: "local-job", status: "queued" };
  },
};
const paidAdapter: VideoProviderAdapter = {
  id: "remote-paid",
  capabilities: ["text-to-video", "video-to-video"],
  costClass: "paid",
  async generate() {
    return { providerJobId: "remote-job", status: "queued" };
  },
};

Deno.test("no provider is available without explicit owner approval", () => {
  assertEquals(
    resolveVideoProvider([freeAdapter], {
      ownerApproved: false,
      paidGenerationAllowed: false,
      allowedProviderIds: ["local-free"],
    }, "text-to-video"),
    { available: false, reason: "owner-approval-required" },
  );
});

Deno.test("allowlisted free adapter can be selected after owner approval", () => {
  const result = resolveVideoProvider([freeAdapter], {
    ownerApproved: true,
    paidGenerationAllowed: false,
    allowedProviderIds: ["local-free"],
  }, "text-to-video");
  assertEquals(result.available, true);
});

Deno.test("paid adapter remains blocked unless paid generation is explicitly allowed", () => {
  assertEquals(
    resolveVideoProvider([paidAdapter], {
      ownerApproved: true,
      paidGenerationAllowed: false,
      allowedProviderIds: ["remote-paid"],
    }, "text-to-video"),
    { available: false, reason: "paid-generation-disabled" },
  );
});

Deno.test("unlisted providers are never selected", () => {
  assertEquals(
    resolveVideoProvider([freeAdapter], {
      ownerApproved: true,
      paidGenerationAllowed: true,
      allowedProviderIds: [],
    }, "text-to-video"),
    { available: false, reason: "no-provider-configured" },
  );
});

Deno.test("generation request validation rejects invalid limits", () => {
  assertEquals(
    validateVideoGenerationRequest({
      taskId: "bad task id",
      userId: "not-a-user-id",
      prompt: "x",
      capability: "text-to-video",
      durationSeconds: 999,
      aspectRatio: "4:3" as "9:16",
      sourceAssetIds: ["../../secret"],
    }),
    ["invalid-task-id", "invalid-user-id", "invalid-prompt", "invalid-duration", "invalid-aspect-ratio", "invalid-source-assets"],
  );
});

Deno.test("valid generation request passes validation", () => {
  assertEquals(
    validateVideoGenerationRequest({
      taskId: "task_123",
      userId: "cff770ec-914b-4ea4-98c2-d5bdccbfa336",
      prompt: "Skapa en kort reklamfilm",
      capability: "text-to-video",
      durationSeconds: 20,
      aspectRatio: "9:16",
      sourceAssetIds: ["asset_123"],
    }),
    [],
  );
});
