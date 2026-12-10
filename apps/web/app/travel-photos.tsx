import Image from "next/image";

export type TravelPhoto = {
  src: string;
  label: string;
  alt: string;
  author: string;
  source: string;
  license: keyof typeof licenses;
};

const licenses = {
  "CC BY 4.0": "https://creativecommons.org/licenses/by/4.0/",
  "CC BY-SA 4.0": "https://creativecommons.org/licenses/by-sa/4.0/",
  "CC BY-SA 3.0": "https://creativecommons.org/licenses/by-sa/3.0/",
  "CC BY-SA 2.0": "https://creativecommons.org/licenses/by-sa/2.0/",
  "Public domain": "https://commons.wikimedia.org/wiki/Commons:Public_domain",
};

const commons = "https://commons.wikimedia.org/wiki/File:";

export const baliCliffs: TravelPhoto = {
  src: "/photos/bali-cliffs.webp",
  label: "Uluwatu, Bali",
  alt: "Rocky Uluwatu cliffs above the Indian Ocean at dusk",
  author: "Emma THERY",
  source: commons + "Cliff_at_Uluwatu_temple,_Bali.jpg",
  license: "CC BY-SA 4.0",
};

const baliTerraces: TravelPhoto = {
  src: "/photos/bali-rice-terraces.webp",
  label: "Jatiluwih, Bali",
  alt: "Green rice terraces and palms in Jatiluwih",
  author: "Globe-trotter",
  source: commons + "Rice_terraces_in_Jatiluwih,_Tabanan_Regency,_Bali,_Indonesia.jpg",
  license: "CC BY-SA 4.0",
};

const lakeBratan: TravelPhoto = {
  src: "/bali-lake-bratan.jpg",
  label: "Lake Bratan, Bali",
  alt: "Water temple on Lake Bratan",
  author: "Jack Merridew",
  source: commons + "Pura_Ulun_Danu_Bratan-Bali.jpeg",
  license: "Public domain",
};

export const destinationPhotos: Partial<Record<string, TravelPhoto>> = {
  DPS: baliTerraces,
  CGK: {
    src: "/photos/jakarta-skyline.webp",
    label: "Downtown Jakarta",
    alt: "High-rise buildings in downtown Jakarta",
    author: "Wishds",
    source: commons + "Downtown_Jakarta.jpg",
    license: "CC BY-SA 4.0",
  },
  UPG: {
    src: "/photos/makassar-waterfront.webp",
    label: "Losari, Makassar",
    alt: "The waterfront at Pantai Losari in Makassar",
    author: "Fhikri Latifi",
    source: commons + "Pantai_Losari_Makassar.jpg",
    license: "CC BY 4.0",
  },
  SUB: {
    src: "/photos/surabaya-city-hall.webp",
    label: "Surabaya City Hall",
    alt: "Surabaya City Hall and its landscaped grounds",
    author: "consigliere ivan (Yamin Nathaniel)",
    source: commons + "Surabaya_City_Hall_by_Yamin_Nathaniel.jpg",
    license: "CC BY-SA 2.0",
  },
};

const roomPhotos: readonly TravelPhoto[] = [
  {
    src: "/photos/hotel-junior-suite.webp",
    label: "Junior suite bedroom",
    alt: "A hotel suite with a double bed and seating area",
    author: "menumbing heritage hotel",
    source: commons + "Junior_Suite.jpg",
    license: "CC BY-SA 4.0",
  },
  {
    src: "/photos/hotel-island-room.webp",
    label: "Gili Trawangan guest room",
    alt: "A guest room at a resort on Gili Trawangan",
    author: "Ggwitak",
    source: commons + "Resort_Gili_trawangan_hotel.jpg",
    license: "CC BY-SA 4.0",
  },
  {
    src: "/photos/hotel-twin-suite.webp",
    label: "Twin suite bedroom",
    alt: "A suite with two double beds",
    author: "menumbing heritage hotel",
    source: commons + "Signature_Suite_-_Twin_Double_Beds.jpg",
    license: "CC BY-SA 4.0",
  },
];

export function demoRoomPhoto(id: string) {
  const index = Number.parseInt(id.slice(4, 8), 16) % roomPhotos.length;
  return roomPhotos[index];
}

const bathroom: TravelPhoto = {
  src: "/photos/hotel-bathroom.webp",
  label: "Suite bathroom",
  alt: "A hotel bathroom with a bathtub and separate glass shower",
  author: "Lavanda Green",
  source: commons + "Residential_Suite_Bathroom.jpg",
  license: "CC BY-SA 3.0",
};

const hotelExterior: TravelPhoto = {
  src: "/photos/hotel-exterior.webp",
  label: "Bali Dynasty Resort exterior",
  alt: "Exterior of the Bali Dynasty Resort",
  author: "Jácint Pászti",
  source: commons + "Bali_dinasty_hotel_-_panoramio.jpg",
  license: "CC BY-SA 3.0",
};

const hotelPavilion: TravelPhoto = {
  src: "/photos/hotel-pavilion.webp",
  label: "Inna Bali Heritage Hotel pavilion",
  alt: "Open-air pavilion at Inna Bali Heritage Hotel",
  author: "Davidelit",
  source: commons + "BaliHotelMeetingHall.jpg",
  license: "CC BY-SA 4.0",
};

const hotelPool: TravelPhoto = {
  src: "/photos/hotel-pool.webp",
  label: "Hotel pool in Seminyak",
  alt: "Outdoor swimming pool at a hotel in Seminyak",
  author: "Christophe95",
  source: commons + "Hotel_swimming_pool_in_Seminyak.jpg",
  license: "CC BY-SA 4.0",
};

const hotelPhotos: Partial<Record<string, TravelPhoto[]>> = {
  DPS: [hotelExterior, hotelPavilion],
  CGK: [{
    src: "/photos/jakarta-hotel.webp",
    label: "Hotel Borobudur Jakarta exterior",
    alt: "Hotel Borobudur Jakarta seen above trees and a landscaped wall",
    author: "Chainwit.",
    source: commons + "Central_Jakarta_-_Hotel_Borobudur_Jakarta_(2025)_-_img_01.jpg",
    license: "CC BY 4.0",
  }],
  SUB: [{
    src: "/photos/surabaya-hotel.webp",
    label: "Hotel Majapahit Surabaya exterior",
    alt: "White facade and entrance of Hotel Majapahit",
    author: "Davidelit",
    source: commons + "HotelMajapahit.jpg",
    license: "CC BY-SA 4.0",
  }],
  UPG: [{
    src: "/photos/makassar-hotel.webp",
    label: "Teraskita Hotel Makassar exterior",
    alt: "Teraskita Hotel Makassar tower viewed from street level at sunset",
    author: "Allvin Garamar",
    source: commons + "Teraskita_Hotel_Makassar.jpg",
    license: "CC BY-SA 4.0",
  }, {
    src: "/photos/makassar-restaurant.webp",
    label: "Canting Restaurant, Makassar",
    alt: "Seating and sign at the entrance to Canting Restaurant",
    author: "Allvin Garamar",
    source: commons + "Canting_Restaurant.jpg",
    license: "CC BY-SA 4.0",
  }],
};

export function hotelReferencePhotos(destination: string, amenities: string[]) {
  const photos = hotelPhotos[destination] ?? [];
  return destination === "DPS" && amenities.includes("pool") ? [...photos, hotelPool] : photos;
}

export const airportPhotos: Partial<Record<string, TravelPhoto>> = {
  DPS: {
    src: "/photos/bali-airport.webp",
    label: "Ngurah Rai Airport · International terminal",
    alt: "Interior of the international terminal at Ngurah Rai Airport",
    author: "Ardfeb",
    source: commons + "Terminal_Internasional_Bandara_Ngurah_Rai_Bali.jpg",
    license: "CC BY-SA 4.0",
  },
  CGK: {
    src: "/photos/jakarta-airport.webp",
    label: "Soekarno–Hatta Airport · Terminal 2",
    alt: "Roof and interior of the Terminal 2 departure hall",
    author: "Sam Hidayat",
    source: commons + "Interior_of_the_roof_of_the_departure_hall_of_Soekarno_Hatta_Airport_T2_(1).jpg",
    license: "CC BY-SA 4.0",
  },
  SUB: {
    src: "/photos/surabaya-airport.webp",
    label: "Juanda International Airport",
    alt: "Juanda Airport terminal with a Javanese joglo roof",
    author: "Gunawan Kartapranata",
    source: commons + "Juanda_Airport.jpg",
    license: "CC BY-SA 3.0",
  },
  UPG: {
    src: "/photos/makassar-airport.webp",
    label: "Sultan Hasanuddin Airport terminal",
    alt: "Interior of Sultan Hasanuddin International Airport terminal",
    author: "Davidelit",
    source: commons + "Sultan_Hasanuddin_International_Airport_Terminal.jpg",
    license: "CC BY-SA 4.0",
  },
};

export function roomGallery(gallery?: "double" | "family") {
  if (gallery === "double") return [roomPhotos[1], roomPhotos[0]];
  if (gallery === "family") return [roomPhotos[2], bathroom];
  return [];
}

export function propertyDestinationPhoto(code: string) {
  return code === "DPS" ? lakeBratan : destinationPhotos[code];
}

export function TravelImage({ photo, sizes, decorative = false, preload = false }: {
  photo: TravelPhoto; sizes: string; decorative?: boolean; preload?: boolean;
}) {
  return <Image src={photo.src} alt={decorative ? "" : photo.alt} sizes={sizes} fill preload={preload} />;
}

export function PhotoCredits() {
  const photos = [baliCliffs, lakeBratan, ...Object.values(destinationPhotos), ...roomPhotos, bathroom,
    ...Object.values(hotelPhotos).flat(), hotelPool, ...Object.values(airportPhotos)];
  return <details className="photo-credits">
    <summary>Photo credits</summary>
    <ul>{photos.map((photo) => photo && (
      <li key={photo.src}><a href={photo.source}>{photo.label}</a> by {photo.author} · <a href={licenses[photo.license]}>{photo.license}</a></li>
    ))}</ul>
    <p>Images are resized and cropped for display.</p>
  </details>;
}
