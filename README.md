# TypeAlong

Cole o link de um vídeo do YouTube e digite as legendas, uma frase por vez.

    npm install
    npm start        # http://localhost:3000

## Legendas
1. O servidor tenta buscar as legendas pelo link.
2. Se o YouTube bloquear, ele tenta o **yt-dlp** (se estiver instalado: https://github.com/yt-dlp/yt-dlp).
   Opcionais: `YTDLP_BIN` (caminho do programa) e `YTDLP_COOKIES` (arquivo de cookies).
3. Plano C: envie um arquivo `.srt`/`.vtt` pelo botão do site.

Servidores na nuvem (Render etc.) costumam ser bloqueados pelo YouTube; rodando no seu computador funciona melhor.

## Contas, progresso e palavras (Firebase)
1. console.firebase.google.com → criar projeto.
2. **Authentication** → Método de login → ative *E-mail/senha* e *Google*.
3. **Firestore Database** → criar banco.
4. Configurações do projeto → *Seus apps* → app da Web → copie a configuração para `public/firebase-config.js`.
5. Authentication → Configurações → **Domínios autorizados**: adicione o domínio do seu site (ex.: `seusite.onrender.com`).
6. Firestore → Regras, cole e publique:

       rules_version = '2';
       service cloud.firestore {
         match /databases/{database}/documents {
           match /users/{uid}/{document=**} {
             allow read, write: if request.auth != null && request.auth.uid == uid;
           }
         }
       }

Sem o passo 4, o site funciona normalmente, só sem contas.

## Uso
- **Enter** (ou o botão) pula a frase atual, mesmo incorreta.
- **Dois cliques** numa palavra do texto original a salva no vocabulário (menu da sua conta → Palavras → Exportar CSV).
- Tradução: variável `MYMEMORY_EMAIL` aumenta o limite diário da tradução automática.
