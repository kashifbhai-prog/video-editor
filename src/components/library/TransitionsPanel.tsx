import { useState } from 'react';
import { Trash2, Wand2 } from 'lucide-react';
import { DEFAULT_TRANSITION_DURATION, TRANSITIONS, type TransitionDef } from '../../engine/catalog';
import { useProjectStore } from '../../store/projectStore';
import {
  allCuts,
  applyTransitionToAllCuts,
  applyTransitionToSelection,
  removeAllTransitions,
  type AutoTransitionType,
} from '../../services/advancedEditing';
import { Button } from '../controls/Button';
import { Select } from '../controls/Select';
import { LIBRARY_DRAG_MIME, setDraggedLibraryItem } from '../timeline/dragStore';
import { GroupLabel, PanelHeader, PanelHint } from './PanelChrome';

const CATEGORIES = ['Basic', 'Wipe', 'Motion', 'Blur'] as const;

/** Two-panel demo: A (outgoing) underneath, B (incoming) animated on top while hovered. */
export function Demo({ def }: { def: TransitionDef }) {
  return (
    <div className="relative aspect-video overflow-hidden rounded-md bg-black">
      <div className={`absolute inset-0 bg-gradient-to-br from-[#4f8cff] to-[#22336b] ${def.type === 'fade' ? 'tr-demo tr-fade-out' : ''}`}>
        <span className="absolute left-1.5 top-1 text-[10px] font-bold text-white/80">A</span>
      </div>
      <div className={`tr-demo tr-${def.type === 'crossfade' ? 'cross' : def.type} absolute inset-0 bg-gradient-to-br from-[#ff8a4c] to-[#a8324a]`}>
        <span className="absolute bottom-1 right-1.5 text-[10px] font-bold text-white/80">B</span>
      </div>
    </div>
  );
}

/** "Every cut at once": one transition type (or a varied mix) on all touching clips. */
function AllCutsSection() {
  const [type, setType] = useState<AutoTransitionType>('crossfade');
  const [duration, setDuration] = useState(DEFAULT_TRANSITION_DURATION);
  const doc = useProjectStore((s) => s.document);
  // Re-rendered on every document change (doc above), so the count stays current.
  const cuts = allCuts().length;
  const existing = Object.keys(doc.transitions ?? {}).length;
  return (
    <div className="mx-3 mt-2.5 space-y-2 rounded-md border border-line p-2" data-testid="all-cuts">
      <div className="flex items-center gap-1 text-[11px] font-medium text-fg">
        <Wand2 size={12} className="text-accent" /> Add to all cuts
        <span className="ml-auto font-normal text-fg-subtle">
          {cuts} cut{cuts === 1 ? '' : 's'}
        </span>
      </div>
      <div className="flex gap-1.5">
        <Select<AutoTransitionType>
          ariaLabel="Transition for all cuts"
          className="min-w-0 flex-1"
          value={type}
          onChange={setType}
          options={[{ value: 'mixed', label: 'Mixed (varied)' }, ...TRANSITIONS.map((t) => ({ value: t.type, label: t.name }))]}
        />
        <Select<number>
          ariaLabel="Transition length"
          className="w-20"
          value={duration}
          onChange={setDuration}
          options={[0.3, 0.5, 0.8, 1, 1.5].map((v) => ({ value: v, label: `${v} s` }))}
        />
      </div>
      <div className="flex gap-1.5">
        <Button variant="primary" className="flex-1 px-1!" disabled={!cuts} onClick={() => applyTransitionToAllCuts(type, duration)} data-testid="apply-all-cuts">
          Apply to {cuts || 'all'} cut{cuts === 1 ? '' : 's'}
        </Button>
        <Button className="px-2!" disabled={!existing} onClick={removeAllTransitions} title="Remove every transition">
          <Trash2 size={12} /> All
        </Button>
      </div>
      {!cuts && <p className="text-[10px] leading-snug text-fg-subtle">A cut is where two clips touch on the same track. Split a clip or place clips end to end to make cuts.</p>}
    </div>
  );
}

export function TransitionsPanel() {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <PanelHeader title="Transitions" count={TRANSITIONS.length} />
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto pb-3">
        <AllCutsSection />
        <PanelHint>
          Drag a transition onto the cut between two touching clips, or select a clip and click a transition to apply it to its cut.
          Hover a tile to preview it.
        </PanelHint>
        {CATEGORIES.map((cat) => (
          <div key={cat}>
            <GroupLabel>{cat}</GroupLabel>
            <div className="grid grid-cols-2 gap-2 px-3">
              {TRANSITIONS.filter((t) => t.category === cat).map((def) => (
                <button
                  key={def.type}
                  type="button"
                  draggable
                  aria-label={`Transition ${def.name}`}
                  title={`${def.name} – drag onto a cut, or click to apply to the selected clip`}
                  onClick={() => applyTransitionToSelection(def.type)}
                  onDragStart={(e) => {
                    e.dataTransfer.setData(LIBRARY_DRAG_MIME, JSON.stringify({ kind: 'transition', type: def.type }));
                    e.dataTransfer.effectAllowed = 'copy';
                    setDraggedLibraryItem({ kind: 'transition', type: def.type });
                  }}
                  onDragEnd={() => setDraggedLibraryItem(null)}
                  className="group space-y-1 rounded-md p-1 text-left transition-colors hover:bg-hover"
                >
                  <Demo def={def} />
                  <div className="truncate px-0.5 text-[11px] text-fg">{def.name}</div>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
