import type { Dictionary } from "./dictionaries";
import type { UnitId } from "./units";

export type TeamMember = {
  name: string;
  credentials: string;
  role: string;
  /** Approved individual portrait. Members without one show a silhouette. */
  portrait?: string;
  /**
   * The units this person works in. Empty means the whole team (research,
   * specialists, nursing): they appear under every unit filter.
   */
  units: UnitId[];
  /** Dictionary key for the localized role of members added from the 2026-12-02 roster. */
  roleKey?: TeamRoleKey;
  /** Kept in the roster (portraits, research author matching) but not rendered on the About page. */
  hidden?: boolean;
};

export type TeamGroupKey = "leadership" | "head-neck-surgeons" | "breast-surgeons" | "specialists" | "clinics" | "research" | "nursing";

export type TeamGroup = {
  key: TeamGroupKey;
  title: string;
  intro?: string;
  members: TeamMember[];
};

export type TeamRoleKey =
  | "roleHeadNeckSurgery" | "roleBreastSurgery" | "roleBreastHeadNeckSurgery" | "roleBreastMedicine" | "roleOncology"
  | "roleBreastClinic" | "roleResearch" | "roleResearchBreastClinic" | "roleResearchHeadNeckClinic" | "roleNursing";

const ALL_UNITS: UnitId[] = ["head-neck", "breast", "pilonidal"];
const HN: UnitId[] = ["head-neck"];
const BREAST: UnitId[] = ["breast"];
const SHARED: UnitId[] = [];

// The team as the owner listed it on 2026-12-02. Members with an approved
// local portrait show it; everyone else shows a silhouette until a photo is
// supplied (owner's decision, 2026-12-02). Names without a full form are shown
// as given. People listed in two groups appear once, with both roles.
export const TEAM_GROUPS: TeamGroup[] = [
  {
    key: "leadership",
    title: "Leadership",
    members: [
      { name: "Prof. Abdulwahid M. Salih", credentials: "M.D. (General Surgery)", role: "Head of Head & Neck, Breast and Pilonidal Sinus Surgery", portrait: "/staff/Prof. Abdulwahid M. Salih.avif", units: ALL_UNITS },
    ],
  },
  {
    key: "head-neck-surgeons",
    title: "Head & Neck Surgeons",
    members: [
      { name: "Yadgar A. Saeed", credentials: "F.I.B.M.S. (General Surgery)", role: "Head & Neck & Thyroid Surgery", portrait: "/staff/Yadgar A. Saeed.avif", units: HN },
      { name: "Aso S. Muhialdeen", credentials: "F.K.B.M.S. (General Surgery)", role: "Head & Neck & Thyroid Surgery", portrait: "/staff/Aso S. Muhialdeen.avif", units: HN },
      { name: "Karzan M. Salih", credentials: "F.I.B.M.S. (General Surgery)", role: "Head & Neck & Thyroid Surgery", portrait: "/staff/Karzan M. Salih.avif", units: HN },
      { name: "Hardi M. Zahir", credentials: "F.I.B.M.S. (General Surgery)", role: "Head & Neck & Thyroid Surgery", portrait: "/staff/hardi-m-zahir.avif", units: HN },
      { name: "Imad S. Sedeeq", credentials: "F.I.B.M.S. (General Surgery)", role: "Head & Neck & Thyroid Surgery", portrait: "/staff/Imad S. Sedeeq.avif", units: HN },
      { name: "Dr. Nawshirwan", credentials: "", role: "Head & Neck & Thyroid Surgery", roleKey: "roleHeadNeckSurgery", units: HN },
      { name: "Dr. Mohammed Beg", credentials: "", role: "Head & Neck & Thyroid Surgery", roleKey: "roleHeadNeckSurgery", portrait: "/staff/mohammed-beg.avif", units: HN },
      { name: "Dr. Mohammed Sattar", credentials: "", role: "Head & Neck & Thyroid Surgery", roleKey: "roleHeadNeckSurgery", portrait: "/staff/mohammed-sattar.avif", units: HN },
      { name: "Dr. Emad Sadraldeen", credentials: "", role: "Head & Neck & Thyroid Surgery", roleKey: "roleHeadNeckSurgery", portrait: "/staff/emad-sadraldeen.avif", units: HN },
    ],
  },
  {
    key: "breast-surgeons",
    title: "Breast Surgeons",
    members: [
      { name: "Dr. Rebaz Omer Muhammed", credentials: "", role: "Breast and Head & Neck Surgery", roleKey: "roleBreastHeadNeckSurgery", portrait: "/staff/rebaz-omer-muhammed.avif", units: ["breast", "head-neck"] },
      { name: "Dr. Hiwa Omer Ahmed", credentials: "", role: "Breast and Head & Neck Surgery", roleKey: "roleBreastHeadNeckSurgery", portrait: "/staff/hiwa-omer-ahmed.avif", units: ["breast", "head-neck"] },
      { name: "Dr. Halkawt", credentials: "", role: "Breast Surgery", roleKey: "roleBreastSurgery", portrait: "/staff/halkawt.avif", units: BREAST },
      { name: "Dr. Shaban", credentials: "", role: "Breast Surgery", roleKey: "roleBreastSurgery", portrait: "/staff/shaban.avif", units: BREAST },
    ],
  },
  {
    key: "specialists",
    title: "Specialist Contributors",
    members: [
      { name: "Dr. Sara", credentials: "", role: "Breast Medicine", roleKey: "roleBreastMedicine", units: BREAST },
      { name: "Dr. Rebaz", credentials: "", role: "Oncology", roleKey: "roleOncology", units: SHARED },
      { name: "Aras J. Qaradaxy", credentials: "M.B.Ch.B. · F.K.B.M.S.", role: "Radiologist", portrait: "/staff/Aras J. Qaradaxy.avif", units: SHARED },
      { name: "Ari M. Abdullah", credentials: "K.B.M.S.-Path. · M.Sc. (Path.) · M.B.Ch.B.", role: "Pathologist", portrait: "/staff/Ari M. Abdullah,.avif", units: SHARED },
      { name: "Shaho F. Ahmed", credentials: "M.B.Ch.B. · F.K.B.M.S. (Internal Medicine, Diabetes & Endocrinology)", role: "Endocrinologist", portrait: "/staff/Shaho F. Ahmed.avif", units: SHARED },
    ],
  },
  {
    key: "clinics",
    title: "Clinic Teams",
    members: [
      { name: "Osama A. Ali", credentials: "S.H.O.", role: "Head & Neck Clinic", portrait: "/staff/Osama A. Ali.avif", units: HN },
      { name: "Abdullah O. Hassan", credentials: "S.H.O.", role: "Head & Neck Clinic", portrait: "/staff/Abdullah O. Hassan.avif", units: HN },
      { name: "Shallaw A. Nasradin", credentials: "S.H.O.", role: "Head & Neck Clinic", portrait: "/staff/Shallaw A. Nasradin.avif", units: HN },
      { name: "Shko H. Hassan", credentials: "M.B.Ch.B.", role: "Head & Neck Clinic", portrait: "/staff/Shko H. Hassan.avif", units: HN },
      { name: "Mohammed L. Ahmad", credentials: "M.B.Ch.B.", role: "Head & Neck Clinic", portrait: "/staff/Mohammed L. Ahmad.avif", units: HN },
      { name: "Muhammad H. Ali", credentials: "M.B.Ch.B.", role: "Hyperthyroidism Clinic", portrait: "/staff/Muhammad H. Ali.avif", units: HN },
      { name: "Saeed H. Ali", credentials: "M.B.Ch.B.", role: "Hypothyroidism Clinic", portrait: "/staff/Saeed H. Ali.avif", units: HN },
      { name: "Dr. Vania", credentials: "", role: "Breast Clinic", roleKey: "roleBreastClinic", units: BREAST },
      { name: "Dr. Shilan", credentials: "", role: "Breast Clinic", roleKey: "roleBreastClinic", units: BREAST },
      { name: "Kaihan A. Najar", credentials: "M.B.Ch.B.", role: "Doctor", portrait: "/staff/Kaihan A. Najar.avif", units: HN, hidden: true },
      { name: "Ahmad L. Ali", credentials: "M.B.Ch.B.", role: "Doctor", portrait: "/staff/Ahmad L. Ali.avif", units: HN, hidden: true },
    ],
  },
  {
    key: "research",
    title: "Research Staff",
    members: [
      { name: "Abdullah A. Qadr", credentials: "M.B.Ch.B.", role: "Research Team · Head & Neck Clinic", portrait: "/staff/Abdullah A. Qadr.avif", units: HN },
      { name: "Dr. Harzal", credentials: "", role: "Research Team · Breast Clinic", roleKey: "roleResearchBreastClinic", units: BREAST },
      { name: "Dr. Banu", credentials: "", role: "Research Team · Breast Clinic", roleKey: "roleResearchBreastClinic", units: BREAST },
      { name: "Dr. Sima", credentials: "", role: "Research Team · Breast Clinic", roleKey: "roleResearchBreastClinic", units: BREAST },
      { name: "Dr. Daru", credentials: "", role: "Research Team · Head & Neck Clinic", roleKey: "roleResearchHeadNeckClinic", portrait: "/staff/daru.avif", units: HN },
      { name: "Dr. Hawzhan", credentials: "", role: "Research Team · Head & Neck Clinic", roleKey: "roleResearchHeadNeckClinic", portrait: "/staff/hawzhan.avif", units: HN },
      { name: "Dr. Mohammed", credentials: "", role: "Research Team", roleKey: "roleResearch", portrait: "/staff/mohammed-research.avif", units: SHARED },
      { name: "Dr. Twana", credentials: "", role: "Research Team", roleKey: "roleResearch", portrait: "/staff/twana.avif", units: SHARED },
      { name: "Dr. Sarkrda", credentials: "", role: "Research Team", roleKey: "roleResearch", portrait: "/staff/sarkrda.avif", units: SHARED },
    ],
  },
  {
    key: "nursing",
    title: "Nursing",
    members: [
      { name: "Mr. Mohammed", credentials: "", role: "Nursing", roleKey: "roleNursing", portrait: "/staff/mohammed-nursing.avif", units: SHARED },
      { name: "Ms. Shajwan", credentials: "", role: "Nursing", roleKey: "roleNursing", units: SHARED },
    ],
  },
];

/** Author matching and Person entities require both an approved portrait and a full name. */
export function hasPortraitAndFullName(member: TeamMember): member is TeamMember & { portrait: string } {
  const name = member.name.replace(/^(?:Prof|Dr|Mr|Ms)\.\s+/, "");
  return Boolean(member.portrait) && /\S+\s+\S/.test(name);
}

export const PORTRAIT_MEMBERS = TEAM_GROUPS.flatMap((group) => group.members).filter(hasPortraitAndFullName);

/** The three faces the homepage shows: the head of the team, then surgeons with portraits. */
export function featuredTeamMembers(groups: TeamGroup[]): TeamMember[] {
  return groups
    .filter((group) => group.key === "leadership" || group.key === "head-neck-surgeons")
    .flatMap((group) => group.members)
    .filter((member) => member.portrait)
    .slice(0, 3);
}

export function getLocalizedTeamGroups(t: Dictionary["team"]): TeamGroup[] {
  const copyFor = (name: string): Pick<TeamMember, "role" | "credentials"> => {
    const listed = TEAM_GROUPS.flatMap((group) => group.members).find((candidate) => candidate.name === name);
    if (listed?.roleKey) return { role: t[listed.roleKey], credentials: listed.credentials };
    switch (name) {
      case "Prof. Abdulwahid M. Salih": return { role: t.profAbdulwahidRole, credentials: t.profAbdulwahidCredentials };
      case "Yadgar A. Saeed": return { role: t.yadgarRole, credentials: t.yadgarCredentials };
      case "Aso S. Muhialdeen": return { role: t.asoRole, credentials: t.asoCredentials };
      case "Hardi M. Zahir": return { role: t.hardiRole, credentials: t.hardiCredentials };
      case "Karzan M. Salih": return { role: t.karzanRole, credentials: t.karzanCredentials };
      case "Imad S. Sedeeq": return { role: t.imadRole, credentials: t.imadCredentials };
      case "Aras J. Qaradaxy": return { role: t.arasRole, credentials: t.arasCredentials };
      case "Ari M. Abdullah": return { role: t.ariRole, credentials: t.ariCredentials };
      case "Shaho F. Ahmed": return { role: t.shahoRole, credentials: t.shahoCredentials };
      case "Shko H. Hassan": return { role: t.shkoRole, credentials: t.shkoCredentials };
      case "Abdullah A. Qadr": return { role: t.abdullahQadrRole, credentials: t.abdullahQadrCredentials };
      case "Saeed H. Ali": return { role: t.saeedRole, credentials: t.saeedCredentials };
      case "Muhammad H. Ali": return { role: t.muhammadRole, credentials: t.muhammadCredentials };
      case "Osama A. Ali": return { role: t.osamaRole, credentials: t.osamaCredentials };
      case "Shallaw A. Nasradin": return { role: t.shallawRole, credentials: t.shallawCredentials };
      case "Kaihan A. Najar": return { role: t.kaihanRole, credentials: t.kaihanCredentials };
      case "Mohammed L. Ahmad": return { role: t.mohammedRole, credentials: t.mohammedCredentials };
      case "Ahmad L. Ali": return { role: t.ahmadRole, credentials: t.ahmadCredentials };
      case "Abdullah O. Hassan": return { role: t.abdullahHassanRole, credentials: t.abdullahHassanCredentials };
      default: {
        const member = TEAM_GROUPS.flatMap((group) => group.members).find((candidate) => candidate.name === name);
        return { role: member?.role ?? "", credentials: member?.credentials ?? "" };
      }
    }
  };
  const groupCopy: Record<TeamGroupKey, { title: string; intro?: string }> = {
    leadership: { title: t.leadershipTitle },
    "head-neck-surgeons": { title: t.headNeckSurgeonsTitle },
    "breast-surgeons": { title: t.breastSurgeonsTitle },
    specialists: { title: t.specialistTitle, intro: t.specialistIntro },
    clinics: { title: t.clinicsTitle, intro: t.clinicsIntro },
    research: { title: t.researchTitle, intro: t.researchIntro },
    nursing: { title: t.nursingTitle },
  };
  return TEAM_GROUPS.map((group) => ({
    ...group,
    ...groupCopy[group.key],
    members: group.members
      .filter((member) => !member.hidden)
      .map((member) => ({ ...member, ...copyFor(member.name) })),
  }));
}
