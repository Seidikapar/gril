// қарапайым интерактив: іздеу батырмасы және карточка басу
document.getElementById("searchBtn").addEventListener("click", onSearch);
document.getElementById("searchInput").addEventListener("keydown", function(e){
  if(e.key === "Enter") onSearch();
});


function onSearch(){
  const q = document.getElementById("searchInput").value.trim();
  if(!q){
    alert("Өтінеміз, сұрақ жазыңыз.");
    return;
  }
  // мұнда API шақыруына жіберуге болады. Қазір демо үшін alert көрсетеміз.
  alert("Сұрағыңыз: " + q + "\n(Демо: сервер жоқ — ассистентпен байланыстыру керек)");
}

// карточка басқан кезде бөлімге өту (демо)
document.querySelectorAll(".card").forEach((c,idx)=>{
  c.addEventListener("click", ()=> {
    const names = ["Денсаулық","Психология","Жеке даму"];
    alert(names[idx] + " бөліміне өтесіз (демо).");
  });
});
