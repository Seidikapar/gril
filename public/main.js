// Session ID генерациялау
let sessionId = 'session_' + Date.now();

// Tab ауыстыру функциясы
function switchTab(evt, tabName) {
  // Барлық content section-дарды жасыру
  const sections = document.getElementsByClassName("content-section");
  for (let i = 0; i < sections.length; i++) {
    sections[i].classList.remove("active");
  }

  // Барлық кнопкалардан active классын алып тастау
  const btns = document.getElementsByClassName("tab-btn");
  for (let i = 0; i < btns.length; i++) {
    btns[i].classList.remove("active");
  }

  // Таңдалған табты көрсету
  document.getElementById(tabName).classList.add("active");

  // Басылған кнопкаға active қосу
  evt.currentTarget.classList.add("active");

  // Егер мақалалар табы ашылса, мақалаларды жүктеу
  if (tabName === 'articles') {
    loadArticles();
  }
}

// Хабарлама жіберу функциясы
async function sendMessage() {
  const input = document.getElementById('chatInput');
  const message = input.value.trim();
  
  if (!message) return;

  // Пайдаланушы хабарламасын қосу
  addMessage(message, 'user');
  input.value = '';

  try {
    // API шақыру
    const response = await fetch('http://localhost:3000/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, sessionId })
    });

    const data = await response.json();
    
    // Bot жауабын қосу
    addMessage(data.response, 'bot');
  } catch (error) {
    console.error('Қате:', error);
    addMessage('Кешіріңіз, қате орын алды. Серверге қосылу мүмкін болмады.', 'bot');
  }
}

// Хабарламаны UI-ға қосу
function addMessage(text, type) {
  const messagesDiv = document.getElementById('chatMessages');
  const messageDiv = document.createElement('div');
  messageDiv.className = `message ${type === 'user' ? 'user-message' : 'bot-message'}`;
  messageDiv.textContent = text;
  messagesDiv.appendChild(messageDiv);
  
  // Автоматты түрде төменге айналдыру
  messagesDiv.scrollTop = messagesDiv.scrollHeight;
}

// Мақалаларды жүктеу
async function loadArticles() {
  const grid = document.getElementById('articlesGrid');
  
  try {
    const response = await fetch('http://localhost:3000/api/qna');
    const articles = await response.json();
    
    if (articles.length === 0) {
      grid.innerHTML = '<p style="color: white; text-align: center;">Әзірге мақалалар жоқ</p>';
      return;
    }

    grid.innerHTML = articles.map(article => `
      <div class="article-card" onclick="showArticle(${article.id})">
        <h3>${article.question}</h3>
        <p>${article.answer.substring(0, 100)}...</p>
        <span class="article-tag">${article.category || 'Жалпы'}</span>
      </div>
    `).join('');
  } catch (error) {
    console.error('Мақалаларды жүктеу қатесі:', error);
    grid.innerHTML = '<p style="color: white; text-align: center;">Мақалаларды жүктеу мүмкін болмады</p>';
  }
}

// Мақаланы толық көрсету
function showArticle(id) {
  fetch(`http://localhost:3000/api/qna/${id}`)
    .then(res => res.json())
    .then(article => {
      alert(`${article.question}\n\n${article.answer}`);
    })
    .catch(err => {
      console.error('Қате:', err);
      alert('Мақаланы жүктеу мүмкін болмады');
    });
}

// Enter пернесі арқылы жіберу
document.addEventListener('DOMContentLoaded', function() {
  const input = document.getElementById('chatInput');
  if (input) {
    input.addEventListener('keypress', function(e) {
      if (e.key === 'Enter') {
        sendMessage();
      }
    });
  }
});