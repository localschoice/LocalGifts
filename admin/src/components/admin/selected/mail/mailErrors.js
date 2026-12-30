// Selected Mailbeheer: the Admin's message for each refusal from /api/admin/selected-mail/*.
const MESSAGES = {
  mail_changed: "Someone else saved or sent this email in the meantime. The latest version is shown now; check it and try again.",
  mail_busy: "This email is being sent or is waiting for a check. Editing is possible again afterwards.",
  replace_confirmation_required: "This business already has an active link. Confirm that sending replaces it.",
  not_assigned: "This business is not assigned to you.",
  manager_required: "Only a manager can do this.",
  unknown_business: "Unknown business.",
  unknown_version: "Save the email first.",
  preview_unavailable: "The preview is not available right now.",
  already_accepted: "The mail service accepted this email, so it cannot be marked as not sent.",
  timeout: "The server took too long to respond. Check the history before sending again.",
  network_error: "Could not reach the server. Check your connection and try again.",
};

export function mailError(err) {
  const code = err?.data?.error;
  if (code === "invalid_fields" && err.data.message) return err.data.message;
  if (code === "mail_rejected") return "The mail service refused this email, nothing was sent. Check the email address and try again.";
  return MESSAGES[code] ?? "Something went wrong. Try again.";
}
