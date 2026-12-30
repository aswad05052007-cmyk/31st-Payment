
const express = require("express");
const session = require("express-session");
const multer = require("multer");
const xlsx = require("xlsx");
const fs = require("fs");
const path = require("path");

const app = express();
const PORT = 3000;

// ADMIN LOGIN
const ADMIN_USERNAME = "aswad";
const ADMIN_PASSWORD = "Aswad@123";

// SESSION
app.use(session({
  secret: "change-this-secret-before-public-deployment",
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    secure: false,
    maxAge: 2 * 60 * 60 * 1000
  }
}));

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

// FOLDERS
const uploadDir = path.join(__dirname, "uploads");
const dataFile = path.join(__dirname, "payments.json");

if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir);
if (!fs.existsSync(dataFile)) fs.writeFileSync(dataFile, "[]");

// DATA HELPERS
function getPayments() {
  return JSON.parse(fs.readFileSync(dataFile, "utf8"));
}

function savePayments(data) {
  fs.writeFileSync(dataFile, JSON.stringify(data, null, 2));
}

// ADMIN AUTH
function requireAdmin(req, res, next) {
  if (req.session.admin) return next();
  return res.status(401).json({ message: "Admin login required" });
}

// IMAGE UPLOAD
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),

  filename: (req, file, cb) => {
    cb(null, Date.now() + "-" + Math.round(Math.random() * 1e9) + ".jpg");
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith("image/")) {
      cb(null, true);
    } else {
      cb(new Error("Only image files are allowed"));
    }
  }
});

// STATUS
app.get("/api/status", (req, res) => {
  res.json({ status: "working" });
});

// ADMIN LOGIN
app.post("/api/admin/login", (req, res) => {
  const { username, password } = req.body;

  if (
    username === ADMIN_USERNAME &&
    password === ADMIN_PASSWORD
  ) {
    req.session.admin = true;
    return res.json({ success: true });
  }

  res.status(401).json({
    success: false,
    message: "Wrong username or password"
  });
});

// CHECK LOGIN
app.get("/api/admin/check", (req, res) => {
  res.json({ loggedIn: !!req.session.admin });
});

// ADMIN LOGOUT
app.post("/api/admin/logout", (req, res) => {
  req.session.destroy(() => {
    res.json({ success: true });
  });
});

// SUBMIT PAYMENT
app.post("/api/payments", upload.single("screenshot"), (req, res) => {
  try {
    const customerName = String(req.body.customerName || "").trim();
    const amount = Number(req.body.amount);
    const utr = String(req.body.utr || "").trim();

    if (!customerName || !amount || amount <= 0 || !utr || !req.file) {
      if (req.file) fs.unlinkSync(req.file.path);

      return res.status(400).json({
        message: "Please complete all fields"
      });
    }

    const payments = getPayments();

    const payment = {
      id: Date.now().toString(),
      customerName,
      amount,
      utr,
      screenshot: req.file.filename,
      date: new Date().toLocaleString("en-IN"),
      status: "Pending"
    };

    payments.push(payment);
    savePayments(payments);

    res.json({
      success: true,
      message: "Payment details submitted"
    });

  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Server error" });
  }
});

// ADMIN: GET ALL PAYMENTS
app.get("/api/admin/payments", requireAdmin, (req, res) => {
  res.json(getPayments());
});

// ADMIN: VIEW SCREENSHOT
app.get("/api/admin/screenshot/:filename", requireAdmin, (req, res) => {
  const filename = path.basename(req.params.filename);
  const filePath = path.join(uploadDir, filename);

  if (!fs.existsSync(filePath)) {
    return res.status(404).send("Image not found");
  }

  res.sendFile(filePath);
});

// ADMIN: UPDATE STATUS
app.post("/api/admin/status/:id", requireAdmin, (req, res) => {
  const { status } = req.body;

  if (!["Pending", "Verified", "Rejected"].includes(status)) {
    return res.status(400).json({ message: "Invalid status" });
  }

  const payments = getPayments();
  const payment = payments.find(p => p.id === req.params.id);

  if (!payment) {
    return res.status(404).json({ message: "Payment not found" });
  }

  payment.status = status;
  savePayments(payments);

  res.json({ success: true });
});

// ADMIN: EXCEL DOWNLOAD
app.get("/api/admin/excel", requireAdmin, (req, res) => {
  const payments = getPayments();

  const rows = payments.map(p => ({
    "Customer Name": p.customerName,
    "Amount (INR)": p.amount,
    "UTR Number": p.utr,
    "Screenshot": p.screenshot,
    "Date & Time": p.date,
    "Status": p.status
  }));

  const worksheet = xlsx.utils.json_to_sheet(rows);
  const workbook = xlsx.utils.book_new();

  xlsx.utils.book_append_sheet(workbook, worksheet, "Payments");

  const buffer = xlsx.write(workbook, {
    type: "buffer",
    bookType: "xlsx"
  });

  res.setHeader(
    "Content-Disposition",
    "attachment; filename=Payment-Records.xlsx"
  );

  res.setHeader(
    "Content-Type",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  );

  res.send(buffer);
});

// UPLOAD ERROR HANDLER
app.use((err, req, res, next) => {
  console.error(err);
  res.status(400).json({
    message: err.message || "Upload failed"
  });
});

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
