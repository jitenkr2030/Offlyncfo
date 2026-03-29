const express = require("express");
const bodyParser = require("body-parser");
const initSqlJs = require("sql.js");
const fs = require("fs");

const app = express();
app.use(bodyParser.json());

let db;
const DB_FILE = "cfo.db";

// Init DB
initSqlJs().then(SQL => {
  if (fs.existsSync(DB_FILE)) {
    db = new SQL.Database(fs.readFileSync(DB_FILE));
    console.log("📂 Database loaded");
  } else {
    db = new SQL.Database();
    console.log("🆕 New DB created");
  }

  db.run(`
    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT,
      amount REAL,
      gst_rate REAL,
      gst_amount REAL,
      description TEXT,
      date TEXT
    )
  `);

  // Migration safety
  try { db.run(`ALTER TABLE transactions ADD COLUMN gst_rate REAL`); } catch(e){}
  try { db.run(`ALTER TABLE transactions ADD COLUMN gst_amount REAL`); } catch(e){}

  startServer();
});

// Save DB
function saveDB() {
  fs.writeFileSync(DB_FILE, Buffer.from(db.export()));
}

// ➕ Add transaction
app.post("/add", (req, res) => {
  const { type, amount, gst_rate, description } = req.body;

  if (!type || amount === undefined) {
    return res.send({ error: "type & amount required" });
  }

  const amt = Number(amount);
  const gstRate = Number(gst_rate) || 0;
  const gstAmount = (amt * gstRate) / 100;

  db.run(
    `INSERT INTO transactions (type, amount, gst_rate, gst_amount, description, date)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [type, amt, gstRate, gstAmount, description || "", new Date().toISOString()]
  );

  saveDB();

  res.send({ status: "added", gst_amount: gstAmount });
});

// 📊 Summary
app.get("/summary", (req, res) => {
  const result = db.exec("SELECT * FROM transactions");

  let income = 0, expense = 0;

  if (result.length) {
    result[0].values.forEach(r => {
      const amt = Number(r[2]) || 0;
      if (r[1] === "income") income += amt;
      else if (r[1] === "expense") expense += amt;
    });
  }

  res.send({ income, expense, profit: income - expense });
});

// 🧾 GST summary
app.get("/gst", (req, res) => {
  const result = db.exec("SELECT * FROM transactions");

  let totalGST = 0;

  if (result.length) {
    result[0].values.forEach(r => {
      totalGST += Number(r[4]) || 0;
    });
  }

  res.send({ total_gst: totalGST });
});

// 📜 Transactions list
app.get("/transactions", (req, res) => {
  const result = db.exec("SELECT * FROM transactions ORDER BY id DESC");

  let data = [];

  if (result.length) {
    result[0].values.forEach(r => {
      data.push({
        id: r[0],
        type: r[1],
        amount: Number(r[2]) || 0,
        gst_rate: Number(r[3]) || 0,
        gst_amount: Number(r[4]) || 0,
        description: r[5],
        date: r[6]
      });
    });
  }

  res.send(data);
});

// 🧠 AI assistant
app.post("/ask", (req, res) => {
  const { question } = req.body;

  const result = db.exec("SELECT * FROM transactions");

  let income = 0, expense = 0, totalGST = 0;

  if (result.length) {
    result[0].values.forEach(r => {
      const amt = Number(r[2]) || 0;
      const gst = Number(r[4]) || 0;

      if (r[1] === "income") income += amt;
      else if (r[1] === "expense") expense += amt;

      totalGST += gst;
    });
  }

  const profit = income - expense;
  const q = (question || "").toLowerCase();

  let answer = "Samajh nahi aaya, dobara poochiye.";

  if (q.includes("profit") || q.includes("munafa"))
    answer = `Aapka profit hai ₹${profit}`;
  else if (q.includes("income") || q.includes("kamai"))
    answer = `Income hai ₹${income}`;
  else if (q.includes("expense") || q.includes("kharcha"))
    answer = `Expense hai ₹${expense}`;
  else if (q.includes("gst"))
    answer = `Aapka total GST hai ₹${totalGST}`;

  res.send({ answer });
});

// Start server
function startServer() {
  app.listen(3000, () => {
    console.log("🚀 Running at http://localhost:3000");
  });
}
