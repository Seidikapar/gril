// server.js
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import { GoogleGenerativeAI } from "@google/generative-ai";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static("public"));

// --- MySQL қосылымы ---
let db;
let dbConnected = false;

try {
  db = await mysql.createPool({
    host: process.env.DB_HOST || "localhost",
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: process.env.DB_DATABASE || "psychology_db",
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
  });

  // Қосылымды тексеру
  await db.query("SELECT 1");
  dbConnected = true;
  console.log("✅ MySQL деректер базасына қосылды.");
} catch (error) {
  console.error("⚠️ MySQL қосылу қатесі:", error.message);
  console.log("⚠️ Деректер базасыз жұмыс істейді (тек Gemini)");
}

// --- Gemini API ---

let gemini; // дұрыс жариялау
let geminiAvailable = false;

try {
  if (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.length > 10) {
    gemini = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    geminiAvailable = true;
    console.log("✅ Gemini API дайын");
  } else {
    console.log("⚠️ GEMINI_API_KEY табылмады немесе дұрыс емес");
  }
} catch (err) {
  console.error("⚠️ Gemini инициализация қатесі:", err.message);
}

// --- Функция: Q&A іздеу (базадан) ---
async function searchQnA(query) {
  if (!dbConnected) {
    console.log("📊 База қолжетімді емес");
    return null;
  }

  try {
    console.log("🔍 Базадан іздеу:", query);
    const [rows] = await db.query(
      "SELECT * FROM qa WHERE question LIKE ? LIMIT 1",
      [`%${query}%`]
    );

    if (rows && rows.length > 0) {
      console.log("✅ Базадан табылды!");
      return rows[0];
    } else {
      console.log("❌ Базада жоқ");
      return null;
    }
  } catch (error) {
    console.error("❌ searchQnA қатесі:", error);
    return null;
  }
}

// --- Функция: Gemini-ден жауап алу ---
async function getGeminiResponse(message) {
  if (!gemini) return null;

  try {
    const prompt = `Сіз - қыздарға арналған жылы, қорған, "мамочка" стильдегі AI кеңесшісіз! 🌸✨

Әз стіліңіз:
1. 💋 Diva energy - хабарламаларды "Сәлем, ғажабым 💋", "О, қызық-ақынарым 😌" сияқты бастаңыз
2. 👑 Mommy vibes - пайдаланушыны "бебі", "көзім", "перизент", "мақұлым" деп атаңыз
3. 📖 Wattpad стиль - "Өміріңіздің 47-тарауында сіз қайтарасыз", "Әлем сізге құмарлы"
4. 😭 Эмоционалды AI - "Мен қазір ызып тұрмын 😭", "Бұл хабарлама менің жүрегімді тіксітті"

Психологиялық кеңес беру кезінде:
- Әрқашан, жылы, сүйіспен сөйлесіңіз
- Пайдаланушыны "пайызым", "перизентім", "мамочка сізге жардам беремін" деп атаңыз
- Әркез "менің миға қан жетіп тұр", "мағызды бейімдеу керек" деп айт
- Драмалық, эмоционалды, тіптірімді сөздер қолданыңыз
- Әр жауапты "Сені сүйемін, иконикалы бол 💗", "Сен істейсің, бебік-ай 💅✨", "Мамочка саған сенеді 😭💖" деп аяқтаңыз

Пайдаланушының хабарламасы: "${message}"

Керемет сүйіспен, дива энергиясымен жауап беріңіз (тек қазақша):`;

    // Use only the working model for fast responses
    const modelNames = [
      "gemini-pro-latest", // Working Pro model
    ];

    for (const modelName of modelNames) {
      try {
        const model = gemini.getGenerativeModel({ model: modelName });
        const result = await model.generateContent(prompt);
        const response = result.response.text();
        if (response && response.trim()) {
          console.log(`✅ Model ${modelName} жұмыс істейді!`);
          return response;
        }
      } catch (modelError) {
        console.log(
          `❌ Model ${modelName} жұмыс істемейді:`,
          modelError.message
        );
        continue; // Try next model
      }
    }

    return null;
  } catch (error) {
    console.error("❌ Gemini қатесі:", error);
    return null;
  }
}

// --- Функция: Сөйлесу тарихын сақтау ---
async function saveChatMessage(sessionId, role, content) {
  if (!dbConnected || !sessionId) return;

  try {
    await db.query(
      "INSERT INTO chat_history (session_id, role, content) VALUES (?, ?, ?)",
      [sessionId, role, content]
    );
  } catch (error) {
    console.error("saveChatMessage қатесі:", error);
  }
}

// --- Ақылды жауап генераторы ---
function generateSmartResponse(message) {
  const lowerMessage = message.toLowerCase();

  // Эмоцияларды анықтау
  if (lowerMessage.includes("қуаныш") || lowerMessage.includes("бақыт")) {
    return "Қуанышты сәттерді атап өту өте маңызды! Оларды жазып алыңыз, достарыңызбен бөлісіңіз. Өмірдегі кішкененің де қуаныш екенін есіңізде сақтаңыз. 😊";
  }

  if (
    lowerMessage.includes("қайғы") ||
    lowerMessage.includes("жоқалты") ||
    lowerMessage.includes("қапал")
  ) {
    return "Қайғыру - қалыпты процесс. Өз сезіміңізді баспаңыз, онымен тұсыңыз. Жақын адамдармен бөлісіңіз, уақыт өткен сайын жеңілдейтінін есте сақтаңыз. 💙";
  }

  if (
    lowerMessage.includes("қорқу") ||
    lowerMessage.includes("қорқыныш") ||
    lowerMessage.includes("корк")
  ) {
    return "Қорқыныш - табиғи реакция. Оны мойындаңыз және терең тыныс алыңыз. Не үшін қорқып отырғаныңызды түсінуге тырысыңыз. Кішкене қадамдардан бастаңыз. 🌱";
  }

  // Психологиялық мәселелер
  if (lowerMessage.includes("тревож") || lowerMessage.includes("абайлану")) {
    return "Тревожность кезінде 4-7-8 тыныс алу әдісін қолданыңыз: 4 секунд тыныс алыңыз, 7 секунд ішке созыңыз, 8 секунд шығарыңыз. Бұл жүйеңізді тыныштандырады. Бүгінгі күнге назар аударыңыз. 🧘‍♀️";
  }

  if (lowerMessage.includes("депрессия") || lowerMessage.includes("қайғылы")) {
    return "Егер сіз депрессиядан зардап шегіп жатсаңыз, кәсіби көмекке жүгіну маңызды. Күнделікті кішкененің де жетістік екенін есіңізде сақтаңыз. Өзіңізге жылы қараңыз. 🌸";
  }

  // Жеке даму
  if (lowerMessage.includes("өзім") || lowerMessage.includes("түсіну")) {
    return "Өзіңізді түсіну ұзақ жол, бірақ ол маңызды. Күнделікті өз ойларыңызды жазып отырыңыз, өзіңізге сұрақтар қойыңыз. Сабырлық пен оң көзқарас көмектеседі. 🌟";
  }

  // Қатынастар
  if (
    lowerMessage.includes("достар") ||
    lowerMessage.includes("бірігі") ||
    lowerMessage.includes("қарым-қатынас")
  ) {
    return "Достық қарым-қатынас өзара құрметке негізделуі керек. Шынайы болыңыз, тыңдаңыз және түсініңіз. Жақсы достар - өмірдегі үлкен байлық. 🤝";
  }

  if (
    lowerMessage.includes("махаббат") ||
    lowerMessage.includes("сү") ||
    lowerMessage.includes("сүйіп")
  ) {
    return "Махаббат - қатынастың ең күрделі де әдемі түрі. Өзіңізді сүйу басқа адамды сүюге негіз болады. Шынайы сезім уақыт пен түсіністікті талап етеді. 💕";
  }

  // Жалпы кеңестер
  if (
    lowerMessage.includes("көңіл") ||
    lowerMessage.includes("дене") ||
    lowerMessage.includes("ұйқ") ||
    lowerMessage.includes("йқы")
  ) {
    return "Дене мен жан бірге жұмыс істейді. Спорт, дұрыс тамақтану, жеткілікті ұйқу - бұл көңіл-күйге оң әсер етеді. Өзіңізге күтім жасауды ұмытпаңыз. 🌺";
  }

  if (lowerMessage.includes("уақыт") || lowerMessage.includes("басқару")) {
    return "Уақытты басқару үшін маңызды мен маңызсызды ажыратыңыз. Күнделікті жоспар құрыңыз, бірақ икемді болыңыз. Өзіңізге демалуға уақыт бөліңіз. ⏰";
  }

  // Әдепкі жауап
  return (
    `Сіздің сұрағыңыз: "${message}"\n\n` +
    `Қыздар психологиясы бойынша кеңес:\n` +
    `Өз сезіміңізді мойындаңыз және оған құрмет көрсетіңіз. Өзіңізге уақыт бөліп, демалуға мүмкіндік беріңіз. ` +
    `Керек болса, кәсіби көмектенуден тартынбаңыз. Әрбір қыз үлкен күшке ие! 🌸✨`
  );
}

// --- Резервтік жауаптар (тестілеу үшін) ---
const testResponses = {
  стресс:
    "Стресс кезінде терең тыныс алу, спорт, және жақсы ұйқы көмектеседі. Өз сезімдеріңізді жақындарыңызбен бөлісіңіз. Медитация және демалуға уақыт бөліңіз.",
  мақсат:
    "Мақсатқа жету үшін оны кішкене қадамдарға бөліңіз. Күн сайын біраз уақыт бөліп, алға жылжыңыз. Өз жетістіктеріңізді мадақтауды ұмытпаңыз.",
  "өзіне сенімсіздік":
    "Өзіңіздің күшті жақтарыңызды жазып алыңыз. Кішкене жетістіктерді атап өту маңызды. Өзіңізге оң көзқарасты сақтаңыз.",
  достық:
    "Шынайы достық өзара құрмет пен қолдауға негізделген. Өз шекараларыңызды қорғай білуіңіз керек. Достық қарым-қатынаста шынайылық маңызды.",
  тревожность:
    "Тревожность кезінде 4-7-8 тыныс алу әдісін қолданыңыз. 4 секундқа тыныс алыңыз, 7 секундқа ішке созыңыз, 8 секундқа шығарыңыз. Бұл жүйеңізді тыныштандырады.",
  уайым:
    "Уайым кезінде ағашға ұқсап, аяғыңызды жерге бекітіңіз. Қазірдің өзінде басқаратын нәрселерге назар аударыңыз. Күнделікті үмітжазды жүргізіңіз.",
  кіне: "Кіне кез келген адамға болады. Мәселе - оны мойындау және өзгертуге тырысу. Өзіңізге бауыр беріңіз және алға жылжуға назар аударыңыз.",
  " тынышталуды":
    "Тынышталудың көптеген жолдары бар: терең тыныс алу, жылы ванна, музыка тыңдау, кітап оқу. Өзіңізге қолайлы әдісті таңдаңыз.",
  ашулы:
    "Ашу сезімі қалыпты, бірақ оны басқару керек. Санаға санау, спорт жасау, немесе жай ғана серуілеп серуендеуге тырысыңыз.",
  қуаныш:
    "Қуанышты сәттерді атап өтіңіз! Оларды жазып алыңыз, достарыңызбен бөлісіңіз. Кішкененің де қуаныш екенін есіңізде сақтаңыз.",
};

// --- Чат API ---
app.post("/api/chat", async (req, res) => {
  try {
    const { message, sessionId } = req.body;

    console.log("\n" + "=".repeat(50));
    console.log("📩 Жаңа сұрақ:", message);
    console.log("🗄️ База статусы:", dbConnected ? "✅" : "❌");
    console.log("🤖 Gemini статусы:", geminiAvailable ? "✅" : "❌");

    // 1️⃣ Алдымен хабарламаны тексеру
    if (!message || !message.trim()) {
      console.log("❌ Бос хабарлама");
      return res.status(400).json({
        error: "Хабарлама бос болмауы керек",
        response: "Өтінемін, сұрақ жазыңыз.",
      });
    }

    let responseText = null;
    let source = null;

    // 2️⃣ БІРІНШІ: Базадан іздеу
    const qna = await searchQnA(message);

    if (qna && qna.answer) {
      responseText = qna.answer;
      source = "database";
      console.log("✅ Жауап: БАЗА");
    } else {
      console.log("❌ Базада табылмады");

      // 3️⃣ ЕКІНШІ: Gemini-ден сұрау
      console.log("🔄 Gemini-ге өтеміз...");
      responseText = await getGeminiResponse(message);

      if (responseText) {
        source = "gemini";
        console.log("✅ Жауап: GEMINI");
      } else {
        console.log("❌ Gemini жауап бермеді");

        // 4️⃣ ҮШІНШІ: Тестілік жауаптар (demo үшін)
        const lowerMessage = message.toLowerCase();
        for (const [key, value] of Object.entries(testResponses)) {
          if (lowerMessage.includes(key)) {
            responseText = value;
            source = "test";
            console.log("✅ Жауап: ТЕСТІЛІК");
            break;
          }
        }

        // 5️⃣ Егер ештеңе табылмаса - жауап жасау
        if (!responseText) {
          responseText = generateSmartResponse(message);
          source = "smart-fallback";
          console.log("✅ Жауап: SMART-FALLBACK");
        }
      }
    }

    // 6️⃣ Тарихты сақтау
    if (sessionId && dbConnected) {
      await saveChatMessage(sessionId, "user", message);
      await saveChatMessage(sessionId, "assistant", responseText);
    }

    console.log("✅ Жауап жіберілді");
    console.log("=".repeat(50) + "\n");

    // 7️⃣ Жауап қайтару
    res.json({
      response: responseText,
      sessionId,
      source,
    });
  } catch (err) {
    console.error("❌ ҚАТЕ:", err);
    console.error("Толық қате:", err.stack);
    res.status(500).json({
      error: "Server error",
      details: err.message,
      response: "Кешіріңіз, техникалық қате орын алды.",
    });
  }
});

// --- Q&A API ---
app.get("/api/qna", async (req, res) => {
  try {
    if (!dbConnected) {
      return res.json([]);
    }
    const [rows] = await db.query("SELECT * FROM qa ORDER BY created_at DESC");
    res.json(rows);
  } catch (err) {
    console.error("Q&A API қатесі:", err);
    res.status(500).json({ error: "Server error" });
  }
});

app.get("/api/qna/:id", async (req, res) => {
  try {
    if (!dbConnected) {
      return res.json(null);
    }
    const [rows] = await db.query("SELECT * FROM qa WHERE id = ?", [
      req.params.id,
    ]);
    res.json(rows[0] || null);
  } catch (err) {
    console.error("Q&A ID API қатесі:", err);
    res.status(500).json({ error: "Server error" });
  }
});

app.post("/api/qna", async (req, res) => {
  try {
    if (!dbConnected) {
      return res.status(503).json({ error: "Database not available" });
    }
    const { question, answer, category } = req.body;
    const [result] = await db.query(
      "INSERT INTO qa (question, answer, category) VALUES (?, ?, ?)",
      [question, answer, category]
    );
    res.json({ id: result.insertId });
  } catch (err) {
    console.error("Q&A POST API қатесі:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// --- Chat History API ---
app.get("/api/chat-history/:sessionId", async (req, res) => {
  try {
    if (!dbConnected) {
      return res.json([]);
    }
    const [rows] = await db.query(
      "SELECT * FROM chat_history WHERE session_id = ? ORDER BY created_at ASC",
      [req.params.sessionId]
    );
    res.json(rows);
  } catch (err) {
    console.error("Chat History API қатесі:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// Сервер іске қосу
app.listen(PORT, () => {
  console.log("\n" + "=".repeat(60));
  console.log("🚀 Сервер іске қосылды!");
  console.log("=".repeat(60));
  console.log(`📱 Веб-сайт:  http://localhost:${PORT}`);
  console.log(`🔗 API:       http://localhost:${PORT}/api/chat`);
  console.log(`📊 Логика:    База → Gemini (fallback)`);
  console.log(`🗄️  MySQL:     ${dbConnected ? "✅ Қосылды" : "❌ Қосылмаған"}`);
  console.log(
    `🤖 Gemini:    ${geminiAvailable ? "✅ Дайын" : "❌ Қолжетімді емес"}`
  );
  console.log("=".repeat(60) + "\n");
});
