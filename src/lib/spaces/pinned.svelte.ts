// Space cards pinned to Home or Health (a CARD block whose pinnedTab lists "Home" and/or "Health"):
// found in every live space (private ones too: pinning it was the owner's choice), re-read whenever a space changes.
import { flatten, loadBlocks, loadSpaces, type Block, type Space } from "../data/spaces";
import { versions } from "../data/live.svelte";
import { untrack } from "svelte";

export interface PinnedCard {
  space: Space;
  card: Block;
}

class Pinned {
  cards = $state<PinnedCard[]>([]);
  loaded = $state(false);

  track() {
    $effect(() => {
      versions.of("notion_spaces");
      versions.of("space_blocks");
      untrack(async () => {
        const spaces = (await loadSpaces()).filter((s) => !s.isDeleted);
        const found: PinnedCard[] = [];
        for (const s of spaces) {
          for (const { block } of flatten(await loadBlocks(s.id))) {
            if (block.type === "CARD" && block.pinnedTab.trim()) found.push({ space: s, card: block });
          }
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
