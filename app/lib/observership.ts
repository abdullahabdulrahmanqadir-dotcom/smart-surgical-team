export const CV_LIMIT = 10 * 1024 * 1024;
/** PDF only (owner's choice, 2026-12-05): Word files were dropped with the antivirus scanner. */
export const CV_TYPES = {
  pdf: "application/pdf",
} as const;
export const DECLARATION_VERSION = "2026-12-05";
export const OBSERVERSHIP_ROLES = ["student", "resident", "physician"] as const;
export const OBSERVERSHIP_INTERESTS = ["head-neck", "breast", "pilonidal", "research", "other"] as const;
export const STATUSES = ["submitted", "review", "interview", "waitlisted", "offered", "accepted", "declined", "withdrawn", "completed"] as const;
export type ObservershipStatus = typeof STATUSES[number];

export const REQUIRED_FIELDS = { firstName: 80, lastName: 80, role: 20, training: 120, specialty: 120, institution: 160, country: 100, goals: 1800 } as const;
export const OPTIONAL_FIELDS = { title: 40, affiliation: 160, homeSupervisor: 160, bio: 1500, publications: 2200 } as const;
type Field = keyof typeof REQUIRED_FIELDS | keyof typeof OPTIONAL_FIELDS;
export type Applicant = Record<Field, string> & { interests: string[] };
export type Interview = { at: string; instructions: string };
export type Placement = {
  unit: string; startDate: string; endDate: string; schedule: string; scope: string;
  requirements: string; expiresAt: string; supervisor: string; supervisorTitle: string;
};
export type Award = {
  id: string; code: string; issued_at: string; revoked_at: string | null;
  snapshot: { name: string; unit: string; supervisor: string; supervisorTitle: string; startDate: string; endDate: string };
};
export type Application = {
  id: string; locale: "en" | "ar"; email: string; applicant: Applicant; status: ObservershipStatus;
  interview: Interview | null; offer: Placement | null; updated_at: string; cleared_at: string | null;
  award: Award | null;
  offerExpired: boolean;
};
export type SupervisorApplication = Application & {
  supervisor_id: string | null; completion: string | null;
  notice: { id: string; action: string; sent_at: string | null } | null;
};

export function validId(value: unknown): value is string {
  return typeof value === "string" && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value);
}

export function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function bounded(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const cleaned = value.trim().normalize("NFC");
  return cleaned.length <= max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(cleaned) ? cleaned : null;
}

export function validateApplicant(input: unknown): Applicant | null {
  const source = record(input);
  if (!source || source.declaration !== true) return null;
  const fields = {} as Record<Field, string>;
  for (const [name, max] of Object.entries(REQUIRED_FIELDS)) {
    const value = bounded(source[name], max);
    if (!value) return null;
    fields[name as Field] = value;
  }
  for (const [name, max] of Object.entries(OPTIONAL_FIELDS)) {
    const value = bounded(source[name] ?? "", max);
    if (value === null) return null;
    fields[name as Field] = value;
  }
  if (!OBSERVERSHIP_ROLES.some((role) => role === fields.role)) return null;
  const interests = source.interests;
  if (!Array.isArray(interests) || interests.length > OBSERVERSHIP_INTERESTS.length ||
    interests.some((interest) => !OBSERVERSHIP_INTERESTS.some((allowed) => interest === allowed))) return null;
  return { ...fields, interests: [...new Set(interests)] };
}

export const ACTIONS = ["review", "interview", "waitlist", "decline", "offer", "accept", "decline_offer", "withdraw", "clear", "complete", "issue", "revoke"] as const;
export type ObservershipAction = typeof ACTIONS[number];
const ACTION_FIELDS = {
  interview: { at: 37, instructions: 1200 },
  offer: { unit: 160, startDate: 10, endDate: 10, schedule: 1200, scope: 1600, requirements: 2500, expiresAt: 37, interviewComplete: 2 },
  complete: { evidence: 2000 },
  issue: { name: 160 },
  revoke: { reason: 1200 },
} as const;

function dateOnly(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().startsWith(value);
}

function baghdadDateTime(value: string) {
  return /^\d{4}-\d{2}-\d{2}T\d\d:\d\d\+03:00$/.test(value) &&
    dateOnly(value.slice(0, 10)) && Number.isFinite(Date.parse(value));
}

export function validateAction(input: unknown) {
  const source = record(input);
  if (!source || !validId(source.id)) return null;
  const action = ACTIONS.find((candidate) => candidate === source.action);
  if (!action) return null;
  const fields = ACTION_FIELDS[action as keyof typeof ACTION_FIELDS] ?? {};
  const payload: Record<string, string> = {};
  for (const [name, max] of Object.entries(fields)) {
    const value = bounded(source[name], max);
    if (!value) return null;
    payload[name] = value;
  }
  if (action === "interview" && (!baghdadDateTime(payload.at) || Date.parse(payload.at) <= Date.now())) return null;
  if (action === "offer" && (payload.interviewComplete !== "on" || !dateOnly(payload.startDate) || !dateOnly(payload.endDate) || !baghdadDateTime(payload.expiresAt))) return null;
  return { id: source.id, action, payload };
}

/** Staff steps that change nothing the applicant needs to hear about. Must match should_notify in observership_transition. */
export const SILENT_ACTIONS: readonly ObservershipAction[] = ["review", "clear", "complete"];

/**
 * The applicant email for each workflow event, keyed by the action name the
 * database records ("submitted" plus every non-silent action), as [English, Arabic].
 */
export const APPLICANT_NOTICES: Record<string, [string, string]> = {
  submitted: ["We received your observership application.", "استلمنا طلبك للانضمام إلى برنامج الملاحظة الجراحية."],
  interview: ["You have been invited to an interview.", "تمت دعوتك لإجراء مقابلة."],
  offer: ["A placement offer is ready for your review.", "عرض الالتحاق بالبرنامج جاهز للمراجعة."],
  accept: ["We recorded your acceptance. View your application for the next steps.", "تم تسجيل قبولك. راجع طلبك للاطلاع على الخطوات التالية."],
  waitlist: ["Your observership application is on the waiting list.", "طلبك للانضمام إلى برنامج الملاحظة الجراحية على قائمة الانتظار."],
  decline: ["A decision on your observership application is available.", "صدر قرار بشأن طلبك للانضمام إلى برنامج الملاحظة الجراحية."],
  decline_offer: ["We recorded that you declined the placement offer.", "تم تسجيل اعتذارك عن عرض الالتحاق."],
  withdraw: ["Your observership application has been withdrawn.", "تم سحب طلبك للانضمام إلى برنامج الملاحظة الجراحية."],
  issue: ["Your certificate of completion is available on your application page.", "شهادة الإتمام متاحة في صفحة طلبك."],
  revoke: ["There is an update to your certificate record.", "هناك تحديث على سجل شهادتك."],
};

export function certificateVerificationUrl(origin: string, locale: "en" | "ar", code: string) {
  return new URL(`/${locale}/verify#${code}`, origin).href;
}
