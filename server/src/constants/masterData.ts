
type JobTrade = {
  id: string;
  nameEn: string;
  nameSi: string;
  nameTa: string;
};

type JobCategory = {
  id: string;
  nameEn: string;
  nameSi: string;
  nameTa: string;
  trades: JobTrade[];
};

// 1. Default Job Categories
const jobCategoryNames: [string, string][] = [
  ["skilled-trades-technical-services", "Skilled Trades & Technical Services"],
  ["construction-infrastructure", "Construction & Infrastructure"],
  ["manufacturing-production", "Manufacturing & Production"],
  ["agriculture-farming", "Agriculture & Farming"],
  ["information-technology-digital-services", "Information Technology & Digital Services"],
  ["administration-office-support", "Administration & Office Support"],
  ["sales-marketing-retail", "Sales, Marketing & Retail"],
  ["hospitality-tourism", "Hospitality & Tourism"],
  ["transportation-logistics", "Transportation & Logistics"],
  ["healthcare-caregiving", "Healthcare & Caregiving"],
  ["education-training", "Education & Training"],
  ["beauty-fashion-personal-services", "Beauty, Fashion & Personal Services"],
  ["cleaning-maintenance-facility-services", "Cleaning, Maintenance & Facility Services"],
  ["finance-accounting-business-services", "Finance, Accounting & Business Services"],
  ["general-labor-other-services", "General Labor & Other Services"]
];

export const DEFAULT_JOB_CATEGORIES: JobCategory[] =
  jobCategoryNames.map(([id, nameEn]) => ({
    id,
    nameEn,
    nameSi: nameEn,
    nameTa: nameEn,
    trades: []
  }));

// 2. Default Micro-Business Sectors
export const DEFAULT_SECTORS = [
  {
    id: "agriculture-agro",
    nameEn: "Agriculture & Agro-Processing",
    nameSi: "කෘෂිකර්මාන්තය සහ සැකසුම්",
    nameTa: "விவசாயம் & உணவு பதப்படுத்துதல்"
  },
  {
    id: "handicrafts-cottage",
    nameEn: "Handicrafts & Cottage Industry",
    nameSi: "දේශීය අත්කම් සහ ගෘහ කර්මාන්ත",
    nameTa: "கைவினைப் பொருட்கள் & குடிசைத் தொழில்"
  },
  {
    id: "apparel-textile",
    nameEn: "Apparel, Batik & Textile",
    nameSi: "ඇඟලුම්, බතික් සහ රෙදිපිළි",
    nameTa: "ஆடை, பாடிக் & துணி வகை"
  },
  {
    id: "food-beverage",
    nameEn: "Food & Beverage Production",
    nameSi: "ආහාර පාන නිෂ්පාදනය",
    nameTa: "உணவு & பானங்கள் தயாரிப்பு"
  },
  {
    id: "retail-commerce",
    nameEn: "Local Retail & Grocery",
    nameSi: "සිල්ලර වෙළඳාම",
    nameTa: "சில்லறை வர்த்தகம்"
  },
  {
    id: "tourism-hospitality",
    nameEn: "Tourism, Homestay & Culinary",
    nameSi: "සංචාරක සහ ආගන්තුක සත්කාර",
    nameTa: "சுற்றுலா & விருந்தோம்பல்"
  },
  {
    id: "repairs-services",
    nameEn: "Technical Repair & Services",
    nameSi: "තාක්ෂණික අලුත්වැඩියා සේවා",
    nameTa: "தொழில்நுட்ப பழுதுபார்ப்பு"
  }
];

// 3. Default System Settings
export const DEFAULT_SYSTEM_SETTINGS = [
  {
    key: "MATCH_RADIUS_KM",
    value: "50",
    description: "Default geospatial job matching radius in kilometers"
  },
  {
    key: "AUTO_TRANSLATE_ENABLED",
    value: "true",
    description: "Automatically translate job and pitch postings on publish"
  },
  {
    key: "MAX_UPLOAD_SIZE_MB",
    value: "5",
    description: "Maximum allowed file size for document uploads in MB"
  },
  {
    key: "GOV_NIC_CHECK_STUB_MODE",
    value: "simulated_success",
    description: "Government live verification stub behavior mode"
  }
];
