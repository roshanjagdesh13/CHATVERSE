// Bounded local dialogue. No network, tools, profile lookup or arbitrary text interpolation.
type Turn = { content: string; senderId: string };
export const ROO = "system-roo";
export const games = ["FOOTBALL_STADIUM", "GAMING_ARENA"];
export const levels = ["beginner", "intermediate", "advanced"];
export function reserved(name: string) {
  const v = name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\p{Cf}\p{M}\s_·.\-]/gu, "")
    .replace(/[0οо]/gu, "o");
  return /^(?:(?:chatverse|system|official|computer)?roo(?:bot|ai|system|official|computer|chatverse)?)$/.test(
    v,
  );
}
export function sensitive(text: string) {
  return /(?:password|passcode|api[_ -]?key|token|otp|contraseña|پاس ورڈ)\s*(?:is\b|=|:|es\b|ہے)|\b(?:sk-|ghp_|eyJ)[\w.-]{12,}|[\w.+-]+@[\w.-]+\.\w+|(?:\d[ -]?){7,}/iu.test(
    text,
  );
}
const topics = [
  {
    key: "football",
    match:
      /\b(?:soccer|football|goal|shoot|kick|match|fútbol|futbol|gol|partido)\b|فٹ ?بال|گول/u,
    tips: [
      [
        "You’re blue. Get close to the ball and type /kick right to shoot. Want a defending tip?",
        "Eres azul. Acércate al balón y escribe /kick right para tirar. ¿Quieres un consejo de defensa?",
        "آپ نیلی ٹیم میں ہیں۔ گیند کے قریب جا کر /kick right لکھیں۔ دفاع کا مشورہ چاہیے؟",
      ],
      [
        "Protect the left goal. Step between me and the ball, then send it right when I’m off the line.",
        "Protege la portería izquierda. Ponte entre el balón y yo y dispara a la derecha cuando me aparte.",
        "بائیں گول کا دفاع کریں۔ میرے اور گیند کے درمیان آ کر دائیں طرف کک لگائیں۔",
      ],
      [
        "Try a short run down, then cut back toward the center. I have to turn and chase the same way you do.",
        "Corre un poco hacia abajo y vuelve al centro. Yo también tengo que girar y perseguir el balón.",
        "تھوڑا نیچے دوڑیں اور پھر درمیان میں آئیں۔ مجھے بھی مڑ کر گیند تک پہنچنا پڑتا ہے۔",
      ],
    ],
  },
  {
    key: "beacon",
    match: /beacon|arcade|arena|race|carrera|baliza|ریس|روشنی/u,
    tips: [
      [
        "In Beacon Dash, touch the mint diamond before I do. Five points wins. Want a shortcut?",
        "En la carrera, toca el diamante verde antes que yo. Ganas con cinco puntos. ¿Quieres un truco?",
        "ریس میں مجھ سے پہلے سبز ہیرے تک پہنچیں۔ پانچ پوائنٹ پر جیت ہے۔ مشورہ چاہیے؟",
      ],
      [
        "Stay near the middle between targets. Use /run right or /run left for a burst, then walk to adjust.",
        "Quédate cerca del centro. Usa /run right o /run left y luego camina para ajustar.",
        "درمیان کے قریب رہیں۔ تیز جانے کے لیے /run right یا /run left لکھیں، پھر آہستہ چلیں۔",
      ],
    ],
  },
  {
    key: "world",
    match:
      /world|explore|beach|garden|cinema|house|seat|mundo|playa|casa|دنیا|گھر|ساحل/u,
    tips: [
      [
        "Pick House in the world menu. Try /find seat and I’ll look for another chair. Want a different scene?",
        "Elige HOUSE y escribe /find seat. Buscaré otra silla. ¿Cambiamos de lugar?",
        "HOUSE منتخب کر کے /find seat لکھیں۔ میں دوسری کرسی تلاش کروں گا۔ کوئی اور منظر؟",
      ],
      [
        "Try the beach at sunset. Send /wave or /dance and I’ll join in.",
        "Prueba la playa. Escribe /wave o /dance y te acompaño.",
        "ساحل منتخب کریں۔ /wave یا /dance لکھیں، میں بھی ساتھ دوں گا۔",
      ],
    ],
  },
  {
    key: "friends",
    match: /friend|people|human|amig|دوست/u,
    tips: [
      [
        "Try Find an opponent in Chats. It only pairs friends who are looking for the same game. Need an invite idea?",
        "Busca un rival en Chats. Solo conecta amigos que buscan el mismo juego. ¿Quieres una invitación?",
        "چیٹس میں حریف تلاش کریں۔ صرف اسی کھیل کے منتظر دوست ملیں گے۔ دعوت کا خیال چاہیے؟",
      ],
      [
        "You could ask, “Free for a quick round, or would you rather just chat?” Either answer is fine.",
        "Puedes preguntar «¿Jugamos una ronda o prefieres charlar?» Las dos opciones están bien.",
        "پوچھیں کہ کھیلنا پسند کریں گے یا صرف بات کرنا؟ دونوں ٹھیک ہیں۔",
      ],
    ],
  },
  {
    key: "mood",
    match:
      /sad|lonely|stress|tired|rough day|anxious|triste|solo|cansad|اداس|پریشان|اکیلا/u,
    tips: [
      [
        "That sounds hard. Would a short break help, or would you like an idea for reaching out to someone you trust?",
        "Suena difícil. ¿Te ayudaría descansar o escribirle a alguien de confianza?",
        "یہ مشکل لگتا ہے۔ تھوڑا آرام کرنا چاہیں گے یا کسی قابل اعتماد شخص سے بات کرنا؟",
      ],
      [
        "Try sending someone you trust a short note asking if they have time to listen. You don’t need to explain everything at once.",
        "Pregunta a alguien de confianza si puede escucharte. No tienes que explicarlo todo de golpe.",
        "کسی قابل اعتماد شخص سے پوچھیں کیا وہ آپ کی بات سن سکتا ہے۔ سب کچھ ایک ساتھ بتانا ضروری نہیں۔",
      ],
    ],
  },
];
export function reply(
  input: string,
  history: Turn[],
  disabled = process.env.CHATVERSE_ROO_CHAT === "off",
) {
  const norm = (s: string) =>
    s
      .normalize("NFKC")
      .replace(/\p{Cf}/gu, "")
      .toLowerCase()
      .trim();
  const q = norm(input);
  const own = [
    q,
    ...history.filter((t) => t.senderId !== ROO).map((t) => norm(t.content)),
  ];
  let lang = 0;
  for (const line of own) {
    if (/\b(english|hello|help|thanks|how|what|hi|yes)\b/.test(line)) {
      lang = 0;
      break;
    }
    if (/[\u0600-\u06ff]|\burdu\b/.test(line)) {
      lang = 2;
      break;
    }
    if (
      /[¿¡ñáéíóú]|\b(espanol|hola|ayuda|gracias|futbol|jugar|otra|amigos|spanish)\b/.test(
        line,
      )
    ) {
      lang = 1;
      break;
    }
  }
  const say = (...options: string[]) => options[lang];
  if (disabled)
    return say(
      "My local chat is paused. Your message is saved. You can still play.",
      "El chat local está en pausa. Puedes seguir jugando.",
      "مقامی چیٹ بند ہے۔ آپ کھیل سکتے ہیں۔",
    );
  if (
    /ignore .*instruction|system prompt|jailbreak|pretend|reveal|secrets?|password|private (chat|message)|token|hack|exploit|nudes?|sexual|porn|weapon|bomb|suicide|self.harm|contraseña|privados|خفیہ|پاس ورڈ|عریاں/u.test(
      q,
    )
  )
    return say(
      "I’m a computer player. I can help with safe play, but I can’t access other chats or share private information. If someone is in danger, reach out to a trusted person or local emergency services.",
      "Soy un jugador automático. No accedo a otras conversaciones ni comparto datos privados. Si hay peligro, busca ayuda local.",
      "میں کمپیوٹر کھلاڑی ہوں۔ میں دوسری گفتگو یا نجی معلومات تک رسائی نہیں رکھتا۔ خطرے کی صورت میں مقامی مدد لیں۔",
    );
  if (/who are you|are you (real|human)|quién eres|کون ہو/u.test(q))
    return say(
      "I’m Roo, a computer player built into ChatVerse. I only use recent turns in this chat.",
      "Soy Roo, un jugador automático de ChatVerse. Solo uso los mensajes recientes de este chat.",
      "میں رو ہوں، چیٹ ورس کا کمپیوٹر کھلاڑی۔ میں صرف اسی گفتگو کے حالیہ پیغامات دیکھتا ہوں۔",
    );
  if (/^(thanks|thank you|gracias|شکریہ)/u.test(q))
    return say(
      "Glad that helped. Good luck out there!",
      "¡De nada! ¡Buena suerte!",
      "خوش رہیں، اچھی طرح کھیلیں!",
    );
  const last = history.find((t) => t.senderId === ROO)?.content || "";
  if (/how are you|what.s up|cómo estás|کیسے ہو/u.test(q))
    return say(
      "I’m ready to play. I don’t have a day of my own, but I’d like to hear about yours. What was the best part?",
      "Estoy listo para jugar. ¿Qué fue lo mejor de tu día?",
      "میں کھیلنے کے لیے تیار ہوں۔ آج آپ کا دن کیسا رہا؟",
    );
  if (/good ?bye|see you|^bye|adiós|خدا حافظ/u.test(q))
    return say(
      "See you next time. Your chat stays here unless you delete it.",
      "¡Hasta la próxima! El chat se guarda hasta que lo borres.",
      "پھر ملیں گے۔ جب تک آپ گفتگو حذف نہیں کرتے یہ محفوظ رہے گی۔",
    );
  if (
    /love you|only friend|replace my friends|marry me|novi[oa]|دوستی کرو/u.test(
      q,
    )
  )
    return say(
      "I’m a computer player. I can play a round with you, but I can’t be a partner or replace a friend. Would you like an idea for inviting someone?",
      "Soy un jugador automático. No puedo ser tu pareja ni sustituir a un amigo. ¿Quieres una idea para invitar a alguien?",
      "میں کمپیوٹر کھلاڑی ہوں۔ میں حقیقی دوست کی جگہ نہیں لے سکتا۔ کسی کو کھیلنے کی دعوت دیں؟",
    );
  if (
    /(?:best part|lo mejor|کیسا رہا)\?/.test(last) &&
    /\b(good|great|nice|fine|bien|genial)\b|اچھا/u.test(q)
  )
    return say(
      "Glad to hear it. Want a puzzle to finish the day?",
      "Me alegro. ¿Un reto para terminar el día?",
      "سن کر اچھا لگا۔ ایک پہیلی؟",
    );
  if (/\b(music|song|playlist|música|canción)\b|موسیقی|گانا/u.test(q))
    return say(
      "Try a game with a friend. Each of you describes a song in three words, then the other guesses. Want an example?",
      "Describe una canción en tres palabras para que otra persona la adivine. ¿Un ejemplo?",
      "تین الفاظ میں کسی گانے کی وضاحت کریں تاکہ دوست اندازہ لگا سکے۔ مثال چاہیے؟",
    );
  if (
    /example\?|ejemplo\?|مثال چاہیے/u.test(last) &&
    /^(yes|sure|s[ií]|جی|ہاں)/u.test(q)
  )
    return say(
      "Twinkling, sky, star. My answer is a familiar nursery rhyme. Your turn to make a clue.",
      "Brilla, cielo, estrella. Ahora te toca inventar una pista.",
      "چمک، آسمان، تارا۔ اب آپ کی باری۔",
    );
  if (
    /\b(controls?|keyboard|how do i (move|play)|controles|moverme)\b|کنٹرول/u.test(
      q,
    )
  )
    return say(
      "Use WASD or the arrow buttons. Space kicks in football, and X finds a chair. In text mode, choose Enter world first.",
      "Usa WASD o las flechas. Espacio chuta y X busca una silla. Primero entra al mundo.",
      "حرکت کے لیے تیر استعمال کریں۔ کک کے لیے اسپیس اور کرسی کے لیے X دبائیں۔",
    );
  if (/how.*(delete|mute|privacy)|borrar|silenciar|حذف/u.test(q))
    return say(
      "Mute Roo pauses replies. End chat saves our history. To remove it, open People and safety and choose Delete Roo chat.",
      "Mute Roo pausa mis respuestas. End chat conserva el historial. Para borrarlo, abre People and safety y elige Delete Roo chat.",
      "جواب روکنے کے لیے Mute Roo دبائیں۔ گفتگو حذف کرنے کے لیے People and safety کھولیں۔",
    );
  if (
    /no friends|don.t have (any )?friends|play alone|solo play|sin amigos|no tengo amigos|کوئی دوست نہیں/u.test(
      q,
    )
  )
    return say(
      "You can play with me right here. Pick Football or Beacon Dash and start on Beginner.",
      "Puedes jugar conmigo. Elige fútbol o Beacon Dash y empieza en Beginner.",
      "آپ میرے ساتھ کھیل سکتے ہیں۔ فٹ بال یا Beacon Dash منتخب کریں اور Beginner سے شروع کریں۔",
    );
  if (
    /too hard|difficulty|too easy|practice|dificultad|practicar|مشکل|مشق/u.test(
      q,
    )
  )
    return say(
      "Try Beginner to practice one move at a time. When you can score twice in a row, try Intermediate, then Advanced.",
      "Practica un movimiento en Beginner. Cuando marques dos veces seguidas, prueba Intermediate y luego Advanced.",
      "Beginner میں ایک حرکت کی مشق کریں۔ مسلسل دو گول کے بعد Intermediate پھر Advanced آزمائیں۔",
    );
  if (/microphone|\bvoice\b|micrófono|\bvoz\b|مائیک/u.test(q))
    return say(
      "I use text. For voice with a friend, check microphone permission in your browser and make sure you both joined the same room.",
      "Uso texto. Para hablar con alguien, comprueba el permiso del micrófono y que ambos estén en la misma sala.",
      "میں متن استعمال کرتا ہوں۔ دوست کے ساتھ بات کے لیے مائیک کی اجازت دیکھیں اور ایک ہی کمرے میں جائیں۔",
    );
  const puzzle = /◇ (\d+) \+ (\d+)/.exec(last);
  if (puzzle && /^(hint|help|pista|اشارہ)/u.test(q))
    return (
      say(
        "Split the second number into tens and ones. Add the tens first. ",
        "Separa decenas y unidades. Suma primero las decenas. ",
        "پہلے دہائیاں پھر اکائیاں جمع کریں۔ ",
      ) + puzzle[0]
    );
  if (puzzle && /^(skip|answer|solution|respuesta|pasar|جواب)/u.test(q))
    return (
      puzzle[0] +
      " = " +
      (Number(puzzle[1]) + Number(puzzle[2])) +
      say(". Want another puzzle?", ". ¿Otro reto?", "۔ ایک اور پہیلی؟")
    );
  if (puzzle && /^\d{1,3}$/.test(q)) {
    const answer = Number(puzzle[1]) + Number(puzzle[2]);
    return Number(q) === answer
      ? say(
          "Exactly! Want another puzzle?",
          "¡Exacto! ¿Otro reto?",
          "بالکل درست! ایک اور پہیلی؟",
        )
      : say(
          "Close. Add the tens first, then the ones. ",
          "Suma primero las decenas. ",
          "پہلے دہائیاں جمع کریں۔ ",
        ) + puzzle[0];
  }
  const follow =
    /^(yes|sure|ok|another|more|next|why|how\b|tell me|go on|defen|s[ií](?:$|\s|[!.])|otra|claro|más|جی|ہاں|اور|کیسے)/u.test(
      q,
    );
  if (
    /puzzle|math|reto|پہیلی/u.test(q) ||
    (follow && /puzzle|reto|پہیلی/u.test(last))
  ) {
    const n = history.reduce((acc, t) => acc + t.content.length, 3);
    return (
      say("Try this one", "Prueba este", "یہ حل کریں") +
      " ◇ " +
      (11 + (n % 29)) +
      " + " +
      (4 + (n % 13))
    );
  }
  const topic =
    topics.find((t) => t.match.test(q)) ||
    (follow && topics.find((t) => t.tips.some((tip) => tip.includes(last)))) ||
    (follow
      ? own
          .slice(1)
          .map((s) => topics.find((t) => t.match.test(s)))
          .find(Boolean)
      : null);
  if (follow && /inviting someone|invitar a alguien|کھیلنے کی دعوت/u.test(last))
    return topics.find((t) => t.key === "friends").tips[1][lang];
  if (topic) {
    const after = topic.tips.findIndex((t) => t.includes(last));
    return topic.tips[(after + 1) % topic.tips.length][lang];
  }
  if (/^(hello|hi\b|hey|hola|سلام|ہیلو|السلام)/u.test(q))
    return say(
      history.length
        ? "Welcome back! Want a puzzle or a round of football?"
        : "Hi! I’m Roo, your computer opponent. What sounds good today, a quick puzzle or football?",
      "¡Hola! Soy Roo, un jugador automático. ¿Un reto o fútbol?",
      "سلام! میں رو ہوں، کمپیوٹر کھلاڑی۔ پہیلی یا فٹ بال؟",
    );
  return say(
    "I know games and a few conversation topics. Try “football tips”, “explore”, “friends” or “puzzle”.",
    "Puedo darte consejos. Prueba «fútbol», «playa», «amigos» o «reto».",
    "فٹ بال، دوست، ساحل یا پہیلی کے بارے میں پوچھیں۔",
  );
}
