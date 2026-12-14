// Считает хэши правильных ответов викторины и пароль входа в хранилище.
// Сами ответы в код сайта не попадают — только их хэши.
//
// Запуск:
//   node tools/quiz-hash.mjs "<где познакомились>" "<кто начал>" "<когда начали встречаться>" "<ДД.ММ.ГГГГ Азиза>" "<ДД.ММ.ГГГГ Севинч>"
//
// Текст ответов 1–3 должен совпадать с вариантом из assets/config.js (регистр не важен).
// Хэши вставьте в assets/config.js (поле hash у вопросов), а пароль задайте
// пользователю в Supabase (Authentication → Users).

import { createHash, pbkdf2Sync } from "node:crypto";

const SALT = "aziz-sevinch";
const ITERATIONS = 150000;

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

const sha = (s) => createHash("sha256").update(s, "utf8").digest("hex");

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
const q4 = dates.join("|");

console.log("q1:", sha(`${SALT}:q1:${norm(a1)}`));
console.log("q2:", sha(`${SALT}:q2:${norm(a2)}`));
console.log("q3:", sha(`${SALT}:q3:${norm(a3)}`));
console.log("q4:", pbkdf2Sync(q4, `${SALT}:q4`, ITERATIONS, 32, "sha256").toString("hex"));
console.log("password:", sha(`${SALT}:pw:${[norm(a1), norm(a2), norm(a3), q4].join("|")}`));
