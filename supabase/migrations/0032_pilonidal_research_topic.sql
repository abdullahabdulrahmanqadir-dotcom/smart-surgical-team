-- Pilonidal Sinus joins the research taxonomy as its own top-level topic.
--
-- NOT APPLIED until the owner approves the paper list below (decision D1 in
-- docs/superpowers/plans/2026-12-02-breast-pilonidal-units.md).
--
-- The team's ten pilonidal papers are filed today by body site: five under
-- Facial & reconstructive › "Pilonidal sinus of the head & neck", five under
-- Breast › "Breast region & axilla". The Pilonidal Sinus unit files them by
-- disease, so they move here; the research page groups papers by unit through
-- their top-level topic (app/lib/units.ts), which is what puts them in the
-- Pilonidal section.
--
--   Moved from Facial & reconstructive (subtopic kept, re-parented):
--     1393 Preauricular pilonidal sinus: the first reported case
--     1403 Pilonidal sinus of the face: presentation and management, a literature review
--     1404 Scalp pilonidal sinus: a case report
--     1442 Auricular pilonidal sinus; a rare case with a brief review of literature
--     1456 Submental pilonidal sinus, the first reported case
--   Moved from Breast › Breast region & axilla (new subtopic):
--     1480 Axillary pilonidal sinus: an unusual presentation
--     1501 Bilateral inframammary pilonidal sinus
--     1502 Pilonidal sinus of breast
--     1504 Intermammary pilonidal sinus: the first case series
--     1507 Intermammary pilonidal sinus: a rare presentation
--
-- Undo: supabase/rollbacks/0032_pilonidal_research_topic.rollback.sql restores
-- every paper's previous topic and subtopic and the subtopic's old parent.

begin;

insert into public.research_topics (parent_id, name, slug, palette, sort_order) values
  (null, 'Pilonidal sinus', 'pilonidal', 'indigo', 8)
on conflict (slug) do nothing;

-- The existing head & neck pilonidal subtopic moves under Pilonidal sinus,
-- taking the unit's palette (subtopics carry their parent's palette).
update public.research_topics
set parent_id = (select id from public.research_topics where slug = 'pilonidal' and parent_id is null),
    palette = 'indigo',
    sort_order = 1
where slug = 'pilonidal-head-neck';

insert into public.research_topics (parent_id, name, slug, palette, sort_order)
select parent.id, 'Pilonidal sinus of the breast & axilla', 'pilonidal-breast-axilla', 'indigo', 2
from public.research_topics parent
where parent.slug = 'pilonidal' and parent.parent_id is null
on conflict (slug) do nothing;

update public.researches
set topic_id = (select id from public.research_topics where slug = 'pilonidal' and parent_id is null)
where id in (1393, 1403, 1404, 1442, 1456);

update public.researches
set topic_id = (select id from public.research_topics where slug = 'pilonidal' and parent_id is null),
    subtopic_id = (select id from public.research_topics where slug = 'pilonidal-breast-axilla')
where id in (1480, 1501, 1502, 1504, 1507);

commit;
