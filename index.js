import express from "express";
import cors from "cors";
import { MongoClient } from "mongodb";
import "dotenv/config";
import { ObjectId } from "mongodb";
import Stripe from "stripe";

const stripe = process.env.STRIPE_SECRET_KEY
  ? new Stripe(process.env.STRIPE_SECRET_KEY)
  : null;

const app = express();
const port = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

const mongoUri = process.env.MONGO_DB_URI;

if (!mongoUri) {
  throw new Error("MONGO_DB_URI is not set");
}

// Create the client without eagerly connecting. If the first connection
// attempt fails (Atlas hiccup, network blip), the driver retries on the next
// request instead of crashing the whole serverless function at module load.
const client = new MongoClient(mongoUri, {
  maxPoolSize: 5,
  maxIdleTimeMS: 60_000,
});

const database = client.db("hireloopdb");

let connectionPromise;

async function ensureMongoConnection() {
  if (client.topology?.isConnected()) return;

  if (!connectionPromise) {
    connectionPromise = client.connect().finally(() => {
      connectionPromise = undefined;
    });
  }

  await connectionPromise;
}

// Warm Vercel instances keep this module alive. The driver never reopens a
// topology after a failed first connect, so check it before every request.
app.use(async (req, res, next) => {
  try {
    await ensureMongoConnection();
    next();
  } catch (error) {
    console.error("MongoDB connection error:", error);
    res.status(503).send({ message: "Database unavailable. Please try again." });
  }
});

const users = database.collection("user");
const jobs = database.collection("jobs");
const applications = database.collection("applications");
const payments = database.collection("payments");
const sessions = database.collection("session");
const companyProfiles = database.collection("companyProfiles");

const FREE_JOB_POST_LIMIT = 10;

app.get("/", (req, res) => {
  res.send("Hello World!");
});


const verifyToken = async (req, res, next) => {
  try {
    // 1. Get authorization header
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).send({
        message: "Unauthorized access",
      });
    }

    // 2. Extract token
    const token = authHeader.split(" ")[1];

    if (!token) {
      return res.status(401).send({
        message: "Unauthorized access",
      });
    }

    // 3. Find session
    const session = await sessions.findOne({
      token,
      expiresAt: { $gt: new Date() },
    });

    if (!session) {
      return res.status(401).send({
        message: "Invalid or expired session",
      });
    }

    // 4. Validate user ID
    if (!ObjectId.isValid(session.userId)) {
      return res.status(401).send({
        message: "Invalid session",
      });
    }

    // 5. Find user
    const user = await users.findOne({
      _id: new ObjectId(session.userId),
    });

    if (!user) {
      return res.status(401).send({
        message: "User not found",
      });
    }

    // 6. Attach user to request
    req.user = user;

    // 7. Continue to next middleware
    next();

  } catch (error) {
    console.error("Authentication error:", error);

    return res.status(500).send({
      message: "Internal server error",
    });
  }
};


// must call this midlewere after verifyToken

const verifySeeker = (req, res, next) => {
  try {
    // Check if user is authenticated
    if (!req.user) {
      return res.status(401).send({
        message: "Unauthorized access",
      });
    }

    // Check user role
    if (req.user.role !== "seeker") {
      return res.status(403).send({
        message: "Forbidden access! Only job seekers are allowed.",
      });
    }

    next();
  } catch (error) {
    console.error("Seeker authorization error:", error);

    return res.status(500).send({
      message: "Internal server error",
    });
  }
};



const verifyRecruiter = (req, res, next) => {
  // Check authentication
  if (!req.user) {
    return res.status(401).send({
      message: "Unauthorized access",
    });
  }

  // Check recruiter role
  if (req.user.role !== "recruiter") {
    return res.status(403).send({
      message: "Forbidden access! Only recruiters are allowed.",
    });
  }

  next();
};



const verifyAdmin = (req, res, next) => {
  // Check authentication
  if (!req.user) {
    return res.status(401).send({
      message: "Unauthorized access",
    });
  }

  // Check admin role
  if (req.user.role !== "admin") {
    return res.status(403).send({
      message: "Forbidden access! Only admins are allowed.",
    });
  }

  next();
};


// users related apis

app.get("/users",verifyToken, verifyAdmin, async (req, res) => {
  const cursor = users.find({});
  const result = await cursor.toArray();
  res.send(result);
});

app.patch("/users/:id",verifyToken, async (req, res) => {
  const id = req.params.id;

  if (!ObjectId.isValid(id)) {
    return res.status(400).send({ message: "Invalid user id" });
  }

  // Users may rename themselves; only admins may rename someone else.
  if (String(req.user._id) !== id && req.user.role !== "admin") {
    return res.status(403).send({ message: "Forbidden" });
  }

  if (typeof req.body?.name !== "string" || !req.body.name.trim()) {
    return res.status(400).send({ message: "A valid name is required" });
  }

  const query = { _id: new ObjectId(id) };
  const updatedDoc = {
    $set: {
      name: req.body.name.trim(),
    },
  };
  const result = await users.updateOne(query, updatedDoc);
  res.send(result);
});

app.patch("/users/:id/role",verifyToken, verifyAdmin, async (req, res) => {
  const id = req.params.id
  const role = req.body?.role
  const ALLOWED_ROLES = ["seeker", "recruiter", "admin"]

  if (!ObjectId.isValid(id)) {
    return res.status(400).send({ message: "Invalid user id" })
  }

  if (!ALLOWED_ROLES.includes(role)) {
    return res.status(400).send({ message: "Invalid role" })
  }

  const query = { _id: new ObjectId(id) }

  const updatedDoc = {
    $set: {
      role,
    },
  }

  const result = await users.updateOne(query, updatedDoc)

  res.send(result)
})

// Public profile info only — never expose passwords or sensitive fields
app.get("/users/:id", async (req, res) => {
  try {
    const { id } = req.params;

    if (!ObjectId.isValid(id)) {
      return res.status(400).send({ message: "Invalid user id" });
    }

    const result = await users.findOne(
      { _id: new ObjectId(id) },
      { projection: { name: 1, email: 1 } },
    );

    // Always respond with JSON so clients can safely parse the body
    res.send(result ?? {});
  } catch (error) {
    console.error("Get user by id error:", error);
    res.status(500).send({ message: "Failed to fetch user" });
  }
});

app.get("/users/:id/premium", async (req, res) => {
  const id = req.params.id;

  if (!ObjectId.isValid(id)) {
    return res.status(400).send({ message: "Invalid user id" });
  }

  const query = { _id: new ObjectId(id) };
  const result = await users.findOne(query, { projection: { premium: 1 } });

  // Always respond with JSON so clients can safely parse the body
  res.send(result ?? {});
});

// job related api

app.get("/jobs", async (req, res) => {
  const query = {};

  if (req.query.jobType) {
    const jobTypes = req.query.jobType;

    query.jobType = { $in: jobTypes };
  }

  if (req.query.remoteAllowed) {
    query.remoteAllowed = req.query.remoteAllowed === "true";
  }

  if (req.query.category) {
    query.category = req.query.category;
  }
  if (req.query.recruiterId) {
    query.recruiterId = req.query.recruiterId;
  }

  if (req.query.userId) {
    query.userId = req.query.userId;
  }

  // Search by title, company name, and description
  if (req.query.search) {
    query.$or = [
      { title: { $regex: req.query.search, $options: "i" } },
      { companyName: { $regex: req.query.search, $options: "i" } },
      { responsibilities: { $regex: req.query.search, $options: "i" } },
      { qualifications: { $regex: req.query.search, $options: "i" } },
    ];
  }

  // Get jobs using filter query
  const cursor = jobs.find(query);

  const result = await cursor.toArray();

  res.send(result);
});

app.get("/jobs/:id", async (req, res) => {
  const id = req.params.id;

  if (!ObjectId.isValid(id)) {
    return res.status(400).send({ message: "Invalid job ID" });
  }

  const query = {
    _id: new ObjectId(id),
  };
  const result = await jobs.findOne(query);
  res.send(result);
});

app.post("/jobs", verifyToken, verifyRecruiter, async (req, res) => {
  try {
    if (!req.body || typeof req.body !== "object") {
      return res.status(400).send({ message: "Invalid job data" });
    }

    const recruiterId = req.user._id.toString();
    if (!req.user.premium) {
      const currentJobCount = await jobs.countDocuments({
        $or: [{ recruiterId }, { userId: recruiterId }],
      });

      if (currentJobCount >= FREE_JOB_POST_LIMIT) {
        return res.status(402).send({
          message:
            "You have reached the free job post limit. Upgrade to premium to post more jobs.",
        });
      }
    }

    // Never trust client-supplied ownership fields
    const job = {
      ...req.body,
      recruiterId,
      userId: recruiterId,
      createdAt: new Date(),
    };

    const result = await jobs.insertOne(job);
    res.send(result);
  } catch (error) {
    console.error("Create job error:", error);
    res.status(500).send({ message: "Failed to create job" });
  }
});

app.delete("/jobs/:id",verifyToken, verifyRecruiter, async (req, res) => {
  try {
    const id = req.params.id;

    if (!ObjectId.isValid(id)) {
      return res.status(400).send({
        message: "Invalid job ID",
      });
    }

    const result = await jobs.deleteOne({
      _id: new ObjectId(id),
      $or: [
        { recruiterId: req.user._id.toString() },
        { userId: req.user._id.toString() },
      ],
    });

    if (result.deletedCount === 0) {
      return res.status(404).send({
        message: "Job not found",
      });
    }

    res.send({
      success: true,
      message: "Job deleted successfully",
    });
  } catch (error) {
    console.error("Delete job error:", error);

    res.status(500).send({
      message: error instanceof Error ? error.message : "Something went wrong",
    });
  }
});

// Update job
app.patch("/jobs/:id",verifyToken, verifyRecruiter, async (req, res) => {
  try {
    const id = req.params.id;
    const jobData = req.body;

    // Check valid job ID
    if (!ObjectId.isValid(id)) {
      return res.status(400).send({
        success: false,
        message: "Invalid job ID",
      });
    }

    // Check job exists and belongs to this recruiter
    const existingJob = await jobs.findOne({
      _id: new ObjectId(id),
      $or: [
        { recruiterId: req.user._id.toString() },
        { userId: req.user._id.toString() },
      ],
    });

    if (!existingJob) {
      return res.status(404).send({
        success: false,
        message: "Job not found",
      });
    }

    // Allowed fields to update
    const allowedFields = [
      "title",
      "companyName",
      "category",
      "jobType",
      "remoteAllowed",
      "location",
      "description",
      "salary",
      "deadline",
    ];

    // Prepare updated data
    const updatedData = {};

    allowedFields.forEach((field) => {
      if (jobData[field] !== undefined) {
        updatedData[field] = jobData[field];
      }
    });

    // Update job in MongoDB
    const result = await jobs.updateOne(
      {
        _id: new ObjectId(id),
      },
      {
        $set: {
          ...updatedData,
          updatedAt: new Date(),
        },
      },
    );

    res.send({
      success: true,
      message: "Job updated successfully",
      modifiedCount: result.modifiedCount,
    });
  } catch (error) {
    console.error("Update job error:", error);

    res.status(500).send({
      success: false,
      message: "Failed to update job",
    });
  }
});

// Applications related APIs

app.get("/applications", verifyToken, async (req, res) => {
  try {
    const query = {};
    const userId = String(req.user._id);

    // Seekers may only ever read their own applications
    if (req.user.role === "seeker") {
      if (
        req.query.applicantId &&
        String(req.query.applicantId) !== userId
      ) {
        return res.status(403).send({ message: "Forbidden" });
      }

      query.applicantId = userId;
    } else if (req.query.applicantId) {
      if (req.user.role !== "admin" && String(req.query.applicantId) !== userId) {
        return res.status(403).send({ message: "Forbidden" });
      }

      query.applicantId = req.query.applicantId;
    }

    if (req.query.jobId) {
      if (!ObjectId.isValid(req.query.jobId)) {
        return res.status(400).send({ message: "Invalid job id" });
      }

      const job = await jobs.findOne({ _id: new ObjectId(req.query.jobId) });

      if (!job) {
        return res.status(404).send({ message: "Job not found" });
      }

      const ownsJob =
        String(job.recruiterId ?? job.userId ?? "") === userId ||
        req.user.role === "admin";

      // Reading your own applications for any job is always allowed
      const onlyOwnApplications =
        String(req.query.applicantId ?? "") === userId;

      // Recruiters may only list other applicants for jobs they own
      if (req.user.role === "recruiter" && !ownsJob && !onlyOwnApplications) {
        return res.status(403).send({ message: "Forbidden" });
      }

      query.jobId = req.query.jobId;
    } else if (req.user.role === "recruiter") {
      // Recruiters must not see applicants across the whole platform
      const ownedJobs = await jobs
        .find(
          { $or: [{ recruiterId: userId }, { userId }] },
          { projection: { _id: 1 } }
        )
        .toArray();

      query.jobId = { $in: ownedJobs.map((job) => job._id.toString()) };
    }

    const result = await applications.find(query).toArray();
    res.send(result);
  } catch (error) {
    console.error("Get applications error:", error);
    res.status(500).send({ message: "Failed to fetch applications" });
  }
});

app.get("/applications/count",verifyToken, async (req, res) => {
  try {
    const { applicantId, jobId } = req.query;
    const userId = String(req.user._id);
    const filter = {};

    if (req.user.role === "admin") {
      if (applicantId) filter.applicantId = String(applicantId);
      if (jobId) filter.jobId = String(jobId);
    } else if (req.user.role === "recruiter" && jobId) {
      // Recruiters may only count applicants for jobs they own.
      if (!ObjectId.isValid(jobId)) {
        return res.status(400).send({ message: "Invalid job id" });
      }

      const job = await jobs.findOne({ _id: new ObjectId(jobId) });
      const ownsJob =
        job && String(job.recruiterId ?? job.userId ?? "") === userId;

      if (!ownsJob) {
        return res.status(403).send({ message: "Forbidden" });
      }

      filter.jobId = String(jobId);
    } else {
      // Everyone else can only count their own applications.
      filter.applicantId = userId;
    }

    const count = await applications.countDocuments(filter);
    res.send({ count });
  } catch (error) {
    console.error("Count applications error:", error);
    res.status(500).send({ message: "Failed to count applications" });
  }
});

app.post("/applications", verifyToken, verifySeeker, async (req, res) => {
  try {
    const application = {
  ...req.body,
  applicantId: req.user._id.toString(),
}

    if (application.applicantId && application.jobId) {
      const existing = await applications.findOne({
        applicantId: application.applicantId,
        jobId: application.jobId,
      });

      if (existing) {
        return res.status(409).send({
          message: "You have already applied for this job.",
        });
      }
    }

    const result = await applications.insertOne(application);
    res.send(result);
  } catch (error) {
    console.error("Post application error:", error);
    res.status(500).send({ message: "Failed to submit application" });
  }
});

const ALLOWED_APPLICATION_STATUSES = [
  "Applied",
  "Review",
  "Interview",
  "Shortlisted",
  "Rejected",
  "Offered",
];

app.patch("/applications/:id",verifyToken, verifyRecruiter, async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body ?? {};

    if (!ObjectId.isValid(id)) {
      return res.status(400).send({ message: "Invalid application id" });
    }

    if (!ALLOWED_APPLICATION_STATUSES.includes(status)) {
      return res.status(400).send({ message: "Invalid application status" });
    }

    const application = await applications.findOne({
      _id: new ObjectId(id),
    });

    if (!application) {
      return res.status(404).send({ message: "Application not found" });
    }

    // Only the recruiter who owns the job (or an admin) may update it
    if (ObjectId.isValid(application.jobId)) {
      const job = await jobs.findOne({
        _id: new ObjectId(application.jobId),
      });
      const ownsJob =
        job &&
        (String(job.recruiterId ?? job.userId ?? "") ===
          String(req.user._id) ||
          req.user.role === "admin");

      if (!ownsJob) {
        return res.status(403).send({ message: "Forbidden" });
      }
    }

    const result = await applications.updateOne(
      { _id: new ObjectId(id) },
      { $set: { status, updatedAt: new Date() } },
    );

    if (result.matchedCount === 0) {
      return res.status(404).send({ message: "Application not found" });
    }

    res.send({
      success: true,
      status,
      modifiedCount: result.modifiedCount,
    });
  } catch (error) {
    console.error("Update application status error:", error);
    res.status(500).send({ message: "Failed to update application status" });
  }
});


// payments
app.get("/payments",verifyToken, verifyAdmin, async (req, res) => {
  try {
    const result = await payments.find({}).sort({ payment_date: -1 }).toArray();
    res.send(result);
  } catch (error) {
    console.error("Get payments error:", error);
    res.status(500).send({ message: "Failed to fetch payments" });
  }
});

app.get("/admin/stats",verifyToken,
  verifyAdmin, async (req, res) => {
  try {
    const [allUsers, allJobs, allApplications, allPayments] = await Promise.all(
      [
        users.find({}).toArray(),
        jobs.find({}).toArray(),
        applications.find({}).toArray(),
        payments.find({}).toArray(),
      ],
    );

    const byRole = (role) =>
      allUsers.filter((user) => String(user.role ?? "") === role).length;

    const newestFirst = (a, b) =>
      String(b._id ?? "").localeCompare(String(a._id ?? ""));

    res.send({
      totalUsers: allUsers.length,
      seekers: byRole("seeker"),
      recruiters: byRole("recruiter"),
      admins: byRole("admin"),
      totalJobs: allJobs.length,
      activeJobs: allJobs.filter(
        (job) =>
          !["expired", "closed"].includes(
            String(job.status ?? "").toLowerCase(),
          ),
      ).length,
      totalApplications: allApplications.length,
      totalPayments: allPayments.length,
      successfulPayments: allPayments.filter(
        (payment) => payment.payment_status === "paid",
      ).length,
      recentUsers: [...allUsers]
        .sort(newestFirst)
        .slice(0, 5)
        .map((user) => ({
          _id: String(user._id),
          name: user.name ?? "",
          email: user.email ?? "",
          role: user.role ?? "",
          createdAt: user.createdAt ?? null,
        })),
      recentJobs: [...allJobs]
        .sort(newestFirst)
        .slice(0, 5)
        .map((job) => ({
          _id: String(job._id),
          title: job.title ?? "",
          companyName: job.companyName ?? "",
          status: job.status ?? "",
          createdAt: job.createdAt ?? null,
        })),
    });
  } catch (error) {
    console.error("Get admin stats error:", error);
    res.status(500).send({ message: "Failed to fetch admin stats" });
  }
});

// Payments related APIs

app.post("/payments/checkout-verify",verifyToken, async (req, res) => {
  try {
    if (!stripe) {
      return res.status(500).send({
        success: false,
        message: "Stripe is not configured",
      });
    }

    const { sessionId } = req.body;

    // 1. Check session ID
    if (!sessionId) {
      return res.status(400).send({
        success: false,
        message: "Session ID is required",
      });
    }

    // 2. Retrieve Stripe session
    const { status, customer_email, metadata, payment_intent, payment_status } =
      await stripe.checkout.sessions.retrieve(sessionId);

    // 3. Verify payment status
    if (status !== "complete" || payment_status !== "paid") {
      return res.status(400).send({
        success: false,
        message: "Payment verification failed",
      });
    }

    // 4. Verify user ID
    if (!metadata?.userId || !ObjectId.isValid(metadata.userId)) {
      return res.status(400).send({
        success: false,
        message: "Invalid user information",
      });
    }

    const userId = new ObjectId(metadata.userId);

    // 5. Check if payment already exists
    const existingPayment = await payments.findOne({ sessionId });

    if (existingPayment) {
      return res.send({
        success: true,
        message: "Payment already verified",
      });
    }

    // 6. Check user exists
    const user = await users.findOne({ _id: userId });

    if (!user) {
      return res.status(404).send({
        success: false,
        message: "User not found",
      });
    }

    // 7. Create payment document
    const paymentData = {
      sessionId,
      status,
      customer_email,
      payment_status,
      payment_date: new Date(),
      userId: metadata.userId,
      payment_intent,
    };

    const result = await payments.insertOne(paymentData);

    // 8. Update user as premium
    const updateResult = await users.updateOne(
      { _id: userId },
      {
        $set: {
          premium: true,
        },
      },
    );

    return res.send({
      success: true,
      message: "Payment verified successfully",
      result,
      updateResult,
    });
  } catch (error) {
    console.error("Payment verification error:", error);

    return res.status(500).send({
      success: false,
      message: "Internal server error",
    });
  }
});

// company profile related APIs

app.get("/companies/:recruiterId", verifyToken, async (req, res) => {
  try {
    const recruiterId = req.params.recruiterId

    if (!ObjectId.isValid(recruiterId)) {
      return res.status(400).send({ message: "Invalid recruiter id" })
    }

    const result = await companyProfiles.findOne({
      recruiterId: new ObjectId(recruiterId),
    })

    res.send(result ?? {})
  } catch (error) {
    console.error("Get company profile error:", error)
    res.status(500).send({ message: "Failed to fetch company profile" })
  }
})

app.post("/companies", verifyToken, verifyRecruiter, async (req, res) => {
  try {
    if (!req.body || typeof req.body !== "object") {
      return res.status(400).send({ message: "Invalid company data" })
    }

    const recruiterId = req.user._id.toString()
    req.body.recruiterId = recruiterId

    // Upsert: if profile exists, update it; otherwise create new
    const result = await companyProfiles.updateOne(
      { recruiterId: new ObjectId(recruiterId) },
      {
        $set: {
          name: req.body.name,
          industry: req.body.industry,
          size: req.body.size,
          type: req.body.type,
          foundedYear: req.body.foundedYear,
          website: req.body.website,
          about: req.body.about,
          email: req.body.email,
          phone: req.body.phone,
          country: req.body.country,
          city: req.body.city,
          address: req.body.address,
          socials: req.body.socials,
          benefits: req.body.benefits,
          updatedAt: new Date(),
        },
      },
      { upsert: true }
    )

    res.send({
      success: true,
      modifiedCount: result.modifiedCount,
      acknowledged: result.acknowledged,
    })
  } catch (error) {
    console.error("Upsert company profile error:", error)
    res.status(500).send({ message: "Failed to save company profile" })
  }
})

// Vercel imports the exported app as a serverless handler; only bind a port
// for long-running local/self-hosted servers.
if (!process.env.VERCEL) {
  app.listen(port, () => {
    console.log(`Example app listening on port ${port}`);
  });
}

export default app;