import supabaseAdmin from "../config/supabaseAdmin.js";

export const submitPlaceTip = async (req, res, next) => {
  try {
    const {
      place_name,
      city_area,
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
    if (!place_name) errors.place_name = "Place name is required";
    if (!city_area) errors.city_area = "City or Area is required";
    if (!reason) errors.reason = "Reason is required";

    if (Object.keys(errors).length > 0) {
      return res.status(400).json({ errors });
    }

    const { error } = await supabaseAdmin.from("place_tips").insert([
      {
        place_name,
        city_area,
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
