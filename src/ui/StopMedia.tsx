/* eslint-disable @next/next/no-img-element -- pictures come through our own photo and thumbnail routes */
import type { ItemKind, Journey } from "@/domain/types";
import { KIND_LABEL } from "./badges";
import { Icon, KIND_ICON } from "./Icon";

/*
 * The picture at the start of a stop's row: what the place looks like. Since
 * the photo route only returns pictures confirmed to show the place (or a
 * stand-in for the destination), this is information, not decoration.
 *
 * - Stays, activities and food get the photo; flights and transfers keep
 *   their icon tile, since a plane picture says nothing a plane icon doesn't.
 * - The kind stays readable on the photo as a small badge, so recognising a
 *   row never depends on the picture.
 * - Space is reserved, and the kind's icon sits under the photo, so the first lookup shows a
 *   placeholder and nothing moves when the picture arrives.
 * - alt="": the row's title already names the place.
 *
 * No hooks, so the app's rows and the viewing link's server-drawn rows share it.
 */

/** Kinds whose row shows the place's picture. */
export const PICTURED: ReadonlySet<ItemKind> = new Set(["stay", "activity", "food"]);

export function StopMedia({ kind, src, mode }: { kind: ItemKind; src?: string | null; mode?: Journey["mode"] }) {
  const icon = mode && mode !== "flight" && mode !== "other" ? mode : KIND_ICON[kind];
  if (!src || !PICTURED.has(kind)) {
    return (
      <span className="chip relative flex size-(--itinerary-thumb) shrink-0 items-center justify-center rounded-sm border border-line text-muted" title={KIND_LABEL[kind]}>
        <Icon name={icon} className="size-5" />
      </span>
    );
  }
  return (
    <span className="relative size-(--itinerary-thumb) shrink-0">
      <span className="absolute inset-0 flex items-center justify-center overflow-hidden rounded-sm bg-sunken text-muted">
        <Icon name={KIND_ICON[kind]} className="size-6" />
        <img src={src} alt="" width={48} height={48} loading="lazy" decoding="async" className="absolute inset-0 size-full object-cover" />
      </span>
      <span className="chip absolute -right-1 -bottom-1 flex size-5 items-center justify-center rounded-sm bg-surface text-ink ring-2 ring-canvas" title={KIND_LABEL[kind]}>
        <Icon name={KIND_ICON[kind]} className="size-3.5" />
      </span>
    </span>
  );
}
