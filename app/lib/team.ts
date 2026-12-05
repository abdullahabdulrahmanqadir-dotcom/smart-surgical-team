import type { Dictionary } from "./dictionaries";
import { en } from "./dictionaries/en";
import type { UnitId } from "./units";

type TeamCopy = Dictionary["team"];
type CopyKey = keyof TeamCopy;

type RosterMember = {
  name: string;
  /** Directory spelling when published work or profile links use another name. */
  displayName?: string;
  credentials?: string;
  credentialsKey?: CopyKey;
  roleKey: CopyKey;
  portrait?: string;
  /** Units for this listing. An empty array means it appears under every unit filter. */
  units: UnitId[];
};

export type TeamMember = RosterMember & { role: string; credentials: string };

const groupTitles = {
  leadership: "leadershipTitle",
  research: "researchTitle",
  "breast-surgeons": "breastSurgeonsTitle",
  "breast-physician": "breastPhysicianTitle",
  "breast-clinic": "breastClinicTitle",
  "head-neck-surgeons": "headNeckSurgeonsTitle",
  "head-neck-clinic": "headNeckClinicTitle",
  hyperthyroidism: "muhammadRole",
  hypothyroidism: "saeedRole",
  oncologist: "oncologistTitle",
  radiologist: "arasRole",
  histopathologist: "ariRole",
  endocrinologist: "endocrinologistTitle",
  nursing: "nursingTitle",
} as const satisfies Record<string, CopyKey>;

export type TeamGroupKey = keyof typeof groupTitles;
type RosterGroup = { key: TeamGroupKey; members: RosterMember[] };
type TeamGroup = { key: TeamGroupKey; title: string; intro?: string; members: TeamMember[] };

const ALL_UNITS: UnitId[] = ["head-neck", "breast", "pilonidal"];
const HN: UnitId[] = ["head-neck"];
const HN_AND_PILONIDAL: UnitId[] = ["head-neck", "pilonidal"];
const BREAST: UnitId[] = ["breast"];
const SHARED: UnitId[] = [];

const research = { roleKey: "roleResearch", units: SHARED } as const;
const breastSurgery = { roleKey: "roleBreastSurgery", units: BREAST } as const;
const breastClinic = { roleKey: "roleBreastClinic", units: BREAST } as const;
const headNeckSurgery = { roleKey: "roleHeadNeckSurgery", units: HN } as const;
const headNeckClinic = { roleKey: "roleHeadNeckClinic", units: HN } as const;
const nursing = { roleKey: "roleNursing", units: SHARED } as const;

const abdullah: RosterMember = {
  name: "Abdullah A. Qadr", displayName: "Dr. Abdullah A. Qadir", credentials: "M.B.Ch.B.",
  portrait: "/staff/Abdullah A. Qadr.avif", ...research, units: HN,
};
const harzal: RosterMember = { name: "Dr. Harzal H. Fatih", credentials: "M.B.Ch.B.", ...research, units: BREAST };
const banu: RosterMember = { name: "Dr. Banu T. Mazin", credentials: "M.B.Ch.B.", ...research, units: BREAST };
const sima: RosterMember = { name: "Dr. Sima Radha HamaKhurshid", credentials: "M.B.Ch.B.", ...research, units: BREAST };
const daroo: RosterMember = {
  name: "Dr. Daroo A. Kareem", credentials: "M.B.Ch.B.", portrait: "/staff/daru.avif", ...research, units: HN,
};
const hawzhan: RosterMember = {
  name: "Dr. Hawzhan Abubakr Abdalla", credentials: "M.B.Ch.B.", portrait: "/staff/hawzhan.avif", ...research, units: HN,
};
const rebaz: RosterMember = {
  name: "Dr. Rebaz Omer Muhammed", credentials: "F.K.B.M.S. (General Surgery)", roleKey: "roleBreastHeadNeckSurgery", portrait: "/staff/rebaz-omer-muhammed.avif", units: BREAST,
};
const hiwa: RosterMember = {
  name: "Dr. Hiwa Omer Ahmed", displayName: "Dr. Hiwa Omer Baba", credentials: "F.K.B.M.S. (General Surgery)", roleKey: "roleBreastHeadNeckSurgery", portrait: "/staff/hiwa-omer-ahmed.avif", units: BREAST,
};
const halkawt: RosterMember = { name: "Dr. Halkawt Omer Ali", credentials: "F.I.B.M.S. (General Surgery)", portrait: "/staff/halkawt.avif", roleKey: "roleBreastHeadNeckSurgery", units: BREAST };
const sara: RosterMember = { name: "Dr. Sara N. Ahmed", credentials: "M.B.Ch.B.", roleKey: "breastPhysicianTitle", units: BREAST };

// Directory order follows the team's roster, including members who serve in multiple sections.
const roster: RosterGroup[] = [
  {
    key: "leadership",
    members: [
      {
        name: "Prof. Abdulwahid M. Salih", displayName: "Prof. Dr. Abdulwahid M. Salih",
        credentialsKey: "profAbdulwahidCredentials", roleKey: "profAbdulwahidRole",
        portrait: "/staff/Prof. Abdulwahid M. Salih.avif", units: ALL_UNITS,
      },
    ],
  },
  {
    key: "head-neck-surgeons",
    members: [
      { name: "Imad S. Sedeeq", displayName: "Dr. Emad S. Seddiq", credentialsKey: "imadCredentials", portrait: "/staff/Imad S. Sedeeq.avif", ...headNeckSurgery },
      { name: "Yadgar A. Saeed", displayName: "Dr. Yadgar A. Saeed", credentialsKey: "yadgarCredentials", portrait: "/staff/Yadgar A. Saeed.avif", ...headNeckSurgery },
      { name: "Aso S. Muhialdeen", displayName: "Dr. Aso S. Muhialdeen", credentialsKey: "asoCredentials", portrait: "/staff/Aso S. Muhialdeen.avif", ...headNeckSurgery },
      { name: "Hardi M. Zahir", displayName: "Dr. Hardi M. Zahir", credentialsKey: "hardiCredentials", portrait: "/staff/hardi-m-zahir.avif", ...headNeckSurgery },
      { ...hiwa, units: HN },
      { ...rebaz, units: HN },
      { name: "Karzan M. Salih", displayName: "Dr. Karzan M. Salih", credentialsKey: "karzanCredentials", portrait: "/staff/Karzan M. Salih.avif", ...headNeckSurgery },
      { ...halkawt, ...headNeckSurgery },
      { name: "Dr. Nawshirwan Mustafa", credentials: "F.I.B.M.S. (General Surgery)", ...headNeckSurgery },
      { name: "Dr. Mohammed Beg", displayName: "Dr. Muhammed Bag A. Ali", credentials: "F.K.B.M.S. (General Surgery)", portrait: "/staff/mohammed-beg.avif", ...headNeckSurgery },
      { name: "Dr. Mohammed Sattar", displayName: "Dr. Mohammed Star Al-Jaf", credentials: "F.I.B.M.S. (General Surgery)", portrait: "/staff/mohammed-sattar.avif", ...headNeckSurgery },
    ],
  },
  {
    key: "breast-surgeons",
    members: [
      rebaz, hiwa,
      { ...halkawt, ...breastSurgery },
      { name: "Dr. Shaban L. Tofiq", credentials: "F.K.B.M.S. (General Surgery)", portrait: "/staff/shaban.avif", ...breastSurgery },
    ],
  },
  {
    key: "head-neck-clinic",
    members: [
      { name: "Osama A. Ali", displayName: "Dr. Osama A. Ali", credentials: "S.H.O. (General Surgery)", portrait: "/staff/Osama A. Ali.avif", ...headNeckClinic, units: HN_AND_PILONIDAL },
      { name: "Abdullah O. Hassan", displayName: "Dr. Abdullah O. Hassan", credentials: "S.H.O. (General Surgery)", portrait: "/staff/Abdullah O. Hassan.avif", ...headNeckClinic, units: HN_AND_PILONIDAL },
      { name: "Shallaw A. Nasradin", displayName: "Dr. Shalaw A. Nasraldeen", credentials: "S.H.O. (General Surgery)", portrait: "/staff/Shallaw A. Nasradin.avif", ...headNeckClinic, units: HN_AND_PILONIDAL },
      { name: "Shko H. Hassan", displayName: "Dr. Shko H. Hassan", credentials: "S.H.O. (General Surgery)", portrait: "/staff/Shko H. Hassan.avif", ...headNeckClinic },
      { name: "Mohammed L. Ahmad", displayName: "Dr. Mohammed L. Ahmed", credentials: "M.B.Ch.B.", portrait: "/staff/Mohammed L. Ahmad.avif", ...headNeckClinic },
      { ...abdullah, ...headNeckClinic },
      { ...daroo, ...headNeckClinic },
      { ...hawzhan, ...headNeckClinic },
    ],
  },
  {
    key: "hypothyroidism",
    members: [
      { name: "Saeed H. Ali", displayName: "Dr. Saeed H. Ali", credentials: "GP", roleKey: "saeedRole", portrait: "/staff/Saeed H. Ali.avif", units: HN },
    ],
  },
  {
    key: "hyperthyroidism",
    members: [
      { name: "Muhammad H. Ali", displayName: "Dr. Mohammed H. Ali", credentials: "GP", roleKey: "muhammadRole", portrait: "/staff/Muhammad H. Ali.avif", units: HN },
    ],
  },
  {
    key: "breast-physician",
    members: [sara],
  },
  {
    key: "breast-clinic",
    members: [
      { ...sara, ...breastClinic },
      { name: "Dr. Vanya Ibrahim Jwamer", credentials: "M.B.Ch.B.", ...breastClinic },
      { name: "Dr. Shilan R. Qadir", credentials: "M.B.Ch.B.", ...breastClinic },
      { ...harzal, ...breastClinic },
      { ...sima, ...breastClinic },
      { ...banu, ...breastClinic },
    ],
  },
  {
    key: "research",
    members: [
      abdullah, harzal, banu, sima, daroo,
      { name: "Dr. Mohammed H. Rifaat", credentials: "M.B.Ch.B.", portrait: "/staff/mohammed-research.avif", ...research },
      hawzhan,
      { name: "Dr. Twana J. Ali", credentials: "M.B.Ch.B.", portrait: "/staff/twana.avif", ...research },
      { name: "Dr. Sarkrda Mohammed Jamal", credentials: "M.B.Ch.B.", portrait: "/staff/sarkrda.avif", ...research },
    ],
  },
  {
    key: "radiologist",
    members: [
      { name: "Aras J. Qaradaxy", displayName: "Dr. Aras J. Qarakhy", credentialsKey: "arasCredentials", roleKey: "arasRole", portrait: "/staff/Aras J. Qaradaxy.avif", units: SHARED },
    ],
  },
  {
    key: "histopathologist",
    members: [
      { name: "Ari M. Abdullah", displayName: "Dr. Ari M. Abdullah", credentialsKey: "ariCredentials", roleKey: "ariRole", portrait: "/staff/Ari M. Abdullah,.avif", units: SHARED },
    ],
  },
  {
    key: "endocrinologist",
    members: [
      {
        name: "Shaho F. Ahmed", displayName: "Dr. Shaho F. Ahmed", credentialsKey: "shahoCredentials",
        roleKey: "shahoRole", portrait: "/staff/Shaho F. Ahmed.avif", units: SHARED,
      },
    ],
  },
  {
    key: "oncologist",
    members: [{ name: "Dr. Rebaz H. Ali", credentials: "F.K.B.M.S., FRCP", roleKey: "oncologistTitle", portrait: "/staff/rebaz-h-ali.avif", units: SHARED }],
  },
  {
    key: "nursing",
    members: [
      { name: "Mr. Mohammed Abdulkareem Hama Ali", credentials: "BSN", portrait: "/staff/mohammed-nursing.avif", ...nursing },
      { name: "Ms. Shajwan Ibraim Sabir", credentials: "BSN", ...nursing },
    ],
  },
];

// Keep the portraits linked to existing publications and credited contributors.
const additionalContributors: RosterMember[] = [
  { name: "Kaihan A. Najar", credentials: "M.B.Ch.B.", roleKey: "kaihanRole", portrait: "/staff/Kaihan A. Najar.avif", units: HN },
  { name: "Ahmad L. Ali", credentials: "M.B.Ch.B.", roleKey: "ahmadRole", portrait: "/staff/Ahmad L. Ali.avif", units: HN },
];

function localizeMember(member: RosterMember, t: TeamCopy): TeamMember {
  return {
    ...member,
    role: t[member.roleKey],
    credentials: member.credentialsKey ? t[member.credentialsKey] : member.credentials ?? "",
  };
}

export function getLocalizedTeamGroups(t: TeamCopy): TeamGroup[] {
  return roster.map((group) => ({
    key: group.key,
    title: t[groupTitles[group.key]],
    intro: group.key === "research" ? t.researchIntro : undefined,
    members: group.members.map((member) => localizeMember(member, t)),
  }));
}

export const TEAM_GROUPS = getLocalizedTeamGroups(en.team);

const staffByName = new Map<string, TeamMember>();
for (const member of [
  ...TEAM_GROUPS.flatMap((group) => group.members),
  ...additionalContributors.map((member) => localizeMember(member, en.team)),
]) {
  if (!staffByName.has(member.name)) staffByName.set(member.name, member);
}
export const STAFF_MEMBERS = [...staffByName.values()];

/** Author matching and Person entities require both an approved portrait and a full name. */
export function hasPortraitAndFullName(member: TeamMember): member is TeamMember & { portrait: string } {
  const name = member.name.replace(/^(?:Prof|Dr|Mr|Ms)\.\s+/, "");
  return Boolean(member.portrait) && /\S+\s+\S/.test(name);
}

export const PORTRAIT_MEMBERS = STAFF_MEMBERS.filter(hasPortraitAndFullName);

/** The three faces shown on the homepage. */
export function featuredTeamMembers(groups: TeamGroup[]): TeamMember[] {
  const members = groups.flatMap((group) => group.members);
  return ["Prof. Abdulwahid M. Salih", "Yadgar A. Saeed", "Aso S. Muhialdeen"].flatMap((name) => {
    const member = members.find((candidate) => candidate.name === name && candidate.portrait);
    return member ? [member] : [];
  });
}
