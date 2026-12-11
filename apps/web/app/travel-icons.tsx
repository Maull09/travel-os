const paths = {
  wifi: "M2 9a16 16 0 0 1 20 0M5 12a11 11 0 0 1 14 0M8 15a6 6 0 0 1 8 0M12 19h.01",
  pool: "M2 16c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2 2-2 4-2M2 21c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2 2-2 4-2M8 14V5a2 2 0 0 1 4 0m3 9V5a2 2 0 0 1 4 0M8 8h7m-7 4h7",
  meal: "M4 3v5a3 3 0 0 0 6 0V3M7 3v18m13 0V3c-4 2-5 5-5 9h5",
  parking: "M5 21V3h8a5 5 0 0 1 0 10H5",
  cooling: "M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 4l3 3 3-3M9 20l3-3 3 3",
  bath: "M2 12h20M4 12v3a5 5 0 0 0 5 5h6a5 5 0 0 0 5-5v-3M7 20l-1 2m11-2 1 2M6 12V5a2 2 0 0 1 4 0v1",
  shower: "M5 10l5-5a4 4 0 0 1 6 0l2 2M4 10l3 3 7-7-3-3M10 15l-1 2m5-3-1 3m5-5-1 3m-2 3-1 3m6-4-1 2",
  desk: "M3 8h18M5 8v13m14-13v13M4 13h16M13 13v4h6",
  fridge: "M5 3h14v18H5zM5 10h14M15 6v1m0 6v3",
  seat: "M5 12v-3a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v3M3 13a2 2 0 0 1 4 0v2h10v-2a2 2 0 0 1 4 0v5H3zM5 18v3m14-3v3",
  bed: "M3 18V7m0 6h18v5M3 11h7v2m0-4h8a3 3 0 0 1 3 3v1",
  guests: "M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2m15 0v-2a4 4 0 0 0-2-3.5M10 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z",
  size: "M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6M3 3l6 6m12 12-6-6",
  view: "M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
  pin: "M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Zm-8 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
  clock: "M12 8v4l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
  refund: "M4 5v5h5M4 10a8 8 0 1 1 1 7m7-9v4l3 2",
  star: "m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3Z",
  luggage: "M6 7h12v13H6zM9 7V4h6v3M9 10v7m6-7v7",
  train: "M6 3h12v14H6zM6 10h12M8 17l-2 4m10-4 2 4M9 14h.01m6 0h.01",
  coffee: "M3 8h13v5a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5Zm13 1h2a2 2 0 1 1 0 4h-2M3 21h17M8 3v2m4-2v2",
  gym: "M3 9v6m4-8v10m10-10v10m4-8v6M7 12h10",
  leaf: "M4 18c0-8 6-13 16-14 0 9-3 15-11 15H4Zm0 2 8-8",
  tv: "M3 5h18v13H3zM8 21h8m-4-3v3",
  safe: "M4 5h16v14H4zM14 12h3m-5 0a2.5 2.5 0 1 0-5 0 2.5 2.5 0 0 0 5 0Z",
  store: "M3 9h18l-2-5H5Zm2 0v11h14V9m-9 11v-6h4v6",
  room: "M4 21h16M7 21V4h10v17m-7-8h.01",
  external: "M13 5h6v6m0-6-9 9m6-1v6H5V8h6",
  check: "m5 12 4 4L19 6",
};

const facilityIcons: Partial<Record<string, keyof typeof paths>> = {
  wifi: "wifi", "wi-fi": "wifi", pool: "pool", breakfast: "meal", parking: "parking",
  "air conditioning": "cooling", "private bathroom": "bath", bathtub: "bath",
  "walk-in shower": "shower", desk: "desk", "mini fridge": "fridge", "seating area": "seat",
  "coffee shop": "coffee", restaurant: "meal", "food outlets": "meal", kettle: "coffee",
  "airport rail": "train", skytrain: "train", "luggage storage": "luggage", "baggage trolleys": "luggage",
  "fitness center": "gym", garden: "leaf", terrace: "leaf", "24-hour front desk": "clock",
  tv: "tv", safe: "safe", lounges: "seat", shops: "store", atms: "safe", "currency exchange": "safe",
  "nursing rooms": "guests", "children’s play areas": "guests", "prayer rooms": "room",
};

export function TravelIcon({ name }: { name: keyof typeof paths }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none"
    stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>;
}

export function FacilityIcon({ facility }: { facility: string }) {
  return <TravelIcon name={facilityIcons[facility.toLowerCase()] ?? "check"} />;
}
