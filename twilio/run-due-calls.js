// Protected /run-due-calls in sunrise-circle-dev only.
// Run from a separate Studio flow. Never use request data as a destination.
// SC_TEST_UNTIL is an ISO timestamp, no more than 15 minutes ahead.
exports.handler = async function (context, event, callback) {
  const response = new Twilio.Response();
  response.appendHeader("Content-Type", "application/json");
  response.appendHeader("Cache-Control", "no-store");
  function finish(status, state, callsPlaced = 0) {
    response.setStatusCode(status);
    response.setBody({ state, callsPlaced });
    return callback(null, response);
  }
  const root = "https://ueooffqqlnnafukzsxqh.supabase.co";
  const domain = "sunrise-circle-dev-5419.twil.io";
  if (context.DOMAIN_NAME !== domain ||
      (context.SUPABASE_URL || "").replace(/\/$/, "") !== root ||
      !context.SUPABASE_SECRET_KEY) return finish(503, "configuration");

  const to = context.SC_TEST_PHONE || "";
  const from = context.TWILIO_PHONE_NUMBER || "";
  const valid = n => /^\+1[2-9]\d{9}$/.test(n);
  if (!valid(to)) return finish(200, "test_number_required");
  const expiry = Date.parse(context.SC_TEST_UNTIL || "");
  const remaining = expiry - Date.now();
  const dispatch = context.SC_TEST_DIAL === "yes" && remaining > 0 &&
    remaining <= 900000 && event.mode === "test_call";
  if (dispatch && (!valid(from) || from === to)) return finish(400, "check_caller_id");

  async function rpc(name, body) {
    const res = await fetch(root + "/rest/v1/rpc/" + name, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(2500),
      headers: { apikey: context.SUPABASE_SECRET_KEY, "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    if (!res.ok) throw Error("Database request failed");
    return res.json();
  }

  let task;
  try {
    task = await rpc("sc_dev_next_call", { test_phone: to, dispatch });
  } catch {
    return finish(503, "check_database_before_retry");
  }
  if (!dispatch || task.state !== "claimed") return finish(200, task.state);
  if (!/^[a-f0-9-]{36}$/.test(task.job) || Date.now() >= expiry) {
    return finish(409, "claim_needs_review");
  }
  let call;
  try {
    call = await context.getTwilioClient().calls.create({
      to, from, method: "POST", url: "https://" + domain + "/wellness-menu",
      statusCallback: "https://" + domain + "/call-status?job=" + task.job,
      statusCallbackMethod: "POST",
      statusCallbackEvent: ["initiated", "ringing", "answered", "completed"],
      record: false, timeout: 30
    });
  } catch {
    // A timeout could follow a successful placement. Never redial automatically.
    return finish(502, "check_twilio_logs_before_retry", null);
  }
  try {
    await rpc("sc_voice_status", { job: task.job, sid: call.sid, phase: "queued" });
    return finish(200, "test_call_started", 1);
  } catch {
    return finish(502, "started_check_status_logs", 1);
  }
};