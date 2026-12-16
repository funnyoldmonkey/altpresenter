import { create } from "zustand";
import { api } from "@renderer/lib/api";
import { describeError } from "@renderer/lib/utils";
import { normalizeYoutubeQuery } from "@shared/youtube-search";
import type { YoutubeSearchResult } from "@shared/types/youtube";

type YoutubeSearchState = {
  /** The query the results are for (not what is being typed). */
  query: string;
  items: YoutubeSearchResult["items"];
  page: number;
  hasMore: boolean;
  /** A first page or a next one is on its way. */
  loading: boolean;
  error: string | null;
  /** The result the operator picked, highlighted in the list. */
  pickedId: string | null;
};

const INITIAL: YoutubeSearchState = { query: "", items: [], page: 0, hasMore: false, loading: false, error: null, pickedId: null };

/** The in-app YouTube search (owner, 2026-12-16), kept while Settings is closed and reopened, like the link lookup. */
export const useYoutubeSearchStore = create<YoutubeSearchState>(() => INITIAL);

/** Each search or next page gets a number: an answer to an older one (a slow page while a new search was typed) is
 *  dropped instead of mixing two searches' results. */
let seq = 0;

/** A new search: page 1 of `raw`, replacing whatever was listed. */
export async function searchYoutubeVideos(raw: string, failedLabel: string): Promise<void> {
  const query = normalizeYoutubeQuery(raw);
  if (!query) return;
  const mine = ++seq;
  useYoutubeSearchStore.setState({ ...INITIAL, query, loading: true });
  try {
    const result = await api.youtube.search(query, 1);
    if (mine !== seq) return;
    useYoutubeSearchStore.setState({ items: result.items, page: 1, hasMore: result.hasMore, loading: false });
  } catch (error) {
    if (mine !== seq) return;
    useYoutubeSearchStore.setState({ loading: false, error: describeError(error, failedLabel) });
  }
}

/** The next page of the current search, as the list scrolls to its end. Nothing while one is loading. */
export async function loadMoreYoutubeVideos(failedLabel: string): Promise<void> {
  const state = useYoutubeSearchStore.getState();
  if (state.loading || !state.hasMore || !state.query) return;
  const mine = ++seq;
  const page = state.page + 1;
  useYoutubeSearchStore.setState({ loading: true, error: null });
  try {
    const result = await api.youtube.search(state.query, page);
    if (mine !== seq) return;
    const known = new Set(useYoutubeSearchStore.getState().items.map((item) => item.id));
    useYoutubeSearchStore.setState((current) => ({
      items: [...current.items, ...result.items.filter((item) => !known.has(item.id))],
      page,
      hasMore: result.hasMore,
      loading: false,
    }));
  } catch (error) {
    if (mine !== seq) return;
    useYoutubeSearchStore.setState({ loading: false, error: describeError(error, failedLabel) });
  }
}

export function pickYoutubeResult(id: string): void {
  useYoutubeSearchStore.setState({ pickedId: id });
}

/** A link pasted by hand is looked up instead: no result stays marked as the chosen one. */
export function unpickYoutubeResult(): void {
  useYoutubeSearchStore.setState({ pickedId: null });
}

export function clearYoutubeSearch(): void {
  seq += 1;
  useYoutubeSearchStore.setState(INITIAL);
}
