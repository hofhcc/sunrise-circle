// Protected /wellness-menu in sunrise-circle-dev only.
exports.handler = function (context, event, callback) {
  const voice = new Twilio.twiml.VoiceResponse();
  const done = () => callback(null, voice);
  if (context.DOMAIN_NAME !== "sunrise-circle-dev-5419.twil.io") {
    voice.hangup();
    return done();
  }

  const pass = String(event.pass || "0");
  const digit = String(event.Digits || "");
  if (pass === "1" || pass === "2") {
    if (/^[0123]$/.test(digit)) {
      // The protected receiver must verify CallSid before saving.
      voice.redirect({ method: "POST" }, "/handle-response?choice=" + digit);
      return done();
    }
    if (pass === "2") {
      voice.say("We didn't get a valid choice. Your check-in is still open. Goodbye.");
      voice.hangup();
      return done();
    }
  } else if (pass !== "0") {
    voice.hangup();
    return done();
  }

  const menu = voice.gather({
    input: "dtmf", numDigits: 1, timeout: 15, finishOnKey: "",
    actionOnEmptyResult: true, method: "POST",
    action: "/wellness-menu?pass=" + (pass === "0" ? "1" : "2")
  });
  const audio = "https://sunrise-circle-9072.twil.io/";
  const play = file => menu.play(audio + file + ".mp3");

  if (pass === "0") {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Toronto", weekday: "long",
      year: "numeric", month: "numeric", day: "numeric",
      hour: "2-digit", hourCycle: "h23"
    }).formatToParts(new Date());
    const p = Object.fromEntries(parts.map(x => [x.type, x.value]));
    const day = Math.floor(Date.UTC(+p.year, +p.month - 1, +p.day) / 86400000);
    const hour = Number(p.hour);
    const morning = hour >= 5 && hour < 12;
    const period = morning ? "morning" : hour >= 12 && hour < 18 ? "afternoon" : "evening";
    // Enable sets 2 through 5 only after their introductions are uploaded.
    const sets = [1, ...[2,3,4,5].filter(n => context["SC_SET_" + n] === "ready")];
    const set = sets[day % sets.length];
    if (hour < 5 || event.Direction === "inbound") {
      menu.say("Welcome to Sunrise Circle. Let's check in.");
    } else if (set === 1 && morning) {
      play("good-morning");
      play(p.weekday.toLowerCase());
    } else {
      menu.say("Good " + period + ". This is Sunrise Circle. It's " + p.weekday + ".");
      if (set !== 1) play("intro-" + set + "-" + period);
    }
  } else {
    menu.say("Let's try the options once more.");
  }
  ["press-1", "option-2", "option-3", "press-0"].forEach(play);
  return done();
};