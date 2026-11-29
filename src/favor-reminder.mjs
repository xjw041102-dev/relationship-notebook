import {day, favorSummaries} from './core.mjs';

const amount = new Intl.NumberFormat('zh-CN', {maximumFractionDigits: 2});

function describe(person) {
  const name = person.name.replace(/[\r\n\t]/g, ' ').slice(0, 60);
  const turns = person.turnBalance ? '待回 ' + Math.abs(person.turnBalance) + ' 次' : '已无待回次数';
  const balance = person.differenceCents;
  const money = balance === null ? '金额待补' : balance ? (balance > 0 ? '净收' : '净送') + '约 ' + amount.format(Math.abs(balance) / 100) + ' 元' : '金额差 0 元';
  const marked = person.followUp && person.turnBalance ? ' · 特别留意' : '';
  const history = '收 ' + person.receivedTotalCount + ' 次 / 给 ' + person.givenTotalCount + ' 次';
  return name + ' · ' + turns + '（' + history + '，' + money + '）' + marked;
}

export function favorReminder(rows, today = day()) {
  const open = [...favorSummaries(rows, today).values()]
    .filter(person => (person.turnBalance !== 0 || person.followUp) && !(person.snoozedUntil > today))
    .sort((a, b) => (a.oldestOpenTurnDate || today).localeCompare(b.oldestOpenTurnDate || today)
      || a.name.localeCompare(b.name, 'zh'));
  const month = today.slice(0, 7);
  if (!open.length) return {month, count: 0, text: null};
  const lines = [month + ' 联系簿 · 人情往来'];
  const groups = [
    ['我待回礼', open.filter(person => person.turnBalance > 0)],
    ['对方待回礼', open.filter(person => person.turnBalance < 0)],
    ['我标记了特别留意', open.filter(person => person.turnBalance === 0)]
  ];
  for (const [label, people] of groups) {
    if (!people.length) continue;
    lines.push('', label + ' · ' + people.length + ' 人', ...people.slice(0, 5).map(describe));
    if (people.length > 5) lines.push('另有 ' + (people.length - 5) + ' 人，可在联系簿查看。');
  }
  return {month, count: open.length, text: lines.join('\n')};
}
