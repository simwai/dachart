/**
 * Where the active pane lands after the ticker row removes a chip.
 * Removing an earlier chip shifts the active one down a slot;
 * removing the active chip itself lands on the neighbour that slid
 * into its place (or the new last chip); removing a later chip
 * changes nothing. Pure so the row's one piece of index arithmetic
 * is testable without mounting the component.
 */
export function activeIndexAfterRemove(
  activeIndex: number,
  removedIndex: number,
  paneCountAfter: number,
): number {
  if (removedIndex < activeIndex) {
    return activeIndex - 1
  }
  if (removedIndex === activeIndex) {
    return Math.min(removedIndex, paneCountAfter - 1)
  }
  return activeIndex
}
