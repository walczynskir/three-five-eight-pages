document.addEventListener('DOMContentLoaded', () => {
  const introduction = {
    pl: "W „Nowej grze” wybierz 3–5–8 albo 9–5–2. Dokładaj do koloru wyjścia i staraj się wziąć więcej lew niż wyznacza Twój cel. W 3–5–8 wygrywasz za 12 lew w rozdaniu, a w 9–5–2 za co najmniej +10 punktów łącznie, gdy prowadzisz samodzielnie.",
    en: "Choose 3–5–8 or 9–5–2 in New game. Follow suit and try to beat your trick target. Win 3–5–8 with 12 tricks in one deal, or 9–5–2 by taking the sole lead with at least +10 points overall.",
    de: "Wähle 3–5–8 oder 9–5–2 unter „Neues Spiel“. Bediene die angespielte Farbe und versuche, dein Stichziel zu übertreffen. Bei 3–5–8 gewinnst du mit 12 Stichen in einer Runde, bei 9–5–2 mit mindestens +10 Punkten als alleiniger Spitzenreiter.",
    es: "Elige 3–5–8 o 9–5–2 en «Nueva partida». Asiste al palo de salida e intenta superar tu objetivo de bazas. En 3–5–8 ganas con 12 bazas en una mano. En 9–5–2, con al menos +10 puntos acumulados y el primer puesto en solitario.",
    fr: "Choisissez 3–5–8 ou 9–5–2 dans « Nouvelle partie ». Fournissez la couleur demandée et essayez de dépasser votre objectif de plis. Gagnez en prenant 12 plis sur une donne en 3–5–8 ou en menant seul avec au moins +10 points au total en 9–5–2.",
    it: "Scegli 3–5–8 o 9–5–2 in «Nuova partita». Rispondi al seme di uscita e cerca di superare il tuo obiettivo di prese. Vinci con 12 prese in una mano nel 3–5–8, oppure con almeno +10 punti complessivi e il primo posto senza pari nel 9–5–2.",
    uk: "У «Новій грі» виберіть 3–5–8 або 9–5–2. Ходіть у масть, якщо можете, і намагайтеся перевищити свою ціль за взятками. У 3–5–8 виграє той, хто бере 12 взяток за роздачу, у 9–5–2 — одноосібний лідер із сумою від +10 очок.",
    ar: "اختر 3–5–8 أو 9–5–2 في «لعبة جديدة». اتبع نوع البطاقة الأولى وحاول تجاوز هدفك من اللمّات. في 3–5–8 تفوز بجمع 12 لمّة في جولة واحدة. في 9–5–2 تفوز عندما تتصدّر وحدك بما لا يقل عن +10 نقاط إجمالًا.",
    hi: "«नया खेल» में 3–5–8 या 9–5–2 चुनें। पहले पत्ते के सूट का पालन करें और अपनी ट्रिक का लक्ष्य पार करें। 3–5–8 में एक डील में 12 ट्रिक से जीतें। 9–5–2 में कुल कम से कम +10 अंक और अकेली बढ़त चाहिए।",
    "zh-Hans": "在“新游戏”中选择 3–5–8 或 9–5–2。有首出花色时必须跟牌，并尽量超过自己的赢墩目标。3–5–8 单局赢 12 墩即可获胜；9–5–2 则要求累计至少 +10 分且单独领先。",
  };

  window.GamesChestWelcome.mount({
    game: "358",
    destination: document.querySelector("dialog.shared-settings .settings-body"),
    getContent: language => introduction[language] ?? introduction.en,
  });
});
