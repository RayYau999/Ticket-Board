const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { execFile } = require('node:child_process');

const host = '127.0.0.1';
const port = Number(process.env.PORT || 4173);
const dataFile = path.join(__dirname, 'data', 'tickets.json');
const statuses = ['todo', 'progress', 'uat', 'uat-done', 'done'];
const priorities = ['Low', 'Medium', 'High'];
const assets = {
  '/': ['index.html', 'text/html'],
  '/app.js': ['app.js', 'text/javascript'],
  '/style.css': ['style.css', 'text/css'],
};

function send(response, status, value) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(value));
}

async function readJson(request) {
  if (request.headers['content-type']?.split(';')[0] !== 'application/json') {
    throw new Error('Expected JSON.');
  }
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > 12_000_000) throw new Error('This request is too large. Import fewer files at once.');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new Error('Invalid JSON.');
  }
}

function readTickets() {
  try {
    const tickets = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
    if (!Array.isArray(tickets)) throw new Error('Invalid ticket data');
    return tickets;
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

function saveTickets(tickets) {
  fs.mkdirSync(path.dirname(dataFile), { recursive: true });
  const temporary = `${dataFile}.${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temporary, JSON.stringify(tickets, null, 2), 'utf8');
    fs.renameSync(temporary, dataFile);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}

function validateTicket(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Expected ticket details.');
  }
  const { title, notes = '', link = '', source = '', status = 'todo', priority = 'Medium' } = value;
  if (typeof title !== 'string' || !title.trim() || title.length > 200) {
    throw new Error('Enter a title of 1–200 characters.');
  }
  if (typeof notes !== 'string' || notes.length > 1_000_000) {
    throw new Error('Ticket notes must be 1,000,000 characters or fewer.');
  }
  if (!statuses.includes(status) || !priorities.includes(priority)) {
    throw new Error('Choose a valid status and priority.');
  }
  if (typeof source !== 'string' || source.length > 500) throw new Error('Invalid source filename.');
  if (typeof link !== 'string' || link.length > 2_000) throw new Error('Invalid ticket link.');
  if (link.trim()) {
    const url = URL.parse(link.trim());
    if (!url || !['http:', 'https:'].includes(url.protocol)) {
      throw new Error('Enter a ticket link beginning with http:// or https://.');
    }
  }
  return { title: title.trim(), notes, link: link.trim(), source, status, priority };
}

async function handle(request, response) {
  const address = `${host}:${server.address().port}`;
  if (request.headers.host !== address ||
      (request.headers.origin && request.headers.origin !== `http://${address}`)) {
    return send(response, 403, { error: 'Open the board using its local address.' });
  }

  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'");
  const route = request.url.split('?')[0];
  if (request.method === 'GET' && Object.hasOwn(assets, route)) {
    const [file, type] = assets[route];
    const contents = fs.readFileSync(path.join(__dirname, file));
    response.writeHead(200, { 'Content-Type': `${type}; charset=utf-8` });
    return response.end(contents);
  }

  if (route === '/api/tickets' && request.method === 'GET') {
    return send(response, 200, readTickets().filter(ticket => !ticket.deleted));
  }

  if (route === '/api/tickets' && request.method === 'POST') {
    let additions;
    try {
      const body = await readJson(request);
      if (!Array.isArray(body) || !body.length || body.length > 100) {
        throw new Error('Create or import between 1 and 100 tickets at a time.');
      }
      additions = body.map(validateTicket);
    } catch (error) {
      return send(response, 400, { error: error.message });
    }

    const tickets = readTickets();
    let number = tickets.reduce((highest, ticket) => Math.max(highest, ticket.number), 0);
    // Keep ticket numbers stable even when the most recent card has been deleted.
    const created = additions.map(ticket => ({ ...ticket, id: randomUUID(), number: ++number }));
    saveTickets([...tickets, ...created]);
    return send(response, 201, created);
  }

  const match = route.match(/^\/api\/tickets\/([a-f0-9-]+)$/);
  if (match && ['PATCH', 'DELETE'].includes(request.method)) {
    let changes;
    if (request.method === 'PATCH') {
      try {
        changes = await readJson(request);
        if (!changes || typeof changes !== 'object' || Array.isArray(changes)) throw new Error('Expected ticket details.');
      } catch (error) {
        return send(response, 400, { error: error.message });
      }
    }

    const tickets = readTickets();
    const index = tickets.findIndex(ticket => ticket.id === match[1] && !ticket.deleted);
    if (index === -1) return send(response, 404, { error: 'This ticket is no longer on the board.' });
    const { id, number } = tickets[index];

    if (request.method === 'DELETE') {
      tickets[index] = { id, number, deleted: true };
      saveTickets(tickets);
      return send(response, 200, { id });
    }

    try {
      tickets[index] = { ...validateTicket({ ...tickets[index], ...changes }), id, number };
    } catch (error) {
      return send(response, 400, { error: error.message });
    }
    saveTickets(tickets);
    return send(response, 200, tickets[index]);
  }

  send(response, 404, { error: 'Not found.' });
}

const server = http.createServer((request, response) => {
  handle(request, response).catch(error => {
    console.error(error);
    if (!response.headersSent) send(response, 500, { error: 'Could not load or save the board. Check the server window for details.' });
  });
});

server.on('error', error => {
  console.error(error.code === 'EADDRINUSE' ? `Port ${port} is already in use. The board may already be running.` : error);
  process.exitCode = 1;
});

server.listen(port, host, () => {
  const url = `http://${host}:${server.address().port}`;
  console.log(`Ticket Board is running at ${url}. Keep this window open while you use the board.`);
  if (process.argv.includes('--open') && process.platform === 'win32') {
    execFile('rundll32.exe', ['url.dll,FileProtocolHandler', url], error => {
      if (error) console.error(`Open ${url} manually in your browser.`);
    });
  }
});
