/** BASTION — TG social helpers (Phase A: postcard share + invite deep link). Never share КБЖУ/weight. */
(function (global) {
  const APP_URL = "https://saltylooter.github.io/BastionNutrition/";
  // Set to your BotFather username without @: used for t.me deep links / startapp.
  const BOT_USERNAME = "@BastionNutrition_app";

  function botUsername() {
    return (BOT_USERNAME || "").replace(/^@/, "").trim();
  }

  function inviteDeepLink(payload) {
    const bot = botUsername();
    const startapp = payload || "fire";
    if (bot) return `https://t.me/${bot}?startapp=${encodeURIComponent(startapp)}`;
    return APP_URL;
  }

  function shareUrl(text, link) {
    const u = link || inviteDeepLink("fire");
    return `https://t.me/share/url?url=${encodeURIComponent(u)}&text=${encodeURIComponent(text)}`;
  }

  /** Fantasy-only postcard — no kcal / macros / body talk. */
  function postcardText(state, card) {
    const streak = state.streak || 0;
    const title = (card && card.title) || "День снабжения";
    const titles = (state.titles || [])[0];
    const parts = [
      "БАСТИОН",
      title,
      streak > 0 ? `Огонёк серии · ${streak}` : "База на посту",
    ];
    if (titles) parts.push(titles);
    parts.push("Честный день закрыт — без стыда и рейтингов.");
    parts.push(inviteDeepLink("fire"));
    return parts.join("\n");
  }

  function inviteText() {
    return [
      "БАСТИОН — привычка КБЖУ как уютная база в тёплых руинах.",
      "Без стыда, без соревнований. Пока соло — можно просто зайти.",
      inviteDeepLink("fire"),
    ].join("\n");
  }

  function openShare(text) {
    const tg = global.Telegram?.WebApp;
    const url = shareUrl(text);
    try {
      if (tg?.openTelegramLink) {
        tg.openTelegramLink(url);
        return "tg";
      }
    } catch (_) { /* fall through */ }
    try {
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(text);
        return "clipboard";
      }
    } catch (_) { /* fall through */ }
    return "none";
  }

  function readStartParam() {
    const tg = global.Telegram?.WebApp;
    const p = tg?.initDataUnsafe?.start_param || "";
    return String(p || "");
  }

  function readTgUser() {
    const u = global.Telegram?.WebApp?.initDataUnsafe?.user;
    if (!u?.id) return null;
    return {
      id: u.id,
      firstName: u.first_name || "",
      username: u.username || "",
    };
  }

  global.BastionSocial = {
    APP_URL,
    botUsername,
    inviteDeepLink,
    shareUrl,
    postcardText,
    inviteText,
    openShare,
    readStartParam,
    readTgUser,
  };
})(window);
