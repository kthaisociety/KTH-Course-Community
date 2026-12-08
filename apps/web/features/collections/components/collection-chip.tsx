"use client";

import { MoreHorizontal } from "lucide-react";
import { usePopover } from "@/features/collections/hooks/use-popover";
import { useRenameDraft } from "@/features/collections/hooks/use-rename-draft";
import type { Collection } from "@/features/courses";

type Props = {
  collection: Collection;
  onOpen: () => void;
  onRename: (name: string) => void;
  onDelete: () => void;
  /**
   * True while this collection's detail is the one open below.
   *
   * Nothing needed this before #208, because opening a collection *replaced*
   * the chips. Now they persist as the page's navigation into collections, so
   * the open one has to say which it is — in both halves, `aria-current` and a
   * visual treatment.
   */
  active?: boolean;
};

/**
 * One collection as a chip in Saved's band — the strip's answer to
 * {@link CollectionTile}.
 *
 * `Course Community - Collections.dc.html` line 112 draws this row when the
 * artboard is embedded rather than shown as a page, which is how
 * `Course Community - Saved.dc.html` reaches collections at all. A chip is the
 * tile with everything but the name, the count and the menu taken out: the band
 * is a strip above a list of cards, not the page's subject, so course previews
 * would be the second-biggest thing on the screen.
 *
 * **It is 42px, not the artboard's 40.** The band it sits in is
 * `--cc-search-block-h` tall and holds Explore's 42px search bar on the other
 * page, and #208's whole purpose is that the two bands agree. `CollectionsStrip`
 * carries the argument and the constant.
 *
 * The menu and the rename draft are the chip's own state for the reason the
 * tile's are — a deleted collection unmounts its instance, and state the parent
 * held keyed by id would have to be cleaned up by hand.
 */
export function CollectionChip({
  collection,
  onOpen,
  onRename,
  onDelete,
  active = false,
}: Props) {
  const menu = usePopover();
  const renaming = useRenameDraft(collection.name, onRename);

  return (
    <div
      data-active={active || undefined}
      /*
        The app's existing selected idiom rather than a new one:
        `--cc-checked-tint` under a `--cc-brand` border is what this codebase
        already means by "this one is on".
      */
      className={`relative box-border flex h-[42px] flex-none items-center gap-[9px] whitespace-nowrap rounded-[4px] border px-3 ${
        active
          ? "border-cc-brand bg-cc-checked-tint"
          : "border-cc-rule bg-cc-surface hover:border-cc-hov"
      }`}
    >
      {/* The whole chip opens the collection, as the artboard's does. A button
          covering it keeps the name and count as text rather than nesting a
          second control inside a control. */}
      {renaming.isRenaming ? null : (
        <button
          type="button"
          onClick={onOpen}
          aria-label={`Open collection ${collection.name}`}
          aria-current={active ? "true" : undefined}
          className="absolute inset-0 cursor-pointer rounded-[4px]"
        />
      )}

      {renaming.isRenaming ? (
        <input
          // biome-ignore lint/a11y/noAutofocus: Rename put the caret here, as the artboard's own autoFocus does.
          autoFocus
          aria-label="Collection name"
          value={renaming.draft}
          onChange={(event) => renaming.change(event.target.value)}
          onBlur={renaming.commit}
          onKeyDown={renaming.onKeyDown}
          className="box-border h-[26px] w-[120px] rounded-[4px] border border-cc-brand bg-cc-surface px-[7px] font-semibold text-[13px] text-cc-ink outline-none"
        />
      ) : (
        <span className="pointer-events-none max-w-[160px] truncate font-semibold text-[13px]">
          {collection.name}
        </span>
      )}

      <span className="pointer-events-none font-mono text-[11px] text-cc-dim2">
        {collection.courseCodes.length}
      </span>

      <div className="relative flex-none">
        <button
          ref={menu.triggerRef}
          type="button"
          onClick={menu.toggle}
          aria-label={`More actions for ${collection.name}`}
          aria-haspopup="menu"
          aria-expanded={menu.isOpen}
          title={`More actions for ${collection.name}`}
          className="flex size-[22px] cursor-pointer items-center justify-center rounded-[4px] text-cc-dim hover:bg-cc-pill"
        >
          <MoreHorizontal size={15} aria-hidden />
        </button>

        {menu.isOpen ? (
          <div
            ref={menu.panelRef}
            role="menu"
            aria-label={`Actions for ${collection.name}`}
            className="absolute top-[30px] right-0 z-20 w-[150px] rounded-[4px] border border-cc-rule2 bg-cc-surface p-1 shadow-[0_8px_24px_rgba(20,30,45,.14)]"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                menu.close();
                renaming.start();
              }}
              className="block w-full cursor-pointer rounded-[4px] px-[9px] py-2 text-left text-[12.5px] text-cc-ink2 hover:bg-cc-pill"
            >
              Rename
            </button>
            {/* The artboard's own pair — `#a4402a` on a `#fdf3ef` hover — which
                is `--cc-danger-ink` over `--cc-danger-tint`. Not a `color-mix`
                against `--cc-danger`: dark states the tint as alpha over the
                page, so no percentage of the solid reaches it. See the
                panel-tint note in `globals.css`. */}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                menu.close();
                onDelete();
              }}
              className="block w-full cursor-pointer rounded-[4px] px-[9px] py-2 text-left text-[12.5px] text-cc-danger-ink hover:bg-cc-danger-tint"
            >
              Delete
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
