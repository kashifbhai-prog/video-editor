import { useUiStore } from '../../store/uiStore';
import { previewEngine } from '../../engine/previewEngine';
import { layerGeometry, renderFrame2D, type CompositorFrame, type LayerGeometry } from '../../engine/compositor';
import { GLRenderer } from '../../engine/gl/glRenderer';
import { previewSurface } from '../../engine/previewSurface';
import type { PreviewQuality } from '../../types';

// ---------------------------------------------------------------------------
// Drawing the preview frame onto a visible 2D canvas. Shared by the desktop
// player and the mobile layout, so both use the same single WebGL2 context.
// ---------------------------------------------------------------------------

export const QUALITY_FACTOR: Record<PreviewQuality, number> = { full: 1, half: 0.5, quarter: 0.25 };

/** One WebGL2 context for the app's lifetime (null = unavailable → 2D fallback). */
let glRenderer: GLRenderer | null | undefined;
function getRenderer(): GLRenderer | null {
  if (glRenderer === undefined) {
    glRenderer = GLRenderer.create();
    if (!glRenderer) {
      previewSurface.backend = '2d';
      useUiStore
        .getState()
        .notify('WebGL2 is unavailable: the preview falls back to basic rendering (no colour grading, effects or shader transitions).', 'warning');
    }
  }
  return glRenderer;
}

/** Renders the engine's current layers at `px` and publishes the layer geometry for the transform overlay. */
export function drawPreviewFrame(ctx: CanvasRenderingContext2D, background: string, px: { width: number; height: number }) {
  const frame: CompositorFrame = { width: px.width, height: px.height, background, layers: previewEngine.getLayers() };
  const audioVisual = frame.layers.some((l) => l.kind === 'audio');
  const gl = audioVisual ? null : getRenderer();
  if (gl && gl.render(frame)) {
    // The GPU frame is copied onto the visible 2D canvas (one GPU blit).
    ctx.drawImage(gl.canvas, 0, 0);
    previewSurface.gpuStats = gl.stats;
    previewSurface.publish(px.width, px.height, gl.geometries);
    return;
  }
  renderFrame2D(ctx, frame);
  const geos = new Map<string, LayerGeometry>();
  for (const l of frame.layers) {
    const visuals = l.kind === 'visual' ? [l] : l.kind === 'transition' ? [l.from, l.to] : [];
    for (const v of visuals) if (v) geos.set(v.clipId, layerGeometry(v, px.width, px.height));
  }
  previewSurface.publish(px.width, px.height, geos);
}
