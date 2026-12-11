import express from "express";
import cors from "cors";
import { MongoClient } from "mongodb";
import "dotenv/config";
import { ObjectId } from "mongodb";
import Stripe from "stripe";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

const app = express();
const port = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

const client = new MongoClient(process.env.MONGO_DB_URI);

export async function connectToMongoDB() {
  try {
    await client.connect();
    console.log("You successfully connected to MongoDB!");
    return client;
  } catch (err) {
    console.dir(err);
  }
}

const connectedClient = await connectToMongoDB();
const database = connectedClient.db("hireloopdb");
const users = database.collection("user");
const jobs = database.collection("jobs");
const applications = database.collection("applications");
const payments = database.collection("payments");

app.get("/", (req, res) => {
  res.send("Hello World!");
});

// users related apis

app.get("/users", async (req, res) => {
  const cursor = users.find({});
  const result = await cursor.toArray();
  res.send(result);
});


app.patch("/users/:id", async (req, res) => {
  const id = req.params.id
  const query = {_id: new ObjectId(id)}
  const updatedDoc = {
    $set: {
      name: req.body.name
  }
}
const result = await users.updateOne(query, updatedDoc);
res.send(result);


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
      { projection: { name: 1, email: 1 } }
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
  if(req.query.recruiterId) {
    query.recruiterId = req.query.recruiterId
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

app.post("/jobs", async (req, res) => {
  const job = req.body;
  const result = await jobs.insertOne(job);
  res.send(result);
});

app.delete("/jobs/:id", async (req, res) => {
  try {
    const id = req.params.id;

    if (!ObjectId.isValid(id)) {
      return res.status(400).send({
        message: "Invalid job ID",
      });
    }

    const result = await jobs.deleteOne({
      _id: new ObjectId(id),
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

app.get("/jobs/:id", async (req, res) => {
  try {
    const id = req.params.id;

    if (!ObjectId.isValid(id)) {
      return res.status(400).send({
        message: "Invalid job ID",
      });
    }

    const job = await jobs.findOne({
      _id: new ObjectId(id),
    });

    if (!job) {
      return res.status(404).send({
        message: "Job not found",
      });
    }

    res.send(job);
  } catch (error) {
    res.status(500).send({
      message: "Failed to get job details",
    });
  }
});

// Update job
app.patch("/jobs/:id", async (req, res) => {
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

    // Check job exists
    const existingJob = await jobs.findOne({
      _id: new ObjectId(id),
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

app.get("/applications", async (req, res) => {
  try {
    const query = {};

    if (req.query.applicantId) {
      query.applicantId = req.query.applicantId;
    }

    if (req.query.jobId) {
      query.jobId = req.query.jobId;
    }

    const result = await applications.find(query).toArray();
    res.send(result);
  } catch (error) {
    console.error("Get applications error:", error);
    res.status(500).send({ message: "Failed to fetch applications" });
  }
});

app.get("/applications/count", async (req, res) => {
  try {
    const { applicantId, jobId } = req.query;
    const filter = {};

    if (applicantId) filter.applicantId = applicantId;
    if (jobId) filter.jobId = jobId;

    const count = await applications.countDocuments(filter);
    res.send({ count });
  } catch (error) {
    console.error("Count applications error:", error);
    res.status(500).send({ message: "Failed to count applications" });
  }
});

app.post("/applications", async (req, res) => {
  try {
    const application = req.body;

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

app.patch("/applications/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body ?? {};

    if (!ObjectId.isValid(id)) {
      return res.status(400).send({ message: "Invalid application id" });
    }

    if (!ALLOWED_APPLICATION_STATUSES.includes(status)) {
      return res.status(400).send({ message: "Invalid application status" });
    }

    const result = await applications.updateOne(
      { _id: new ObjectId(id) },
      { $set: { status, updatedAt: new Date() } }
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

app.get("/payments", async (req, res) => {
  try {
    const result = await payments.find({}).sort({ payment_date: -1 }).toArray();
    res.send(result);
  } catch (error) {
    console.error("Get payments error:", error);
    res.status(500).send({ message: "Failed to fetch payments" });
  }
});

app.get("/admin/stats", async (req, res) => {
  try {
    const [allUsers, allJobs, allApplications, allPayments] =
      await Promise.all([
        users.find({}).toArray(),
        jobs.find({}).toArray(),
        applications.find({}).toArray(),
        payments.find({}).toArray(),
      ]);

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
      activeJobs: allJobs.filter((job) =>
        !["expired", "closed"].includes(String(job.status ?? "").toLowerCase())
      ).length,
      totalApplications: allApplications.length,
      totalPayments: allPayments.length,
      successfulPayments: allPayments.filter(
        (payment) => payment.payment_status === "paid"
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

app.post("/payments/checkout-verify", async (req, res) => {
  try {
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


app.listen(port, () => {
  console.log(`Example app listening on port ${port}`);
});
