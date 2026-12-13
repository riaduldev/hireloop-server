

<p align="center">
  <strong>Backend API for HireLoop</strong>
  <br />
  RESTful services for job listings, applications, users, and role-based access.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Node.js-Runtime-339933?logo=node.js&logoColor=white" alt="Node.js" />
  <img src="https://img.shields.io/badge/Express.js-Framework-000000?logo=express" alt="Express.js" />
  <img src="https://img.shields.io/badge/MongoDB-Database-47A248?logo=mongodb&logoColor=white" alt="MongoDB" />
  <img src="https://img.shields.io/badge/REST-API-blue" alt="REST API" />
</p>

---

## 📌 Overview

This repository contains the backend API for **HireLoop**, a full-stack job portal and recruitment platform.

The server provides REST API endpoints used by the HireLoop frontend. It handles database operations, job and application data, and protected operations based on user authentication and roles.

## ✨ Core Responsibilities

- Provide REST APIs for users, jobs, and applications.
- Connect to MongoDB and manage application data.
- Create and retrieve job listings.
- Handle job application records and status updates.
- Verify authenticated requests.
- Restrict protected operations using role-based authorization.

## 🧰 Tech Stack

- **Node.js** — JavaScript runtime
- **Express.js** — Backend framework
- **MongoDB** — NoSQL database
- **MongoDB Node.js Driver** — Database connection and operations
- **Better Auth** — Authentication provider used by the HireLoop application
- **REST API** — Client-server communication

## 📂 Project Structure

```text
hireloop-server/
├── index.js
├── package.json
├── package-lock.json
└── .env
```

> This is a simplified overview. The actual files and folders may vary as the backend grows.

## ⚙️ Getting Started

### Prerequisites

Make sure you have installed:

- Node.js (LTS recommended)
- npm
- A MongoDB database (MongoDB Atlas or local MongoDB)
- Git

### 1. Clone the repository

```bash
git clone YOUR_SERVER_REPOSITORY_URL
cd YOUR_SERVER_REPOSITORY_NAME
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Create a `.env` file in the project root:

```env
PORT=5000
MONGO_DB_URI=your_mongodb_connection_string
DB_NAME=hireloopdb
```

Replace the MongoDB value with your own connection string. Never commit real credentials or `.env` files to GitHub.

### 4. Start the server

Run the development command configured in your `package.json`. For example:

```bash
npm run dev
```

If your project does not have a `dev` script, use the script that is actually defined in `package.json`.

When running locally with the default configuration, the API is expected at:

```text
http://localhost:5000
```

## 🌐 API Overview

The backend exposes REST API routes for the main HireLoop resources.

### Users

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/users` | Retrieve user records |

### Jobs

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/jobs` | Retrieve job listings |
| POST | `/jobs` | Create a job listing |
| GET | `/jobs/:id` | Retrieve a job by its ID |

### Applications

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/applications` | Retrieve application records |
| POST | `/applications` | Submit a job application |
| PATCH | `/applications/:id` | Update an application |

> This is a high-level endpoint overview. Check the route definitions in `index.js` for the latest query parameters, request body fields, validation rules, and access requirements.

## 🔐 Authentication & Authorization

HireLoop uses Better Auth on the application side. The backend verifies authenticated requests and applies authorization checks to protected operations.

The application uses these roles:

| Role | Access |
| --- | --- |
| `seeker` | Job-seeking and application-related actions |
| `recruiter` | Job and candidate-application management |
| `admin` | Administrative user-management actions |

Role-checking middleware is used to restrict access to operations intended for specific roles.

**Security notes:**
- Do not trust a user ID or role sent only in the request body.
- Verify the request token on protected routes.
- Check resource ownership before allowing updates or deletion.
- Keep database credentials and authentication secrets in environment variables.
- Do not expose private credentials in API responses or logs.

## 🗄️ Database

The backend connects to the `hireloopdb` MongoDB database.

Main collections used by the application:

| Collection | Description |
| --- | --- |
| `user` | User and authentication-related records |
| `jobs` | Job listings and recruiter ownership |
| `applications` | Job applications and their current statuses |

## 🔗 Frontend Connection

The HireLoop frontend communicates with this backend through HTTP requests.

Set the frontend API base URL in the client's `.env.local` file:

```env
NEXT_PUBLIC_API_BASE_URL=http://localhost:5000
```

For production, replace the local URL with the deployed backend URL.

## 🚀 Deployment

The backend is intended to be deployable independently from the frontend. The project deployment setup uses:

- **Backend:** Vercel
- **Database:** MongoDB Atlas
- **Frontend:** Vercel (separate repository)

Configure the required environment variables in the hosting provider before deploying.

## 👨‍💻 Author

**Riadul Islam**  
Aspiring Full-Stack Web Developer

- GitHub: [@riaduldev](https://github.com/riaduldev)
- LinkedIn: [Riadul Islam](https://linkedin.com/in/riaduldev365)
- Portfolio: [riaduldev.vercel.app](https://riaduldev.vercel.app)

## 📄 License

No license has been specified yet.

---

<p align="center">
  Built with ❤️ by Riadul Islam
  <br />
  <strong>HireLoop API</strong>
</p>

