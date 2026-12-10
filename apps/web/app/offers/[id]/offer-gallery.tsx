"use client";

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { TravelImage, type TravelPhoto } from "../../travel-photos";

const swipeDistance = 40;
const wheelPause = 180;

export function OfferGallery({ items, className, label }: {
  items: { photo: TravelPhoto; caption: string }[]; className: string; label: string;
}) {
  const id = useId();
  const [selected, setSelected] = useState(0);
  const gallery = useRef<HTMLDivElement>(null);
  const dots = useRef<HTMLDivElement>(null);
  const dragStart = useRef<{ x: number; y: number } | null>(null);
  const wheelGesture = useRef({ lastAt: -Infinity, distance: 0, moved: false });
  const current = selected < items.length ? selected : 0;
  const hasChoices = items.length > 1;

  const selectPhoto = useCallback((index: number) => {
    setSelected(index);
    const row = dots.current;
    const dot = row?.children.item(index);
    if (!row || !dot) return;
    const bounds = row.getBoundingClientRect();
    const target = dot.getBoundingClientRect();
    if (target.left < bounds.left) row.scrollBy({ left: target.left - bounds.left });
    else if (target.right > bounds.right) row.scrollBy({ left: target.right - bounds.right });
  }, []);

  const movePhoto = useCallback((direction: number) => {
    const next = current + direction;
    if (next < 0 || next >= items.length) return null;
    selectPhoto(next);
    return next;
  }, [current, items.length, selectPhoto]);

  useEffect(() => {
    const element = gallery.current;
    if (!element || !hasChoices) return;

    function scrollPhoto(event: WheelEvent) {
      if (event.ctrlKey || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
      const row = dots.current;
      if (row && row.scrollWidth > row.clientWidth && event.target instanceof Node && row.contains(event.target)) return;

      event.preventDefault();
      const gesture = wheelGesture.current;
      // Consume a horizontal gesture once, including its trailing momentum events.
      if (event.timeStamp - gesture.lastAt > wheelPause || (gesture.moved && gesture.distance * event.deltaX < 0)) {
        gesture.distance = 0;
        gesture.moved = false;
      }
      gesture.lastAt = event.timeStamp;
      if (gesture.moved) return;
      gesture.distance += event.deltaMode === 0 ? event.deltaX : event.deltaX * 40;
      if (Math.abs(gesture.distance) < swipeDistance) return;
      gesture.moved = true;
      movePhoto(gesture.distance > 0 ? 1 : -1);
    }

    element.addEventListener("wheel", scrollPhoto, { passive: false });
    return () => element.removeEventListener("wheel", scrollPhoto);
  }, [hasChoices, movePhoto]);

  if (!items.length) return null;
  const { photo, caption } = items[current];
  const sizes = className === "room-gallery" ? "(max-width: 767px) 90vw, 300px" : "(max-width: 767px) 95vw, 820px";

  function handleArrowKey(event: KeyboardEvent<HTMLDivElement>) {
    if (!hasChoices || event.altKey || event.ctrlKey || event.metaKey ||
      (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
    event.preventDefault();
    const next = movePhoto(event.key === "ArrowRight" ? 1 : -1);
    if (next === null || !(event.target instanceof HTMLButtonElement)) return;
    const dot = dots.current?.children.item(next);
    if (dot instanceof HTMLButtonElement) dot.focus({ preventScroll: true });
  }

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (!hasChoices || !event.isPrimary || event.button !== 0) return;
    dragStart.current = { x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function finishDrag(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || !dragStart.current) return;
    const { x, y } = dragStart.current;
    dragStart.current = null;
    const horizontal = event.clientX - x;
    const vertical = event.clientY - y;
    if (Math.abs(horizontal) < swipeDistance || Math.abs(horizontal) <= Math.abs(vertical)) return;
    movePhoto(horizontal < 0 ? 1 : -1);
  }

  return <div ref={gallery} className={`offer-gallery ${className}`} role="region" aria-label={label} onKeyDown={handleArrowKey}>
    <figure id={id} className="detail-photo">
      <div className="detail-photo-frame" data-swipeable={hasChoices || undefined} tabIndex={hasChoices ? 0 : undefined}
        role={hasChoices ? "group" : undefined} aria-label={hasChoices ? "Gallery photo" : undefined}
        aria-keyshortcuts={hasChoices ? "ArrowLeft ArrowRight" : undefined}
        onPointerDown={startDrag} onPointerUp={finishDrag}
        onLostPointerCapture={() => { dragStart.current = null; }}
        onDragStart={(event) => { if (hasChoices) event.preventDefault(); }}>
        <TravelImage photo={photo} sizes={sizes} />
      </div>
      <figcaption aria-live="polite">{caption}</figcaption>
    </figure>
    {hasChoices && <div ref={dots} className="gallery-dots" role="group" aria-label="Choose a photo">
      {items.map(({ photo, caption }, index) => (
        <button key={photo.src} type="button" className="secondary-button"
          aria-label={`Photo ${index + 1} of ${items.length}: ${caption}`} aria-controls={id}
          aria-current={index === current ? "true" : undefined} onClick={() => selectPhoto(index)} />
      ))}
    </div>}
  </div>;
}
