import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import "dotenv/config";
import app from "../src/app.js";
import { pool } from "../src/db.js";

let server, base;
const stamp = Date.now();
const emails = { instructor: `inst_${stamp}@example.com`, other: `other_${stamp}@example.com`, student: `stud_${stamp}@example.com` };
const call = (path, token, opts = {}) =>
  fetch(base + path, {
    ...opts,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
const register = async (name, email, role) =>
  (await (await call("/auth/register", null, { method: "POST", body: { name, email, password: "password123", role } })).json()).token;

before(() => {
  server = app.listen(0);
  base = `http://localhost:${server.address().port}`;
});
after(async () => {
  await pool.query("DELETE FROM users WHERE email = ANY($1)", [Object.values(emails)]);
  server.close();
  await pool.end();
});

test("roles control who can create courses and enroll", async () => {
  const instructor = await register("Ada", emails.instructor, "instructor");
  const student = await register("Tunde", emails.student, "student");

  assert.equal((await call("/courses", student, { method: "POST", body: { title: "Nope" } })).status, 403);

  const created = await call("/courses", instructor, { method: "POST", body: { title: "Intro to Python" } });
  assert.equal(created.status, 201);
  const course = await created.json();

  assert.equal((await call(`/courses/${course.id}/enroll`, instructor, { method: "POST" })).status, 403);
  assert.equal((await call(`/courses/${course.id}/enroll`, student, { method: "POST" })).status, 201);
  assert.equal((await call(`/courses/${course.id}/enroll`, student, { method: "POST" })).status, 409);

  const mine = await (await call("/me/courses", student)).json();
  assert.equal(mine.length, 1);
  const roster = await (await call(`/courses/${course.id}/students`, instructor)).json();
  assert.equal(roster[0].email, emails.student);
});

test("instructors cannot view or delete another instructor's course", async () => {
  const owner = (await (await call("/auth/login", null, { method: "POST", body: { email: emails.instructor, password: "password123" } })).json()).token;
  const other = await register("Bola", emails.other, "instructor");
  const course = await (await call("/courses", owner, { method: "POST", body: { title: "Private roster" } })).json();

  assert.equal((await call(`/courses/${course.id}/students`, other)).status, 200);
  assert.deepEqual(await (await call(`/courses/${course.id}/students`, other)).json(), []);
  assert.equal((await call(`/courses/${course.id}`, other, { method: "DELETE" })).status, 404);
  assert.equal((await call(`/courses/${course.id}`, owner, { method: "DELETE" })).status, 204);
});

test("requests without a token are rejected", async () => {
  assert.equal((await call("/courses", null)).status, 401);
});
