// Twilio Function path: /handle-response (Protected, development only)
exports.handler = async function (context, event, callback) {
  const voice = new Twilio.twiml.VoiceResponse();
  const done = () => callback(null, voice);
  function end(message) {
    if (message) voice.say(message);
    voice.hangup();
    return done();
  }

  const root = "https://ueooffqqlnnafukzsxqh.supabase.co";
  const choice = String(event.choice ?? "");
  const emergency = "If this is an emergency, hang up and call 911.";
  const failed = "We could not confirm your check-in. Please contact Sunrise Circle directly. ";
  if (context.DOMAIN_NAME !== "sunrise-circle-dev-5419.twil.io") {
    return end();
  }

  // A transfer outcome must never create another check-in or dial again.
  if (event.transfer === "done") {
    if (event.DialCallStatus === "completed") return end();
    return end("We could not connect you. Your request is still pending. " + emergency);
  }

  if (!/^[0123]$/.test(choice) || !event.CallSid ||
      event.Direction !== "outbound-api" || !event.To ||
      !context.SUPABASE_SECRET_KEY ||
      (context.SUPABASE_URL || "").replace(/\/$/, "") !== root) {
    return end(failed + emergency);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  let result;
  try {
    const r = await fetch(root + "/rest/v1/rpc/sc_save_voice_choice", {
      method: "POST",
      redirect: "error",
      signal: controller.signal,
      headers: {
        apikey: context.SUPABASE_SECRET_KEY,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        p_sid: event.CallSid, p_choice: choice, p_to: event.To
      })
    });
    if (r.ok) result = await r.json();
  } catch {
    console.error("Sunrise Circle check-in could not be confirmed.");
  } finally {
    clearTimeout(timer);
  }

  if (result?.saved !== true) return end(failed + emergency);

  if (choice !== "0") {
    const clips = { "1": "okay", "2": "friendly-call-back", "3": "transportation" };
    voice.play("https://sunrise-circle-9072.twil.io/" + clips[choice] + ".mp3");
    return end();
  }

  voice.say("We received your request for non-emergency assistance. " + emergency);
  const from = context.SUNRISE_CALLER_ID || context.TWILIO_PHONE_NUMBER;
  const to = context.URGENT_TRANSFER_NUMBER;
  const valid = n => /^\+1[2-9]\d{9}$/.test(n || "");
  if (result.duplicate !== false || context.SC_TEST_TRANSFER !== "yes" ||
      !valid(from) || !valid(to) || to === from || to === event.To) {
    return end("Your request is pending. We cannot connect you directly on this test call.");
  }
  voice.say("Please stay on the line while we try the coordinator.");
  voice.dial({
    callerId: from, timeout: 20, answerOnBridge: true,
    action: "/handle-response?transfer=done", method: "POST"
  }).number(to);
  return done();
};