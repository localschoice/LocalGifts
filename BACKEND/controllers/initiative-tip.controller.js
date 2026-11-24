import supabaseAdmin from "../config/supabaseAdmin.js";

export const submitInitiativeTip = async (req, res, next) => {
  try {
    const {
      initiative_name,
      city_area,
      initiative_type,
      reason,
      website_or_instagram,
      tipper_name,
      tipper_email,
      website, // honeypot
    } = req.body;

    if (website && website.trim() !== "") {
      return res.status(200).json({ message: "Tip received" });
    }

    const errors = {};
    if (!initiative_name) errors.initiative_name = "Initiative name is required";
    if (!city_area) errors.city_area = "City or Area is required";
    if (!initiative_type) errors.initiative_type = "Type of initiative is required";
    if (!reason) errors.reason = "Reason is required";

    if (Object.keys(errors).length > 0) {
      return res.status(400).json({ errors });
    }

    const { error } = await supabaseAdmin.from("initiative_tips").insert([
      {
        initiative_name,
        city_area,
        initiative_type,
        reason,
        website_or_instagram,
        tipper_name,
        tipper_email,
      },
    ]);

    if (error) throw error;

    return res.status(200).json({ message: "Tip received" });
  } catch (error) {
    next(error);
  }
};
