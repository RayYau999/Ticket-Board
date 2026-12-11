const columns = [
  { id: 'todo', name: 'To Do', empty: 'No tickets to do' },
  { id: 'progress', name: 'In Progress', empty: 'No tickets in progress' },
  { id: 'uat', name: 'UAT', empty: 'No tickets in UAT' },
  { id: 'uat-done', name: 'UAT Done', empty: 'No tickets have completed UAT' },
  { id: 'done', name: 'Done', empty: 'No completed tickets' },
];

const board = document.querySelector('#board');
const search = document.querySelector('#search');
const summary = document.querySelector('#summary');
const notice = document.querySelector('#notice');
const editor = document.querySelector('#editor');
const form = document.querySelector('#ticket-form');
const fields = form.elements;
const editorError = document.querySelector('#editor-error');
const importFiles = document.querySelector('#import-files');
const importButton = document.querySelector('#import-button');
const newButton = document.querySelector('#new-ticket');
const deleteButton = document.querySelector('#delete-ticket');
const editableFields = ['title', 'status', 'priority', 'notes', 'link'];

let tickets = [];
let editing = null;
let draggedId = null;
let busy = false;
let loaded = false;

async function request(method, id = '', body) {
  const response = await fetch(`/api/tickets${id ? `/${id}` : ''}`, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

function showNotice(message, isError = false, target = notice) {
  target.textContent = message;
  target.classList.toggle('error', isError);
  target.hidden = !message;
}

function setBusy(value) {
  busy = value;
  importButton.disabled = value || !loaded;
  newButton.disabled = value || !loaded;
  for (const control of fields) control.disabled = value;
  for (const button of board.querySelectorAll('button')) button.disabled = value;
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function ticketKey(ticket) {
  return `TKT-${ticket.number}`;
}

function makeCard(ticket) {
  const card = element('article', 'card');
  const button = element('button', 'card-button');
  button.type = 'button';
  button.disabled = busy;
  button.dataset.ticket = ticket.id;
  const meta = element('span', 'card-meta');
  meta.append(element('span', 'ticket-key', ticketKey(ticket)),
    element('span', `priority ${ticket.priority.toLowerCase()}`, ticket.priority));
  button.append(meta, element('span', 'card-title', ticket.title));
  const preview = ticket.notes.replace(/\s+/g, ' ').trim().slice(0, 180);
  if (preview) button.append(element('span', 'card-preview', preview));
  if (ticket.source) button.append(element('span', 'card-source', ticket.source));
  button.addEventListener('click', () => openEditor(ticket));
  card.append(button);
  button.draggable = true;
  button.addEventListener('dragstart', event => {
    if (busy) {
      event.preventDefault();
      return;
    }
    draggedId = ticket.id;
    event.dataTransfer.setData('text/plain', ticketKey(ticket));
    event.dataTransfer.effectAllowed = 'move';
    card.classList.add('dragging');
  });
  button.addEventListener('dragend', () => {
    draggedId = null;
    card.classList.remove('dragging');
    for (const column of board.children) column.classList.remove('drop-target');
  });
  return card;
}

function render(focusTicketId) {
  const query = search.value.trim().toLowerCase();
  const visible = tickets.filter(ticket => [ticketKey(ticket), ticket.title, ticket.notes, ticket.source, ticket.link]
    .some(field => field.toLowerCase().includes(query)));
  summary.textContent = query ? `${visible.length} of ${tickets.length} tickets` :
    `${tickets.length} ${tickets.length === 1 ? 'ticket' : 'tickets'}`;

  const lanes = columns.map(column => {
    const lane = element('section', `lane ${column.id}`);
    lane.setAttribute('aria-labelledby', `heading-${column.id}`);
    const items = visible.filter(ticket => ticket.status === column.id);
    const header = element('div', 'lane-header');
    const heading = element('h2', '', column.name);
    heading.id = `heading-${column.id}`;
    const add = element('button', 'lane-add', '+');
    add.type = 'button';
    add.disabled = busy;
    add.setAttribute('aria-label', `Add ticket to ${column.name}`);
    add.addEventListener('click', () => openEditor(null, column.id));
    header.append(heading, element('span', 'count', String(items.length)), add);
    const list = element('div', 'card-list');
    if (items.length) list.append(...items.map(makeCard));
    else list.append(element('p', 'empty', query ? 'No matching tickets' : column.empty));
    lane.append(header, list);
    lane.addEventListener('dragover', event => {
      if (!draggedId || busy) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      lane.classList.add('drop-target');
    });
    lane.addEventListener('dragleave', event => {
      if (!lane.contains(event.relatedTarget)) lane.classList.remove('drop-target');
    });
    lane.addEventListener('drop', event => {
      if (!draggedId || busy) return;
      event.preventDefault();
      lane.classList.remove('drop-target');
      moveTicket(draggedId, column);
    });
    return lane;
  });
  board.replaceChildren(...lanes);
  if (focusTicketId) board.querySelector(`[data-ticket="${focusTicketId}"]`)?.focus();
}

function openEditor(ticket, status = 'todo') {
  editing = ticket;
  document.querySelector('#editor-title').textContent = ticket ? 'Ticket details' : 'New ticket';
  const key = document.querySelector('#ticket-number');
  key.textContent = ticket ? ticketKey(ticket) : '';
  key.hidden = !ticket;
  fields.title.value = ticket?.title ?? '';
  fields.status.value = ticket?.status ?? status;
  fields.priority.value = ticket?.priority ?? 'Medium';
  fields.notes.value = ticket?.notes ?? '';
  fields.link.value = ticket?.link ?? '';
  for (const name of editableFields) fields[name].dataset.initial = fields[name].value;

  const source = document.querySelector('#source');
  source.hidden = !ticket?.source;
  source.textContent = ticket?.source ? `Imported from ${ticket.source}` : '';
  const link = document.querySelector('#open-link');
  link.hidden = !ticket?.link;
  if (ticket?.link) link.href = ticket.link;
  else link.removeAttribute('href');
  deleteButton.hidden = !ticket;
  showNotice('', false, editorError);
  editor.showModal();
}

function closeEditor() {
  if (busy) return;
  const dirty = editableFields.some(name => fields[name].value !== fields[name].dataset.initial);
  if (!dirty || window.confirm('Discard your unsaved changes?')) editor.close();
}

async function moveTicket(id, column) {
  const ticket = tickets.find(item => item.id === id);
  if (!ticket || ticket.status === column.id) return;
  setBusy(true);
  try {
    const updated = await request('PATCH', id, { status: column.id });
    tickets = tickets.map(item => item.id === id ? updated : item);
    showNotice(`${ticketKey(updated)} moved to ${column.name}.`);
  } catch (error) {
    showNotice(error.message, true);
  } finally {
    setBusy(false);
    render();
  }
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (busy) return;
  const id = editing?.id;
  const values = Object.fromEntries(editableFields
    .filter(name => !id || fields[name].value !== fields[name].dataset.initial)
    .map(name => [name, fields[name].value]));
  let saved;
  setBusy(true);
  showNotice('', false, editorError);
  try {
    if (id) {
      saved = await request('PATCH', id, values);
      tickets = tickets.map(ticket => ticket.id === id ? saved : ticket);
    } else {
      [saved] = await request('POST', '', [values]);
      tickets.push(saved);
      search.value = '';
    }
    editor.close();
    showNotice(`${ticketKey(saved)} ${id ? 'updated' : 'created'}.`);
  } catch (error) {
    showNotice(error.message, true, editorError);
  } finally {
    setBusy(false);
    if (saved) render(saved.id);
  }
});

deleteButton.addEventListener('click', async () => {
  if (busy || !editing || !window.confirm(`Delete “${editing.title}” from the board?`)) return;
  const { id } = editing;
  let deleted = false;
  setBusy(true);
  try {
    await request('DELETE', id);
    tickets = tickets.filter(ticket => ticket.id !== id);
    deleted = true;
    editor.close();
    showNotice('Ticket deleted.');
  } catch (error) {
    showNotice(error.message, true, editorError);
  } finally {
    setBusy(false);
    if (deleted) {
      render();
      newButton.focus();
    }
  }
});

importFiles.addEventListener('change', async () => {
  const files = Array.from(importFiles.files);
  importFiles.value = '';
  if (busy || !files.length) return;
  setBusy(true);
  try {
    if (files.length > 100) throw new Error('Choose at most 100 Markdown files at a time.');
    const batch = await Promise.all(files.map(async file => {
      if (!/\.(md|markdown)$/i.test(file.name)) throw new Error(`“${file.name}” is not a Markdown file.`);
      if (file.size > 4_000_000) throw new Error(`“${file.name}” is too large to import.`);
      const title = file.name.replace(/\.(md|markdown)$/i, '').trim() || 'Untitled ticket';
      return { title: title.slice(0, 200), notes: await file.text(), source: file.name };
    }));
    const created = await request('POST', '', batch);
    tickets.push(...created);
    search.value = '';
    showNotice(`Imported ${created.length} Markdown ${created.length === 1 ? 'file' : 'files'}.`);
  } catch (error) {
    showNotice(error.message, true);
  } finally {
    setBusy(false);
    render();
  }
});

newButton.addEventListener('click', () => openEditor(null));
importButton.addEventListener('click', () => importFiles.click());
search.addEventListener('input', () => { if (loaded) render(); });
document.querySelector('#close-editor').addEventListener('click', closeEditor);
editor.addEventListener('cancel', event => {
  event.preventDefault();
  closeEditor();
});

async function loadBoard() {
  setBusy(true);
  try {
    tickets = await request('GET');
    loaded = true;
  } catch (error) {
    showNotice(error.message, true);
  } finally {
    setBusy(false);
    if (loaded) render();
  }
}

loadBoard();
