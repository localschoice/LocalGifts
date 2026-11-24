import supabaseAdmin from "../config/supabaseAdmin.js";

const MAX_MESSAGE_LENGTH = 5000;

export const submitContact = async (req, res, next) => {
  try {
    const { name, email, message, website, phone, business_name } = req.body;

    // Honeypot check
    if (typeof website === 'string' && website.trim() !== '') {
      return res.status(200).json({ message: 'Message received' });
    }

    // Validate required fields
    const errors = {};
    if (!name) errors.name = 'Name is required';
    if (!email) {
      errors.email = 'Email is required';
    } else {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) {
        errors.email = 'Invalid email format';
      }
    }
    if (!message) errors.message = 'Message is required';

    if (Object.keys(errors).length > 0) {
      return res.status(400).json({ errors });
    }

    // W04 Contact page: the optional business name has no column of its own, so it is kept at the top of the message. The lengths
    // are capped because this endpoint is public.
    const businessName = typeof business_name === 'string' ? business_name.trim().slice(0, 200) : '';
    const body = String(message).slice(0, MAX_MESSAGE_LENGTH);

    const { error } = await supabaseAdmin
      .from('contact_submissions')
      .insert([{
        name: String(name).slice(0, 200),
        email: String(email).slice(0, 254),
        message: businessName ? `Business: ${businessName}\n\n${body}` : body,
        phone: phone?.trim() || null,
      }]);

    if (error) {
      throw error;
    }

    return res.status(200).json({ message: 'Message received' });
  } catch (error) {
    next(error);
  }
};
