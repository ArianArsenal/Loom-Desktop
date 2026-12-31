// A one-line row that scrolls sideways: the mouse wheel moves it left and right.
export function sideScroll(node: HTMLElement) {
  const onWheel = (e: WheelEvent) => {
    if (node.scrollWidth <= node.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    e.preventDefault();
    node.scrollLeft += e.deltaY;
  };
  node.addEventListener("wheel", onWheel, { passive: false });
  return () => node.removeEventListener("wheel", onWheel);
}
