export type Preferences = {
  origin: string;
  destination: string;
  departure: string;
  return_date: string;
  adults: number | null;
  budget: number | null;
  rooms: number;
  cabin: "economy" | "business";
  nonstop: boolean;
  include_activity: boolean;
  activity_date: string;
  activity_category: "" | "nature" | "culture" | "sightseeing";
  activity_children: number;
};

export type Flight = {
  id: string;
  airline: string;
  number: string;
  origin: string;
  destination: string;
  departure: string;
  arrival: string;
  originZone: string;
  destinationZone: string;
  stops: number;
  partyTotalIDR: number;
};

export type Proposal = {
  outbound: Flight;
  inbound: Flight;
  stay: { id: string; roomID: string; name: string; room: string; totalIDR: number;
    checkInTime: string | null; checkOutTime: string | null };
  total: number;
  reason: string;
  activity?: {id:string; package:string; slot:string; name:string; packageName:string; venue:string;
    startsAt:string; meetingAt?:string; endsAt:string; timezone:string; visitDate:string; totalIDR:number} | null;
};

export type PlanResult = {
  kind: "result";
  status: "clarify" | "confirm" | "ready" | "unknown" | "constraints" | "schedule" | "unavailable"
    | "transfer_review" | "activity_unavailable" | "activity_conflict";
  preferences: { [K in keyof Preferences]: Preferences[K] | null };
  questions: string[];
  proposals: Proposal[];
  retryable: boolean;
};

export type PlanEvent = PlanResult | { kind: "progress"; stage: "search" | "compare" };
