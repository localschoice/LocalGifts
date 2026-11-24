import supabaseAdmin from "../config/supabaseAdmin.js";

export const getContactSubmissions = async (req, res, next) => {
  try {
    const { read } = req.query;
    
    let query = supabaseAdmin
      .from('contact_submissions')
      .select('*')
      .order('created_at', { ascending: false });

    if (read === 'true') {
      query = query.eq('read', true);
    } else if (read === 'false') {
      query = query.eq('read', false);
    }

    const { data, error } = await query;

    if (error) throw error;

    res.json(data);
  } catch (error) {
    next(error);
  }
};

export const markContactRead = async (req, res, next) => {
  try {
    const { id } = req.params;

    const { error } = await supabaseAdmin
      .from('contact_submissions')
      .update({ read: true })
      .eq('id', id);

    if (error) throw error;

    res.json({ id, read: true });
  } catch (error) {
    next(error);
  }
};
