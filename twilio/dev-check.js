// Sunrise Circle development only. Set /dev-check to Protected.
// A signed POST with no parameters checks connectivity. No calls or data changes.
exports.handler = async function (context, event, callback) {
  const reply = new Twilio.Response();
  reply.appendHeader('Content-Type', 'application/json');
  reply.appendHeader('Cache-Control', 'no-store');
  function finish(status, stage) {
    reply.setStatusCode(status);
    reply.setBody({ connected: status === 200, stage, callsPlaced: 0 });
    return callback(null, reply);
  }
  const url = (context.SUPABASE_URL || '').replace(/\/$/, '');
  if (context.DOMAIN_NAME !== 'sunrise-circle-dev-5419.twil.io' ||
      url !== 'https://ueooffqqlnnafukzsxqh.supabase.co' ||
      !context.SUPABASE_SECRET_KEY) return finish(503, 'configuration');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const checks = [
      'residents?select=id,check_days,check_mode,preferred_time',
      'scheduled_calls?select=id,attempt_no,twilio_call_sid,twilio_status',
      'check_ins?select=id,call_direction,response_choice,missed_call_id'
    ];
    const results = await Promise.all(checks.map(path => fetch(
      url + '/rest/v1/' + path + '&limit=1', {
        method: 'HEAD', redirect: 'error', signal: controller.signal,
        headers: { apikey: context.SUPABASE_SECRET_KEY }
      }
    )));
    const failed = results.findIndex(r => !r.ok);
    if (failed !== -1) return finish(502, checks[failed].split('?')[0]);
    return finish(200, 'development_schema');
  } catch {
    return finish(502, 'connection');
  } finally {
    clearTimeout(timer);
  }
};