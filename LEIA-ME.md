# Escola Sabatina – Jovens

Site responsivo (foco em celular) com painel administrativo protegido por senha.
Sem dependências: só precisa de **Node.js 18 ou superior**.

## Rodar
```
ADMIN_PASSWORD="sua-senha-forte" node server.js
```
- Site: http://localhost:3000
- Painel: http://localhost:3000/admin
- Sem `ADMIN_PASSWORD`, a senha inicial é `jovens123` (o painel avisa para trocar).
  Depois de trocar em **Backup / Senha**, a senha nova fica salva e passa a valer no lugar da variável.

## Como atualizar a cada semana (sem mexer em código)
1. Entre em `/admin` → **+ Nova lição**.
2. Aba **Geral**: título, data do sábado de início, marque **Publicada**.
3. Aba **Sáb**: tirinha, texto bíblico de abertura, perguntas de abertura + conteúdo do sábado.
4. Abas **Dom … Sex**: texto bíblico, texto da lição, perguntas (uma por linha) e os 3 links do YouTube.
5. **Salvar**. Já aparece no site. A lição “atual” é a publicada com a data de início mais recente.

Links aceitos: `youtube.com/watch?v=…`, `youtu.be/…`, `/shorts/…`, `/live/…`, `/embed/…`.
Se um vídeo não tocar dentro do site, o dono do canal desativou a incorporação — o link “Abrir no YouTube” fica abaixo do vídeo.

## Hospedagem (importante)
Os dados ficam em `data/` (ou na pasta indicada por `DATA_DIR`). A hospedagem precisa de **disco persistente**:
- VPS (qualquer uma) com `node server.js` + `pm2`/systemd; ou
- Docker: `docker build -t escola . && docker run -d -p 80:3000 -e ADMIN_PASSWORD=… -v escola-data:/data escola`; ou
- Railway / Fly.io / Render com um **volume/disco** montado em `/data` e `DATA_DIR=/data`.
Planos gratuitos sem disco apagam os dados ao reiniciar. Use **Backup / Senha → Baixar backup** com frequência.
Use HTTPS (as plataformas acima já fornecem).

## Estrutura (para evoluir depois)
- `server.js` – API e servidor. Lições em `data/db.json`.
- `public/` – site (`index.html`, `app.js`), painel (`admin.html`, `admin.js`), `style.css`.
- Ranking, pontuação ou cadastro de participantes podem entrar como novas rotas `/api/...` e novas coleções em `db.json`, sem alterar o que já existe.
