import { useState } from "react";
import { Check, Upload } from "lucide-react";
import { useProjectStore } from "../store/projectStore";
import { ASPECT_RATIOS, aspectToNumber } from "../utils/canvas";
import { SampleVideoButton } from "../components/media/SampleVideoButton";
import type { AspectRatio, ResolutionPreset } from "../types";
import { cn } from "../utils/cn";
import { LogoMark } from "./MobileBars";
import { importAndAdd } from "./mobileActions";
import { useMobileStore } from "./mobileStore";

// ---------------------------------------------------------------------------
// First step of a new (empty) project on a phone: choose the shape of the video
// before adding anything, like the "new project" screen of phone editors.
// ---------------------------------------------------------------------------

const DONE_KEY = "cutistic:mobileCanvasSet";

/** Whether this project already went through the setup screen. */
export function canvasSetupDone(projectId: string): boolean {
  try {
    return localStorage.getItem(DONE_KEY) === projectId;
  } catch {
    return true;
  }
}

function markDone(projectId: string) {
  try {
    localStorage.setItem(DONE_KEY, projectId);
  } catch {
    /* ignore */
  }
}

const SHAPES: Record<AspectRatio, { title: string; use: string }> = {
  "16:9": { title: "Landscape", use: "YouTube, Facebook" },
  "9:16": { title: "Vertical", use: "Shorts, Reels, TikTok" },
  "1:1": { title: "Square", use: "Instagram post" },
  "4:5": { title: "Portrait", use: "Instagram, Facebook post" },
};

const QUALITIES: { value: ResolutionPreset; label: string }[] = [
  { value: "720p", label: "720p" },
  { value: "1080p", label: "1080p" },
  { value: "2160p", label: "4K" },
];

export function CanvasSetup({ onDone }: { onDone: () => void }) {
  const projectId = useProjectStore((s) => s.projectId);
  const canvas = useProjectStore((s) => s.document.canvas);
  const setAspect = useProjectStore((s) => s.setAspectRatio);
  const setResolution = useProjectStore((s) => s.setResolution);
  const [fill, setFill] = useState(true);
  const vertical = canvas.aspectRatio !== "16:9";

  const finish = () => {
    markDone(projectId);
    // Videos added next fill the frame (no black bars) when the shape isn't landscape.
    useMobileStore.setState({ fillNextClips: vertical && fill });
    onDone();
  };

  return (
    <div
      className="m-root fixed inset-0 z-40 flex flex-col overflow-y-auto bg-app text-fg landscape:flex-row"
      data-testid="m-canvas-setup"
    >
      {/* Landscape: shapes on the left, options and buttons on the right. */}
      <div className="flex shrink-0 flex-col landscape:min-w-0 landscape:flex-1 landscape:overflow-y-auto landscape:pb-4">
        <div className="flex shrink-0 items-center gap-2 px-4 pt-4">
          <LogoMark size={30} />
          <div>
            <h1 className="text-[20px] font-bold leading-tight">New video</h1>
            <p className="text-[13px] text-fg-muted">
              Choose the shape first. You can change it later in Canvas.
            </p>
          </div>
        </div>

        <div
          className="grid shrink-0 grid-cols-2 gap-3 px-4 pt-4 landscape:grid-cols-4"
          role="radiogroup"
          aria-label="Video shape"
        >
          {ASPECT_RATIOS.map((a) => {
            const r = aspectToNumber(a.value);
            const w = r >= 1 ? 64 : 64 * r;
            const h = r >= 1 ? 64 / r : 64;
            const active = canvas.aspectRatio === a.value;
            return (
              <button
                key={a.value}
                type="button"
                role="radio"
                aria-checked={active}
                data-testid={`m-setup-${a.value}`}
                onClick={() => setAspect(a.value)}
                className={cn(
                  "relative flex flex-col items-center gap-2 rounded-2xl border-2 px-2 pb-3 pt-4 text-center",
                  active
                    ? "border-accent bg-accent-soft"
                    : "border-line bg-panel",
                )}
              >
                {active && (
                  <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-accent text-white">
                    <Check size={14} strokeWidth={3} />
                  </span>
                )}
                <span className="flex h-[68px] items-center justify-center">
                  <span
                    className={cn(
                      "rounded-md border-[3px]",
                      active
                        ? "border-accent bg-accent/20"
                        : "border-fg-muted bg-panel-3",
                    )}
                    style={{ width: w, height: h }}
                  />
                </span>
                <span
                  className={cn(
                    "text-[17px] font-bold",
                    active ? "text-accent" : "text-fg",
                  )}
                >
                  {a.label}
                </span>
                <span className="text-[13px] font-semibold leading-none">
                  {SHAPES[a.value].title}
                </span>
                <span className="text-[12px] leading-tight text-fg-muted">
                  {SHAPES[a.value].use}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="flex flex-1 flex-col landscape:w-[290px] landscape:flex-none landscape:overflow-y-auto landscape:border-l landscape:border-line landscape:bg-panel">
        <div className="shrink-0 space-y-3 px-4 pt-4">
          {vertical && (
            <button
              type="button"
              role="switch"
              aria-checked={fill}
              data-testid="m-setup-fill"
              onClick={() => setFill(!fill)}
              className="flex w-full items-center justify-between gap-3 rounded-xl bg-panel px-3 py-3 text-left"
            >
              <span>
                <span className="block text-[14px] font-medium">
                  Fill the frame
                </span>
                <span className="block text-[12px] text-fg-muted">
                  Wide videos are cropped to fill the shape – no black bars.
                </span>
              </span>
              <span
                className={cn(
                  "relative h-7 w-12 shrink-0 rounded-full transition-colors",
                  fill ? "bg-accent" : "bg-panel-3",
                )}
              >
                <span
                  className={cn(
                    "absolute top-1 h-5 w-5 rounded-full bg-white transition-all",
                    fill ? "left-6" : "left-1",
                  )}
                />
              </span>
            </button>
          )}
          <div>
            <div className="mb-1.5 text-[13px] text-fg-muted">Quality</div>
            <div className="flex gap-1.5">
              {QUALITIES.map((q) => (
                <button
                  key={q.value}
                  type="button"
                  onClick={() => setResolution(q.value)}
                  className={cn(
                    "h-10 flex-1 rounded-lg text-[14px]",
                    canvas.resolution === q.value
                      ? "bg-accent font-semibold text-white"
                      : "bg-panel text-fg",
                  )}
                >
                  {q.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="m-safe-bottom mt-auto shrink-0 space-y-1 px-4 pb-4 pt-5">
          <button
            type="button"
            data-testid="m-setup-add"
            onClick={() => {
              finish();
              void importAndAdd();
            }}
            className="flex h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-accent text-[16px] font-semibold text-white active:bg-accent-hover"
          >
            <Upload size={19} />
            Add video or photos
          </button>
          <div onClick={finish}>
            <SampleVideoButton />
          </div>
          <button
            type="button"
            data-testid="m-setup-skip"
            onClick={finish}
            className="h-10 w-full text-[13px] text-fg-muted"
          >
            Start with an empty project
          </button>
        </div>
      </div>
    </div>
  );
}
