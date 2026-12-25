/**
 * BEGAVO Video provider contract.
 *
 * This module deliberately contains no provider SDK, network call, or default provider.
 * A provider can only be selected after an explicit owner-approved policy is supplied.
 * Local editing remains independent from remote generation.
 */
export type VideoCapability = "text-to-video" | "image-to-video" | "video-to-video";

export interface VideoGenerationRequest {
  taskId: string;
  userId: string;
  prompt: string;
  capability: VideoCapability;
  durationSeconds: number;
  aspectRatio: "9:16" | "16:9" | "1:1";
  sourceAssetIds?: string[];
}

export interface VideoProviderResult {
  providerJobId: string;
  status: "queued" | "running" | "succeeded" | "failed";
  outputUrl?: string;
  errorCode?: string;
}

export interface VideoProviderAdapter {
  readonly id: string;
  readonly capabilities: readonly VideoCapability[];
  readonly costClass: "free" | "paid";
  generate(request: VideoGenerationRequest): Promise<VideoProviderResult>;
}

export interface VideoProviderPolicy {
  /** Must be explicitly true after owner approval. Defaults to false at call sites. */
  ownerApproved: boolean;
  /** Must be explicitly true to permit any paid provider. Defaults to false. */
  paidGenerationAllowed: boolean;
  /** Explicit allowlist prevents accidental activation by environment variables alone. */
  allowedProviderIds: readonly string[];
}

export type ProviderResolution =
  | { available: true; adapter: VideoProviderAdapter }
  | { available: false; reason: "owner-approval-required" | "provider-not-allowlisted" | "capability-not-supported" | "paid-generation-disabled" | "no-provider-configured" };

export function resolveVideoProvider(
  adapters: readonly VideoProviderAdapter[],
  policy: VideoProviderPolicy,
  capability: VideoCapability,
): ProviderResolution {
  if (!policy.ownerApproved) {
    return { available: false, reason: "owner-approval-required" };
  }

  const allowed = adapters.filter((adapter) =>
    policy.allowedProviderIds.includes(adapter.id)
  );
  if (allowed.length === 0) {
    return { available: false, reason: "no-provider-configured" };
  }

  const capable = allowed.filter((adapter) =>
    adapter.capabilities.includes(capability)
  );
  if (capable.length === 0) {
    return {
      available: false,
      reason: adapters.length > 0 ? "capability-not-supported" : "no-provider-configured",
    };
  }

  const free = capable.find((adapter) => adapter.costClass === "free");
  if (free) return { available: true, adapter: free };

  if (!policy.paidGenerationAllowed) {
    return { available: false, reason: "paid-generation-disabled" };
  }

  return { available: true, adapter: capable[0] };
}

/** Validate untrusted generation input before it reaches any provider adapter. */
export function validateVideoGenerationRequest(
  input: VideoGenerationRequest,
): string[] {
  const errors: string[] = [];
  if (!input || typeof input !== "object") return ["invalid-request"];
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(input.taskId || "")) errors.push("invalid-task-id");
  if (!/^[0-9a-f-]{16,64}$/i.test(input.userId || "")) errors.push("invalid-user-id");
  if (typeof input.prompt !== "string" || input.prompt.trim().length < 4 || input.prompt.length > 2000) {
    errors.push("invalid-prompt");
  }
  if (!["text-to-video", "image-to-video", "video-to-video"].includes(input.capability)) {
    errors.push("invalid-capability");
  }
  if (!Number.isInteger(input.durationSeconds) || input.durationSeconds < 1 || input.durationSeconds > 180) {
    errors.push("invalid-duration");
  }
  if (!["9:16", "16:9", "1:1"].includes(input.aspectRatio)) errors.push("invalid-aspect-ratio");
  if (input.sourceAssetIds !== undefined &&
      (!Array.isArray(input.sourceAssetIds) || input.sourceAssetIds.length > 10 ||
       !input.sourceAssetIds.every((id) => typeof id === "string" && /^[a-zA-Z0-9_-]{1,120}$/.test(id)))) {
    errors.push("invalid-source-assets");
  }
  return errors;
}
