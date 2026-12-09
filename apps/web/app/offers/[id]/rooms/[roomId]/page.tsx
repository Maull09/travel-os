import { notFound, redirect } from "next/navigation";
import { catalogRequest, pickParams, searchHref, stayFields, type OfferOverview } from "../../../../marketplace";

export default async function RoomLink({ params, searchParams }: PageProps<"/offers/[id]/rooms/[roomId]">) {
  const [{ id, roomId }, query] = await Promise.all([params, searchParams]);
  const propertyPath = `/offers/${encodeURIComponent(id)}`;
  const offer = await catalogRequest<OfferOverview>(`${propertyPath}/overview`);
  if (offer?.kind !== "hotel" || !offer.rooms.some((room) => room.id === roomId)) notFound();

  const context = pickParams(query, [...stayFields, "back", "draft", "replace"]);
  redirect(`${searchHref(propertyPath, context)}#room-${encodeURIComponent(roomId)}`);
}
