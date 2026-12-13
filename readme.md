# hireloop-sarver

## Overview
hireloop-sarver is a server-side application built with Node.js, Express, and MongoDB that powers the HireLoop job platform. It handles user authentication, job posting, applications, payments, and company profile management.

## Features

- **User Management**: Role-based access control (seeker, recruiter, admin)
- **Job Posting**: Recruiters can post jobs with free tier limits (10 free jobs)
- **Applications**: Job seekers can apply to jobs, recruiters can update application status
- **Payments**: Stripe integration for premium upgrades and job post payments
- **Company Profiles**: Recruiters can create and manage company profiles
- **Admin Dashboard**: Statistics and user/job/application management

## Tech Stack

- **Runtime**: Node.js with ES modules (`"type": "module"`)
- **Framework**: Express.js
- **Database**: MongoDB (Atlas)
- **Authentication**: JWT Bearer tokens with sessions
- **Payments**: Stripe
- **Environment**: dotenv for configuration

## Getting Started

### Prerequisites

- Node.js (>= 18.x recommended)
- MongoDB Atlas account (or local MongoDB)
- Stripe account (for payment processing)

### Installation

1. Clone the repository
2. Install dependencies:
   ```bash
   npm install
   ```
3. Set up environment variables:
   Create a `.env` file in the root directory with the following variables:
   ```env
   MONGO_DB_URI=<your-mongodb-connection-string>
   NEXT_PUBLIC_API_BASE_URL=<your-api-base-url>
   STRIPE_SECRET_KEY=<your-stripe-secret-key>
   ```
4. Run the server:
   ```bash
   npm start
   ```
   Or for development:
   ```bash
   node index.js
   ```

### Available Scripts

- `npm test` - Run tests (currently prints error message)
- `npm start` - Start the server

## API Endpoints

### Users
- `GET /users` - Get all users (admin only)
- `PATCH /users/:id` - Update user name
- `PATCH /users/:id/role` - Update user role (admin only)
- `GET /users/:id` - Get user profile (public)
- `GET /users/:id/premium` - Check if user is premium

### Jobs
- `GET /jobs` - List jobs with optional filters
- `GET /jobs/:id` - Get single job
- `POST /jobs` - Create new job (recruiter only)
- `DELETE /jobs/:id` - Delete job (recruiter only)
- `PATCH /jobs/:id` - Update job (recruiter only)

### Applications
- `GET /applications` - List applications (role-based access)
- `GET /applications/count` - Count applications
- `POST /applications` - Submit new application (seeker only)
- `PATCH /applications/:id` - Update application status (recruiter/admin)

### Payments
- `GET /payments` - List all payments (admin only)
- `GET /admin/stats` - Get admin statistics
- `POST /payments/checkout-verify` - Verify Stripe checkout session

### Company Profiles
- `GET /companies/:recruiterId` - Get company profile
- `POST /companies` - Create/update company profile (recruiter only)

## Environment Variables

| Variable | Description | Required |
|----------|-------------|----------|
| `MONGO_DB_URI` | MongoDB connection string | Yes |
| `NEXT_PUBLIC_API_BASE_URL` | Base URL for API | Yes |
| `STRIPE_SECRET_KEY` | Stripe secret key | Yes (for payment features) |

## Project Structure

```
├── index.js          # Main application file (all routes and middleware)
├── package.json      # Project dependencies and scripts
├── .env              # Environment variables (not committed)
├── .gitignore        # Git ignore rules
├── .vercel/          # Vercel deployment configuration
└── readme.md         # This file
```

## Authentication

The API uses Bearer token authentication via the `Authorization: Bearer <token>` header. Three roles are supported:

- **seeker**: Job seekers can apply to jobs and view their own data
- **recruiter**: Can post jobs, manage applications, and create company profiles
- **admin**: Full access to all features and administration

Middleware functions:
- `verifyToken` - Validates the authentication token
- `verifySeeker` - Ensures user has 'seeker' role
- `verifyRecruiter` - Ensures user has 'recruiter' role
- `verifyAdmin` - Ensures user has 'admin' role

## Database Collections

The following MongoDB collections are used:

- `user` - User accounts with name, email, role, premium status
- `jobs` - Job postings with recruiter ownership
- `applications` - Job applications with status tracking
- `payments` - Payment records linked to users
- `session` - JWT session tokens with expiry
- `companyProfiles` - Recruiter company information

## Deployment

This project is configured for Vercel serverless deployment. The Express app is exported as `default` for Vercel to import as a serverless function.

## License

ISC