// Monetary balances are derived from dated exchanges. Closing an entry affects
// only its unpaid remainder and never counts as a new exchange.
function previousAnniversary(today) {
  const date = new Date(today + 'T00:00:00Z');
  const month = date.getUTCMonth();
  date.setUTCFullYear(date.getUTCFullYear() - 1);
  if (date.getUTCMonth() !== month) date.setUTCDate(0); // February 29 → February 28.
  return date.toISOString().slice(0, 10);
}

function compareEvents(a, b) {
  return a.date.localeCompare(b.date) || a.timestamp.localeCompare(b.timestamp)
    || Number(a.close) - Number(b.close) || a.entry.id.localeCompare(b.entry.id);
}

// An exchange counts as one turn regardless of its monetary value. Explicit
// return links take priority only while the original is still open.
function matchTurns(events) {
  const queues = {given: [], received: []};
  const head = {given: 0, received: 0};
  const openById = new Map();
  for (const {entry, close} of events) {
    if (close) {
      if (entry.turnOpen) {
        entry.turnOpen = false;
        entry.turnWaived = true;
        openById.delete(entry.id);
      }
      continue;
    }
    const direction = entry.value.direction;
    const opposite = direction === 'given' ? 'received' : 'given';
    let original = openById.get(entry.value.returnOf);
    if (original?.value.direction !== opposite) {
      const candidates = queues[opposite];
      while (head[opposite] < candidates.length && !candidates[head[opposite]].turnOpen) head[opposite]++;
      original = candidates[head[opposite]];
    }
    if (original) {
      original.turnOpen = false;
      original.turnPairedId = entry.id;
      entry.turnPairedId = original.id;
      openById.delete(original.id);
    } else {
      entry.turnOpen = true;
      queues[direction].push(entry);
      openById.set(entry.id, entry);
    }
  }
}

function summarizeContact(contact, records, today, since, snoozedUntil, followUp) {
  const entries = [];
  const events = [];
  const days = new Set();
  let givenCount = 0, receivedCount = 0;
  const totals = {given: {count: 0, cents: 0, missing: 0}, received: {count: 0, cents: 0, missing: 0}};

  for (const row of records) {
    const v = row.value;
    const entry = {id: row.id, value: v, remainingCents: 0, waivedCents: 0,
      turnOpen: false, turnWaived: false, turnPairedId: null};
    totals[v.direction].count++;
    if(v.amountCents == null)totals[v.direction].missing++;
    else totals[v.direction].cents += v.amountCents;
    entries.push(entry);
    events.push({date: v.date, timestamp: v.createdAt || '', close: false, entry});
    if (v.settlement && v.settlement.date <= today) {
      events.push({date: v.settlement.date, timestamp: v.settlement.createdAt || '~', close: true, entry});
    }
    if (v.date > since) {
      days.add(v.date);
      if (v.direction === 'given') givenCount++;
      else receivedCount++;
    }
  }

  const open = {given: [], received: []};
  const head = {given: 0, received: 0};
  events.sort(compareEvents);
  matchTurns(events);
  for (const {entry, close} of events) {
    const v = entry.value;
    if (close) {
      entry.waivedCents = Math.min(v.settlement.amountCents, entry.remainingCents);
      entry.remainingCents -= entry.waivedCents;
      continue;
    }
    const opposite = v.direction === 'given' ? 'received' : 'given';
    entry.remainingCents = v.amountCents ?? 0;
    while (entry.remainingCents && head[opposite] < open[opposite].length) {
      const old = open[opposite][head[opposite]];
      const offset = Math.min(entry.remainingCents, old.remainingCents);
      entry.remainingCents -= offset;
      old.remainingCents -= offset;
      if (!old.remainingCents) head[opposite]++;
    }
    if (entry.remainingCents) open[v.direction].push(entry);
  }

  let balanceCents = 0, oldestOpenDate = null;
  let turnBalance = 0, oldestOpenTurnDate = null;
  for (const {value, remainingCents, turnOpen} of entries) {
    if (turnOpen) {
      turnBalance += value.direction === 'received' ? 1 : -1;
      if (!oldestOpenTurnDate || value.date < oldestOpenTurnDate) oldestOpenTurnDate = value.date;
    }
    if (!remainingCents) continue;
    balanceCents += remainingCents * (value.direction === 'given' ? -1 : 1);
    if (!oldestOpenDate || value.date < oldestOpenDate) oldestOpenDate = value.date;
  }
  entries.sort((a,b) => b.value.date.localeCompare(a.value.date)
    || (b.value.createdAt || '').localeCompare(a.value.createdAt || '') || b.id.localeCompare(a.id));

  return {contactId: contact.id, name: contact.value.name, entries, balanceCents, oldestOpenDate,
    ageDays: oldestOpenDate ? (Date.parse(today) - Date.parse(oldestOpenDate)) / 86400000 : 0,
    turnBalance, oldestOpenTurnDate, followUp,
    turnAgeDays: oldestOpenTurnDate ? (Date.parse(today) - Date.parse(oldestOpenTurnDate)) / 86400000 : 0,
    givenTotalCount: totals.given.count, receivedTotalCount: totals.received.count,
    givenTotalCents: totals.given.cents, receivedTotalCents: totals.received.cents,
    receivedMissing:totals.received.missing, givenMissing:totals.given.missing,
    differenceCents: totals.received.missing || totals.given.missing ? null : totals.received.cents - totals.given.cents,
    daysInYear: days.size, givenCount, receivedCount, snoozedUntil};
}

export function summarizeFavors(rows, today) {
  const contacts = new Map(), byPerson = new Map(), snoozes = new Map(), followUps = new Set();
  for (const row of rows) {
    if (row.deleted) continue;
    if (row.kind === 'contact') contacts.set(row.id, row);
    if (row.kind === 'favor' && row.value.date <= today) {
      const key = row.value.contactId;
      if (!byPerson.has(key)) byPerson.set(key, []);
      byPerson.get(key).push(row);
    }
    if (row.kind === 'disposition' && row.id.startsWith('favor-follow:') && row.value.action === 'done') {
      followUps.add(row.id.slice('favor-follow:'.length));
    }
    if (row.kind === 'disposition' && row.id.startsWith('favor:') && row.value.action === 'snooze') {
      snoozes.set(row.id.slice(6), row.value.until);
    }
  }
  const result = new Map();
  const since = previousAnniversary(today);
  for (const id of new Set([...byPerson.keys(), ...followUps])) {
    const contact = contacts.get(id);
    if (contact) result.set(id, summarizeContact(contact, byPerson.get(id) || [], today, since, snoozes.get(id) || null, followUps.has(id)));
  }
  return result;
}
