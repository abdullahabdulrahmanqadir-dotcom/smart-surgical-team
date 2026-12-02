import type { TopicIconName } from "../components/icons";
import type { UnitId } from "./units";

/** The approved curriculum taxonomy. Content itself is managed in the admin workspace. */
export type SubTopic = {
  slug: string;
  name: string;
  imageIcon?: string;
};

export type TopicGroup = {
  slug: string;
  name: string;
  blurb: string;
  intro: string;
  icon: TopicIconName;
  imageIcon?: string;
  subTopics: SubTopic[];
  featured: boolean;
  visible?: boolean;
  /** The unit whose pages list this group's cases. See ./units. */
  unit: UnitId;
};

export const TOPIC_GROUPS: TopicGroup[] = [
  {
    unit: "head-neck",
    slug: "thyroid-parathyroid", name: "Thyroid & Parathyroid", blurb: "Thyroidectomy and parathyroid preservation.",
    intro: "Operative technique across the thyroid and parathyroid glands.",
    icon: "thyroid", imageIcon: "/topic-icons/thyroid-sst-cropped.webp", featured: true,
    subTopics: [
      { slug: "papillary-carcinoma", name: "Papillary Thyroid Carcinoma", imageIcon: "/topic-icons/papillary-carcinoma.webp" },
      { slug: "goiter", name: "Multinodular Goiter", imageIcon: "/topic-icons/goiter.webp" },
      { slug: "thyroglossal-cyst", name: "Thyroglossal & Ectopic Thyroid", imageIcon: "/topic-icons/thyroglossal-cyst.webp" },
      { slug: "parathyroid", name: "Parathyroid Disease", imageIcon: "/topic-icons/parathyroid-sst-cropped.webp" },
      { slug: "thyroid-nodules", name: "Thyroid Nodules & Cysts" },
      { slug: "anaplastic-carcinoma", name: "Anaplastic & Aggressive Carcinoma" },
      { slug: "revision-thyroid-surgery", name: "Revision & Post-Operative Thyroid" },
    ],
  },
  {
    unit: "head-neck",
    slug: "salivary-glands", name: "Salivary Glands", blurb: "Parotidectomy approaches and salivary gland surgery.",
    intro: "Surgery of the salivary glands.",
    icon: "parotid", imageIcon: "/topic-icons/parotid-sst-cropped.webp", featured: true,
    subTopics: [
      { slug: "pleomorphic-adenoma", name: "Pleomorphic Adenoma", imageIcon: "/topic-icons/parotid-sst-cropped.webp" },
      { slug: "benign-salivary-tumours", name: "Other Benign Salivary Tumours", imageIcon: "/topic-icons/submandibular-sst-cropped.webp" },
      { slug: "salivary-malignancy", name: "Salivary Gland Malignancy" },
      { slug: "sialolithiasis-sialadenitis", name: "Sialolithiasis & Sialadenitis" },
    ],
  },
  {
    unit: "head-neck",
    slug: "neck-lymphatic", name: "Neck & Lymphatic Surgery", blurb: "Neck and lymphatic node surgeries.",
    intro: "Neck dissection presented level by level, alongside the assessment and staging of nodal disease and the workup of neck masses.",
    icon: "lymph", featured: true,
    subTopics: [
      { slug: "vascular-malformations", name: "Vascular & Lymphatic Malformations" },
      { slug: "congenital-neck-cysts", name: "Congenital Neck Cysts" },
      { slug: "lymphoma", name: "Lymphoma" },
    ],
  },
  {
    unit: "head-neck",
    slug: "skin-soft-tissue", name: "Skin & Soft Tissue", blurb: "Excision, margins and reconstruction of head & neck skin.",
    intro: "Management of skin and soft tissue lesions of the head and neck, from excision and margin planning through to reconstruction.",
    icon: "skin", featured: true,
    subTopics: [
      { slug: "squamous-cell-carcinoma", name: "Squamous Cell Carcinoma" },
      { slug: "basal-cell-carcinoma", name: "Basal Cell Carcinoma" },
      { slug: "benign-soft-tissue", name: "Benign Soft-Tissue Lesions" },
      { slug: "other-skin-malignancies", name: "Other Skin Malignancies" },
    ],
  },
  // The Breast and Pilonidal Sinus units. Hidden until their unit pages launch:
  // editors can already file cases under them, and nothing public lists them.
  // Subtopics mirror the research taxonomy the team approved in migration 0025
  // and stay admin-editable; the database copy (migration 0031) is what the
  // site reads once it exists. Icons are placeholders until the unit design
  // phase draws real ones ("sinus" is deliberately not used: it is the
  // paranasal sinus glyph).
  {
    unit: "breast",
    slug: "breast", name: "Breast", blurb: "Breast cancer, inflammatory and benign breast disease.",
    intro: "Surgery and management of breast disease, from breast cancer to granulomatous mastitis, benign lesions and ectopic breast tissue.",
    icon: "oncology", featured: false, visible: false,
    subTopics: [
      { slug: "breast-malignancy", name: "Breast Cancer & Malignancy" },
      { slug: "granulomatous-mastitis", name: "Granulomatous Mastitis" },
      { slug: "benign-breast", name: "Benign Breast Disease" },
      { slug: "accessory-breast", name: "Accessory & Ectopic Breast Tissue" },
      { slug: "breast-surgery", name: "Breast Surgery & Reconstruction" },
      { slug: "breast-region-axilla", name: "Breast Region & Axilla" },
    ],
  },
  {
    unit: "pilonidal",
    slug: "pilonidal-sinus", name: "Pilonidal Sinus", blurb: "Sacrococcygeal and unusual-site pilonidal sinus disease.",
    intro: "Pilonidal sinus disease at the natal cleft and at the unusual sites the team has documented, including the head and neck and the breast.",
    icon: "skin", featured: false, visible: false,
    subTopics: [
      { slug: "pilonidal-sacrococcygeal", name: "Sacrococcygeal Pilonidal Sinus" },
      { slug: "pilonidal-head-neck", name: "Pilonidal Sinus of the Head & Neck" },
      { slug: "pilonidal-breast-axilla", name: "Pilonidal Sinus of the Breast & Axilla" },
      { slug: "pilonidal-other-sites", name: "Pilonidal Sinus at Other Sites" },
    ],
  },
];

export function getTopicGroup(slug: string): TopicGroup | undefined {
  return TOPIC_GROUPS.find((group) => group.slug === slug);
}

export function getPublicTopicGroup(slug: string): TopicGroup | undefined {
  return PUBLIC_TOPIC_GROUPS.find((group) => group.slug === slug);
}

export const PUBLIC_TOPIC_GROUPS = TOPIC_GROUPS.filter((group) => group.visible !== false);
export const FEATURED_TOPICS = PUBLIC_TOPIC_GROUPS.filter((group) => group.featured);

/** A unit's public groups, in display order. Empty for a unit not yet launched. */
export function topicGroupsForUnit(unit: UnitId): TopicGroup[] {
  return PUBLIC_TOPIC_GROUPS.filter((group) => group.unit === unit);
}

/**
 * The unit a group or subtopic slug belongs to, from the code taxonomy.
 *
 * Subtopics an admin adds exist only in the database, so server code that
 * needs a unit's full slug list reads the merged tree in ./topic-tree instead;
 * this is for the slugs the code already knows. Unknown slugs fall back to the
 * hub, which is where every case filed before the units existed belongs.
 */
export function unitForTopicSlug(slug: string): UnitId {
  const group = TOPIC_GROUPS.find((candidate) => candidate.slug === slug || candidate.subTopics.some((topic) => topic.slug === slug));
  return group?.unit ?? "head-neck";
}

/** Localizes the display copy without mutating the database-aligned taxonomy. */
/**
 * Translates the four major topics only.
 *
 * Subtopic names deliberately stay in English in every locale. They are
 * admin-editable, so a translation would only ever cover the ones that happened
 * to be named in the dictionaries — a filter row half in Arabic and half in
 * English reads worse than one consistently in English. The subtopic entries
 * still sitting in the dictionary files are inert because of this.
 */
export function localizeTopicGroups(
  groups: TopicGroup[],
  taxonomy: Record<string, string>,
): TopicGroup[] {
  return groups.map((group) => ({
    ...group,
    name: taxonomy[group.slug] ?? group.name,
    blurb: taxonomy[`${group.slug}-blurb`] ?? group.blurb,
    intro: taxonomy[`${group.slug}-intro`] ?? group.intro,
  }));
}
