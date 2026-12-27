// Space cards pinned to Home or Health (a CARD block whose pinnedTab lists "Home" and/or "Health"):
// found in every live space (private ones too: pinning it was the owner's choice), re-read whenever a
// space changes. The Rust side keeps them in its index of spaces, so no space's blocks are loaded here.
import { normalizeBlock, loadSpaces, spacesApi, type Block, type Space } from "../data/spaces";
import { versions } from "../data/live.svelte";
import { untrack } from "svelte";

export interface PinnedCard {
  space: Space;
  card: Block;
}

class Pinned {
  cards = $state.raw<PinnedCard[]>([]);
  loaded = $state(false);

  track() {
    $effect(() => {
      versions.of("notion_spaces");
      versions.of("space_blocks");
      untrack(async () => {
        const [spaces, index] = await Promise.all([loadSpaces(), spacesApi.index()]);
        const pinsOf = new Map(index.map((x) => [x.id, x.pins]));
        const found: PinnedCard[] = [];
        for (const s of spaces.filter((x) => !x.isDeleted)) {
          for (const raw of pinsOf.get(s.id) ?? []) found.push({ space: s, card: normalizeBlock(raw) });
        }
        this.cards = found;
        this.loaded = true;
      });
    });
  }
  on = (tab: "Home" | "Health") => this.cards.filter((p) => p.card.pinnedTab.split(",").map((t) => t.trim()).includes(tab));
  /** Card ids as the phone stores them in each page's order: pinned_<id> on Home, space_<id> on Health. */
  homeIds = () => this.on("Home").map((p) => `pinned_${p.card.id}`);
  healthIds = () => this.on("Health").map((p) => `space_${p.card.id}`);
  byId = (id: string) => this.cards.find((p) => id.endsWith(p.card.id) && (id === `pinned_${p.card.id}` || id === `space_${p.card.id}`)) ?? null;
}
export const pinned = new Pinned();
