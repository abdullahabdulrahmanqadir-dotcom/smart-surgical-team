-- Undoes 0032_pilonidal_research_topic.sql, restoring the state read from the
-- live database on 2026-12-02 before anything moved.
--
--   facial-reconstructive  38ee3124-2d7a-4753-aad6-99945e7fdebb  (palette honey)
--   pilonidal-head-neck    46f6c2ad-7481-4121-9f9c-06cd0391c0b3  (parent facial-reconstructive, honey)
--   breast                 ec879692-2ef8-459a-b575-8b7f5721cf54
--   breast-region-axilla   37020d92-b26b-4c13-a3fa-067522ffa382

begin;

update public.researches
set topic_id = '38ee3124-2d7a-4753-aad6-99945e7fdebb',
    subtopic_id = '46f6c2ad-7481-4121-9f9c-06cd0391c0b3'
where id in (1393, 1403, 1404, 1442, 1456);

update public.researches
set topic_id = 'ec879692-2ef8-459a-b575-8b7f5721cf54',
    subtopic_id = '37020d92-b26b-4c13-a3fa-067522ffa382'
where id in (1480, 1501, 1502, 1504, 1507);

update public.research_topics
set parent_id = '38ee3124-2d7a-4753-aad6-99945e7fdebb',
    palette = 'honey'
where id = '46f6c2ad-7481-4121-9f9c-06cd0391c0b3';

-- Deleting the new topics is safe only once nothing points at them.
delete from public.research_topics where slug = 'pilonidal-breast-axilla'
  and not exists (select 1 from public.researches where subtopic_id = research_topics.id);
delete from public.research_topics where slug = 'pilonidal' and parent_id is null
  and not exists (select 1 from public.researches where topic_id = research_topics.id)
  and not exists (select 1 from public.research_topics child where child.parent_id = research_topics.id);

commit;
