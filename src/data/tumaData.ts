import { ServiceCategoryDefinition, MalawiCity } from '../types';

export const BRAND = {
  name: 'TUMA',
  pronunciation: 'too-mah',
  meaning: 'Send (in Chichewa)',
  tagline: 'SEND IT. WE GET IT DONE.',
  parentCompany: 'KHOMA Creatives',
  currency: 'MWK',
  currencySymbol: 'K',
  countryCode: '+265',
  supportPhone: '+265 999 00 11 22',
  supportWhatsApp: '+265 888 00 11 22',
  supportEmail: 'contact@tumamalawi.com',
  timezone: 'Africa/Blantyre',
  year: 2026,
};

export const MALAWI_CITIES: { city: MalawiCity; hubs: string[]; status: 'prototype_coverage' }[] = [
  {
    city: 'Lilongwe',
    status: 'prototype_coverage',
    hubs: [
      'City Centre & Capital Hill',
      'Area 10, 11 & 12',
      'Area 43, 47 & 49',
      'Old Town & Tsoka Market',
      'Area 3, Area 9 & Area 6',
      'Kanengo Industrial Zone',
      'Area 18, 25 & Biwi',
    ],
  },
  {
    city: 'Blantyre',
    status: 'prototype_coverage',
    hubs: [
      'Central Business District (CBD)',
      'Limbe Commercial District',
      'Namiwawa & Sunnyside',
      'Chichiri & Masauko Chipembere Hwy',
      'Nyambadwe & BCA Hill',
      'Mandala & Ginnery Corner',
      'Kameza & Chileka Area',
    ],
  },
  {
    city: 'Mzuzu',
    status: 'prototype_coverage',
    hubs: [
      'Katoto & Mzuzu CBD',
      'Zolozolo & Luwinga Campus',
      'Chibavi & Mzuzu Central Hospital',
    ],
  },
  {
    city: 'Zomba',
    status: 'prototype_coverage',
    hubs: [
      'UNIMA / Chancellor College',
      'Zomba City Centre',
      'Chinamwali & Matawale',
      'Gymkhana & Sadzi',
    ],
  },
];

export const SERVICE_CATEGORIES: ServiceCategoryDefinition[] = [
  {
    id: 'grocery_market',
    title: 'Prepaid Grocery Pickup',
    shortDesc: 'Collection of pre-ordered and prepaid grocery items directly from stores.',
    fullDesc: 'The customer must arrange and pay for items directly with the store before requesting collection. The runner does not buy items or carry customer funds in this pilot phase.',
    iconName: 'ShoppingBag',
    basePriceMWK: 3500,
    typicalDuration: '20 - 45 mins',
    popularExamples: [
      'Prepaid supermarket grocery bag collection (Chipiku, Shoprite, Sana)',
      'Pre-ordered bakery or market produce collection',
      'Prepaid butcher order pickup',
    ],
    tips: [
      'The customer must arrange and pay for items directly with the store before requesting collection. The runner does not buy items or carry customer funds in this pilot phase.',
      'Provide exact store order reference or receipt number for smooth handover.',
    ],
  },
  {
    id: 'pickup_delivery',
    title: 'Pickups & Deliveries',
    shortDesc: 'Fast point-to-point package transfers, gift drops, and parcel dispatches across town.',
    fullDesc: 'Send packages, gifts, parcels, or forgotten items securely between homes, offices, and bus terminals with simulated progress contact and 4-digit handover verification in this prototype session.',
    iconName: 'Package',
    basePriceMWK: 3000,
    typicalDuration: '20 - 45 mins',
    popularExamples: [
      'Parcel drop-off at bus terminals (AXA, SOSBA)',
      'Home-to-office package delivery',
      'Gift & cake surprise deliveries',
      'Retail purchase pickups',
    ],
    tips: [
      'Ensure package is safely sealed and labeled with recipient phone',
      'Recipient provides 4-digit TUMA PIN to complete delivery',
    ],
  },
  {
    id: 'pharmacy_medical',
    title: 'Pharmacy',
    shortDesc: 'Prescription pickups, essential medication, clinic test drops, and medical supplies.',
    fullDesc: 'When you or a loved one is unwell, leaving home is tough. Our vetted runners visit designated pharmacies, submit your prescription, verify batch details with the pharmacist, and bring your medication promptly.',
    iconName: 'HeartPulse',
    basePriceMWK: 3200,
    typicalDuration: '25 - 45 mins',
    popularExamples: [
      'Doctor prescription medication pickups',
      'Baby formula, gripe water & infant supplies',
      'First aid & chronic condition refills',
      'Medical laboratory sample drop-offs',
    ],
    tips: [
      'Share the doctor prescription image in advance with the runner',
      'Specify if generic alternative medications are acceptable',
    ],
  },
  {
    id: 'document_courier',
    title: 'Documents & Office',
    shortDesc: 'Urgent contract delivery, tenders, passports, parcels, and office document dispatches.',
    fullDesc: 'Fast, secure intra-city courier service. Ideal for lawyers, corporate teams, small businesses, and individuals needing urgent paper documents, visa forms, or packages moved across town with handover security.',
    iconName: 'FileText',
    basePriceMWK: 3000,
    typicalDuration: '20 - 45 mins',
    popularExamples: [
      'Signed contracts and legal affidavits',
      'Tender submissions with strict deadlines',
      'Passport & visa application documents',
      'Inter-branch office correspondence',
    ],
    tips: [
      'Ensure documents are in sealed envelopes with recipient phone number',
      'Recipient confirms handover using the 4-digit TUMA security PIN',
    ],
  },
  {
    id: 'queue_standing',
    title: 'Queue Standing',
    shortDesc: 'Avoid wasted hours. A runner holds your spot at MRA, Immigration, Road Traffic, or banks.',
    fullDesc: 'Long lines can consume your entire working day. TUMA runners can arrive early, take a ticket, stand in queue at government offices, utility providers, or banking halls, and notify you right before your turn.',
    iconName: 'Clock',
    basePriceMWK: 4500,
    typicalDuration: '1 - 3 hours',
    popularExamples: [
      'Immigration Passport collection & submission queue',
      'Directorate of Road Traffic (DRTSS) license queues',
      'Malawi Revenue Authority (MRA) tax clearance lines',
      'ESCOM / Water Board customer service desks',
    ],
    tips: [
      'Runner will provide simulated timestamped updates as the line advances in this prototype session',
      'Arrive 10 minutes before your number is called for seamless handover',
    ],
  },
  {
    id: 'personal_errand',
    title: 'Personal Errand',
    shortDesc: 'Dry cleaning drop-off, laundry, bill payments, and personal tasks handled with care.',
    fullDesc: 'Let TUMA handle your time-consuming personal errands so you can focus on family and career. Laundry, dry cleaner pickups, and personal collections.',
    iconName: 'UserCheck',
    basePriceMWK: 3000,
    typicalDuration: '30 - 60 mins',
    popularExamples: [
      'Dry cleaner drop-off & pickup',
      'Laundry collection',
      'Utility token purchases & bill payments',
      'Key duplication & locksmith runs',
    ],
    tips: [
      'Provide clear instructions and necessary receipts or cash',
      'Runner will keep you updated via phone or WhatsApp',
    ],
  },
  {
    id: 'custom_errand',
    title: 'Custom Task',
    shortDesc: 'Need something unique done? If it is legal and humanly possible, TUMA can handle it.',
    fullDesc: 'Forgot keys at the office? Need a gift delivered with a note? Need a special errand executed across town? Specify your custom instructions and a verified runner will execute it with care.',
    iconName: 'Sparkles',
    basePriceMWK: 3500,
    typicalDuration: 'Flexible',
    popularExamples: [
      'Retrieve forgotten keys, chargers, or laptops',
      'Special requests & custom deliveries',
      'Surprise flowers & bakery deliveries',
      'Urgent localized coordination',
    ],
    tips: [
      'Be as detailed as possible in the special instructions field',
      'Feel free to communicate directly with your runner via call or WhatsApp',
    ],
  },
];

export const TRUST_PILLARS = [
  {
    title: '100% National ID Verified',
    desc: 'Every runner is physically vetted with Malawi National Registration Bureau (NRB) IDs, residence checks, and police clearance.',
    icon: 'ShieldCheck',
  },
  {
    title: 'Transparent Pricing in MWK',
    desc: 'No hidden fees or haggling. Upfront calculated rates starting from K3,000 with clear breakdown for fuel, distance, and task time.',
    icon: 'Banknote',
  },
  {
    title: '4-Digit PIN Handover',
    desc: 'Your package or errand is never marked complete until the recipient provides their unique one-time security PIN.',
    icon: 'KeyRound',
  },
  {
    title: 'Direct Local Communication',
    desc: 'Direct runner connection and progress simulation throughout the current prototype session (future production feature).',
    icon: 'PhoneCall',
  },
];

export const VERIFICATION_STEPS = [
  {
    step: '01',
    title: 'National ID & Background Vetting',
    desc: 'Every applicant must submit their official Malawi National ID card, biometric details, and undergo police background checks.',
  },
  {
    step: '02',
    title: 'In-Person Hub Orientation',
    desc: 'Runners attend mandatory training at our Lilongwe and Blantyre hubs on customer etiquette, security protocols, and route navigation.',
  },
  {
    step: '03',
    title: 'Vehicle & Equipment Inspection',
    desc: 'Motorbikes, bicycles, and delivery bags are physically inspected for safety, roadworthiness, and weatherproofing.',
  },
  {
    step: '04',
    title: 'Continuous Quality Monitoring',
    desc: 'Runners must maintain a minimum 4.7/5 customer rating to remain active on the platform. Low ratings trigger immediate audit.',
  },
];

export const FAQ_ITEMS = [
  {
    question: 'How do I pay for my errand and items bought?',
    answer: 'TUMA supports transparent pricing in Malawi Kwacha (MWK). You can pay runner service fees and item reimbursement via mobile money (Airtel Money, TNM Mpamba), local debit cards (PayChangu integration ready), or cash on handover.',
  },
  {
    question: 'Who are TUMA runners?',
    answer: 'TUMA runners are vetted, trusted Malawians living in your city. They are professional couriers, university students, and independent operators who have passed our strict four-step National ID and police clearance process.',
  },
  {
    question: 'How does TUMA protect high-value items or documents?',
    answer: 'Every errand is assigned a unique 4-digit security PIN generated for the recipient. The runner cannot mark the task complete without this code. Additionally, every task step is logged with timestamped milestone checkpoints.',
  },
  {
    question: 'In which cities is TUMA currently operating?',
    answer: 'TUMA is active across Lilongwe, Blantyre, Zomba, and Mzuzu. We cover all major suburbs, commercial zones, markets, and industrial areas.',
  },
  {
    question: 'How do I apply to become a verified TUMA runner?',
    answer: 'Click "Become a Runner" on this page, fill out your basic contact details, select your city, and submit your Malawi National ID. Our hub team will contact you within 24–48 hours for your in-person orientation.',
  },
];
