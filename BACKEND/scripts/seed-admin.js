import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import bcrypt from "bcrypt";

const email = process.argv[2];
const password = process.argv[3];
// Review-doc item 4 ("LG-Only Admin") — optional 3rd arg, defaults to the
// existing behavior (a full admin) so every prior real usage of this
// script is unaffected. Pass "lg" to create an LG-only portal account.
const scope = process.argv[4] === "lg" ? "lg" : "all";

if (!email || !password) {
  console.error("Usage: node scripts/seed-admin.js <email> <password> [lg]");
  process.exit(1);
}

if (password.length < 8) {
  console.error("Error: Password must be at least 8 characters long.");
  process.exit(1);
}

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_PUBLISHABLE_KEY;

if (!supabaseUrl || !supabaseServiceKey) {
  console.error(
    "Error: SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY must be set in .env",
  );
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseServiceKey);

async function seedAdmin() {
  try {
    const passwordHash = await bcrypt.hash(password, 10);

    const { data, error } = await supabase
      .from("admin_users")
      .upsert({ email, password_hash: passwordHash, scope }, { onConflict: "email" })
      .select();

    if (error) {
      throw error;
    }

    console.log(`Admin user created: ${email} (scope: ${scope})`);
  } catch (err) {
    console.error("Error seeding admin user:", err.message);
    process.exit(1);
  }
}

seedAdmin();
