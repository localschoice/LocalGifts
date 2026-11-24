import supabaseAdmin from "../config/supabaseAdmin.js";

const STATUSES = ["new", "reviewed", "maybe", "selected", "rejected"];

export const getPlaceTips = async (req, res, next) => {
  try {
    const { status } = req.query;

    let query = supabaseAdmin
      .from("place_tips")
      .select("*")
      .order("created_at", { ascending: false });

    if (STATUSES.includes(status)) {
      query = query.eq("status", status);
    }

    const { data, error } = await query;

    if (error) throw error;

    res.json(data);
  } catch (error) {
    next(error);
  }
};

export const updatePlaceTipStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!STATUSES.includes(status)) {
      return res.status(400).json({ error: `status must be one of: ${STATUSES.join(", ")}` });
    }

    const { data, error } = await supabaseAdmin
      .from("place_tips")
      .update({ status })
      .eq("id", id)
      .select("*")
      .single();

    if (error) throw error;

    res.json(data);
  } catch (error) {
    next(error);
  }
};

export const deletePlaceTip = async (req, res, next) => {
  try {
    const { id } = req.params;

    const { error } = await supabaseAdmin.from("place_tips").delete().eq("id", id);

    if (error) throw error;

    res.json({ id, deleted: true });
  } catch (error) {
    next(error);
  }
};
