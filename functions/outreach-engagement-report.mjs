// Bounded campaign engagement read. Estimates only; no recipient identifiers.
export async function campaignEngagementReport(db,campaignId,since){
 const counts=await db.prepare("SELECT COUNT(DISTINCT t.draft_id) AS tracked_sends, "+
  "COUNT(DISTINCT CASE WHEN e.event_kind IN ('open_signal','proxy_open') THEN t.draft_id END) AS open_signals, "+
  "COUNT(DISTINCT CASE WHEN e.event_kind='proxy_open' THEN t.draft_id END) AS proxy_opens, "+
  "COUNT(DISTINCT CASE WHEN e.event_kind='click_signal' THEN t.draft_id END) AS likely_clicks, "+
  "COUNT(DISTINCT CASE WHEN e.event_kind='scanner_click' THEN t.draft_id END) AS scanner_clicks "+
  "FROM acquisition_message_tracking t "+
  "JOIN acquisition_outreach_deliveries d ON d.draft_id=t.draft_id AND d.status='sent' "+
  "LEFT JOIN acquisition_message_engagement_events e ON e.token_hash=t.token_hash "+
  "WHERE t.campaign_id=? AND datetime(d.sent_at)>=datetime(?)")
  .bind(campaignId,since).first();
 const conversions=await db.prepare("SELECT conversion_kind,COUNT(*) AS total FROM acquisition_message_conversions "+
  "WHERE campaign_id=? AND datetime(recorded_at)>=datetime(?) GROUP BY conversion_kind")
  .bind(campaignId,since).all();
 const variants=await db.prepare("SELECT t.subject_style,t.cta_variant,t.sector, "+
  "COUNT(DISTINCT t.draft_id) AS tracked_sends, "+
  "COUNT(DISTINCT CASE WHEN e.event_kind IN ('open_signal','proxy_open') THEN t.draft_id END) AS open_signals, "+
  "COUNT(DISTINCT CASE WHEN e.event_kind='click_signal' THEN t.draft_id END) AS likely_clicks "+
  "FROM acquisition_message_tracking t "+
  "JOIN acquisition_outreach_deliveries d ON d.draft_id=t.draft_id AND d.status='sent' "+
  "LEFT JOIN acquisition_message_engagement_events e ON e.token_hash=t.token_hash "+
  "WHERE t.campaign_id=? AND datetime(d.sent_at)>=datetime(?) "+
  "GROUP BY t.subject_style,t.cta_variant,t.sector ORDER BY tracked_sends DESC LIMIT 20")
  .bind(campaignId,since).all();
 const n=x=>Number(x||0);
 const attributed=Object.fromEntries((conversions.results||[]).map(x=>[String(x.conversion_kind),n(x.total)]));
 return {
  tracking_available:true,
  tracked_sends:n(counts?.tracked_sends),
  open_signals:n(counts?.open_signals),
  proxy_opens:n(counts?.proxy_opens),
  likely_clicks:n(counts?.likely_clicks),
  scanner_clicks:n(counts?.scanner_clicks),
  website_enquiries_attributed:n(attributed.website_enquiry),
  assessment_requests_attributed:n(attributed.assessment_requested),
  open_signal_rate_pct:counts?.tracked_sends?Math.round(1000*n(counts.open_signals)/n(counts.tracked_sends))/10:null,
  likely_click_rate_pct:counts?.tracked_sends?Math.round(1000*n(counts.likely_clicks)/n(counts.tracked_sends))/10:null,
  variants:(variants.results||[]).map(x=>({
   sector:String(x.sector),subject_style:String(x.subject_style),cta_variant:String(x.cta_variant),
   tracked_sends:n(x.tracked_sends),open_signals:n(x.open_signals),likely_clicks:n(x.likely_clicks)
  })),
  interpretation:"Open signals can be caused by privacy proxies; clicks may include scans. Not a measure of inbox/spam placement or unique human readers. Enquiries are attributed by exact submitted email and one recent campaign, not by a cookie."
 };
}
