import { rupees, settleTrip } from './settle.js';

const WIDTH = 480;
const SCALE = 3;
const MAX_HEIGHT = 2400;
const MARGIN = 36;
const CONTENT = WIDTH - 2 * MARGIN;
const INK = '#222521';
const MUTED = '#58574d';
const TEAL = '#11675a';
const PAPER = '#faf7ef';
const date = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

const font = (size, weight = 400) => weight + ' ' + size + 'px "Plex Mono", monospace';
function wrap(context, text, width) {
  const lines = [];
  let line = '';
  for (const character of String(text).replace(/\s+/g, ' ').trim()) {
    if (line && context.measureText(line + character).width > width) {
      const space = line.lastIndexOf(' ');
      if (space > 0) {
        lines.push(line.slice(0, space));
        line = line.slice(space + 1);
      } else {
        lines.push(line);
        line = '';
      }
    }
    if (line || character !== ' ') line += character;
  }
  if (line) lines.push(line);
  return lines;
}

function entry(context, label, amount, detail = '') {
  context.font = font(18, 600);
  const price = rupees(amount);
  const labels = wrap(context, label, CONTENT - context.measureText(price).width - 16);
  context.font = font(14);
  const details = detail ? wrap(context, detail, CONTENT) : [];
  return { labels, details, price, height: Math.max(1, labels.length) * 24 + details.length * 20 + 18 };
}

function timestamp(value) {
  return value ? date.format(new Date(value)) : '';
}

export async function prepareReceipt(trip) {
  await Promise.allSettled([document.fonts.load(font(18, 600)), document.fonts.load(font(14)), document.fonts.load(font(33, 700))]);
  const context = document.createElement('canvas').getContext('2d');
  const names = new Map(trip.members.map((member) => [member.id, member.name]));
  const name = (id) => names.get(id) || 'Former member';
  const { transfers } = settleTrip(trip);
  const total = trip.expenses.reduce((sum, expense) => sum + expense.amount_paise, 0);
  const sections = [
    {
      title: 'Expenses', empty: 'No expenses yet.',
      rows: trip.expenses.map((expense) => entry(context, expense.title, expense.amount_paise,
        [timestamp(expense.created_at), 'Paid by ' + name(expense.paid_by),
          expense.split.length + ' in split' + (expense.shares ? ' (exact amounts)' : '')].filter(Boolean).join(' · '))),
    },
    {
      title: 'Recorded payments', empty: 'No payments recorded.',
      rows: trip.payments.map((payment) => entry(context, name(payment.from) + ' → ' + name(payment.to),
        payment.amount_paise, timestamp(payment.created_at))),
    },
    {
      title: 'Remaining settlements', empty: 'Nothing left to settle.',
      rows: transfers.map((transfer) => entry(context, name(transfer.from) + ' → ' + name(transfer.to), transfer.amount)),
    },
  ];

  context.font = font(33, 700);
  const title = wrap(context, trip.trip.name, CONTENT);
  const start = 221 + title.length * 40;
  const end = 66;
  const pages = [{ items: [], height: start }];
  let page = pages[0];
  const newPage = () => {
    page = { items: [], height: start };
    pages.push(page);
  };
  const add = (item) => {
    page.items.push(item);
    page.height += item.height;
  };

  for (const section of sections) {
    const rows = section.rows.length ? section.rows : [{ empty: section.empty, height: 42 }];
    const heading = (label) => add({ heading: label, height: 41 });
    if (page.height + 41 + rows[0].height + end > MAX_HEIGHT) newPage();
    heading(section.title);
    for (const row of rows) {
      if (page.height + row.height + end > MAX_HEIGHT) {
        newPage();
        heading(section.title + ' · continued');
      }
      add(row);
    }
  }

  const titleSlug = trip.trip.name.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
  const filename = (titleSlug || 'koto-holo') + '-receipt';
  const stamp = date.format(new Date());

  return {
    count: pages.length,
    filename: (index) => filename + (pages.length > 1 ? '-part-' + (index + 1) : '') + '.png',
    async render(index) {
      const canvas = document.createElement('canvas');
      canvas.width = WIDTH * SCALE;
      canvas.height = (pages[index].height + end) * SCALE;
      const context = canvas.getContext('2d');
      context.scale(SCALE, SCALE);
      try {
        drawReceipt(context, pages[index], { title, total, stamp, index, count: pages.length, start });
        return await new Promise((resolve, reject) => canvas.toBlob(
          (blob) => blob ? resolve(blob) : reject(new Error('Could not create receipt image.')), 'image/png'));
      } finally {
        canvas.width = 1;
        canvas.height = 1;
      }
    },
  };
}

function drawReceipt(context, page, { title, total, stamp, index, count, start }) {
  const height = context.canvas.height / SCALE;
  context.fillStyle = PAPER;
  context.beginPath();
  context.moveTo(0, 8);
  for (let x = 0; x < WIDTH; x += 16) {
    context.lineTo(x + 8, 0);
    context.lineTo(x + 16, 8);
  }
  context.lineTo(WIDTH, height - 8);
  for (let x = WIDTH; x > 0; x -= 16) {
    context.lineTo(x - 8, height);
    context.lineTo(x - 16, height - 8);
  }
  context.closePath();
  context.fill();

  const text = (value, x, y, size, weight = 400, color = INK, align = 'left') => {
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = 'top';
    context.font = font(size, weight);
    context.fillText(value, x, y);
  };
  const rule = (y) => {
    context.beginPath();
    context.strokeStyle = '#b5ad99';
    context.setLineDash([3, 4]);
    context.moveTo(MARGIN, y);
    context.lineTo(WIDTH - MARGIN, y);
    context.stroke();
    context.setLineDash([]);
  };

  text('KOTO HOLO', MARGIN, 37, 17, 700, TEAL);
  text('GROUP RECEIPT', WIDTH - MARGIN, 38, 13, 600, MUTED, 'right');
  rule(68);
  title.forEach((line, i) => text(line, MARGIN, 87 + i * 40, 33, 700));
  text(stamp, MARGIN, start - 122, 14, 400, MUTED);
  context.fillStyle = '#eee9dc';
  context.fillRect(MARGIN, start - 90, CONTENT, 54);
  text('Total expenses', MARGIN + 12, start - 73, 15, 600);
  text(rupees(total), WIDTH - MARGIN - 12, start - 76, 21, 700, TEAL, 'right');

  let y = start;
  for (const item of page.items) {
    if (item.heading) {
      text(item.heading, MARGIN, y, 19, 700, TEAL);
    } else if (item.empty) {
      text(item.empty, MARGIN, y, 14, 400, MUTED);
    } else {
      item.labels.forEach((line, i) => text(line, MARGIN, y + i * 24, 18, 600));
      text(item.price, WIDTH - MARGIN, y, 18, 600, INK, 'right');
      const detailY = y + Math.max(1, item.labels.length) * 24;
      item.details.forEach((line, i) => text(line, MARGIN, detailY + i * 20, 14, 400, MUTED));
      rule(y + item.height - 9);
    }
    y += item.height;
  }
  rule(height - 50);
  text('KOTO HOLO', MARGIN, height - 35, 13, 600, MUTED);
  if (count > 1) text('Part ' + (index + 1) + ' of ' + count, WIDTH - MARGIN, height - 35, 13, 600, MUTED, 'right');
}
