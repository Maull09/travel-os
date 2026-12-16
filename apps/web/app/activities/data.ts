import { baliCliffs, destinationPhotos } from "../travel-photos";

export type Activity = {
  id: string; name: string; destination: string; city: string; category: string;
  format: "fixed_date" | "scheduled"; venue: string; timezone: string; imageKey: string;
  startingAdultIDR?: number;
};

export type ActivitySlot = {
  id: string; visitDate: string; startsAt: string; endsAt: string; meetingAt?: string;
  status: "available" | "sold_out" | "ineligible";
  adultIDR: number; childIDR?: number; partyTotalIDR?: number; cancellation: string; policyVersion: number;
};

export type ActivityPackage = {
  id: string; name: string; inclusions: string[]; eligibility: string; redemption: string;
  cancellation: string; policyVersion: number; slots: ActivitySlot[];
};

export type ActivityDetail = Activity & {
  description: string; meetingPoint: string; operatingHours: string; packages: ActivityPackage[];
};

export const categories = [["nature", "Nature"], ["culture", "Culture"], ["sightseeing", "Sightseeing"]];

export function activityPhoto(key: string) {
  return [baliCliffs, ...Object.values(destinationPhotos)].find(photo => photo?.src === `/photos/${key}.webp`);
}

export function activityFormat(activity: Activity) {
  return activity.format === "scheduled" ? "Scheduled experience" : "Fixed-date admission";
}
