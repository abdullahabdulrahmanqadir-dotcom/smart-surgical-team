-- Case topics for the Breast and Pilonidal Sinus units.
--
-- Head & Neck is the hub; Breast and Pilonidal Sinus are units of the same
-- team (docs/superpowers/plans/2026-12-02-breast-pilonidal-units.md). A case
-- belongs to a unit through the topic it is filed under, so each unit needs a
-- major topic and subtopics in `public.topics` before editors can file a case
-- there. The code side (`TOPIC_GROUPS` in app/lib/topics.ts) declares both
-- groups with `visible: false`: until their unit pages launch, nothing public
-- lists them, while the Admin topic picker already offers them under their
-- unit's heading.
--
-- The Breast subtopics mirror the research taxonomy the team approved in 0025.
-- The Pilonidal subtopics follow where the team's own pilonidal work sits:
-- the natal cleft, the head and neck, the breast and axilla, and other sites.
-- Subtopics stay editable in the Admin; the two major topics are locked there
-- like the four Head & Neck ones.
--
-- Only inserts, and every insert is `on conflict (slug) do nothing`, so a
-- re-run never overwrites a name an editor has since changed. Sort orders sit
-- after the existing groups (which use 0–49).

insert into public.topics (name, slug, parent_id, sort_order) values
  ('Breast',          'breast',          null, 60),
  ('Pilonidal Sinus', 'pilonidal-sinus', null, 70)
on conflict (slug) do nothing;

insert into public.topics (name, slug, parent_id, sort_order)
select child.name, child.slug, parent.id, child.sort_order
from (values
  ('breast',          'Breast Cancer & Malignancy',              'breast-malignancy',        61),
  ('breast',          'Granulomatous Mastitis',                  'granulomatous-mastitis',   62),
  ('breast',          'Benign Breast Disease',                   'benign-breast',            63),
  ('breast',          'Accessory & Ectopic Breast Tissue',       'accessory-breast',         64),
  ('breast',          'Breast Surgery & Reconstruction',         'breast-surgery',           65),
  ('breast',          'Breast Region & Axilla',                  'breast-region-axilla',     66),
  ('pilonidal-sinus', 'Sacrococcygeal Pilonidal Sinus',          'pilonidal-sacrococcygeal', 71),
  ('pilonidal-sinus', 'Pilonidal Sinus of the Head & Neck',      'pilonidal-head-neck',      72),
  ('pilonidal-sinus', 'Pilonidal Sinus of the Breast & Axilla',  'pilonidal-breast-axilla',  73),
  ('pilonidal-sinus', 'Pilonidal Sinus at Other Sites',          'pilonidal-other-sites',    74)
) as child(parent_slug, name, slug, sort_order)
join public.topics parent on parent.slug = child.parent_slug and parent.parent_id is null
on conflict (slug) do nothing;
