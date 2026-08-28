# Moveleiro 3X · Alphaville — Pré-check-in digital

Aplicativo web de pré-check-in do **Moveleiro 3X — Programa 72 Horas**.

**Edição atual:** Alphaville / Barueri-SP · **22 e 23 de setembro de 2026** · 9h às 18h
Av. Sagitário, 138 — Lj 72, 1º andar — Alphaville Conde II — Barueri/SP — CEP 06473-073

O participante se cadastra antes do evento, recebe um **ingresso digital com QR Code**
válido para os dois dias e, na portaria, a equipe faz a leitura do código em segundos.

O app é 100% estático (HTML + CSS + JavaScript): não precisa de servidor nem de banco
de dados, e pode ser hospedado gratuitamente no **GitHub Pages**.

## Funcionalidades

### Para o participante
- **Pré-check-in** com nome, e-mail, WhatsApp, empresa, cargo e cidade
- **Ingresso digital com QR Code**, válido no Dia 1 e no Dia 2
- **Download do ingresso em PNG** e **compartilhamento** pelo WhatsApp
- **Adicionar à agenda** (.ics com os dois dias)
- Cadastro de **várias pessoas no mesmo aparelho**

### Para a equipe do evento (portaria)
- **Leitor de QR Code pela câmera** do celular ou tablet
- Leitura de QR Code **a partir de uma foto** (se a câmera falhar)
- **Controle por dia**: o mesmo ingresso entra nos dois dias, mas avisa se a
  pessoa já entrou **naquele dia**
- **Aviso de ingresso de outra edição** (QR de um evento anterior)
- **Check-in manual** para quem chegar sem pré-cadastro
- **Lista de check-ins** com busca e **exportação para CSV** (com a coluna Dia)
- **Painel do dia**: check-ins de hoje, ritmo da última hora, meta e gráfico por hora
- **Planilha Google em tempo real**: cada cadastro e cada check-in caem numa
  planilha sua — veja [`PLANILHA.md`](PLANILHA.md)

## Como publicar (GitHub Pages)

1. Crie um repositório e envie **todos os arquivos deste projeto na raiz**
   (sem pastas — o GitHub às vezes ignora pastas arrastadas)
2. **Settings → Pages → Source: Deploy from a branch → Branch: main / (root) → Save**
3. Em alguns minutos o app estará no ar em `https://SEU-USUARIO.github.io/SEU-REPO/`

> A câmera do leitor de QR Code só funciona em endereços **https** — o
> GitHub Pages já fornece isso automaticamente.

## Configuração

Toda a configuração fica no início do arquivo [`app.js`](app.js):

```js
const CONFIG = {
  EVENTO: {
    edicao: 'ALPHAVILLE-SET26',   // muda a cada edição (fica gravado no QR Code)
    edicaoTexto: 'Alphaville',
    cidade: 'Alphaville / Barueri, SP',
    endereco: 'Av. Sagitário, 138 · Lj 72, 1º andar · …',
    dataTexto: '22 e 23 de setembro de 2026',
    horarioTexto: '9h às 18h',
    dias: [
      { num: '22', semana: 'terça-feira', rotulo: 'Dia 1', horario: '9 às 18', iso: '20260922' },
      { num: '23', semana: 'quarta-feira', rotulo: 'Dia 2', horario: '9 às 18', iso: '20260923' },
    ],
  },
  PIN_EQUIPE: '3X2026',   // ⚠️ troque este código antes do evento!
  META_PUBLICO: 100,      // meta de público POR DIA, usada no painel
  PLANILHA_URL: '…',      // Apps Script da planilha (passo a passo em PLANILHA.md)
};
```

### Para a próxima edição

Basta alterar o bloco `EVENTO` (incluindo `edicao`, para que os QR Codes desta
edição não sejam aceitos na próxima) e publicar de novo.

## Como funciona (e limitações)

- O QR Code do participante **carrega os próprios dados do cadastro**, por isso a
  portaria consegue ler o ingresso sem internet e sem banco de dados central.
- Com a **planilha Google configurada**, cadastros e check-ins são enviados em tempo
  real para uma planilha central — mesmo com vários pontos de entrada.
- Os check-ins também ficam salvos **no aparelho da portaria** (localStorage) e podem
  ser exportados em CSV, funcionando como reserva caso a internet caia no local.
- Cada aparelho da portaria controla as entradas duplicadas **da sua própria lista**;
  a conferência final é feita pela planilha ou pelos CSVs reunidos.
- O código de acesso da equipe é uma proteção simples (o app roda todo no navegador)
  — adequada para um evento, não para dados sensíveis.

## Estrutura do projeto

| Arquivo | Descrição |
|---|---|
| `index.html` | Estrutura das telas (home, cadastro, ingresso, portaria, painel) |
| `styles.css` | Identidade visual do evento (preto/amarelo, tipografia condensada) |
| `app.js` | Lógica do app e configuração do evento |
| `PLANILHA.md` | Passo a passo para receber os cadastros numa planilha Google |
| `qrcode.js` | Geração de QR Code ([qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator), MIT) |
| `html5-qrcode.min.js` | Leitura de QR Code pela câmera ([html5-qrcode](https://github.com/mebjas/html5-qrcode), Apache-2.0) |

As bibliotecas estão salvas no repositório (sem CDN), então o app continua
funcionando mesmo com internet instável no local do evento.

## Privacidade (LGPD)

O cadastro pede consentimento explícito do participante. Os dados ficam no aparelho
de quem se cadastrou, no aparelho da equipe e na planilha Google da organização.
