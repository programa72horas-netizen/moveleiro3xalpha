/* ==========================================================================
   Moveleiro 3X · Alphaville — Pré-check-in
   App 100% client-side: funciona hospedado em qualquer site estático
   (GitHub Pages, Netlify…) e continua operando sem internet depois de aberto.
   ========================================================================== */

/* ------------------------- Configuração do evento ------------------------ */
const CONFIG = {
  EVENTO: {
    nome: 'Moveleiro 3X',
    programa: 'Programa 72 Horas',
    // Identificador da edição: fica gravado no QR Code e na planilha.
    // Troque a cada nova edição para não misturar ingressos de eventos diferentes.
    edicao: 'ALPHAVILLE-SET26',
    edicaoTexto: 'Alphaville',
    cidade: 'Alphaville / Barueri, SP',
    endereco: 'Av. Sagitário, 138 · Lj 72, 1º andar · Alphaville Conde II · Barueri/SP · CEP 06473-073',
    mapaUrl: 'https://www.google.com/maps/search/?api=1&query=' +
      encodeURIComponent('Av. Sagitário, 138 - Alphaville Conde II, Barueri - SP, 06473-073'),
    mes: 'Setembro de 2026',
    dataTexto: '22 e 23 de setembro de 2026',
    horarioTexto: '9h às 18h',
    dias: [
      { num: '22', semana: 'terça-feira', rotulo: 'Dia 1', horario: '9 às 18', iso: '20260922' },
      { num: '23', semana: 'quarta-feira', rotulo: 'Dia 2', horario: '9 às 18', iso: '20260923' },
    ],
  },
  // Código de acesso da área da equipe (portaria). Troque antes do evento!
  PIN_EQUIPE: '3X2026',
  // Meta de público por dia, usada no painel de estatísticas
  META_PUBLICO: 100,
  // Prefixo que identifica os QR Codes deste app
  QR_PREFIXO: 'MVX1|',
  // URL do Apps Script que grava os cadastros na planilha Google
  // (passo a passo no arquivo PLANILHA.md)
  PLANILHA_URL: 'https://script.google.com/macros/s/AKfycbw8_8zZjlst8Y4gXxdfh5L85UIS_CdaLh-mWtBZde9rzCZojZEdbsBuMpN0b0LGYFIb_g/exec',
};

/* ------------------------------ Utilidades ------------------------------- */
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

function esc(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { el.hidden = true; }, 2600);
}

function fmtHora(ts) {
  return new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

// Chave do dia (AAAA-MM-DD) — o evento tem 2 dias, e cada um tem seu check-in
function diaChave(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Nome do dia do evento ("Dia 1"/"Dia 2") ou a data, se for fora da programação
function rotuloDoDia(ts) {
  const iso = diaChave(ts).replace(/-/g, '');
  const dia = CONFIG.EVENTO.dias.find((d) => d.iso === iso);
  return dia ? dia.rotulo : new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

// ID legível tipo MVX-7K3F9Q (sem caracteres ambíguos: 0/O, 1/I/L)
function gerarId() {
  const abc = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let s = '';
  for (const b of bytes) s += abc[b % abc.length];
  return 'MVX-' + s;
}

function beep(tipo) {
  try {
    const ctx = beep._ctx || (beep._ctx = new (window.AudioContext || window.webkitAudioContext)());
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain); gain.connect(ctx.destination);
    osc.frequency.value = tipo === 'ok' ? 880 : tipo === 'dup' ? 520 : 220;
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.start(); osc.stop(ctx.currentTime + 0.25);
  } catch (_) { /* áudio é opcional */ }
}

/* ------------------------------ Armazenamento ---------------------------- */
const store = {
  get(chave, padrao) {
    try { return JSON.parse(localStorage.getItem(chave)) ?? padrao; }
    catch (_) { return padrao; }
  },
  set(chave, valor) { localStorage.setItem(chave, JSON.stringify(valor)); },
};

const KEY_TICKETS = 'mvx3x_tickets';   // ingressos gerados neste aparelho
const KEY_CHECKINS = 'mvx3x_checkins'; // check-ins registrados neste aparelho
const KEY_FILA = 'mvx3x_fila_planilha';

function meusTickets() { return store.get(KEY_TICKETS, []); }
function salvarTicket(t) {
  const lista = meusTickets();
  lista.unshift(t);
  store.set(KEY_TICKETS, lista);
}

function checkins() { return store.get(KEY_CHECKINS, {}); }

// A chave inclui o dia: o mesmo ingresso vale no Dia 1 e no Dia 2,
// mas não pode ser usado duas vezes no mesmo dia.
function chaveCheckin(id, ts) { return id + '|' + diaChave(ts); }

function salvarCheckin(c) {
  const todos = checkins();
  todos[chaveCheckin(c.id, c.checkinEm)] = c;
  store.set(KEY_CHECKINS, todos);
}

/* --------------------------- Planilha Google ----------------------------- */
// Envia cada cadastro/check-in para a planilha (quando configurada).
// Se estiver sem internet, guarda numa fila e reenvia quando a conexão voltar.
function enviarParaPlanilha(dados) {
  if (!CONFIG.PLANILHA_URL) return;
  fetch(CONFIG.PLANILHA_URL, {
    method: 'POST',
    mode: 'no-cors',
    body: new URLSearchParams({ evento: CONFIG.EVENTO.edicao, ...dados }),
  }).catch(() => {
    const fila = store.get(KEY_FILA, []);
    fila.push(dados);
    store.set(KEY_FILA, fila.slice(-300));
  });
}

function reenviarFila() {
  if (!CONFIG.PLANILHA_URL) return;
  const fila = store.get(KEY_FILA, []);
  if (fila.length === 0) return;
  store.set(KEY_FILA, []);
  fila.forEach(enviarParaPlanilha);
}

// Envia à planilha os ingressos deste aparelho que ainda não foram enviados —
// inclusive os criados antes de a planilha ser configurada.
function sincronizarIngressos() {
  if (!CONFIG.PLANILHA_URL) return;
  const lista = meusTickets();
  let mudou = false;
  for (const t of lista) {
    if (t.enviado) continue;
    enviarParaPlanilha({
      tipo: 'precheckin',
      quando: new Date(t.criadoEm).toLocaleString('pt-BR'),
      id: t.id, nome: t.nome, email: t.email, tel: t.tel,
      empresa: t.empresa, cargo: t.cargo, cidade: t.cidade,
      fonte: t.fonte || '',
    });
    t.enviado = true;
    mudou = true;
  }
  if (mudou) store.set(KEY_TICKETS, lista);
}

window.addEventListener('online', () => { reenviarFila(); sincronizarIngressos(); });

/* ------------------------------- QR Code --------------------------------- */
// qrcode-generator usa latin-1 por padrão; nomes com acento precisam de UTF-8
if (typeof qrcode !== 'undefined') {
  qrcode.stringToBytes = (s) => Array.from(new TextEncoder().encode(s));
}

function payloadDoTicket(t) {
  return CONFIG.QR_PREFIXO + JSON.stringify({
    id: t.id, n: t.nome, e: t.email, p: t.tel,
    c: t.empresa, g: t.cargo, ci: t.cidade,
    ev: CONFIG.EVENTO.edicao,
  });
}

function parsePayload(texto) {
  if (typeof texto !== 'string' || !texto.startsWith(CONFIG.QR_PREFIXO)) return null;
  try {
    const d = JSON.parse(texto.slice(CONFIG.QR_PREFIXO.length));
    if (!d.id || !d.n) return null;
    return {
      id: String(d.id), nome: String(d.n), email: String(d.e || ''),
      tel: String(d.p || ''), empresa: String(d.c || ''),
      cargo: String(d.g || ''), cidade: String(d.ci || ''),
      edicao: String(d.ev || ''),
    };
  } catch (_) { return null; }
}

function criarQr(texto) {
  const qr = qrcode(0, 'M'); // tipo automático, correção de erro M
  qr.addData(texto, 'Byte');
  qr.make();
  return qr;
}

/* -------------------------------- Router --------------------------------- */
const views = ['home', 'cadastro', 'ingresso', 'meus-ingressos', 'pin', 'equipe'];

function mostrarView(nome) {
  views.forEach((v) => { $('#view-' + v).hidden = v !== nome; });
  if (nome !== 'equipe') pararScanner();
  window.scrollTo({ top: 0 });
}

function rota() {
  const hash = location.hash.replace(/^#/, '') || '/';
  const [, base, param] = hash.match(/^\/([^/]*)\/?(.*)$/) || [];

  switch (base) {
    case '':
      renderHome();
      mostrarView('home');
      break;
    case 'cadastro':
      $('#form-cadastro').reset();
      mostrarView('cadastro');
      break;
    case 'ingresso': {
      const t = meusTickets().find((x) => x.id === param);
      if (!t) { location.hash = '#/'; return; }
      renderIngresso(t, false);
      mostrarView('ingresso');
      break;
    }
    case 'meus-ingressos':
      renderMeusIngressos();
      mostrarView('meus-ingressos');
      break;
    case 'equipe':
      if (sessionStorage.getItem('mvx3x_staff') === 'ok') {
        renderEquipe();
        mostrarView('equipe');
      } else {
        $('#f-pin').value = '';
        $('#pin-error').hidden = true;
        mostrarView('pin');
      }
      break;
    default:
      location.hash = '#/';
  }
}

window.addEventListener('hashchange', rota);

/* --------------------------------- Home ---------------------------------- */
function renderHome() {
  const ev = CONFIG.EVENTO;

  $('#hero-programa').textContent = ev.programa;
  $('#hero-edicao').textContent = ev.edicaoTexto;

  $('#hero-dates').innerHTML = ev.dias.map((d) => `
    <div class="date-card">
      <div class="date-num">${esc(d.num)}</div>
      <p class="date-week">${esc(d.semana)} · ${esc(d.rotulo)}</p>
      <div class="date-hr">${esc(d.horario)}</div>
    </div>
  `).join('');

  $('#venue-city').textContent = ev.cidade;
  $('#venue-address').textContent = ev.endereco;
  $('#venue-map').href = ev.mapaUrl;

  $('#cadastro-eyebrow').textContent = `${ev.edicaoTexto} · ${ev.dataTexto}`;
  $('#staff-eyebrow').textContent = `${ev.edicaoTexto} · ${ev.dataTexto}`;
  $('#footer-info').textContent = `${ev.dataTexto} · ${ev.horarioTexto} · ${ev.cidade}`;

  $('#btn-my-tickets').hidden = meusTickets().length === 0;
}

/* ------------------------------- Cadastro -------------------------------- */
// Máscara simples de telefone brasileiro: (00) 00000-0000
function mascaraTel(input) {
  input.addEventListener('input', () => {
    const d = input.value.replace(/\D/g, '').slice(0, 11);
    let v = d;
    if (d.length > 2) v = `(${d.slice(0, 2)}) ${d.slice(2)}`;
    if (d.length > 7) v = `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
    input.value = v;
  });
}
mascaraTel($('#f-tel'));
mascaraTel($('#m-tel'));

function marcarErro(id, temErro) {
  const campo = $('#' + id);
  const msg = document.querySelector(`[data-error-for="${id}"]`);
  if (campo.type !== 'checkbox') campo.classList.toggle('invalid', temErro);
  if (msg) msg.hidden = !temErro;
  return temErro;
}

$('#form-cadastro').addEventListener('submit', (ev) => {
  ev.preventDefault();

  const nome = $('#f-nome').value.trim();
  const email = $('#f-email').value.trim();
  const tel = $('#f-tel').value.trim();

  let invalido = false;
  invalido = marcarErro('f-nome', nome.length < 5 || !nome.includes(' ')) || invalido;
  invalido = marcarErro('f-email', !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) || invalido;
  invalido = marcarErro('f-tel', tel.replace(/\D/g, '').length < 10) || invalido;
  invalido = marcarErro('f-lgpd', !$('#f-lgpd').checked) || invalido;
  if (invalido) return;

  const ticket = {
    id: gerarId(),
    nome, email, tel,
    empresa: $('#f-empresa').value.trim(),
    cargo: $('#f-cargo').value.trim(),
    cidade: $('#f-cidade').value.trim(),
    fonte: $('#f-fonte').value,
    edicao: CONFIG.EVENTO.edicao,
    criadoEm: Date.now(),
  };
  salvarTicket(ticket);
  sincronizarIngressos();
  renderIngresso(ticket, true);
  mostrarView('ingresso');
  history.replaceState(null, '', '#/ingresso/' + ticket.id);
});

/* ------------------------------- Ingresso -------------------------------- */
let ticketAtual = null;

function renderIngresso(t, recemCriado) {
  const ev = CONFIG.EVENTO;
  ticketAtual = t;
  $('#ingresso-success').hidden = !recemCriado;

  $('#ticket-when').textContent = `${ev.dias.map((d) => d.num).join(' E ')} SET · ${ev.horarioTexto}`;
  $('#ticket-where').textContent = ev.cidade;
  $('#ticket-id').textContent = t.id;
  $('#ticket-name').textContent = t.nome;
  const meta = [t.empresa, t.cargo, t.cidade].filter(Boolean).join(' · ');
  $('#ticket-meta').textContent = meta || ' ';

  const qr = criarQr(payloadDoTicket(t));
  $('#ticket-qr').innerHTML = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
}

$('#btn-download-ticket').addEventListener('click', () => {
  if (!ticketAtual) return;
  const url = desenharTicketPng(ticketAtual);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ingresso-moveleiro3x-${ticketAtual.id}.png`;
  a.click();
});

$('#btn-share-ticket').addEventListener('click', async () => {
  if (!ticketAtual) return;
  const ev = CONFIG.EVENTO;
  const texto = `Fiz meu pré-check-in no ${ev.nome} · ${ev.edicaoTexto} (${ev.dataTexto})! ` +
    `Meu código é ${ticketAtual.id}. Faça o seu também: ${location.origin}${location.pathname}`;
  if (navigator.share) {
    try { await navigator.share({ title: ev.nome, text: texto }); } catch (_) {}
  } else {
    await navigator.clipboard.writeText(texto);
    toast('Texto copiado! Cole no WhatsApp para compartilhar.');
  }
});

// Arquivo .ics com os dois dias, para o participante salvar na agenda
$('#btn-agenda').addEventListener('click', () => {
  const ev = CONFIG.EVENTO;
  const carimbo = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const linhas = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Moveleiro 3X//PT-BR', 'CALSCALE:GREGORIAN'];
  ev.dias.forEach((d) => {
    linhas.push(
      'BEGIN:VEVENT',
      `UID:${d.iso}-${ev.edicao}@moveleiro3x`,
      `DTSTAMP:${carimbo}`,
      `DTSTART:${d.iso}T090000`,
      `DTEND:${d.iso}T180000`,
      `SUMMARY:${ev.nome} · ${ev.edicaoTexto} — ${d.rotulo}`,
      `LOCATION:${ev.endereco.replace(/,/g, '\\,')}`,
      `DESCRIPTION:${ev.programa}. Apresente seu QR Code na entrada.`,
      'END:VEVENT'
    );
  });
  linhas.push('END:VCALENDAR');

  const blob = new Blob([linhas.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'moveleiro-3x-alphaville.ics';
  a.click();
  URL.revokeObjectURL(a.href);
  toast('Agenda baixada — abra o arquivo para adicionar os 2 dias.');
});

// Desenha o ingresso completo (marca + QR + dados) num canvas e retorna PNG
function desenharTicketPng(t) {
  const ev = CONFIG.EVENTO;
  const W = 720, H = 920;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  // Marca: MOVELEIRO + selo amarelo 3X
  ctx.textAlign = 'left';
  ctx.fillStyle = '#0b0b0b';
  ctx.font = '900 34px Arial, sans-serif';
  const marca = 'MOVELEIRO';
  ctx.fillText(marca, 48, 74);
  const larguraMarca = ctx.measureText(marca).width;
  ctx.fillStyle = '#f7c51b';
  ctx.fillRect(48 + larguraMarca + 8, 48, 62, 34);
  ctx.fillStyle = '#14110a';
  ctx.fillText('3X', 48 + larguraMarca + 16, 74);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#7a5200';
  ctx.font = '700 18px Arial, sans-serif';
  ctx.fillText('PRÉ-CHECK-IN', W - 48, 72);

  // Data e local
  ctx.textAlign = 'center';
  ctx.fillStyle = '#0b0b0b';
  ctx.font = '900 26px Arial, sans-serif';
  ctx.fillText(`${ev.dataTexto.toUpperCase()} · ${ev.horarioTexto}`, W / 2, 124, W - 96);
  ctx.fillStyle = '#52514e';
  ctx.font = '400 20px system-ui, sans-serif';
  ctx.fillText(ev.cidade, W / 2, 152, W - 96);

  // QR Code
  const qr = criarQr(payloadDoTicket(t));
  const n = qr.getModuleCount();
  const qrSize = 470;
  const cell = qrSize / n;
  const qx = (W - qrSize) / 2, qy = 178;
  ctx.fillStyle = '#0b0b0b';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (qr.isDark(r, c)) {
        ctx.fillRect(qx + c * cell, qy + r * cell, Math.ceil(cell), Math.ceil(cell));
      }
    }
  }

  ctx.fillStyle = '#52514e';
  ctx.font = '700 26px system-ui, sans-serif';
  ctx.fillText(t.id, W / 2, qy + qrSize + 52);

  ctx.strokeStyle = '#d8d6cd';
  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.moveTo(48, qy + qrSize + 82);
  ctx.lineTo(W - 48, qy + qrSize + 82);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = '#0b0b0b';
  ctx.font = '700 34px system-ui, sans-serif';
  ctx.fillText(t.nome, W / 2, qy + qrSize + 136, W - 96);

  const meta = [t.empresa, t.cargo, t.cidade].filter(Boolean).join(' · ');
  if (meta) {
    ctx.fillStyle = '#52514e';
    ctx.font = '400 22px system-ui, sans-serif';
    ctx.fillText(meta, W / 2, qy + qrSize + 174, W - 96);
  }

  ctx.fillStyle = '#898781';
  ctx.font = '400 21px system-ui, sans-serif';
  ctx.fillText('Apresente este QR Code na entrada, nos dois dias.', W / 2, H - 44, W - 80);

  return cv.toDataURL('image/png');
}

/* ---------------------------- Meus ingressos ----------------------------- */
function renderMeusIngressos() {
  const lista = meusTickets();
  const el = $('#my-tickets-list');
  if (lista.length === 0) {
    el.innerHTML = '<p class="empty-note">Nenhum ingresso neste aparelho ainda.</p>';
    return;
  }
  el.innerHTML = lista.map((t) => `
    <div class="row">
      <a class="row-main" href="#/ingresso/${esc(t.id)}" style="text-decoration:none;color:inherit">
        <div class="row-title">${esc(t.nome)}</div>
        <div class="row-sub">${esc([t.empresa, t.cidade].filter(Boolean).join(' · ') || t.email)}</div>
      </a>
      <div class="row-side">
        <span class="badge badge-qr">${esc(t.id)}</span>
        <button class="btn-x" data-del="${esc(t.id)}" title="Remover ingresso deste aparelho" aria-label="Remover ingresso ${esc(t.id)}">×</button>
      </div>
    </div>
  `).join('');

  el.querySelectorAll('[data-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!confirm('Remover este ingresso deste aparelho? (O QR Code baixado continua valendo.)')) return;
      store.set(KEY_TICKETS, meusTickets().filter((x) => x.id !== btn.dataset.del));
      renderMeusIngressos();
    });
  });
}

/* ----------------------------- Equipe: PIN ------------------------------- */
$('#form-pin').addEventListener('submit', (ev) => {
  ev.preventDefault();
  if ($('#f-pin').value.trim() === CONFIG.PIN_EQUIPE) {
    sessionStorage.setItem('mvx3x_staff', 'ok');
    renderEquipe();
    mostrarView('equipe');
  } else {
    $('#pin-error').hidden = false;
  }
});

/* --------------------------- Equipe: navegação --------------------------- */
$$('.tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    $$('.tab').forEach((t) => t.classList.toggle('is-active', t === tab));
    const alvo = tab.dataset.tab;
    $('#pane-scanner').hidden = alvo !== 'scanner';
    $('#pane-lista').hidden = alvo !== 'lista';
    $('#pane-stats').hidden = alvo !== 'stats';
    if (alvo !== 'scanner') pararScanner();
    if (alvo === 'lista') renderLista();
    if (alvo === 'stats') renderStats();
  });
});

function renderEquipe() {
  renderLista();
  renderStats();
}

/* ------------------------------- Scanner --------------------------------- */
let scanner = null;
let scannerAtivo = false;
let processando = false;
let ultimoTexto = '';
let ultimoTextoEm = 0;

async function iniciarScanner() {
  if (scannerAtivo) return;
  try {
    scanner = scanner || new Html5Qrcode('qr-reader');
    await scanner.start(
      { facingMode: 'environment' },
      {
        fps: 10,
        qrbox: (w, h) => {
          const lado = Math.min(280, Math.floor(Math.min(w, h) * 0.8));
          return { width: lado, height: lado };
        },
      },
      onQrLido,
      () => {} // erros de frame são normais durante a leitura
    );
    scannerAtivo = true;
    $('#btn-start-scan').hidden = true;
    $('#btn-stop-scan').hidden = false;
  } catch (e) {
    toast('Não foi possível acessar a câmera. Verifique a permissão do navegador.');
  }
}

async function pararScanner() {
  if (!scannerAtivo || !scanner) return;
  try { await scanner.stop(); } catch (_) {}
  scannerAtivo = false;
  $('#btn-start-scan').hidden = false;
  $('#btn-stop-scan').hidden = true;
}

$('#btn-start-scan').addEventListener('click', iniciarScanner);
$('#btn-stop-scan').addEventListener('click', pararScanner);

$('#file-scan').addEventListener('change', async (ev) => {
  const arquivo = ev.target.files[0];
  ev.target.value = '';
  if (!arquivo) return;
  const estavaAtivo = scannerAtivo;
  await pararScanner();
  try {
    scanner = scanner || new Html5Qrcode('qr-reader');
    onQrLido(await scanner.scanFile(arquivo, false));
  } catch (_) {
    toast('Nenhum QR Code encontrado na imagem.');
  }
  if (estavaAtivo) iniciarScanner();
});

function onQrLido(texto) {
  const agora = Date.now();
  if (processando) return;
  // evita reprocessar o mesmo QR que continua na frente da câmera
  if (texto === ultimoTexto && agora - ultimoTextoEm < 5000) return;
  ultimoTexto = texto;
  ultimoTextoEm = agora;
  processando = true;

  const dados = parsePayload(texto);
  if (!dados) {
    beep('bad');
    mostrarResultado('bad', 'QR Code não reconhecido', `
      <p>Este código não é um ingresso do ${esc(CONFIG.EVENTO.nome)}.</p>
    `);
    return;
  }

  // Ingresso de outra edição (ex.: sobrou de um evento anterior)
  if (dados.edicao && dados.edicao !== CONFIG.EVENTO.edicao) {
    beep('bad');
    mostrarResultado('bad', 'Ingresso de outra edição', `
      <p class="who">${esc(dados.nome)}</p>
      <p>Este QR Code é de outra edição do Moveleiro 3X.</p>
      <p>Se a pessoa está na lista, faça o check-in manual.</p>
    `);
    return;
  }

  const existente = checkins()[chaveCheckin(dados.id, agora)];
  if (existente) {
    beep('dup');
    mostrarResultado('dup', '⚠ Já entrou hoje', `
      <p class="who">${esc(existente.nome)}</p>
      <p>Check-in de hoje já registrado às <strong>${esc(fmtHora(existente.checkinEm))}</strong>.</p>
      <p>Código: ${esc(dados.id)}</p>
    `);
    return;
  }

  const registro = {
    id: dados.id, nome: dados.nome, email: dados.email, tel: dados.tel,
    empresa: dados.empresa, cargo: dados.cargo, cidade: dados.cidade,
    checkinEm: agora, origem: 'qr',
  };
  salvarCheckin(registro);
  enviarParaPlanilha({
    tipo: 'checkin',
    quando: new Date(agora).toLocaleString('pt-BR'),
    dia: rotuloDoDia(agora),
    id: registro.id, nome: registro.nome, email: registro.email, tel: registro.tel,
    empresa: registro.empresa, cargo: registro.cargo, cidade: registro.cidade,
    origem: 'QR Code',
  });
  beep('ok');
  mostrarResultado('ok', '✓ Check-in confirmado', `
    <p class="who">${esc(registro.nome)}</p>
    <p>${esc([registro.empresa, registro.cidade].filter(Boolean).join(' · '))}</p>
    <p>${esc(rotuloDoDia(agora))} · ${esc(fmtHora(agora))} · ${esc(registro.id)}</p>
  `);
  renderLista();
  renderStats();
}

function mostrarResultado(tipo, titulo, corpoHtml) {
  const box = $('#scan-result');
  box.className = 'scan-result ' + tipo;
  box.hidden = false;
  $('#scan-result-status').textContent = titulo;
  $('#scan-result-body').innerHTML = corpoHtml;
  $('#scan-result-actions').innerHTML =
    '<button class="btn btn-primary" id="btn-next-scan">Ler próximo</button>';
  $('#btn-next-scan').addEventListener('click', liberarScanner);
  clearTimeout(mostrarResultado._t);
  mostrarResultado._t = setTimeout(liberarScanner, 4000);
}

function liberarScanner() {
  processando = false;
  $('#scan-result').hidden = true;
}

/* ----------------------- Lista de check-ins / CSV ------------------------ */
function listaCheckinsOrdenada() {
  return Object.values(checkins()).sort((a, b) => b.checkinEm - a.checkinEm);
}

function renderLista() {
  const busca = $('#list-search').value.trim().toLowerCase();
  const todos = listaCheckinsOrdenada();
  const filtrados = busca
    ? todos.filter((c) =>
        [c.nome, c.empresa, c.id, c.cidade].join(' ').toLowerCase().includes(busca))
    : todos;

  $('#list-empty').hidden = todos.length > 0;
  $('#checkin-list').innerHTML = filtrados.map((c) => `
    <div class="row">
      <div class="row-main">
        <div class="row-title">${esc(c.nome)}</div>
        <div class="row-sub">${esc([c.empresa, c.cidade].filter(Boolean).join(' · ') || c.id)}</div>
      </div>
      <div class="row-side">
        <div class="row-time">${esc(rotuloDoDia(c.checkinEm))} · ${esc(fmtHora(c.checkinEm))}</div>
        <span class="badge ${c.origem === 'qr' ? 'badge-qr' : 'badge-manual'}">
          ${c.origem === 'qr' ? 'QR CODE' : 'PORTARIA'}
        </span>
      </div>
    </div>
  `).join('');
}

$('#list-search').addEventListener('input', renderLista);

$('#btn-export-csv').addEventListener('click', () => {
  const linhas = listaCheckinsOrdenada();
  if (linhas.length === 0) { toast('Nenhum check-in para exportar.'); return; }

  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const cabecalho = ['Dia', 'Data/hora', 'Código', 'Nome', 'E-mail', 'Telefone', 'Empresa', 'Cargo', 'Cidade', 'Origem'];
  const csv = '﻿' + [ // BOM para o Excel abrir acentos corretamente
    cabecalho.join(';'),
    ...linhas.map((c) => [
      q(rotuloDoDia(c.checkinEm)), q(new Date(c.checkinEm).toLocaleString('pt-BR')),
      q(c.id), q(c.nome), q(c.email), q(c.tel), q(c.empresa), q(c.cargo), q(c.cidade),
      q(c.origem === 'qr' ? 'QR Code' : 'Portaria'),
    ].join(';')),
  ].join('\r\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'checkins-moveleiro3x-alphaville.csv';
  a.click();
  URL.revokeObjectURL(a.href);
});

$('#btn-clear-all').addEventListener('click', () => {
  const total = listaCheckinsOrdenada().length;
  if (total === 0) { toast('Não há registros para apagar.'); return; }
  if (!confirm(`Apagar TODOS os ${total} check-in(s) deste aparelho? Essa ação não pode ser desfeita.`)) return;
  if (!confirm('Tem certeza? Se precisar da lista, exporte o CSV antes.')) return;
  store.set(KEY_CHECKINS, {});
  renderLista();
  renderStats();
  toast('Todos os registros foram apagados.');
});

/* --------------------------- Check-in manual ----------------------------- */
$('#btn-manual-add').addEventListener('click', () => {
  $('#form-manual').hidden = false;
  $('#m-nome').focus();
});
$('#btn-manual-cancel').addEventListener('click', () => {
  $('#form-manual').hidden = true;
  $('#form-manual').reset();
});

$('#form-manual').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const nome = $('#m-nome').value.trim();
  if (nome.length < 3) { toast('Informe o nome do participante.'); return; }

  const registro = {
    id: gerarId(),
    nome,
    email: $('#m-email').value.trim(),
    tel: $('#m-tel').value.trim(),
    empresa: $('#m-empresa').value.trim(),
    cargo: '', cidade: '',
    checkinEm: Date.now(),
    origem: 'manual',
  };
  salvarCheckin(registro);
  enviarParaPlanilha({
    tipo: 'checkin',
    quando: new Date(registro.checkinEm).toLocaleString('pt-BR'),
    dia: rotuloDoDia(registro.checkinEm),
    id: registro.id, nome: registro.nome, email: registro.email,
    tel: registro.tel, empresa: registro.empresa, cargo: '', cidade: '',
    origem: 'Portaria',
  });

  $('#form-manual').reset();
  $('#form-manual').hidden = true;
  toast(`Check-in de ${nome} registrado.`);
  renderLista();
  renderStats();
});

/* ------------------------- Painel de estatísticas ------------------------ */
function renderStats() {
  const todos = listaCheckinsOrdenada();
  const agora = Date.now();
  const hoje = diaChave(agora);
  const doDia = todos.filter((c) => diaChave(c.checkinEm) === hoje);

  const totalDia = doDia.length;
  const ultimaHora = doDia.filter((c) => agora - c.checkinEm <= 3600e3).length;
  const viaQr = doDia.filter((c) => c.origem === 'qr').length;

  $('#stat-tiles').innerHTML = `
    <div class="tile tile-hero">
      <p class="tile-label">Check-ins hoje (${esc(rotuloDoDia(agora))})</p>
      <p class="tile-value">${totalDia.toLocaleString('pt-BR')}</p>
    </div>
    <div class="tile">
      <p class="tile-label">Na última hora</p>
      <p class="tile-value">${ultimaHora.toLocaleString('pt-BR')}</p>
    </div>
    <div class="tile">
      <p class="tile-label">Com pré-check-in</p>
      <p class="tile-value">${viaQr.toLocaleString('pt-BR')}</p>
    </div>
    <div class="tile">
      <p class="tile-label">Total no evento</p>
      <p class="tile-value">${todos.length.toLocaleString('pt-BR')}</p>
    </div>
  `;

  // Medidor da meta do dia
  const meta = CONFIG.META_PUBLICO;
  const pct = meta > 0 ? Math.min(100, Math.round((totalDia / meta) * 100)) : 0;
  $('#meter-value').textContent = `${totalDia.toLocaleString('pt-BR')} / ${meta.toLocaleString('pt-BR')}`;
  $('#meter-pct').textContent = pct + '%';
  $('#meter-fill').style.width = pct + '%';

  renderHourly(doDia);
}

function renderHourly(doDia) {
  const chart = $('#hourly-chart');
  const eixo = document.querySelector('.hourly-x');
  if (eixo) eixo.remove();

  $('#hourly-empty').hidden = doDia.length > 0;
  if (doDia.length === 0) { chart.innerHTML = ''; return; }

  const porHora = new Map();
  for (const c of doDia) {
    const h = new Date(c.checkinEm).getHours();
    porHora.set(h, (porHora.get(h) || 0) + 1);
  }
  const horas = Array.from(porHora.keys());
  const barras = [];
  for (let h = Math.min(...horas); h <= Math.max(...horas); h++) {
    barras.push({ hora: h, qtd: porHora.get(h) || 0 });
  }

  const maior = Math.max(...barras.map((b) => b.qtd));
  const poucos = barras.length <= 8;

  chart.innerHTML = barras.map((b) => {
    const alturaPct = maior > 0 ? Math.round((b.qtd / maior) * 100) : 0;
    // Rótulos seletivos: todos quando há poucas colunas; senão, só o pico
    const rotulo = (poucos || b.qtd === maior) && b.qtd > 0
      ? `<span class="hourly-cap">${b.qtd}</span>` : '';
    return `
      <div class="hourly-col" data-hora="${b.hora}" data-qtd="${b.qtd}">
        ${rotulo}
        <div class="hourly-bar" style="height:${Math.max(alturaPct, b.qtd > 0 ? 4 : 1)}%"></div>
      </div>
    `;
  }).join('');

  const eixoNovo = document.createElement('div');
  eixoNovo.className = 'hourly-x';
  eixoNovo.innerHTML = barras.map((b) => `<span>${b.hora}h</span>`).join('');
  chart.after(eixoNovo);

  const tooltip = $('#chart-tooltip');
  chart.querySelectorAll('.hourly-col').forEach((col) => {
    col.addEventListener('mouseenter', () => {
      tooltip.textContent = `${col.dataset.hora}h — ${col.dataset.qtd} check-in(s)`;
      tooltip.hidden = false;
    });
    col.addEventListener('mousemove', (ev) => {
      tooltip.style.left = Math.min(ev.clientX + 12, window.innerWidth - 160) + 'px';
      tooltip.style.top = (ev.clientY - 36) + 'px';
    });
    col.addEventListener('mouseleave', () => { tooltip.hidden = true; });
  });
}

/* -------------------------------- Início --------------------------------- */
// Se algum arquivo do app não carregou, avisa em vez de mostrar página em branco
(function verificarArquivos() {
  const faltando = [];
  if (typeof qrcode === 'undefined') faltando.push('qrcode.js');
  if (typeof Html5Qrcode === 'undefined') faltando.push('html5-qrcode.min.js');
  if (faltando.length) {
    const aviso = document.createElement('div');
    aviso.style.cssText =
      'background:#d03b3b;color:#fff;padding:12px 16px;text-align:center;font-size:14px';
    aviso.textContent =
      'Atenção: arquivo(s) não carregado(s): ' + faltando.join(', ') +
      '. Verifique se TODOS os arquivos do aplicativo foram publicados juntos.';
    document.body.prepend(aviso);
  }
})();

reenviarFila();
sincronizarIngressos();
rota();
