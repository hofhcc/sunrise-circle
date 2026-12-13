// Protected /call-status in sunrise-circle-dev only.
// The scheduler must include ?job=<scheduled_calls.id> in statusCallback.
exports.handler = async function (context, event, callback) {
  const response = new Twilio.Response();
  response.appendHeader("Content-Type", "application/json");
  response.appendHeader("Cache-Control", "no-store");
  function finish(status, result) {
    response.setStatusCode(status);
    response.setBody({ success: status === 200, result });
    return callback(null, response);
  }

  const root = "https://ueooffqqlnnafukzsxqh.supabase.co";
  if (context.DOMAIN_NAME !== "sunrise-circle-dev-5419.twil.io" ||
      (context.SUPABASE_URL || "").replace(/\/$/, "") !== root ||
      !context.SUPABASE_SECRET_KEY) return finish(503, "configuration");

  const job = event.job;
  const sid = event.CallSid;
  const phase = event.CallStatus;
  const phases = ["queued", "initiated", "ringing", "answered",
    "in-progress", "completed", "busy", "no-answer", "failed", "canceled"];
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(job || "") ||
      !/^CA[0-9a-fA-F]{32}$/.test(sid || "") || !phases.includes(phase) ||
      event.Direction !== "outbound-api" || event.ParentCallSid ||
      !context.ACCOUNT_SID || event.AccountSid !== context.ACCOUNT_SID) {
    return finish(400, "invalid_scheduled_event");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const r = await fetch(root + "/rest/v1/rpc/sc_voice_status", {
      method: "POST", redirect: "error", signal: controller.signal,
      headers: {
        apikey: context.SUPABASE_SECRET_KEY,
        "Content-Type": "application/json",
        Accept: "application/json"
      },
      body: JSON.stringify({ job, sid, phase })
    });
    if (!r.ok) return finish(502, "database_rejected");
    const result = await r.json();
    if (!["progress","ignored_old_event","already_processed",
          "confirmed_today","retry_scheduled","review_required"].includes(result)) {
      return finish(502, "unexpected_result");
    }
    return finish(200, result);
  } catch {
    return finish(503, "status_unconfirmed");
  } finally {
    clearTimeout(timer);
  }
};