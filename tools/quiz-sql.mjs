// Готовит команду для Supabase с правильными ответами на вопросы «Насколько вы близки к нам?».
// Сами ответы в код сайта не попадают: сервер хранит только их хэши и сам проверяет ответы.
//
// Запуск:
//   node tools/quiz-sql.mjs "<где познакомились>" "<кто начал>" "<когда начали встречаться>" "<ДД.ММ.ГГГГ Азиза>" "<ДД.ММ.ГГГГ Севинч>"
//
// Текст ответов 1–3 должен совпадать с вариантом из assets/config.js (регистр не важен).
// Выведенную команду выполните в Supabase → SQL Editor. Не сохраняйте её в репозиторий.

import { createHash } from "node:crypto";

const norm = (s) => s.trim().toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ");

function parseDate(s) {
  const parts = String(s).trim().split(/\D+/).filter(Boolean);
  let d, m, y;
  if (parts.length === 1 && parts[0].length === 8) {
    [d, m, y] = [parts[0].slice(0, 2), parts[0].slice(2, 4), parts[0].slice(4)];
  } else if (parts.length === 3) {
    [d, m, y] = parts;
  } else return null;
  d = +d; m = +m; y = +y;
  if (y < 100) y += y > 30 ? 1900 : 2000;
  if (!(d >= 1 && d <= 31 && m >= 1 && m <= 12 && y >= 1900 && y <= 2100)) return null;
  return `${String(d).padStart(2, "0")}.${String(m).padStart(2, "0")}.${y}`;
}

const hash = (qid, answer) => createHash("sha256").update(`close:${qid}:${answer}`, "utf8").digest("hex");

const [a1, a2, a3, dA, dS] = process.argv.slice(2);
if (!dS) {
  console.error("Нужно 5 аргументов, см. комментарий в начале файла.");
  process.exit(1);
}
const dates = [parseDate(dA), parseDate(dS)];
if (dates.includes(null)) {
  console.error("Дата не распознана. Формат: ДД.ММ.ГГГГ");
  process.exit(1);
}
const rows = [["q1", norm(a1)], ["q2", norm(a2)], ["q3", norm(a3)], ["q4", dates.join("|")]];
console.log(`insert into public.quiz_answers (qid, hash) values
${rows.map(([q, a]) => `  ('${q}', '${hash(q, a)}')`).join(",\n")}
on conflict (qid) do update set hash = excluded.hash;
delete from public.quiz_answers where qid not in (${rows.map(([q]) => `'${q}'`).join(", ")});`);
