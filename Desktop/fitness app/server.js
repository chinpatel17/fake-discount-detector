const express = require("express");
const fs = require("fs/promises");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, "data");
const DATA_FILE = path.join(DATA_DIR, "plans.json");
const APP_FILE = "FitTrack_App (1).html";

app.use(express.json());
app.use(express.static(__dirname));

function normalizeName(name = "") {
  return String(name).trim().toLowerCase();
}

function toNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function calculateMetrics(input) {
  const sex = input.sex === "female" ? "female" : "male";
  const age = toNumber(input.age);
  const height = toNumber(input.height);
  const weight = toNumber(input.weight);
  const targetWeight = toNumber(input.targetWeight);
  const targetWeeks = Math.max(1, Math.round(toNumber(input.targetWeeks)));
  const activityLevel = toNumber(input.activityLevel);

  const bmr =
    sex === "male"
      ? 10 * weight + 6.25 * height - 5 * age + 5
      : 10 * weight + 6.25 * height - 5 * age - 161;
  const maintenanceCalories = bmr * activityLevel;
  const totalChange = weight - targetWeight;
  const dailyDeficit = (totalChange * 7700) / (targetWeeks * 7);
  const dailyCalories = Math.max(1200, Math.round(maintenanceCalories - dailyDeficit));
  const bmi = Number((weight / ((height / 100) ** 2)).toFixed(1));

  return {
    bmi,
    bmr: Math.round(bmr),
    dailyCalories,
    maintenanceCalories: Math.round(maintenanceCalories),
  };
}

function generateDietPlan(metrics) {
  const total = metrics.dailyCalories;
  const breakfast = Math.round(total * 0.25);
  const lunch = Math.round(total * 0.3);
  const dinner = Math.round(total * 0.3);
  const snacks = total - breakfast - lunch - dinner;

  return {
    breakfast: `Oats bowl with milk, banana, and almonds (~${breakfast} kcal)`,
    lunch: `Grilled chicken/tofu bowl with brown rice and mixed vegetables (~${lunch} kcal)`,
    dinner: `Lean protein with quinoa/roti, salad, and steamed greens (~${dinner} kcal)`,
    snacks: `Greek yogurt, fruit, and nuts spread through the day (~${snacks} kcal)`,
  };
}

function generateWorkoutPlan() {
  return {
    Monday: [
      { exercise: "Barbell Squat", sets: 4, reps: "8-10" },
      { exercise: "Walking Lunges", sets: 3, reps: "12/leg" },
      { exercise: "Plank", sets: 3, reps: "45 sec" },
    ],
    Tuesday: [
      { exercise: "Bench Press", sets: 4, reps: "8-10" },
      { exercise: "Incline Dumbbell Press", sets: 3, reps: "10-12" },
      { exercise: "Tricep Pushdown", sets: 3, reps: "12-15" },
    ],
    Wednesday: [
      { exercise: "Brisk Walk / Jog", sets: 1, reps: "30-40 min" },
      { exercise: "Mobility Flow", sets: 2, reps: "15 min" },
      { exercise: "Core Circuit", sets: 3, reps: "12 reps each" },
    ],
    Thursday: [
      { exercise: "Deadlift", sets: 4, reps: "6-8" },
      { exercise: "Lat Pulldown", sets: 3, reps: "10-12" },
      { exercise: "Seated Row", sets: 3, reps: "10-12" },
    ],
    Friday: [
      { exercise: "Overhead Press", sets: 4, reps: "8-10" },
      { exercise: "Lateral Raise", sets: 3, reps: "12-15" },
      { exercise: "Bicep Curl", sets: 3, reps: "12-15" },
    ],
    Saturday: [
      { exercise: "Cycling / HIIT", sets: 1, reps: "25-30 min" },
      { exercise: "Bodyweight Circuit", sets: 4, reps: "10-15 reps each" },
      { exercise: "Stretching", sets: 1, reps: "15 min" },
    ],
    Sunday: [{ exercise: "Rest and Recovery", sets: 1, reps: "Light walk + hydration" }],
  };
}

function validateInput(input) {
  const required = [
    "name",
    "weight",
    "targetWeight",
    "targetWeeks",
    "height",
    "age",
    "activityLevel",
  ];
  for (const field of required) {
    if (input[field] === undefined || input[field] === null || input[field] === "") {
      return `Missing required field: ${field}`;
    }
  }
  return null;
}

async function ensureDataFile() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(DATA_FILE);
  } catch {
    await fs.writeFile(DATA_FILE, JSON.stringify({ plans: [] }, null, 2));
  }
}

async function readPlans() {
  await ensureDataFile();
  const raw = await fs.readFile(DATA_FILE, "utf8");
  const parsed = JSON.parse(raw);
  return Array.isArray(parsed.plans) ? parsed.plans : [];
}

async function writePlans(plans) {
  await fs.writeFile(DATA_FILE, JSON.stringify({ plans }, null, 2));
}

app.get("/", (_, res) => {
  res.sendFile(path.join(__dirname, APP_FILE));
});

app.post("/generate-plan", (req, res) => {
  const validationError = validateInput(req.body || {});
  if (validationError) {
    return res.status(400).json({ error: validationError });
  }

  const payload = req.body;
  const metrics = calculateMetrics(payload);
  const plan = {
    diet: generateDietPlan(metrics),
    workout: generateWorkoutPlan(),
    calories: {
      bmi: metrics.bmi,
      bmr: metrics.bmr,
      dailyCalories: metrics.dailyCalories,
      maintenanceCalories: metrics.maintenanceCalories,
    },
  };

  return res.json({ plan });
});

app.post("/save-plan", async (req, res) => {
  const body = req.body || {};
  if (!body.name || !body.plan) {
    return res.status(400).json({ error: "name and plan are required." });
  }

  const plans = await readPlans();
  const key = normalizeName(body.name);
  const record = {
    name: body.name,
    weight: toNumber(body.weight),
    targetWeight: toNumber(body.targetWeight),
    targetWeeks: Math.round(toNumber(body.targetWeeks)),
    height: toNumber(body.height),
    age: Math.round(toNumber(body.age)),
    activityLevel: toNumber(body.activityLevel),
    plan: body.plan,
    updatedAt: new Date().toISOString(),
  };

  const existingIndex = plans.findIndex((item) => normalizeName(item.name) === key);
  if (existingIndex >= 0) plans[existingIndex] = record;
  else plans.push(record);
  await writePlans(plans);

  return res.json({ message: "Plan saved successfully." });
});

app.get("/get-plan/:name", async (req, res) => {
  const plans = await readPlans();
  const key = normalizeName(req.params.name);
  const plan = plans.find((item) => normalizeName(item.name) === key);

  if (!plan) {
    return res.status(404).json({ error: "No plan found for this user" });
  }

  return res.json(plan);
});

app.listen(PORT, () => {
  console.log(`Fitness app server running at http://localhost:${PORT}`);
});
