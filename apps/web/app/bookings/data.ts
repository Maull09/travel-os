export type Booking = {
  id: string; status: string; totalIDR: number; holdStatus: string; paymentStatus: string; holdExpiresAt: string;
  lines: {itemId: string; kind: string; name: string; starts: string; ends: string; totalIDR: number;
    activity?: {venue:string;meetingAt?:string;startsAt:string;timezone:string}}[];
  timeline: {status: string; at: string}[];
  cancellationEligible?: boolean;
};

export const statusLabel = (status: string) => status.replaceAll("_", " ").replace(/^./, (letter) => letter.toUpperCase());
export const bookingPath = (id: string) => `/bookings/${encodeURIComponent(id)}`;

export const activeBooking = (booking: Booking) =>
  ["held", "payment_pending", "recovery_pending", "cancel_pending"].includes(booking.status)
  || /^(?:capture|refund):(intent|unknown)$/.test(booking.paymentStatus);
