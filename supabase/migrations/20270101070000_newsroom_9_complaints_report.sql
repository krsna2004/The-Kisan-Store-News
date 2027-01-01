-- One new site setting: the monthly complaints report, typed by the owner under Site. Saving refuses unknown settings, so it has to exist first.
update news.settings set data = data || jsonb_build_object('grievance_report', ''), updated_at = now() where only_row and not data ? 'grievance_report';
