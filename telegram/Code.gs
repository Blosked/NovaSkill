/**
 * NovaSkill — задача 2.
 * Google Apps Script, привязанный к той же Google Таблице, что содержит задачу 1.
 * В Project Settings → Script properties вручную добавьте TELEGRAM_BOT_TOKEN.
 * Затем один раз запустите setupBot() и подтвердите разрешения Google.
 */
const CONFIG = Object.freeze({
  sheet: 'Задача 2',
  headers: ['email', 'received_at_utc', 'telegram_update_id'],
  pollHandler: 'pollTelegram',
  batchSize: 30,
  success: 'Готово! Email сохранён в таблицу.',
  help: 'Отправьте один тестовый email, например test@example.com. Таблица доступна по ссылке, поэтому не отправляйте реальные личные адреса.',
  start: 'Привет! Я записываю тестовые email в Google Таблицу, доступную по ссылке. Отправьте один тестовый адрес, например test@example.com. Не отправляйте реальные личные адреса.'
});

/** Запустить вручную один раз из редактора привязанного к таблице проекта. */
function setupBot() {
  const properties = PropertiesService.getScriptProperties();
  const token = requireToken_(properties);
  const bot = telegramRequest_(token, 'getMe', {});
  if (!bot.is_bot || !/^iloyou[a-z0-9_]*bot$/i.test(bot.username || '')) {
    throw new Error('Создайте тестового бота с username, начинающимся на iloyou и заканчивающимся на bot.');
  }
  const webhook = telegramRequest_(token, 'getWebhookInfo', {});
  if (webhook.url) {
    throw new Error('У бота уже настроен webhook. Используйте нового тестового бота либо отключите старый webhook самостоятельно.');
  }

  const book = SpreadsheetApp.getActiveSpreadsheet();
  if (!book) throw new Error('Откройте редактор Apps Script из Google Таблицы.');
  ensureSheet_(book);
  const previousBotId = properties.getProperty('TELEGRAM_BOT_ID');
  if (previousBotId && previousBotId !== String(bot.id)) {
    throw new Error('Скрипт уже настроен для другого бота. Используйте отдельную копию проекта и таблицы.');
  }
  properties.setProperties({
    TELEGRAM_BOT_ID: String(bot.id),
    SPREADSHEET_ID: book.getId()
  });

  // Повторный запуск setupBot не создаёт второй триггер.
  const existing = ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === CONFIG.pollHandler);
  if (!existing.length) {
    ScriptApp.newTrigger(CONFIG.pollHandler).timeBased().everyMinutes(1).create();
  } else {
    existing.slice(1).forEach(t => ScriptApp.deleteTrigger(t));
  }
  console.info('Бот настроен: @' + bot.username + '. Триггер активен.');
}

/** Остановить автоматический опрос, не удаляя данные таблицы или токен. */
function stopBot() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === CONFIG.pollHandler)
    .forEach(t => ScriptApp.deleteTrigger(t));
}

/** Вызывается триггером Google примерно раз в минуту. Можно запустить вручную для проверки. */
function pollTelegram() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;

  try {
    const properties = PropertiesService.getScriptProperties();
    const token = requireToken_(properties);
    const spreadsheetId = properties.getProperty('SPREADSHEET_ID');
    if (!spreadsheetId) throw new Error('Сначала запустите setupBot().');

    const book = SpreadsheetApp.openById(spreadsheetId);
    const sheet = ensureSheet_(book);
    const params = { limit: CONFIG.batchSize, timeout: 0, allowed_updates: ['message'] };
    const offset = properties.getProperty('TELEGRAM_OFFSET');
    if (offset !== null && offset !== '') {
      const cursor = Number(offset);
      if (!Number.isSafeInteger(cursor) || cursor < 0) throw new Error('Некорректный сохранённый offset.');
      params.offset = cursor;
    }

    const updates = telegramRequest_(token, 'getUpdates', params);
    if (!Array.isArray(updates)) throw new Error('Telegram вернул некорректный список обновлений.');
    updates.sort((a, b) => a.update_id - b.update_id);
    const seen = new Set();

    for (const update of updates) {
      const id = update.update_id;
      if (!Number.isSafeInteger(id) || id < 0) throw new Error('Некорректный update_id.');
      if (seen.has(id)) continue;
      seen.add(id);
      const event = parseUpdate_(update);

      if (event.kind === 'email') {
        // Если запись уже была создана перед сбоем Telegram, не создаём её снова.
        saveEmail_(sheet, event, id);
        sendReply_(token, event.chatId, CONFIG.success);
      } else if (event.kind === 'start') {
        sendReply_(token, event.chatId, CONFIG.start);
      } else if (event.kind === 'invalid') {
        sendReply_(token, event.chatId, CONFIG.help);
      }
      // Подтверждаем только успешно обработанное обновление. В случае ошибки
      // следующий запуск повторит его, а сохранение защищено update_id.
      properties.setProperty('TELEGRAM_OFFSET', String(id + 1));
    }
  } finally {
    lock.releaseLock();
  }
}

function requireToken_(properties) {
  const token = (properties.getProperty('TELEGRAM_BOT_TOKEN') || '').trim();
  if (!/^[0-9]+:[A-Za-z0-9_-]+$/.test(token)) {
    throw new Error('Добавьте токен BotFather в Script properties: TELEGRAM_BOT_TOKEN.');
  }
  return token;
}

function telegramRequest_(token, method, params) {
  // Не включаем URL, токен, входящий текст или личные данные в сообщение об ошибке.
  let response;
  try {
    response = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/' + method, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify(params),
      muteHttpExceptions: true
    });
  } catch (_) {
    throw new Error('Ошибка подключения к Telegram: ' + method);
  }
  let body;
  try {
    body = JSON.parse(response.getContentText());
  } catch (_) {
    throw new Error('Некорректный ответ Telegram: ' + method);
  }
  if (!body.ok || response.getResponseCode() >= 400) {
    throw new Error('Ошибка Telegram ' + method + ' (HTTP ' + response.getResponseCode() + ').');
  }
  return body.result;
}

function parseUpdate_(update) {
  const message = update.message;
  if (!message || !message.chat || message.chat.type !== 'private' || message.from?.is_bot) return { kind: 'ignore' };
  const chatId = message.chat.id;
  const text = typeof message.text === 'string' ? message.text.trim() : '';
  if (/^\/start(?:\s|$)/i.test(text)) return { kind: 'start', chatId };
  if (!isEmail_(text)) return { kind: 'invalid', chatId };
  const received = new Date(Number.isFinite(message.date) ? message.date * 1000 : Date.now());
  return { kind: 'email', chatId, email: text, timestamp: received };
}

// Практическая проверка обычных email, не подтверждение существования почтового ящика.
function isEmail_(text) {
  if (typeof text !== 'string' || text.length > 254) return false;
  const parts = text.split('@');
  if (parts.length !== 2) return false;
  const [local, domain] = parts;
  if (!local || local.length > 64 || local.startsWith('.') || local.endsWith('.') || local.includes('..')) return false;
  if (!/^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+$/i.test(local)) return false;
  const labels = domain.split('.');
  if (labels.length < 2) return false;
  return labels.every(label => label.length > 0 && label.length <= 63 &&
    /^[A-Z0-9](?:[A-Z0-9-]*[A-Z0-9])?$/i.test(label));
}

function ensureSheet_(book) {
  let sheet = book.getSheetByName(CONFIG.sheet);
  if (!sheet) sheet = book.insertSheet(CONFIG.sheet);
  const headers = sheet.getRange(1, 1, 1, 3).getValues()[0];
  if (headers.every(v => v === '')) {
    if (sheet.getLastRow() !== 0) throw new Error('Лист «Задача 2» содержит данные без заголовков.');
    sheet.getRange(1, 1, 1, 3).setValues([CONFIG.headers]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, 3).setFontWeight('bold').setBackground('#e9efee');
    sheet.setColumnWidth(1, 260);
    sheet.setColumnWidth(2, 205);
    sheet.setColumnWidth(3, 160);
  } else {
    if (headers[0] !== CONFIG.headers[0] || headers[1] !== CONFIG.headers[1]) {
      throw new Error('Ожидаются заголовки email и received_at_utc в A1 и B1 листа «Задача 2».');
    }
    if (headers[2] === '') {
      if (sheet.getLastRow() > 1 && sheet.getRange(2, 3, sheet.getLastRow() - 1, 1).getValues().some(r => r[0] !== '')) {
        throw new Error('Столбец C уже содержит данные. Нельзя использовать его для технического ID.');
      }
      sheet.getRange(1, 3).setValue(CONFIG.headers[2]).setFontWeight('bold');
      sheet.setColumnWidth(3, 160);
    } else if (headers[2] !== CONFIG.headers[2]) {
      throw new Error('Столбец C должен иметь заголовок telegram_update_id.');
    }
  }
  return sheet;
}

function saveEmail_(sheet, event, updateId) {
  let row = sheet.getLastRow() + 1;
  if (row > 2) {
    const match = sheet.getRange(2, 3, row - 2, 1)
      .createTextFinder(String(updateId)).matchEntireCell(true).findNext();
    if (match) row = match.getRow();
  }
  if (row > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), row - sheet.getMaxRows());

  // Сначала фиксируем идентификатор. Если выполнение прерывается до записи email,
  // следующий запуск найдёт ту же строку и завершит операцию.
  sheet.getRange(row, 2, 1, 2).setValues([[event.timestamp.toISOString(), updateId]]);
  // RichTextValue сохраняет адрес именно как текст, даже если он начинается с "=".
  sheet.getRange(row, 1).setRichTextValue(SpreadsheetApp.newRichTextValue().setText(event.email).build());
  SpreadsheetApp.flush();
}

function sendReply_(token, chatId, message) {
  try {
    telegramRequest_(token, 'sendMessage', { chat_id: chatId, text: message });
  } catch (error) {
    // Бот мог быть заблокирован пользователем. Это не должно останавливать обработку
    // следующих обновлений, а запись email уже завершена.
    if (/HTTP 403\)/.test(error.message)) return;
    throw error;
  }
}
