import supabaseAdmin from "../config/supabaseAdmin.js";

export const submitInquiry = async (req, res, next) => {
  try {
    const { business_name, contact_name, email, phone, business_type, message, website, source } = req.body;

    // Honeypot check
    if (website && website.trim() !== '') {
      return res.status(200).json({ message: 'Inquiry received' });
    }

    // Validate required fields
    const errors = {};
    if (!business_name) errors.business_name = 'Business name is required';
    if (!contact_name) errors.contact_name = 'Contact name is required';
    if (!email) errors.email = 'Email is required';
    if (!message) errors.message = 'Message is required';

    if (Object.keys(errors).length > 0) {
      return res.status(400).json({ errors });
    }

    const safeSource = source === 'partner' ? 'partner' : 'general';

    const { error } = await supabaseAdmin
      .from('inquiry_submissions')
      .insert([{ business_name, contact_name, email, phone, business_type, message, source: safeSource }]);

    if (error) {
      throw error;
    }

    return res.status(200).json({ message: 'Inquiry received' });
  } catch (error) {
    next(error);
  }
};
