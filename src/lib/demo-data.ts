import type {
  AppSettings,
  MerchOrder,
  MerchProduct,
  Photographer,
  RaceEvent,
  RacePhoto,
  RunningClub,
  UnlockRequest
} from "@/types/database";

export const DEMO_SETTINGS: AppSettings = {
  id: 1,
  brand_name: "Team Bicolano Runner",
  slogan: "WE RUN. WE SHOOT.",
  watermark_enabled: true,
  auto_archive_days: 90,
  team_gcash_name: "Team Bicolano Runner (Mike)",
  team_gcash_number: "0917-000-0000",
  team_gcash_qr_url: null,
  tip_presets: [20, 50, 100],
  high_res_price: 75,
  bundle_price: 199,
  delivery_fee: 120,
  free_shipping_min: 1200,
  sponsor_title: "Mayon Trail & Gear Hub",
  sponsor_body: "Show your Bicolano Runner download for 10% off hydration gear in Legazpi.",
  sponsor_code: "BICOLRUN10",
  sponsor_active: true
};

export const DEMO_PHOTOGRAPHERS: Photographer[] = [
  {
    id: "11111111-1111-4111-8111-111111111101",
    auth_user_id: null,
    name: "Mike",
    handle: "@mikeshoots",
    email: "mike@bicolanorunner.ph",
    role: "super_admin",
    primary_beat: "Pre-dawn road & finish sprints",
    gcash_number: "0917-000-0001",
    gcash_qr_url: null,
    is_active: true
  },
  {
    id: "11111111-1111-4111-8111-111111111102",
    auth_user_id: null,
    name: "Jenneth",
    handle: "@jennethruns",
    email: "jenneth@bicolanorunner.ph",
    role: "photographer",
    primary_beat: "21K & half-marathon action",
    gcash_number: "0917-000-0002",
    gcash_qr_url: null,
    is_active: true
  },
  {
    id: "11111111-1111-4111-8111-111111111103",
    auth_user_id: null,
    name: "Rafa",
    handle: "@rafalens",
    email: "rafa@bicolanorunner.ph",
    role: "photographer",
    primary_beat: "Track events & color runs",
    gcash_number: "0917-000-0003",
    gcash_qr_url: null,
    is_active: true
  }
];

export const DEMO_EVENTS: RaceEvent[] = [
  {
    id: "22222222-2222-4222-8222-222222222201",
    slug: "run-subic-bay-leg-3",
    name: "Run Subic Bay Leg 3",
    event_date: "2026-11-22",
    location: "Subic Bay Freeport Zone",
    distances: "10K / 21K",
    status: "published",
    co_sponsor_logo_url: null,
    allow_paid_unlocks: true,
    rsvp_count: 142
  },
  {
    id: "22222222-2222-4222-8222-222222222202",
    slug: "bcda-color-run-fest-2026",
    name: "BCDA Color Run Fest 2026",
    event_date: "2026-12-06",
    location: "New Clark City Athletics Stadium",
    distances: "5K / 10K",
    status: "published",
    co_sponsor_logo_url: null,
    allow_paid_unlocks: true,
    rsvp_count: 210
  },
  {
    id: "22222222-2222-4222-8222-222222222203",
    slug: "angat-bayanihan-run-2026",
    name: "Angat Bayanihan Run 2026",
    event_date: "2026-12-13",
    location: "Quezon City Memorial Circle",
    distances: "5K / 10K",
    status: "published",
    co_sponsor_logo_url: null,
    allow_paid_unlocks: true,
    rsvp_count: 178
  },
  {
    id: "22222222-2222-4222-8222-222222222204",
    slug: "legazpi-city-sunset-10k",
    name: "Legazpi City Sunset 10K",
    event_date: "2027-01-18",
    location: "Legazpi Boulevard, Albay",
    distances: "5K / 10K",
    status: "upcoming",
    co_sponsor_logo_url: null,
    allow_paid_unlocks: true,
    rsvp_count: 184
  },
  {
    id: "22222222-2222-4222-8222-222222222205",
    slug: "naga-city-half-marathon",
    name: "Naga City Half Marathon",
    event_date: "2027-02-08",
    location: "Plaza Quezon, Naga City",
    distances: "5K / 10K / 21K",
    status: "upcoming",
    co_sponsor_logo_url: null,
    allow_paid_unlocks: true,
    rsvp_count: 312
  },
  {
    id: "22222222-2222-4222-8222-222222222206",
    slug: "mayon-360-trail-ultra",
    name: "Mayon 360 Trail Ultra",
    event_date: "2027-03-15",
    location: "Cagsawa Ruins, Daraga",
    distances: "21K / 50K",
    status: "upcoming",
    co_sponsor_logo_url: null,
    allow_paid_unlocks: true,
    rsvp_count: 96
  }
];

export const DEMO_PHOTOS: RacePhoto[] = [
  {
    id: "33333333-3333-4333-8333-333333333301",
    event_id: "22222222-2222-4222-8222-222222222201",
    photographer_id: "11111111-1111-4111-8111-111111111102",
    bib_numbers: ["21169"],
    km_marker: "21K Finish Approach",
    shot_time: "06:48 AM",
    preview_url: "/images/sample-21169.jpg",
    original_path: null,
    votes: 184,
    free_downloads: 42
  },
  {
    id: "33333333-3333-4333-8333-333333333302",
    event_id: "22222222-2222-4222-8222-222222222202",
    photographer_id: "11111111-1111-4111-8111-111111111103",
    bib_numbers: ["10196"],
    km_marker: "Track Finish",
    shot_time: "07:12 AM",
    preview_url: "/images/sample-10196.jpg",
    original_path: null,
    votes: 148,
    free_downloads: 36
  },
  {
    id: "33333333-3333-4333-8333-333333333303",
    event_id: "22222222-2222-4222-8222-222222222203",
    photographer_id: "11111111-1111-4111-8111-111111111101",
    bib_numbers: ["5605"],
    km_marker: "5K Pre-Dawn Pace",
    shot_time: "05:18 AM",
    preview_url: "/images/sample-5605.jpg",
    original_path: null,
    votes: 96,
    free_downloads: 29
  }
];

export const DEMO_MERCH: MerchProduct[] = [
  {
    id: "55555555-5555-4555-8555-555555555501",
    slug: "bicolano-runner-dri-fit-tee",
    name: "Bicolano Runner Dri-Fit Tee",
    variant: "Midnight Navy · Team One Athletic",
    category: "Dri-Fit Tees",
    price_php: 599,
    description:
      "Official navy moisture-wicking dri-fit running tee with the signature winking chili flame print. Ultralight breathable mesh built for humid Bicol race mornings.",
    image_url: "/images/merch-navy-tee.jpg",
    size_stock: {
      XS: "in_stock",
      S: "in_stock",
      M: "in_stock",
      L: "in_stock",
      XL: "in_stock",
      "2XL": "pre_order"
    },
    is_active: true,
    sort_order: 1
  },
  {
    id: "55555555-5555-4555-8555-555555555502",
    slug: "free-your-sole-running-singlet",
    name: "Free Your Sole Running Singlet",
    variant: "Crisp White · Race-Day Tank",
    category: "Singlets",
    price_php: 499,
    description:
      "Featherlight race-day singlet featuring the bold Free Your Sole footprint graphic. Chafe-free armhole cut ideal for 10K, half marathons, and barefoot/minimalist runners.",
    image_url: "/images/merch-free-sole-singlet.jpg",
    size_stock: {
      XS: "in_stock",
      S: "in_stock",
      M: "in_stock",
      L: "in_stock",
      XL: "sold_out",
      "2XL": "sold_out"
    },
    is_active: true,
    sort_order: 2
  },
  {
    id: "55555555-5555-4555-8555-555555555503",
    slug: "team-bicolano-runner-official-tee",
    name: "Team Bicolano Runner Official Tee",
    variant: "Stealth Black · WE RUN. WE SHOOT.",
    category: "Dri-Fit Tees",
    price_php: 599,
    description:
      "Official black crew edition dri-fit shirt featuring the Team Bicolano Runner flame logo and WE RUN. WE SHOOT. slogan. Quick-dry athletic cut.",
    image_url: "/images/merch-team-black-tee.jpg",
    size_stock: {
      XS: "in_stock",
      S: "in_stock",
      M: "in_stock",
      L: "in_stock",
      XL: "in_stock",
      "2XL": "in_stock"
    },
    is_active: true,
    sort_order: 3
  }
];

export const DEMO_CLUBS: RunningClub[] = [
  {
    id: "44444444-4444-4444-8444-444444444401",
    name: "Albay Road Runners",
    area: "Legazpi & Daraga",
    schedule: "Sundays 5:00 AM at Legazpi Blvd",
    pace_info: "5:30 to 8:00/km (All paces)",
    member_count: "420+ runners",
    contact_url: null,
    is_active: true
  },
  {
    id: "44444444-4444-4444-8444-444444444402",
    name: "Naga City Striders",
    area: "Naga & CamSur",
    schedule: "Saturdays 5:15 AM at Metro Naga Sports Complex",
    pace_info: "Speed & LSD groups",
    member_count: "350+ runners",
    contact_url: null,
    is_active: true
  },
  {
    id: "44444444-4444-4444-8444-444444444403",
    name: "Sorsogon Trail Blazers",
    area: "Sorsogon City & Bacon",
    schedule: "Sundays 5:00 AM at Bulusan / Rompeolas",
    pace_info: "Trail & beginner friendly",
    member_count: "180+ runners",
    contact_url: null,
    is_active: true
  },
  {
    id: "44444444-4444-4444-8444-444444444404",
    name: "CamSur Pacers",
    area: "Pili / CWC",
    schedule: "Wednesdays & Sundays 5:00 AM at CWC",
    pace_info: "Marathon prep (4:45 to 6:30/km)",
    member_count: "210+ runners",
    contact_url: null,
    is_active: true
  }
];

export const DEMO_UNLOCK_REQUESTS: UnlockRequest[] = [
  {
    id: "66666666-6666-4666-8666-666666666601",
    photo_id: "33333333-3333-4333-8333-333333333301",
    event_id: "22222222-2222-4222-8222-222222222201",
    bib_number: "21169",
    request_type: "tip",
    photographer_id: "11111111-1111-4111-8111-111111111102",
    amount_php: 50,
    runner_name: "Marco Reyes",
    runner_contact: "0917-555-0102",
    gcash_ref: "GC884120",
    receipt_url: null,
    status: "approved"
  }
];

export const DEMO_ORDERS: MerchOrder[] = [
  {
    id: "77777777-7777-4777-8777-777777777701",
    order_ref: "BR-408219",
    runner_name: "Paolo Villanueva (@paoloruns)",
    runner_contact: "0918-555-0188",
    items: [
      {
        product_id: "55555555-5555-4555-8555-555555555501",
        name: "Bicolano Runner Dri-Fit Tee",
        size: "L",
        qty: 1,
        price_php: 599
      },
      {
        product_id: "55555555-5555-4555-8555-555555555502",
        name: "Free Your Sole Running Singlet",
        size: "M",
        qty: 1,
        price_php: 499
      }
    ],
    fulfillment: "pickup",
    payment_method: "GCash / Maya",
    shipping_address: null,
    subtotal_php: 1098,
    shipping_php: 0,
    total_php: 1098,
    gcash_ref: "GC991204",
    receipt_url: null,
    status: "paid"
  }
];
