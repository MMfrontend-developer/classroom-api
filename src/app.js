import express from "express";
import bcrypt from "bcryptjs";
import { query } from "./db.js";
import { signToken, requireAuth, requireRole } from "./auth.js";

const app = express();
app.use(express.json());

app.get("/health", (_req, res) => res.json({ status: "ok" }));

// Public sign-up creates students or instructors only. Admins are created directly in the database.
app.post("/auth/register", async (req, res, next) => {
  try {
    const { name, email, password, role = "student" } = req.body || {};
    if (!name || !email || !password || password.length < 8) {
      return res.status(400).json({ error: "Name, email and a password of at least 8 characters are required" });
    }
    if (!["student", "instructor"].includes(role)) return res.status(400).json({ error: "Role must be student or instructor" });
    const hash = await bcrypt.hash(password, 10);
    const { rows } = await query(
      "INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, $4) RETURNING id, name, email, role",
      [name, email.toLowerCase(), hash, role]
    );
    res.status(201).json({ user: rows[0], token: signToken(rows[0]) });
  } catch (err) {
    if (err.code === "23505") return res.status(409).json({ error: "Email already registered" });
    next(err);
  }
});

app.post("/auth/login", async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    const { rows } = await query("SELECT * FROM users WHERE email = $1", [(email || "").toLowerCase()]);
    const user = rows[0];
    if (!user || !(await bcrypt.compare(password || "", user.password_hash))) {
      return res.status(401).json({ error: "Invalid credentials" });
    }
    res.json({ user: { id: user.id, name: user.name, email: user.email, role: user.role }, token: signToken(user) });
  } catch (err) {
    next(err);
  }
});

app.use(requireAuth);

app.get("/courses", async (_req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT c.id, c.title, c.description, u.name AS instructor,
              (SELECT COUNT(*)::int FROM enrollments e WHERE e.course_id = c.id) AS students
       FROM courses c JOIN users u ON u.id = c.instructor_id ORDER BY c.created_at DESC`
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

app.post("/courses", requireRole("instructor", "admin"), async (req, res, next) => {
  try {
    const { title, description = "" } = req.body || {};
    if (!title) return res.status(400).json({ error: "Title is required" });
    const { rows } = await query(
      "INSERT INTO courses (instructor_id, title, description) VALUES ($1, $2, $3) RETURNING *",
      [req.user.id, title, description]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    next(err);
  }
});

app.delete("/courses/:id", requireRole("instructor", "admin"), async (req, res, next) => {
  try {
    // Instructors can delete only their own courses; admins can delete any.
    const { rowCount } = await query(
      "DELETE FROM courses WHERE id = $1 AND ($2 = 'admin' OR instructor_id = $3)",
      [req.params.id, req.user.role, req.user.id]
    );
    if (!rowCount) return res.status(404).json({ error: "Course not found or not yours" });
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

app.post("/courses/:id/enroll", requireRole("student"), async (req, res, next) => {
  try {
    await query("INSERT INTO enrollments (student_id, course_id) VALUES ($1, $2)", [req.user.id, req.params.id]);
    res.status(201).json({ enrolled: true });
  } catch (err) {
    if (err.code === "23505") return res.status(409).json({ error: "Already enrolled" });
    if (err.code === "23503") return res.status(404).json({ error: "Course not found" });
    next(err);
  }
});

app.get("/me/courses", requireRole("student"), async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT c.id, c.title, e.enrolled_at FROM enrollments e
       JOIN courses c ON c.id = e.course_id WHERE e.student_id = $1 ORDER BY e.enrolled_at DESC`,
      [req.user.id]
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

app.get("/courses/:id/students", requireRole("instructor", "admin"), async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT u.id, u.name, u.email, e.enrolled_at FROM enrollments e
       JOIN users u ON u.id = e.student_id JOIN courses c ON c.id = e.course_id
       WHERE e.course_id = $1 AND ($2 = 'admin' OR c.instructor_id = $3)`,
      [req.params.id, req.user.role, req.user.id]
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
});

export default app;
