import { useState } from 'react';
import { ExternalLink, Music2, Search } from 'lucide-react';
import { track } from '../../services/analytics';

/** Pixabay's own music search page for a query (or its music home page). */
export function pixabayMusicUrl(query: string): string {
  const q = query.trim().replace(/\s+/g, ' ');
  return q ? `https://pixabay.com/music/search/${encodeURIComponent(q)}/` : 'https://pixabay.com/music/';
}

const YOUTUBE_AUDIO_LIBRARY = 'https://www.youtube.com/audiolibrary';

/**
 * Audio panel: search free music on Pixabay. Pixabay has no music API, so the
 * search opens Pixabay's own site in a new tab; the user downloads a track there
 * and drops the file into Cutistic. Nothing is downloaded or hosted by us.
 */
export function FreeMusicSearch() {
  const [query, setQuery] = useState('');
  const search = () => {
    window.open(pixabayMusicUrl(query), '_blank', 'noopener,noreferrer');
    // Only that a search happened – never what was searched.
    track('pixabay_music_search');
  };
  return (
    <div className="space-y-2 border-b border-line p-3" data-testid="free-music">
      <div className="flex items-center gap-1.5 text-[11px] font-medium text-fg">
        <Music2 size={12} className="text-accent" /> Free music from Pixabay
      </div>
      <form
        className="flex gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          search();
        }}
      >
        <input
          type="text"
          enterKeyHint="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="e.g. happy piano, cinematic, lo-fi"
          aria-label="Search music on Pixabay"
          className="field min-w-0 flex-1"
        />
        <button
          type="submit"
          className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md bg-accent px-2.5 text-[11px] font-semibold text-white hover:bg-accent-hover"
          title="Opens Pixabay's music search in a new tab"
        >
          <Search size={12} /> Search Pixabay <ExternalLink size={11} />
        </button>
      </form>
      <p className="text-[10px] leading-relaxed text-fg-subtle">
        Opens pixabay.com (a separate website) in a new tab. Download a track there, then drop the file into the Audio panel below. Check the license on each
        track's page before you publish. Also free:{' '}
        <a href={YOUTUBE_AUDIO_LIBRARY} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline" onClick={() => track('youtube_audio_library_open')}>
          YouTube Audio Library
        </a>
        .
      </p>
    </div>
  );
}
