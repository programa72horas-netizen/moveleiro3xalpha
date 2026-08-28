# Receber os pré-check-ins numa planilha Google

Com esta configuração, **cada pré-check-in cai na planilha na hora**, com nome,
e-mail, telefone, empresa, cargo, cidade e como soube do evento. Os check-ins
feitos na portaria também entram, com a indicação do **Dia 1 / Dia 2**.

Cada **edição do evento ganha suas próprias abas**, então os dados de Alphaville
não se misturam com os das edições anteriores.

## Se a planilha já está funcionando (só atualizar o robô)

1. Abra a **planilha** → menu **Extensões → Apps Script**
2. Apague o código que estiver lá e cole o **código novo** (abaixo)
3. Salve 💾
4. **Implantar → Gerenciar implantações → ✏ (lápis) → Versão: "Nova versão" → Implantar**
   ⚠️ Por aqui a **URL continua a mesma** — não precisa mexer no `app.js`.
   ("Nova implantação" geraria outra URL e obrigaria a atualizar o app.)

## Se está começando do zero

1. Crie uma planilha em [sheets.google.com](https://sheets.google.com)
2. Menu **Extensões → Apps Script** (é importante abrir por aqui, para o robô
   ficar vinculado à planilha)
3. Apague tudo e cole o código abaixo → salve 💾
4. **Implantar → Nova implantação** → engrenagem ⚙ → **App da Web**
   - **Executar como:** Eu
   - **Quem pode acessar:** **Qualquer pessoa** ← precisa ser esta opção, sem
     "com Conta Google"; caso contrário o site recebe erro 401 e nada é gravado
5. **Implantar** → autorize (em "app não verificado": **Avançado → Acessar → Permitir**)
6. Copie a **URL que termina em `/exec`** e cole no `app.js`, em `PLANILHA_URL`

## O código

```javascript
function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    gravar(e.parameter);
    return ContentService.createTextOutput(JSON.stringify({ ok: true }))
      .setMimeType(ContentService.MimeType.JSON);
  } finally {
    lock.releaseLock();
  }
}

// Abra a URL /exec com ?teste=1 no final para gravar uma linha de teste
// e descobrir em qual planilha o robô está escrevendo.
function doGet(e) {
  if (e && e.parameter && e.parameter.teste === '1') {
    try {
      gravar({ tipo: 'precheckin', evento: 'TESTE', quando: 'TESTE — pode apagar esta linha',
               id: 'MVX-TESTE', nome: 'Linha de teste', email: '', tel: '',
               empresa: '', cargo: '', cidade: '', fonte: 'teste' });
      const pl = SpreadsheetApp.getActiveSpreadsheet();
      return ContentService.createTextOutput(
        'SUCESSO! Linha de teste gravada na planilha "' + pl.getName() +
        '". Abra: ' + pl.getUrl());
    } catch (erro) {
      return ContentService.createTextOutput('ERRO: ' + erro);
    }
  }
  return ContentService.createTextOutput(
    'Robô do Moveleiro 3X ativo. Para testar, acrescente ?teste=1 ao endereço.');
}

function gravar(p) {
  const ehCheckin = p.tipo === 'checkin';
  const edicao = p.evento || 'SEM-EDICAO';
  const nomeAba = (ehCheckin ? 'Check-ins · ' : 'Pré-check-ins · ') + edicao;

  const planilha = SpreadsheetApp.getActiveSpreadsheet();
  let aba = planilha.getSheetByName(nomeAba);
  if (!aba) aba = planilha.insertSheet(nomeAba);

  if (aba.getLastRow() === 0) {
    aba.appendRow(ehCheckin
      ? ['Dia', 'Data/hora', 'Código', 'Nome', 'E-mail', 'Telefone', 'Empresa', 'Cargo', 'Cidade', 'Origem']
      : ['Data/hora', 'Código', 'Nome', 'E-mail', 'Telefone', 'Empresa', 'Cargo', 'Cidade', 'Como soube']);
    aba.getRange(1, 1, 1, aba.getLastColumn()).setFontWeight('bold');
    aba.setFrozenRows(1);
  }

  aba.appendRow(ehCheckin
    ? [p.dia || '', p.quando || new Date(), p.id, p.nome, p.email, p.tel, p.empresa, p.cargo, p.cidade, p.origem]
    : [p.quando || new Date(), p.id, p.nome, p.email, p.tel, p.empresa, p.cargo, p.cidade, p.fonte]);
}
```

## Como testar

1. Abra a URL do robô com `?teste=1` no final — deve responder
   **"SUCESSO! Linha de teste gravada na planilha …"**
2. Faça um pré-check-in de teste no site e confira a aba
   **"Pré-check-ins · ALPHAVILLE-SET26"** — a linha aparece em segundos

Se o site não gravar nada, abra o site no computador, aperte **F12 → Network**,
filtre por `script` e faça um cadastro: um status **401** significa que a
implantação não está com **"Quem pode acessar: Qualquer pessoa"**.

## Bom saber

- A planilha pode ser **baixada em Excel** a qualquer momento
  (Arquivo → Fazer download → Microsoft Excel).
- Se o participante estiver **sem internet** na hora do cadastro, o ingresso sai
  normalmente e o envio fica numa fila que tenta de novo quando a conexão volta.
- A URL do robô fica visível no código do site, então alguém mal-intencionado
  poderia inserir linhas falsas na planilha. Para um evento é um risco baixo — e
  na portaria vale sempre o QR Code, não a planilha.
