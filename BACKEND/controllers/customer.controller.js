import { getCustomerById, getActivePassByCustomerId, listCustomerInvoices } from '../services/customer.service.js';
import { verifyCustomerPassword, requestAccountDeletion } from '../services/account-deletion.service.js';

export async function me(req, res) {
  try {
    const customer = await getCustomerById(req.customer.customerId);

    if (!customer) {
      return res.status(404).json({ status: 'error', message: 'Customer not found' });
    }

    return res.status(200).json(customer);
  } catch (err) {
    console.error('[customer.controller] me error:', err);
    return res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
}

export async function myPass(req, res) {
  try {
    const pass = await getActivePassByCustomerId(req.customer.customerId);

    if (!pass) {
      return res.status(404).json({ status: 'error', message: 'No active pass found' });
    }

    return res.status(200).json(pass);
  } catch (err) {
    console.error('[customer.controller] myPass error:', err);
    return res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
}

export async function invoices(req, res) {
  try {
    const invoices = await listCustomerInvoices(req.customer.customerId);
    return res.status(200).json({ invoices });
  } catch (err) {
    console.error('[customer.controller] invoices error:', err);
    return res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
}

/**
 * DELETE /api/customer/me
 *
 * Does not delete anything immediately — creates a pending deletion request
 * for admin review (payments must be preserved for accounting, and revoking
 * access is a one-way trip, so it's not done unilaterally on request).
 */
export async function deleteAccount(req, res) {
  try {
    const { customerId } = req.customer;
    const { password, reason } = req.body || {};

    const customer = await getCustomerById(customerId);
    if (!customer) {
      return res.status(404).json({ status: 'error', message: 'Customer not found' });
    }

    if (password) {
      const valid = await verifyCustomerPassword(customer.email, password);
      if (!valid) {
        return res.status(401).json({ status: 'error', error: 'invalid_password', message: 'Incorrect password' });
      }
    }

    try {
      await requestAccountDeletion(customerId, reason);
    } catch (err) {
      if (err.code === 'already_pending') {
        return res.status(409).json({
          status: 'error',
          error: 'already_pending',
          message: 'A deletion request for this account is already pending review',
        });
      }
      throw err;
    }

    return res.status(202).json({
      status: 'pending',
      message: 'Your account deletion request has been submitted and is pending admin review.',
    });
  } catch (err) {
    console.error('[customer.controller] deleteAccount error:', err);
    return res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
}
