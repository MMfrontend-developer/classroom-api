# Classroom API

A role-based REST API for courses and enrollments, built with Node.js, Express and PostgreSQL. It models three user categories with different access levels: students, instructors and admins.

## Features
- JWT authentication with bcrypt-hashed passwords
- Role-based permissions: only instructors and admins create courses, only students enroll
- Instructors see rosters and delete courses only for their own courses; admins can manage any course
- Relational schema with foreign keys, a composite primary key for enrollments and cascading deletes
- Integration tests using the built-in Node test runner

## Setup
```bash
npm install
cp .env.example .env   # set DATABASE_URL and JWT_SECRET
npm run migrate
npm start
npm test
```

## Endpoints
| Method | Path | Access |
| --- | --- | --- |
| POST | /auth/register | Public (student or instructor) |
| POST | /auth/login | Public |
| GET | /courses | Any logged-in user |
| POST | /courses | Instructor, admin |
| DELETE | /courses/:id | Owner instructor, admin |
| POST | /courses/:id/enroll | Student |
| GET | /me/courses | Student |
| GET | /courses/:id/students | Owner instructor, admin |

Send the token as `Authorization: Bearer <token>`. Admin accounts are created directly in the database.
