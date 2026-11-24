import supabaseAdmin from "../config/supabaseAdmin.js";

export const getInquirySubmissions = async (req, res, next) => {
  try {
    const { read, source } = req.query;

    let query = supabaseAdmin
      .from('inquiry_submissions')
      .select('*')
      .order('created_at', { ascending: false });

    if (read === 'true') {
      query = query.eq('read', true);
    } else if (read === 'false') {
      query = query.eq('read', false);
    }

    if (source === 'partner' || source === 'general') {
      query = query.eq('source', source);
    }

    const { data, error } = await query;

    if (error) throw error;

    res.json(data);
  } catch (error) {
    next(error);
  }
};

export const markInquiryRead = async (req, res, next) => {
  try {
    const { id } = req.params;

    const { error } = await supabaseAdmin
      .from('inquiry_submissions')
      .update({ read: true })
      .eq('id', id);

    if (error) throw error;

    res.json({ id, read: true });
  } catch (error) {
    next(error);
  }
};

export const updateInquiryStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!['approved', 'declined'].includes(status)) {
      return res.status(400).json({ error: 'status must be "approved" or "declined"' });
    }

    const { data, error } = await supabaseAdmin
      .from('inquiry_submissions')
      .update({ status, read: true })
      .eq('id', id)
      .select('id, status, read')
      .single();

    if (error) throw error;

    res.json(data);
  } catch (error) {
    next(error);
  }
};
