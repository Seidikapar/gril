// server.js
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import mysql from 'mysql2/promise';
import { GoogleGenerativeAI } from '@google/generative-ai';

dotenv.config();
const client = new GoogleGenerativeAI({
  apiKey: process.env.GEMINI_API_KEY,
});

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
        host: process.env.DB_HOST || 'localhost',
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || '',
        database: process.env.DB_DATABASE || 'psychology_db',
        waitForConnections: true,
        connectionLimit: 10,
        queueLimit: 0,
    });
    
    // Қосылымды тексеру
    await db.query('SELECT 1');
    dbConnected = true;
    console.log("✅ MySQL деректер базасына қосылды.");
} catch (error) {
    console.error("⚠️ MySQL қосылу қатесі:", error.message);
    console.log("⚠️ Деректер базасыз жұмыс істейді (тек Gemini)");
}

// --- Gemini API ---

let gemini;               // дұрыс жариялау
let geminiAvailable = false;

try {
    if (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.length > 10) {
        gemini = new GoogleGenerativeAI({
            apiKey: process.env.GEMINI_API_KEY
        });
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
        const prompt = `Сіз қыздар психологиясы бойынша кеңесшісіз. Қазақ тілінде жауап беріңіз. 
Жауабыңыз қысқа, нақты және пайдалы болсын (2-3 абзац).
Достық, жылы үнмен жазыңыз.

Пайдаланушының сұрағы: "${message}"`;

        const result = await gemini.responses.generate({
            model: "gemini-1.5-flash",
            input: [
                {
                    content: [
                        { type: "text", text: prompt }
                    ]
                }
            ],
            temperature: 0.7,
            maxOutputTokens: 500
        });

        return result.output_text || null;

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

// --- Резервтік жауаптар (тестілеу үшін) ---
const testResponses = {
    'стресс': 'Стресс кезінде терең тыныс алу, спорт, және жақсы ұйқы көмектеседі. Өз сезімдеріңізді жақындарыңызбен бөлісіңіз.',
    'мақсат': 'Мақсатқа жету үшін оны кішкене қадамдарға бөліңіз. Күн сайын біраз уақыт бөліп, алға жылжыңыз.',
    'өзіне сенімсіздік': 'Өзіңіздің күшті жақтарыңызды жазып алыңыз. Кішкене жетістіктерді атап өту маңызды.',
    'достық': 'Шынайы достық өзара құрмет пен қолдауға негізделген. Өз шекараларыңызды қорғай білуіңіз керек.'
};

// --- Чат API ---
app.post('/api/chat', async (req, res) => {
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
                error: 'Хабарлама бос болмауы керек',
                response: 'Өтінемін, сұрақ жазыңыз.'
            });
        }

        let responseText = null;
        let source = null;

        // 2️⃣ БІРІНШІ: Базадан іздеу
        const qna = await searchQnA(message);
        
        if (qna && qna.answer) {
            responseText = qna.answer;
            source = 'database';
            console.log("✅ Жауап: БАЗА");
        } else {
            console.log("❌ Базада табылмады");
            
            // 3️⃣ ЕКІНШІ: Gemini-ден сұрау
            console.log("🔄 Gemini-ге өтеміз...");
            responseText = await getGeminiResponse(message);
            
            if (responseText) {
                source = 'gemini';
                console.log("✅ Жауап: GEMINI");
            } else {
                console.log("❌ Gemini жауап бермеді");
                
                // 4️⃣ ҮШІНШІ: Тестілік жауаптар (demo үшін)
                const lowerMessage = message.toLowerCase();
                for (const [key, value] of Object.entries(testResponses)) {
                    if (lowerMessage.includes(key)) {
                        responseText = value;
                        source = 'test';
                        console.log("✅ Жауап: ТЕСТІЛІК");
                        break;
                    }
                }
                
                // 5️⃣ Егер ештеңе табылмаса
                if (!responseText) {
                    responseText = `Сіздің сұрағыңыз: "${message}"\n\n` +
                        `Кешіріңіз, жауап табу үшін:\n` +
                        `• MySQL базасы қосылуы керек (қазір: ${dbConnected ? '✅' : '❌'})\n` +
                        `• Немесе Gemini API керек (қазір: ${geminiAvailable ? '✅' : '❌'})\n\n` +
                        `Тестілеу үшін "стресс", "мақсат", "өзіне сенімсіздік" немесе "достық" деген сөздерді қолданып көріңіз.`;
                    source = 'fallback';
                    console.log("⚠️ Жауап: FALLBACK");
                }
            }
        }

        // 6️⃣ Тарихты сақтау
        if (sessionId && dbConnected) {
            await saveChatMessage(sessionId, 'user', message);
            await saveChatMessage(sessionId, 'assistant', responseText);
        }

        console.log("✅ Жауап жіберілді");
        console.log("=".repeat(50) + "\n");

        // 7️⃣ Жауап қайтару
        res.json({ 
            response: responseText, 
            sessionId, 
            source 
        });
        
    } catch (err) {
        console.error("❌ ҚАТЕ:", err);
        console.error("Толық қате:", err.stack);
        res.status(500).json({ 
            error: 'Server error', 
            details: err.message,
            response: 'Кешіріңіз, техникалық қате орын алды.'
        });
    }
});

// --- Q&A API ---
app.get('/api/qna', async (req, res) => {
    try {
        if (!dbConnected) {
            return res.json([]);
        }
        const [rows] = await db.query("SELECT * FROM qa ORDER BY created_at DESC");
        res.json(rows);
    } catch (err) {
        console.error("Q&A API қатесі:", err);
        res.status(500).json({ error: 'Server error' });
    }
});

app.get('/api/qna/:id', async (req, res) => {
    try {
        if (!dbConnected) {
            return res.json(null);
        }
        const [rows] = await db.query("SELECT * FROM qa WHERE id = ?", [req.params.id]);
        res.json(rows[0] || null);
    } catch (err) {
        console.error("Q&A ID API қатесі:", err);
        res.status(500).json({ error: 'Server error' });
    }
});

app.post('/api/qna', async (req, res) => {
    try {
        if (!dbConnected) {
            return res.status(503).json({ error: 'Database not available' });
        }
        const { question, answer, category } = req.body;
        const [result] = await db.query(
            "INSERT INTO qa (question, answer, category) VALUES (?, ?, ?)",
            [question, answer, category]
        );
        res.json({ id: result.insertId });
    } catch (err) {
        console.error("Q&A POST API қатесі:", err);
        res.status(500).json({ error: 'Server error' });
    }
});

// --- Chat History API ---
app.get('/api/chat-history/:sessionId', async (req, res) => {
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
        res.status(500).json({ error: 'Server error' });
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
    console.log(`🗄️  MySQL:     ${dbConnected ? '✅ Қосылды' : '❌ Қосылмаған'}`);
    console.log(`🤖 Gemini:    ${geminiAvailable ? '✅ Дайын' : '❌ Қолжетімді емес'}`);
    console.log("=".repeat(60) + "\n");
});