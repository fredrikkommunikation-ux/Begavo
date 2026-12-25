/* BEGAVO Neural Director — versioned scene/shot graph foundation.
 * Data model only: no rendering, network access, media upload, or AI claims.
 * All values are normalized and bounded before entering the production graph.
 */
(() => {
  "use strict";
  if (typeof window === "undefined" || window.BEGAVO_SceneGraph) return;

  const LIMITS = Object.freeze({ shots: 120, layers: 24, assets: 200, duration: 3600, text: 240, fps: 60 });
  const TYPES = new Set(["video", "image", "model", "texture", "audio", "environment"]);
  const LAYER_TYPES = new Set(["footage", "environment", "subject", "geometry", "vfx", "lighting", "audio", "composite"]);
  const RENDER_QUALITY = new Set(["draft", "preview", "final"]);
  const finite = (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback;
  const text = (value, max = LIMITS.text) => String(value ?? "").trim().slice(0, max);
  const clamp = (value, min, max) => Math.min(max, Math.max(min, finite(value, min)));
  const id = (value, fallback) => /^[a-z0-9][a-z0-9_-]{0,63}$/i.test(String(value || "")) ? String(value) : fallback;
  const freeze = value => {
    if (value && typeof value === "object" && !Object.isFrozen(value)) {
      Object.values(value).forEach(freeze);
      Object.freeze(value);
    }
    return value;
  };

  function normalizeCamera(input = {}) {
    const position = input.position || {};
    const rotation = input.rotation || {};
    return {
      projection: input.projection === "orthographic" ? "orthographic" : "perspective",
      focalLengthMm: clamp(input.focalLengthMm, 10, 300),
      position: { x: clamp(position.x, -10000, 10000), y: clamp(position.y, -10000, 10000), z: clamp(position.z, -10000, 10000) },
      rotation: { x: clamp(rotation.x, -360, 360), y: clamp(rotation.y, -360, 360), z: clamp(rotation.z, -360, 360) },
      fieldOfView: clamp(input.fieldOfView, 10, 150)
    };
  }

  function normalizeAsset(asset, index) {
    if (!asset || typeof asset !== "object" || !TYPES.has(asset.type)) return null;
    const uri = text(asset.uri, 1000);
    // Only inert local references or blob URLs are accepted by this schema.
    // Remote URLs are intentionally excluded from the initial local-first pipeline.
    if (uri && !/^(blob:|local:|asset:)/i.test(uri)) return null;
    return {
      id: id(asset.id, "asset-" + (index + 1)),
      type: asset.type,
      name: text(asset.name || "Untitled asset", 120),
      uri,
      source: "local-reference"
    };
  }

  function normalizeLayer(layer, index, shotDuration) {
    if (!layer || typeof layer !== "object" || !LAYER_TYPES.has(layer.type)) return null;
    const start = clamp(layer.start, 0, shotDuration);
    const end = clamp(layer.end, start, shotDuration);
    return {
      id: id(layer.id, "layer-" + (index + 1)),
      type: layer.type,
      name: text(layer.name || layer.type, 100),
      enabled: layer.enabled !== false,
      start: Number(start.toFixed(3)),
      end: Number(end.toFixed(3)),
      assetId: text(layer.assetId, 64) || null,
      blend: ["normal", "screen", "multiply", "add"].includes(layer.blend) ? layer.blend : "normal",
      opacity: Number(clamp(layer.opacity, 0, 1).toFixed(3))
    };
  }

  function normalizeShot(shot, index, projectDuration) {
    if (!shot || typeof shot !== "object") return null;
    const start = clamp(shot.start, 0, Math.max(0, projectDuration - 0.1));
    const duration = clamp(shot.duration, 0.1, Math.min(LIMITS.duration, projectDuration - start));
    const camera = normalizeCamera(shot.camera || {});
    const layers = (Array.isArray(shot.layers) ? shot.layers : [])
      .slice(0, LIMITS.layers).map((layer, layerIndex) => normalizeLayer(layer, layerIndex, duration)).filter(Boolean);
    return {
      id: id(shot.id, "shot-" + (index + 1)),
      name: text(shot.name || "Shot " + (index + 1), 120),
      start: Number(start.toFixed(3)),
      duration: Number(duration.toFixed(3)),
      camera,
      environmentId: text(shot.environmentId, 64) || null,
      layers
    };
  }

  function createSceneGraph(input = {}) {
    const duration = clamp(input.duration, 0.1, LIMITS.duration);
    const assets = (Array.isArray(input.assets) ? input.assets : [])
      .slice(0, LIMITS.assets).map(normalizeAsset).filter(Boolean);
    const shots = (Array.isArray(input.shots) ? input.shots : [])
      .slice(0, LIMITS.shots).map((shot, index) => normalizeShot(shot, index, duration)).filter(Boolean);
    const graph = {
      schema: "begavo.scene-graph",
      version: 1,
      project: {
        id: id(input.projectId, "untitled-project"),
        name: text(input.name || "Untitled production", 120),
        duration: Number(duration.toFixed(3)),
        frameRate: clamp(input.frameRate, 12, LIMITS.fps),
        resolution: {
          width: Math.round(clamp(input.resolution?.width, 320, 7680)),
          height: Math.round(clamp(input.resolution?.height, 320, 4320))
        }
      },
      render: {
        quality: RENDER_QUALITY.has(input.render?.quality) ? input.render.quality : "preview",
        colorSpace: "srgb",
        alpha: Boolean(input.render?.alpha)
      },
      assets,
      shots,
      capabilities: {
        graphAvailable: true,
        previewRendererAvailable: false,
        generativeVfxAvailable: false,
        remoteMediaTransfer: false
      }
    };
    return freeze(graph);
  }

  function validateSceneGraph(graph) {
    const errors = [];
    if (!graph || graph.schema !== "begavo.scene-graph" || graph.version !== 1) errors.push("unsupported-schema");
    if (!graph || !graph.project || !Number.isFinite(graph.project.duration) || graph.project.duration <= 0) errors.push("invalid-project-duration");
    const projectDuration = Number.isFinite(graph?.project?.duration) ? graph.project.duration : 0;
    const shots = Array.isArray(graph?.shots) ? graph.shots : [];
    const assets = Array.isArray(graph?.assets) ? graph.assets : [];
    if (shots.length > LIMITS.shots) errors.push("too-many-shots");
    if (assets.length > LIMITS.assets) errors.push("too-many-assets");
    const shotIds = new Set();
    for (const shot of shots) {
      if (shotIds.has(shot.id)) errors.push("duplicate-shot-id:" + shot.id);
      shotIds.add(shot.id);
      if (!Number.isFinite(shot.start) || !Number.isFinite(shot.duration) || shot.start < 0 ||
          shot.duration <= 0 || shot.start + shot.duration > projectDuration + 0.001) errors.push("invalid-shot-range:" + shot.id);
      const layerIds = new Set();
      for (const layer of shot.layers || []) {
        if (layerIds.has(layer.id)) errors.push("duplicate-layer-id:" + shot.id + ":" + layer.id);
        layerIds.add(layer.id);
        if (layer.start < 0 || layer.end < layer.start || layer.end > shot.duration + 0.001) errors.push("invalid-layer-range:" + shot.id + ":" + layer.id);
      }
    }
    const assetIds = new Set();
    for (const asset of assets) {
      if (assetIds.has(asset.id)) errors.push("duplicate-asset-id:" + asset.id);
      assetIds.add(asset.id);
    }
    for (const shot of shots) {
      for (const layer of shot.layers || []) {
        if (layer.assetId && !assetIds.has(layer.assetId)) errors.push("missing-asset:" + layer.assetId);
      }
      if (shot.environmentId && !assetIds.has(shot.environmentId)) errors.push("missing-environment:" + shot.environmentId);
    }
    return Object.freeze({ valid: errors.length === 0, errors: Object.freeze(errors) });
  }

  function addShot(graph, shot) {
    const current = validateSceneGraph(graph);
    if (!current.valid) throw new TypeError("Cannot extend an invalid scene graph: " + current.errors.join(", "));
    if (graph.shots.length >= LIMITS.shots) throw new RangeError("Shot limit reached.");
    const next = createSceneGraph({
      projectId: graph.project.id, name: graph.project.name, duration: graph.project.duration,
      frameRate: graph.project.frameRate, resolution: graph.project.resolution,
      render: graph.render, assets: graph.assets, shots: [...graph.shots, shot]
    });
    const result = validateSceneGraph(next);
    if (!result.valid) throw new TypeError("Invalid shot: " + result.errors.join(", "));
    return next;
  }

  window.BEGAVO_SceneGraph = Object.freeze({
    version: 1, limits: LIMITS, createSceneGraph, validateSceneGraph, addShot
  });
})();
