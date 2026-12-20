// ---------------------------------------------------------------------------
// Orientation of decoded frames.
//
// Phone videos are often stored sideways (or upside down) with a rotation
// tag in the file. <video> – and so the preview – applies the tag; frames
// from WebCodecs come out as stored. Export draws such frames upright first,
// so they match the preview.
// ---------------------------------------------------------------------------

/**
 * Draws `src` (a frame as stored) upright onto a canvas of the displayed size
 * `width`×`height`: rotated clockwise by `rotation` degrees, then mirrored if `flip`
 * (the order mediabunny and the MP4 matrix use).
 */
export function drawOriented(
  g: OffscreenCanvasRenderingContext2D,
  src: CanvasImageSource,
  rotation: number,
  flip: boolean,
  width: number,
  height: number,
) {
  const sideways = rotation % 180 !== 0;
  // Size of the stored frame, scaled so that after turning it fills the canvas.
  const w = sideways ? height : width;
  const h = sideways ? width : height;
  g.save();
  g.translate(width / 2, height / 2);
  if (flip) g.scale(-1, 1);
  g.rotate((rotation * Math.PI) / 180);
  g.drawImage(src, -w / 2, -h / 2, w, h);
  g.restore();
}

/** Turns stored frames upright on a canvas that is reused from frame to frame. */
export class FrameOrienter {
  private canvas: OffscreenCanvas | null = null;
  private ctx: OffscreenCanvasRenderingContext2D | null = null;
  /** The upright frame (valid until the next call). */
  draw(src: CanvasImageSource, rotation: number, flip: boolean, width: number, height: number): OffscreenCanvas {
    if (!this.canvas || this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas = new OffscreenCanvas(width, height);
      this.ctx = this.canvas.getContext('2d')!;
    }
    const g = this.ctx!;
    g.clearRect(0, 0, width, height);
    drawOriented(g, src, rotation, flip, width, height);
    return this.canvas;
  }
}
